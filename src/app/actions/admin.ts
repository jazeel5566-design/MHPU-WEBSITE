"use server";
import bcrypt from "bcryptjs";
import { addExtraProfession } from "@/lib/professions";
import { LOGIN_DETAILS_DAYS, tempPassword } from "@/lib/passwords";
import { realEmail } from "@/lib/event-invites";
import { hit, siteUrl } from "@/lib/security";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess, requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str, optStr } from "@/lib/utils";
import { DEFAULT_SETTINGS, getSettings } from "@/lib/settings";
import { ATOLLS, ROLES, ROLE_LABELS, STAFF_ROLES } from "@/lib/constants";
import { removeApplicationFiles, saveIdDocument, saveImage } from "@/lib/storage";
import { memberIdCopy } from "@/lib/member-id";
import { SITE_PHOTOS, settingKey, type SitePhotoKey } from "@/lib/site-photos";
import { duesBase, duesCollection, statusAfterPayment, thankYouSms } from "@/lib/dues";
import { unionNumberFor } from "@/lib/unions";
import { sendEmail } from "@/lib/email";
import { smsLoginDetails, usernameOf } from "@/lib/login-sms";
import { sendSms, smsReady } from "@/lib/sms";
import { aliasesOf, pickUnion, workplaceKey } from "@/lib/workplace";
import { AREAS, AREA_KEYS, EDITABLE_ROLES, areasOfRole, defaultAreasOf, isAdmin } from "@/lib/access";
import { ROLE_ACCESS_KEY, getRoleAccess } from "@/lib/staff-access";
import { fromLocalInput } from "@/lib/dates";
import { firstReminderDay } from "@/lib/reminder-days";

export type AState = { ok?: boolean; error?: string; message?: string; tempPassword?: string };


/** Next number in MHPU's sequence: MHPU-0001, MHPU-0002, … */
async function nextMembershipNo() {
  const rows = await db.member.findMany({ select: { membershipNo: true } });
  const max = rows.reduce((m, r) => { const n = /^MHPU-(\d+)$/.exec(r.membershipNo)?.[1]; return n ? Math.max(m, Number(n)) : m; }, 0);
  return `MHPU-${String(max + 1).padStart(4, "0")}`;
}

// ─── Applications ───────────────────────────────────────────────────

/** "Your membership is approved" email with the sign-in details (the password must be changed at first sign-in). */
async function sendApprovalEmail(app: { fullName: string; email: string; reference: string; paymentSlipFile: string | null }, membershipNo: string, pw: string, paid: { duesPaidUntil: Date | null; months: number; union: { name: string; no: string | null } | null }, duesStart: Date | null) {
  const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const s = await getSettings();
  const dues = Number(s.monthlyDues) || 100;
  const duesLine = paid.duesPaidUntil
    ? `**Dues:** your registration fee and first month's dues are recorded. Your dues are paid until ${fmt(paid.duesPaidUntil)}; after that, pay MVR ${dues} a month under Dues & payments.`
    : duesStart && duesStart > new Date()
      ? `**Dues:** ${app.paymentSlipFile ? "your registration fee is recorded. " : ""}Monthly dues of MVR ${dues} start on ${fmt(duesStart)}; pay them under Dues & payments after signing in.`
      : `**Dues:** monthly dues are MVR ${dues}; pay them under Dues & payments after signing in.`;
  return sendEmail({
    to: app.email, name: app.fullName, subject: "Your MHPU membership is approved", tag: "membership-approved",
    paragraphs: [
      `Dear ${app.fullName},`,
      `Welcome to the Maldives Health Professionals Union. Your membership application (${app.reference}) has been approved.`,
      `Membership number: **${membershipNo}**`,
      ...(paid.union ? [`Workplace union: you have been placed in the **${paid.union.name}**${paid.union.no ? ` (union number ${paid.union.no})` : ""}, the workplace union for your workplace. If this isn't right, reply to this email and we'll correct it.`] : []),
      `Sign in to the member portal at https://mhpu.org/login\nUsername: **${membershipNo}** (or this email address)\nTemporary password: **${pw}**`,
      `After signing in you'll be asked to choose your own password. Please keep it private.`,
      duesLine,
      `Maldives Health Professionals Union\ninfo@mhpu.org`,
    ],
  });
}

export async function approveApplication(_: AState, fd: FormData): Promise<AState> {
  const admin = await requireAccess("applications", "/admin");
  const app = await db.application.findUnique({ where: { id: str(fd, "id") } });
  if (!app || app.status !== "PENDING") return { error: "Application not found or already processed." };
  if (await db.user.findUnique({ where: { email: app.email } })) return { error: `An account already exists for ${app.email}.` };

  const pw = tempPassword();
  const membershipNo = await nextMembershipNo();
  // "auto" (the default choice): place them by workplace, then atoll, then the default union.
  const chosen = optStr(fd, "affiliateId");
  const affiliateId = chosen === "auto"
    ? pickUnion(app.employer, app.atoll, await db.affiliate.findMany({ where: { active: true }, select: { id: true, name: true, workplace: true, matchNames: true, covers: true, atolls: true } }))?.union.id ?? null
    : chosen ?? null;
  const nationality = /^maldives$/i.test(app.country.trim()) ? "Maldivian" : app.country;
  // "Other: …" professions: staff may correct the wording, and it's added to the dropdown.
  const newProfession = optStr(fd, "newProfession");
  const collection = await duesCollection();
  const paid = await db.$transaction(async (tx) => {
    const profession = newProfession ? await addExtraProfession(tx, newProfession) : app.profession ?? app.jobTitle;
    const user = await tx.user.create({ data: { email: app.email, name: app.fullName, role: "MEMBER", passwordHash: await bcrypt.hash(pw, 10), mustChangePassword: true } });
    // Joining payment sent with the application (staff checked the slip before approving).
    const months = app.paymentSlipFile ? app.paymentMonths : 0;
    let duesPaidUntil: Date | null = null;
    if (months > 0) { duesPaidUntil = duesBase(null, collection.start); duesPaidUntil.setMonth(duesPaidUntil.getMonth() + months); }
    const union = await unionNumberFor(tx, affiliateId ?? null);
    const member = await tx.member.create({
      data: {
        membershipNo, fullName: app.fullName, idNumber: app.idNumber, idDocFile: app.idDocFile, idDocAt: app.idDocFile ? app.createdAt : null, nationality, address: app.address, phone: app.phone, email: app.email,
        profession, role: app.jobTitle, employer: app.employer, atoll: app.atoll ?? "Not specified", island: app.island,
        userId: user.id, status: "ACTIVE", duesPaidUntil, // approved applicants are active straight away
        ...union,
      },
    });
    if (app.paymentSlipFile) {
      const ref = app.paymentReference ?? app.reference;
      if (app.paymentRegistration) await tx.payment.create({ data: { memberId: member.id, amount: app.paymentRegistration, period: "Registration fee", method: "BANK_TRANSFER", reference: ref, paidAt: app.createdAt } });
      if (months > 0 && app.paymentDues) await tx.payment.create({ data: { memberId: member.id, amount: app.paymentDues, period: `${months} month${months > 1 ? "s" : ""}`, method: "BANK_TRANSFER", reference: ref, paidAt: app.createdAt } });
    }
    await tx.application.update({ where: { id: app.id }, data: { status: "APPROVED", reviewedAt: new Date(), receivedBy: admin.name, memberId: member.id, reviewNote: optStr(fd, "note") } });
    const u = union.affiliateId ? await tx.affiliate.findUnique({ where: { id: union.affiliateId }, select: { name: true } }) : null;
    return { memberId: member.id, duesPaidUntil, months, union: u ? { name: u.name, no: union.unionMemberNo } : null };
  });
  await audit(admin.id, "application_approve", "Application", app.id, `${app.fullName} → ${membershipNo}`);
  const mail = await sendApprovalEmail(app, membershipNo, pw, paid, collection.start);
  await audit(admin.id, mail.ok ? "approval_email_sent" : "approval_email_failed", "Application", app.id, mail.ok ? app.email : mail.error);
  // No revalidate here: the list would re-render and remove this card before the
  // admin has copied the temporary password. The "Done" link refreshes the list.
  const sms = await smsLoginDetails({ phone: app.phone, username: membershipNo, password: pw, welcome: true, memberId: paid.memberId, sentById: admin.id });
  if (sms.sent || sms.why !== "SMS isn't switched on") await audit(admin.id, sms.sent ? "approval_sms_sent" : "approval_sms_failed", "Application", app.id, sms.sent ? sms.to : sms.why);
  const emailNote = mail.ok ? `The login details were emailed to ${app.email}` : `The email could not be sent (${mail.error})`;
  const smsNote = sms.sent ? ` and sent by SMS to ${sms.to}.` : sms.why === "SMS isn't switched on" ? "." : `. No SMS was sent (${sms.why}).`;
  return { ok: true, message: `${app.fullName} approved as ${membershipNo}. ${emailNote}${smsNote}${mail.ok || sms.sent ? "" : " Share these login details securely:"}`, tempPassword: `${membershipNo} / ${pw}` };
}

export async function rejectApplication(fd: FormData) {
  const admin = await requireAccess("applications", "/admin");
  const id = str(fd, "id");
  await db.application.update({ where: { id }, data: { status: "REJECTED", reviewedAt: new Date(), receivedBy: admin.name, reviewNote: optStr(fd, "note") } });
  await audit(admin.id, "application_reject", "Application", id);
  revalidatePath("/admin", "layout");
}

/** Permanently delete an application and the applicant's ID copy + signature
 *  (spam, duplicates, or a data-removal request). Member records are not affected:
 *  an approved member keeps their ID copy on the member record. */
export async function deleteApplication(fd: FormData) {
  const admin = await requireAdmin("/admin");
  const app = await db.application.findUnique({ where: { id: str(fd, "id") } });
  if (!app) return;
  // Members approved before copies were kept on the member record: hand theirs over first.
  if (app.memberId && app.idDocFile) await db.member.updateMany({ where: { id: app.memberId, idDocFile: null }, data: { idDocFile: app.idDocFile, idDocAt: app.createdAt } });
  const idKept = !!app.idDocFile && (await db.member.count({ where: { idDocFile: app.idDocFile } })) > 0;
  await removeApplicationFiles([idKept ? null : app.idDocFile, app.signatureFile, app.paymentSlipFile]);
  await db.application.delete({ where: { id: app.id } });
  await audit(admin.id, "application_delete", "Application", app.id, `${app.reference} ${app.fullName}`);
  revalidatePath("/admin", "layout");
}

// ─── Members ────────────────────────────────────────────────────────

export async function updateMember(_: AState, fd: FormData): Promise<AState> {
  const admin = await requireAccess("membersEdit", "/admin");
  const id = str(fd, "id");
  const m = await db.member.findUnique({ where: { id }, include: { user: { select: { email: true, role: true } } } });
  if (!m) return { error: "Member not found." };
  // A member whose login is also a staff account: only the Administrator may change that login
  // (switch it off, change its email or title) through the member record.
  const touchLogin = !!m.userId && (isAdmin(admin) || m.user?.role === "MEMBER");
  const status = str(fd, "status");
  const paid = str(fd, "duesPaidUntil");
  const joined = str(fd, "joinedAt");
  const email = str(fd, "email").toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email address doesn't look right." };
  // Keep the portal login's email in step (members can also sign in with their membership number).
  const loginEmail = email && touchLogin && m.user?.email !== email ? email : null;
  if (loginEmail && (await db.user.findFirst({ where: { email: loginEmail, NOT: { id: m.userId! } } }))) return { error: `Another login already uses ${email}.` };
  const affiliateId = optStr(fd, "affiliateId");
  await db.$transaction(async (tx) => {
    await tx.member.update({
      where: { id },
      data: {
        fullName: str(fd, "fullName") || m.fullName, phone: str(fd, "phone") || m.phone, profession: str(fd, "profession") || m.profession,
        employer: str(fd, "employer") || m.employer, atoll: str(fd, "atoll") || m.atoll, role: optStr(fd, "role"),
        email, idNumber: str(fd, "idNumber").toUpperCase().replace(/[\s-]/g, "") || m.idNumber, address: optStr(fd, "address"),
        nationality: str(fd, "nationality") || m.nationality, joinedAt: joined ? new Date(joined) : m.joinedAt,
        status, isRep: fd.get("isRep") === "on", notes: optStr(fd, "notes"), reviewNote: m.needsReview ? optStr(fd, "reviewNote") : m.reviewNote,
        duesPaidUntil: paid ? new Date(paid) : null,
        // Placed in a different workplace union → a new number from that union.
        ...(affiliateId !== m.affiliateId ? await unionNumberFor(tx, affiliateId) : {}),
      },
    });
    if (touchLogin) await tx.user.update({ where: { id: m.userId! }, data: { active: status !== "SUSPENDED" && status !== "RESIGNED", name: str(fd, "fullName") || m.fullName, title: optStr(fd, "userTitle"), ...(loginEmail ? { email: loginEmail } : {}) } });
  });
  const changes = [status !== m.status && `status ${m.status} → ${status}`, affiliateId !== m.affiliateId && "workplace union changed"].filter(Boolean).join("; ");
  await audit(admin.id, "member_update", "Member", id, changes || undefined);
  revalidatePath(`/admin/members/${id}`);
  return { ok: true, message: "Member updated." };
}

/** Upload a member's ID / passport copy, or replace the one on their record. */
export async function uploadMemberId(_: AState, fd: FormData): Promise<AState> {
  const staff = await requireAccess("membersEdit", "/admin");
  const id = str(fd, "id");
  const m = await db.member.findUnique({ where: { id }, select: { membershipNo: true, idDocFile: true } });
  if (!m) return { error: "Member not found." };
  const file = fd.get("idFile");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo or PDF of the ID card or passport." };
  const had = !!(await memberIdCopy(id));
  let name: string;
  try { name = await saveIdDocument(file, ["application/pdf", "image/jpeg", "image/png", "image/webp"]); } catch (e) { return { error: (e as Error).message }; }
  await db.member.update({ where: { id }, data: { idDocFile: name, idDocAt: new Date() } });
  await audit(staff.id, had ? "id_copy_replace" : "id_copy_upload", "Member", id, m.membershipNo);
  await removeUnusedIdCopy(m.idDocFile);
  revalidatePath(`/admin/members/${id}`);
  return { ok: true, message: had ? "ID copy replaced." : "ID copy uploaded." };
}

/** Delete an ID copy no member record uses any more, unless it's still part of an application. */
async function removeUnusedIdCopy(file: string | null) {
  if (!file) return;
  if (await db.application.count({ where: { idDocFile: file } })) return;
  try { await removeApplicationFiles([file]); } catch (e) { console.error("Old ID copy not deleted:", (e as Error).message); }
}

/** A staff member has checked and corrected an imported/flagged record. */
export async function markReviewed(fd: FormData) {
  const staff = await requireAccess("membersEdit", "/admin");
  const id = str(fd, "id");
  const m = await db.member.findUnique({ where: { id }, select: { reviewNote: true, notes: true } });
  if (!m) return;
  const stamp = `Reviewed by ${staff.name} on ${new Date().toISOString().slice(0, 10)}${m.reviewNote ? ` (was: ${m.reviewNote})` : ""}.`;
  await db.member.update({ where: { id }, data: { needsReview: false, reviewNote: null, notes: [m.notes, stamp].filter(Boolean).join("\n") } });
  await audit(staff.id, "member_reviewed", "Member", id);
  revalidatePath("/admin", "layout");
}

export async function recordPayment(_: AState, fd: FormData): Promise<AState> {
  const admin = await requireAccess("membersEdit", "/admin");
  const memberId = str(fd, "memberId");
  const amount = Number(str(fd, "amount"));
  const months = Math.max(1, Number(str(fd, "months")) || 1);
  if (!amount || amount <= 0) return { error: "Enter an amount." };
  const m = await db.member.findUnique({ where: { id: memberId } });
  if (!m) return { error: "Member not found." };
  if (str(fd, "kind") === "registration") {
    // Registration fee: no dues months; it activates a member who joined without paying it.
    const status = statusAfterPayment(m.status);
    await db.$transaction([
      db.payment.create({ data: { memberId, amount, period: "Registration fee", method: str(fd, "method") || "BANK_TRANSFER", reference: optStr(fd, "reference") } }),
      db.member.update({ where: { id: memberId }, data: { status } }),
    ]);
    await audit(admin.id, "payment_record", "Member", memberId, `MVR ${amount} registration fee`);
    revalidatePath(`/admin/members/${memberId}`);
    return { ok: true, message: `Registration fee recorded.${status !== m.status ? " The member is now active." : ""}` };
  }
  const base = duesBase(m.duesPaidUntil, (await duesCollection()).start);
  base.setMonth(base.getMonth() + months);
  await db.$transaction([
    db.payment.create({ data: { memberId, amount, period: str(fd, "period") || new Date().toISOString().slice(0, 7), method: str(fd, "method") || "BANK_TRANSFER", reference: optStr(fd, "reference") } }),
    db.member.update({ where: { id: memberId }, data: { duesPaidUntil: base, status: statusAfterPayment(m.status) } }),
  ]);
  await audit(admin.id, "payment_record", "Member", memberId, `MVR ${amount}`);
  let thanked = "";
  if (fd.get("thank") === "on" && (await smsReady())) {
    const r = await sendSms({ to: m.phone, kind: "PAYMENT_RECEIPT", memberId, sentById: admin.id, body: thankYouSms(amount, months, base) });
    thanked = r.ok ? " A thank-you SMS was sent." : ` The thank-you SMS wasn't sent (${r.error}).`;
  }
  revalidatePath(`/admin/members/${memberId}`);
  return { ok: true, message: `Payment recorded. Dues now paid until ${base.toLocaleDateString("en-GB")}.${thanked}` };
}

export async function resetPassword(_: AState, fd: FormData): Promise<AState> {
  const admin = await requireAdmin("/admin");
  const userId = str(fd, "userId");
  const u = await db.user.findUnique({ where: { id: userId } });
  if (!u) return { error: "No login account." };
  const pw = tempPassword();
  await db.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(pw, 10), sessionVersion: { increment: 1 }, mustChangePassword: true, resetPasswordHash: null, resetPasswordExpires: null } });
  await audit(admin.id, "password_reset", "User", userId);
  const who = await usernameOf(userId);
  const username = who?.username ?? u.email;
  if (fd.get("sms") === "on" && who) {
    const limit = await hit(`login-sms:${userId}`, 3, 60 * 60);
    const sms = limit.ok ? await smsLoginDetails({ phone: who.phone, username, password: pw, welcome: false, memberId: who.memberId, sentById: admin.id }) : { sent: false as const, why: "3 SMS already sent to this member in the last hour" };
    await audit(admin.id, sms.sent ? "password_sms_sent" : "password_sms_failed", "User", userId, sms.sent ? sms.to : sms.why);
    if (sms.sent) return { ok: true, message: `New temporary password created and sent by SMS to ${sms.to}. Their old password no longer works.` };
    return { ok: true, message: `New temporary password created, but the SMS wasn't sent (${sms.why}). Share it securely:`, tempPassword: `${username} / ${pw}` };
  }
  return { ok: true, message: "Temporary password created. Share it securely:", tempPassword: `${username} / ${pw}` };
}

/**
 * Email a member their sign-in details with a new temporary password. Stored like "Forgot password":
 * the password they have now keeps working until the emailed one is used, so a lost email locks nobody out.
 */
export async function emailLoginDetails(_: AState, fd: FormData): Promise<AState> {
  const admin = await requireAdmin("/admin");
  const m = await db.member.findUnique({ where: { id: str(fd, "memberId") }, select: { id: true, fullName: true, membershipNo: true, email: true, user: { select: { id: true, email: true, active: true } } } });
  if (!m?.user) return { error: "This member has no login account." };
  if (!m.user.active) return { error: "This login is switched off because the member is suspended or resigned. Change their status first." };
  const to = realEmail(m.user.email) ? m.user.email.trim() : realEmail(m.email) ? m.email.trim() : null;
  if (!to) return { error: "There's no email address for this member. Add one under Member details and save, then try again." };
  const limit = await hit(`login-details:${m.user.id}`, 3, 60 * 60);
  if (!limit.ok) return { error: `Login details were already sent to this member 3 times in the last hour. Try again in ${limit.retryAfterMin} minutes.` };

  const pw = tempPassword();
  await db.user.update({ where: { id: m.user.id }, data: { resetPasswordHash: await bcrypt.hash(pw, 10), resetPasswordExpires: new Date(Date.now() + LOGIN_DETAILS_DAYS * 864e5) } });
  const site = await siteUrl();
  const r = await sendEmail({
    to, name: m.fullName, subject: "Your MHPU login details", tag: "login-details",
    paragraphs: [
      `Dear ${m.fullName},`,
      "Here are your login details for the MHPU member portal.",
      `**Sign in at:** ${site}/login\n**Username:** ${m.membershipNo}${to.toLowerCase() === m.user.email.trim().toLowerCase() ? " (or this email address)" : ""}\n**Temporary password:** ${pw}`,
      `After signing in you'll be asked to choose your own password. Please keep it private.`,
      `This temporary password works for ${LOGIN_DETAILS_DAYS} days. If you already have a password, it still works until you use this one. If this one has expired, choose "Forgot your password?" on the sign-in page.`,
      "Maldives Health Professionals Union\ninfo@mhpu.org",
    ],
  });
  await audit(admin.id, r.ok ? "login_details_emailed" : "login_details_email_failed", "User", m.user.id, r.ok ? `${m.membershipNo} → ${to}` : `${m.membershipNo} · ${r.error}`);
  if (!r.ok) return { error: `The email could not be sent (${r.error}). Their current password still works.` };
  revalidatePath(`/admin/members/${m.id}`);
  return { ok: true, message: `Login details emailed to ${to}.` };
}

// ─── Cases ──────────────────────────────────────────────────────────

export async function updateCase(fd: FormData) {
  const staff = await requireAccess("cases", "/admin");
  const id = str(fd, "id");
  const status = str(fd, "status");
  const c = await db.case.findUnique({ where: { id } });
  if (!c) return;
  await db.case.update({
    where: { id },
    data: { status, assigneeId: optStr(fd, "assigneeId"), urgency: str(fd, "urgency") || c.urgency, closedAt: ["RESOLVED", "CLOSED"].includes(status) ? c.closedAt ?? new Date() : null },
  });
  if (status !== c.status) await db.caseMessage.create({ data: { caseId: id, authorId: staff.id, internal: true, body: `Status changed: ${c.status} → ${status}` } });
  await audit(staff.id, "case_update", "Case", id, `${c.reference} ${status}`);
  revalidatePath(`/admin/cases/${id}`);
}

export async function staffReply(_: AState, fd: FormData): Promise<AState> {
  const staff = await requireAccess("cases", "/admin");
  const caseId = str(fd, "caseId");
  const body = str(fd, "body");
  if (body.length < 2) return { error: "Write a message first." };
  const internal = fd.get("internal") === "on";
  const c = await db.case.findUnique({ where: { id: caseId } });
  if (!c) return { error: "Case not found." };
  await db.caseMessage.create({ data: { caseId, authorId: staff.id, body, internal } });
  await db.case.update({
    where: { id: caseId },
    data: { assigneeId: c.assigneeId ?? staff.id, status: !internal && c.status === "OPEN" ? "IN_PROGRESS" : c.status, updatedAt: new Date() },
  });
  revalidatePath(`/admin/cases/${caseId}`);
  return { ok: true };
}

// ─── Ballots ────────────────────────────────────────────────────────

export async function createBallot(_: AState, fd: FormData): Promise<AState> {
  const admin = await requireAccess("elections", "/admin");
  const title = str(fd, "title");
  const question = str(fd, "question");
  const options = str(fd, "options").split("\n").map((s) => s.trim()).filter(Boolean);
  const opensAt = fromLocalInput(str(fd, "opensAt")) ?? new Date(NaN);
  const closesAt = fromLocalInput(str(fd, "closesAt")) ?? new Date(NaN);
  if (!title || !question) return { error: "Add a title and question." };
  if (options.length < 2) return { error: "Add at least two options (one per line)." };
  if (isNaN(+opensAt) || isNaN(+closesAt) || closesAt <= opensAt) return { error: "Closing time must be after opening time." };
  const b = await db.ballot.create({
    data: { title, question, description: optStr(fd, "description"), opensAt, closesAt, options: { create: options.map((label, order) => ({ label, order })) } },
  });
  await audit(admin.id, "ballot_create", "Ballot", b.id, title);
  revalidatePath("/admin/ballots");
  return { ok: true, message: "Ballot created. Members will see it in their portal when it opens." };
}

export async function deleteBallot(fd: FormData) {
  const admin = await requireAccess("elections", "/admin");
  const id = str(fd, "id");
  await db.ballotPendingVote.deleteMany({ where: { ballotId: id } });
  await db.ballot.delete({ where: { id } });
  await audit(admin.id, "ballot_delete", "Ballot", id);
  revalidatePath("/admin/ballots");
}

// ─── Affiliates ─────────────────────────────────────────────────────

export async function saveAffiliate(_: AState, fd: FormData): Promise<AState> {
  const admin = await requireAccess("unions", "/admin");
  const id = optStr(fd, "id");
  const name = str(fd, "name");
  const shortName = str(fd, "shortName");
  if (!name || !shortName) return { error: "Name and short name are required." };
  const covers = ["WORKPLACES", "ATOLLS", "DEFAULT"].includes(str(fd, "covers")) ? str(fd, "covers") : "WORKPLACES";
  const atolls = covers === "ATOLLS" ? fd.getAll("atolls").map(String).filter((a) => (ATOLLS as readonly string[]).includes(a)) : [];
  const active = fd.get("active") === "on";
  const data = {
    name, shortName, nameDv: optStr(fd, "nameDv"), description: optStr(fd, "description"), website: optStr(fd, "website"),
    workplace: covers === "DEFAULT" ? null : optStr(fd, "workplace"), matchNames: covers === "DEFAULT" ? null : optStr(fd, "matchNames"),
    covers, atolls, active, memberCount: Number(str(fd, "memberCount")) || 0,
  };
  if (covers === "ATOLLS" && !atolls.length) return { error: "Tick at least one atoll this union covers." };
  if (covers === "WORKPLACES" && !data.workplace) return { error: "Enter the workplaces this union covers." };
  // Two active unions can't claim the same thing, or applicants couldn't be placed reliably.
  if (active) {
    const others = await db.affiliate.findMany({ where: { active: true, ...(id ? { id: { not: id } } : {}) } });
    if (covers === "DEFAULT") { const d = others.find((o) => o.covers === "DEFAULT"); if (d) return { error: `${d.name} is already the default union. Change that union first: only one union can be the default.` }; }
    for (const o of others) {
      const atollClash = o.covers === "ATOLLS" ? atolls.filter((a) => o.atolls.includes(a)) : [];
      if (atollClash.length) return { error: `${atollClash.join(", ")} ${atollClash.length > 1 ? "are" : "is"} already covered by ${o.name}.` };
      const mine = new Set(aliasesOf(data).map(workplaceKey)), clash = aliasesOf(o).find((w) => mine.has(workplaceKey(w)));
      if (clash) return { error: `“${clash}” is already a workplace of ${o.name}.` };
    }
  }
  const a = id ? await db.affiliate.update({ where: { id }, data }) : await db.affiliate.create({ data });
  await audit(admin.id, id ? "affiliate_update" : "affiliate_create", "Affiliate", a.id, name);
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}

export async function deleteAffiliate(fd: FormData) {
  const admin = await requireAccess("unions", "/admin");
  const id = str(fd, "id");
  if (await db.election.count({ where: { affiliateId: id } })) return; // keep unions that have election history
  await db.member.updateMany({ where: { affiliateId: id }, data: { affiliateId: null } });
  await db.affiliate.delete({ where: { id } });
  await audit(admin.id, "affiliate_delete", "Affiliate", id);
  revalidatePath("/admin/affiliates");
}

// ─── Staff users ────────────────────────────────────────────────────

export async function createStaff(_: AState, fd: FormData): Promise<AState> {
  const admin = await requireAdmin("/admin");
  const email = str(fd, "email").toLowerCase();
  const name = str(fd, "name");
  const role = str(fd, "role");
  if (!name || !email.includes("@")) return { error: "Enter a name and valid email." };
  if (!ROLES.includes(role as (typeof ROLES)[number]) || role === "MEMBER") return { error: "Choose a staff role." };
  if (await db.user.findUnique({ where: { email } })) return { error: "A user with that email already exists." };
  const pw = tempPassword();
  const u = await db.user.create({ data: { email, name, role, title: optStr(fd, "title"), passwordHash: await bcrypt.hash(pw, 10), mustChangePassword: true } });
  await audit(admin.id, "user_create", "User", u.id, `${email} (${role})`);
  revalidatePath("/admin/users");
  return { ok: true, message: `Account created for ${name}. Share these login details securely:`, tempPassword: `${email} / ${pw}` };
}

/** Back to Staff & roles with a message, e.g. toUsers("error=…", "#roles"). */
const toUsers = (q: string, hash = ""): never => redirect(`/admin/users?${q}${hash}`);

export async function updateStaff(fd: FormData) {
  const admin = await requireAdmin("/admin");
  const id = str(fd, "id");
  const title = optStr(fd, "title");
  if (id === admin.id) { // you can change your own title, but not demote/deactivate yourself
    await db.user.update({ where: { id }, data: { title } });
    revalidatePath("/admin", "layout");
    return;
  }
  const role = str(fd, "role");
  if (!(STAFF_ROLES as readonly string[]).includes(role)) toUsers("error=" + encodeURIComponent("Choose a staff role."));
  const before = await db.user.findUnique({ where: { id }, select: { role: true, active: true, extraRoles: true, customRoleIds: true } });
  const active = fd.get("active") === "on";
  // More roles: other built-in roles, and roles made under Roles. The main role is not repeated.
  const extraRoles = [...new Set(fd.getAll("extraRoles").map(String))].filter((r) => (STAFF_ROLES as readonly string[]).includes(r) && r !== role && r !== "STAFF");
  const known = new Set((await db.staffRole.findMany({ select: { id: true } })).map((r) => r.id));
  const customRoleIds = [...new Set(fd.getAll("customRoles").map(String))].filter((r) => known.has(r));
  const changed = before && (before.role !== role || before.active !== active);
  await db.user.update({ where: { id }, data: { role, title, active, extraRoles, customRoleIds, ...(changed ? { sessionVersion: { increment: 1 } } : {}) } });
  const roleChanges = before && (before.extraRoles.join() !== extraRoles.join() || before.customRoleIds.join() !== customRoleIds.join());
  await audit(admin.id, "user_update", "User", id, [role, ...extraRoles, ...customRoleIds.map((c) => `custom:${c}`)].join(", ") + (roleChanges ? " (roles changed)" : ""));
  revalidatePath("/admin/users");
}

/** Create or edit a role made by an admin: a name and the access areas it gives. */
export async function saveStaffRole(fd: FormData) {
  const admin = await requireAdmin("/admin");
  const id = optStr(fd, "id");
  const name = str(fd, "name").replace(/\s+/g, " ").trim();
  const areas = [...new Set(fd.getAll("areas").map(String))].filter((a) => AREA_KEYS.has(a));
  if (name.length < 2 || name.length > 40) toUsers("error=" + encodeURIComponent("Give the role a name (2–40 characters)."), "#roles");
  if (Object.values(ROLE_LABELS).some((l) => l.toLowerCase() === name.toLowerCase())) toUsers("error=" + encodeURIComponent(`"${name}" is already a built-in role.`), "#roles");
  const clash = await db.staffRole.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) } });
  if (clash) toUsers("error=" + encodeURIComponent(`There's already a role called "${clash.name}".`), "#roles");
  const r = id ? await db.staffRole.update({ where: { id }, data: { name, areas } }) : await db.staffRole.create({ data: { name, areas } });
  await audit(admin.id, id ? "role_update" : "role_create", "StaffRole", r.id, `${name}: ${areas.join(", ") || "no access"}`);
  revalidatePath("/admin", "layout");
  redirect("/admin/users?saved=" + encodeURIComponent(name) + "#roles");
}

/** Change which areas each built-in role can use (the Administrator always keeps everything). */
export async function saveRoleAccess(fd: FormData) {
  const admin = await requireAdmin("/admin");
  const before = await getRoleAccess();
  const changes: Record<string, string[]> = {};
  const log: string[] = [];
  for (const r of EDITABLE_ROLES) {
    const areas = AREAS.map((a) => a.key).filter((k) => fd.getAll(`role_${r}`).map(String).includes(k));
    const orig = defaultAreasOf(r);
    if (areas.join() !== orig.join()) changes[r] = areas;
    const was = areasOfRole(r, before);
    const added = areas.filter((k) => !was.includes(k)), removed = was.filter((k) => !areas.includes(k));
    if (added.length || removed.length) log.push(`${ROLE_LABELS[r]}: ${[...added.map((k) => "+" + k), ...removed.map((k) => "−" + k)].join(" ")}`);
  }
  // _known: the areas that existed when this was saved (areas added later are given to roles as shipped)
  const value = JSON.stringify({ ...changes, _known: AREAS.map((a) => a.key) });
  if (Object.keys(changes).length) await db.setting.upsert({ where: { key: ROLE_ACCESS_KEY }, update: { value }, create: { key: ROLE_ACCESS_KEY, value } });
  else await db.setting.deleteMany({ where: { key: ROLE_ACCESS_KEY } });
  if (log.length) await audit(admin.id, "role_access", "Setting", ROLE_ACCESS_KEY, log.join("; "));
  revalidatePath("/", "layout");
  redirect("/admin/users?accessSaved=" + (log.length ? "1" : "0") + "#access");
}

/** Put every built-in role back to its original access. */
export async function resetRoleAccess() {
  const admin = await requireAdmin("/admin");
  await db.setting.deleteMany({ where: { key: ROLE_ACCESS_KEY } });
  await audit(admin.id, "role_access", "Setting", ROLE_ACCESS_KEY, "reset to original");
  revalidatePath("/", "layout");
  redirect("/admin/users?accessReset=1#access");
}

/** Delete a role made by an admin; staff who had it simply lose that access. */
export async function deleteStaffRole(fd: FormData) {
  const admin = await requireAdmin("/admin");
  const id = str(fd, "id");
  const r = await db.staffRole.findUnique({ where: { id } });
  if (!r) redirect("/admin/users#roles");
  const holders = await db.user.findMany({ where: { customRoleIds: { has: id } }, select: { id: true, customRoleIds: true } });
  await db.$transaction([
    ...holders.map((u) => db.user.update({ where: { id: u.id }, data: { customRoleIds: u.customRoleIds.filter((c) => c !== id) } })),
    db.staffRole.delete({ where: { id } }),
  ]);
  await audit(admin.id, "role_delete", "StaffRole", id, `${r.name} (held by ${holders.length})`);
  revalidatePath("/admin", "layout");
  redirect("/admin/users?roleDeleted=" + encodeURIComponent(r.name) + "#roles");
}

/** Link a staff login to the person's member record, so one login opens their portals and their membership.
 *  The member's separate member-only login (if any) is switched off, not deleted; unlinking switches it back on. */
export async function linkStaffMember(fd: FormData) {
  const admin = await requireAdmin("/admin");
  const id = str(fd, "id");
  const no = str(fd, "membershipNo").toUpperCase().replace(/\s+/g, "");
  const back = (q: string) => redirect(`/admin/users?${q}`);
  const staff = await db.user.findUnique({ where: { id }, include: { member: { select: { membershipNo: true } } } });
  if (!staff || staff.role === "MEMBER") back("error=" + encodeURIComponent("Staff account not found."));
  if (staff!.member) back("error=" + encodeURIComponent(`${staff!.name} is already linked to ${staff!.member!.membershipNo}. Unlink it first.`));
  const m = await db.member.findUnique({ where: { membershipNo: no }, include: { user: { select: { id: true, role: true, name: true } } } });
  if (!m) back("error=" + encodeURIComponent(`No member with number ${no || "(blank)"}.`));
  if (m!.user && m!.user.role !== "MEMBER") back("error=" + encodeURIComponent(`${m!.membershipNo} is already linked to the staff account of ${m!.user.name}.`));
  await db.$transaction(async (tx) => {
    if (m!.user) await tx.user.update({ where: { id: m!.user.id }, data: { active: false, sessionVersion: { increment: 1 } } });
    await tx.member.update({ where: { id: m!.id }, data: { userId: staff!.id } });
  });
  await audit(admin.id, "staff_member_link", "User", staff!.id, `${m!.membershipNo}${m!.user ? ` (member login ${m!.user.id} switched off)` : ""}`);
  revalidatePath("/admin", "layout");
  back("linked=" + encodeURIComponent(`${staff!.name} → ${m!.membershipNo} ${m!.fullName}`));
}

export async function unlinkStaffMember(fd: FormData) {
  const admin = await requireAdmin("/admin");
  const id = str(fd, "id");
  const staff = await db.user.findUnique({ where: { id }, include: { member: true } });
  if (!staff?.member || staff.role === "MEMBER") redirect("/admin/users");
  const m = staff!.member!;
  // The member-only login switched off when they were linked: an inactive, unlinked Member login with their
  // email, or the placeholder email the register import used for members without one.
  const emails = [m.email, `${m.membershipNo.toLowerCase()}@no-email.invalid`].filter((e): e is string => !!e);
  const old = await db.user.findFirst({ where: { OR: emails.map((e) => ({ email: { equals: e, mode: "insensitive" as const } })), role: "MEMBER", active: false, member: null } });
  await db.$transaction(async (tx) => {
    await tx.member.update({ where: { id: m.id }, data: { userId: old?.id ?? null } });
    if (old) await tx.user.update({ where: { id: old.id }, data: { active: true } });
  });
  await audit(admin.id, "staff_member_unlink", "User", staff!.id, `${m.membershipNo}${old ? " (member login switched back on)" : ""}`);
  revalidatePath("/admin", "layout");
  redirect("/admin/users?unlinked=" + encodeURIComponent(`${staff!.name} ← ${m.membershipNo}${old ? "" : ". They have no member-only login now"}`));
}

/** Permanently delete a staff account. Blocked when the person has authored
 *  articles or case messages (that history must stay attributed) — deactivate instead. */
export async function deleteStaff(fd: FormData) {
  const admin = await requireAdmin("/admin");
  const id = str(fd, "id");
  const back = (q: string) => redirect(`/admin/users?${q}`);
  if (id === admin.id) back("error=" + encodeURIComponent("You can't delete your own account."));
  const u = await db.user.findUnique({ where: { id }, include: { _count: { select: { posts: true, caseMessages: true } }, member: { select: { id: true } } } });
  if (!u) back("error=" + encodeURIComponent("Account not found."));
  if (u!.member) back("error=" + encodeURIComponent(`${u!.name} is a member — delete them from their member record instead.`));
  if (u!.role === "ADMIN" && (await db.user.count({ where: { role: "ADMIN", active: true } })) <= 1) back("error=" + encodeURIComponent("You can't delete the last administrator."));
  const { posts, caseMessages } = u!._count;
  if (posts || caseMessages) {
    const what = [posts && `${posts} article${posts > 1 ? "s" : ""}`, caseMessages && `${caseMessages} case message${caseMessages > 1 ? "s" : ""}`].filter(Boolean).join(" and ");
    back("error=" + encodeURIComponent(`${u!.name} has written ${what}, so the account can't be deleted without losing that history. Untick "Active" to deactivate it instead — they won't be able to sign in.`));
  }
  await db.$transaction([
    db.case.updateMany({ where: { assigneeId: id }, data: { assigneeId: null } }),
    db.post.updateMany({ where: { reviewerId: id }, data: { reviewerId: null } }),
    db.media.updateMany({ where: { uploadedById: id }, data: { uploadedById: null } }),
    db.auditLog.updateMany({ where: { userId: id }, data: { userId: null } }),
    db.user.delete({ where: { id } }),
  ]);
  await audit(admin.id, "user_delete", "User", id, `${u!.email} (${u!.role})`);
  back("deleted=" + encodeURIComponent(u!.name));
}

/** Permanently delete a member: their record, portal login, cases, dues history, RSVPs and votes. */
export async function deleteMember(fd: FormData) {
  const admin = await requireAdmin("/admin");
  const id = str(fd, "id");
  const m = await db.member.findUnique({ where: { id }, include: { user: { select: { id: true, role: true, _count: { select: { posts: true } } } } } });
  if (!m) redirect("/admin/members");
  if (m!.user && m!.user.id === admin.id) redirect(`/admin/members/${id}?error=` + encodeURIComponent("You can't delete your own member record while signed in with it."));
  if (m!.user && (m!.user.role !== "MEMBER" || m!.user._count.posts > 0)) {
    redirect(`/admin/members/${id}?error=` + encodeURIComponent("This member's login is also a staff account. Change it to Member (or remove its articles) in Staff & roles first."));
  }
  await db.$transaction(async (tx) => {
    await tx.application.updateMany({ where: { memberId: id }, data: { memberId: null } });
    await tx.member.delete({ where: { id } }); // cascades: cases (+messages), payments, RSVPs, votes
    if (m!.user) {
      await tx.caseMessage.deleteMany({ where: { authorId: m!.user.id } });
      await tx.auditLog.updateMany({ where: { userId: m!.user.id }, data: { userId: null } });
      await tx.user.delete({ where: { id: m!.user.id } });
    }
  });
  await removeUnusedIdCopy(m!.idDocFile);
  await audit(admin.id, "member_delete", "Member", id, `${m!.membershipNo} ${m!.fullName}`);
  redirect("/admin/members?deleted=" + encodeURIComponent(`${m!.fullName} (${m!.membershipNo})`));
}

// ─── Settings & inbox ───────────────────────────────────────────────

export type PhotoState = { ok?: boolean; error?: string };

/** Replace one of the site's built-in photos. The upload also goes into the Media library. */
export async function uploadSitePhoto(_: PhotoState, fd: FormData): Promise<PhotoState> {
  const admin = await requireAccess("sitePhotos", "/admin");
  const key = str(fd, "key") as SitePhotoKey;
  if (!(key in SITE_PHOTOS)) return { error: "Unknown photo slot." };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo first." };
  try {
    const saved = await saveImage(file);
    await db.media.create({ data: { ...saved, alt: optStr(fd, "alt") ?? SITE_PHOTOS[key].label, uploadedById: admin.id } });
    await db.setting.upsert({ where: { key: settingKey(key) }, update: { value: saved.url }, create: { key: settingKey(key), value: saved.url } });
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit(admin.id, "site_photo_update", "Setting", settingKey(key));
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function resetSitePhoto(fd: FormData) {
  const admin = await requireAccess("sitePhotos", "/admin");
  const key = str(fd, "key") as SitePhotoKey;
  if (!(key in SITE_PHOTOS)) return;
  await db.setting.deleteMany({ where: { key: settingKey(key) } });
  await audit(admin.id, "site_photo_reset", "Setting", settingKey(key));
  revalidatePath("/", "layout");
}

export async function saveSettings(_: AState, fd: FormData): Promise<AState> {
  const admin = await requireAdmin("/admin");
  const CHECKBOXES = ["alertEnabled", "dhivehiEnabled", "singleLanguageBoth", "showPressReleases", "paymentsEnabled", "smsEnabled", "remindersEnabled"];
  // Only save what this form sends (dues collection is managed on the Finance page).
  const keys = Object.keys(DEFAULT_SETTINGS).filter((k) => CHECKBOXES.includes(k) || fd.has(k));
  await db.$transaction(
    keys.map((key) => {
      const value = CHECKBOXES.includes(key) ? (fd.get(key) === "on" ? "true" : "false") : str(fd, key);
      return db.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
    }),
  );
  await audit(admin.id, "settings_update", "Setting");
  revalidatePath("/", "layout");
  return { ok: true, message: "Settings saved — changes are live." };
}

// ─── Dues collection ────────────────────────────────────────────────

const setSetting = (key: string, value: string) => db.setting.upsert({ where: { key }, update: { value }, create: { key, value } });

/** Start collecting dues from every member from a chosen date. Reminders go out on the 3rd of each month to members who haven't paid. */
export async function startDuesCollection(_: AState, fd: FormData): Promise<AState> {
  const admin = await requireAdmin("/admin");
  const date = str(fd, "startDate");
  const start = new Date(date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(+start)) return { error: "Choose the date dues collection starts." };
  const reminders = fd.get("reminders") === "on";
  await db.$transaction([
    setSetting("duesCollectionOn", "true"),
    setSetting("duesStartDate", date),
    setSetting("reminderDaysBefore", "3"),
    ...(reminders ? [setSetting("remindersEnabled", "true")] : []),
  ]);
  await audit(admin.id, "dues_collection_start", "Setting", "duesStartDate", `${date}${reminders ? " · reminders on" : ""}`);
  revalidatePath("/", "layout");
  const smsDay = firstReminderDay(start);
  return { ok: true, message: `Dues collection starts on ${start.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} for all members.${reminders ? ` Reminder SMS go out on the 3rd of every month to members who haven't paid, starting ${smsDay.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` : ""}` };
}

export async function stopDuesCollection() {
  const admin = await requireAdmin("/admin");
  await setSetting("duesCollectionOn", "false");
  await audit(admin.id, "dues_collection_stop", "Setting", "duesCollectionOn");
  revalidatePath("/", "layout");
}

export async function toggleMessage(fd: FormData) {
  await requireAccess("cases", "/admin");
  const id = str(fd, "id");
  const m = await db.contactMessage.findUnique({ where: { id } });
  if (m) await db.contactMessage.update({ where: { id }, data: { handled: !m.handled } });
  revalidatePath("/admin/messages");
}

export async function goToMember(fd: FormData) {
  await requireAccess("cases", "/admin");
  const q = str(fd, "q");
  redirect(`/admin/members?q=${encodeURIComponent(q)}`);
}
