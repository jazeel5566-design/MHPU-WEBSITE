"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/utils";
import { fillTemplate, sendBulk, sendsNeeded } from "@/lib/sms";
import { normaliseMvMobile } from "@/lib/phone";
import { getSettings } from "@/lib/settings";
import { duesCollectionOf, overdueWhere } from "@/lib/dues";
import { findReminderCandidates, sendDueReminders } from "@/lib/reminders";
import { siteUrl } from "@/lib/security";

export type SmsState = { ok?: boolean; error?: string; message?: string; count?: number; invalid?: number; sample?: string };
const MAX_RECIPIENTS = 1000;
const MAX_MSGOWL_SENDS = 180; // about 4 minutes at 45 sends a minute


type Recipient = { to: string; memberId: string | null; vars: Record<string, string> };

/** Resolve an audience selector to recipients. */
async function resolveAudience(audience: string, custom: string): Promise<Recipient[]> {
  const s = await getSettings();
  const now = new Date();
  const fmt = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");
  const fromMembers = (ms: { id: string; fullName: string; phone: string; membershipNo: string; duesPaidUntil: Date | null }[]) =>
    ms.map((m) => ({ to: m.phone, memberId: m.id, vars: { name: m.fullName.split(" ")[0], fullName: m.fullName, membershipNo: m.membershipNo, dueDate: fmt(m.duesPaidUntil), hotline: s.hotline } }));
  const sel = { id: true, fullName: true, phone: true, membershipNo: true, duesPaidUntil: true };
  if (audience === "ALL") return fromMembers(await db.member.findMany({ where: { status: "ACTIVE" }, select: sel }));
  if (audience === "OVERDUE") return fromMembers(await db.member.findMany({ where: { status: "ACTIVE", ...overdueWhere(duesCollectionOf(s), now) }, select: sel }));
  if (audience.startsWith("UNION:")) return fromMembers(await db.member.findMany({ where: { status: "ACTIVE", affiliateId: audience.slice(6) }, select: sel }));
  if (audience.startsWith("EVENT:")) {
    const rsvps = await db.eventRsvp.findMany({ where: { eventId: audience.slice(6) }, include: { member: { select: sel } } });
    return fromMembers(rsvps.map((r) => r.member));
  }
  if (audience === "CUSTOM") return custom.split(/[\s,;]+/).filter(Boolean).map((to) => ({ to, memberId: null, vars: { name: "", fullName: "", membershipNo: "", dueDate: "", hotline: s.hotline } }));
  return [];
}

export async function previewSms(_: SmsState, fd: FormData): Promise<SmsState> {
  await requireAccess("sms", "/admin");
  const list = await resolveAudience(str(fd, "audience"), str(fd, "custom"));
  const valid = list.filter((r) => normaliseMvMobile(r.to));
  const body = str(fd, "body");
  return { count: valid.length, invalid: list.length - valid.length, sample: valid[0] ? fillTemplate(body, { ...valid[0].vars, payLink: `${await siteUrl()}/members/dues` }) : undefined };
}

export async function sendSmsBatch(_: SmsState, fd: FormData): Promise<SmsState> {
  const started = Date.now();
  const admin = await requireAccess("sms", "/admin");
  const s = await getSettings();
  if (s.smsEnabled !== "true") return { error: "SMS is switched off. Turn it on in Site settings → SMS." };
  const body = str(fd, "body");
  if (body.length < 3) return { error: "Write a message first." };
  const list = (await resolveAudience(str(fd, "audience"), str(fd, "custom"))).filter((r) => normaliseMvMobile(r.to));
  if (!list.length) return { error: "No valid Maldivian mobile numbers in this audience." };
  if (list.length > MAX_RECIPIENTS) return { error: `That's ${list.length} recipients — the limit per send is ${MAX_RECIPIENTS}. Choose a smaller group.` };
  const link = `${await siteUrl()}/members/dues`;
  const batchId = `manual-${Date.now()}`;
  const items = list.map((x) => ({ to: x.to, memberId: x.memberId, body: fillTemplate(body, { ...x.vars, payLink: link }) }));
  // Message Owl takes 50 sends a minute; personalised texts ({name}…) need one send each.
  if (s.smsProvider === "MSGOWL" && sendsNeeded(items.map((x) => x.body)) > MAX_MSGOWL_SENDS)
    return { error: `Personalised messages go out one by one, and Message Owl allows 50 a minute, so this would take too long. Remove {name}, {fullName}, {membershipNo} and {dueDate} to send one message to everyone, or choose up to ${MAX_MSGOWL_SENDS} recipients.` };
  const r = await sendBulk(items, { kind: "MANUAL", sentById: admin.id, batchId, deadline: started + 270_000 });
  await audit(admin.id, "sms_send", "SmsMessage", batchId, `${list.length} recipients: ${r.sent} sent, ${r.test} test, ${r.failed} failed, ${r.deferred} not sent (time)`);
  revalidatePath("/admin/sms");
  if (s.smsProvider === "TEST") return { ok: true, message: `Test mode: ${r.test} messages logged (nothing was actually sent).` };
  return { ok: true, message: `${r.sent} sent${r.failed ? `, ${r.failed} failed — see the log below` : ""}${r.deferred ? `. ${r.deferred} were not sent in time: check the log below before sending to them again` : ""}.` };
}

/** Site settings → SMS: try the Message Owl key and sender name (nothing is sent). */
export async function checkSmsConnection(_: SmsState): Promise<SmsState> {
  const admin = await requireAccess("sms", "/admin");
  const { checkMsgOwl } = await import("@/lib/sms");
  const r = await checkMsgOwl();
  await audit(admin.id, "sms_check", "Setting", "msgowl", r.ok ? "ok" : r.lines.join(" "));
  return r.ok ? { ok: true, message: r.lines.join("\n") } : { error: r.lines.join("\n") };
}

export async function previewReminders(_: SmsState): Promise<SmsState> {
  await requireAccess("sms", "/admin");
  const list = await findReminderCandidates(await siteUrl());
  return { count: list.length, message: list.length ? `${list.length} member${list.length === 1 ? "" : "s"} haven't paid this month's dues and haven't had this month's reminder yet.` : "Nobody to remind: everyone has paid, has no mobile number, or already had this month's reminder (or dues collection hasn't started yet).", sample: list[0]?.body };
}

export async function sendRemindersNow(_: SmsState): Promise<SmsState> {
  const started = Date.now();
  const admin = await requireAccess("sms", "/admin");
  const r = await sendDueReminders(await siteUrl(), admin.id, started + 270_000, { now: true });
  await audit(admin.id, "reminders_run", "SmsMessage", undefined, JSON.stringify(r));
  revalidatePath("/admin/sms");
  if ("skipped" in r && r.skipped) return { error: `${r.skipped}. Switch them on in Site settings first.` };
  if (!r.sent && !r.failed && !r.deferred) return { ok: true, message: "Nobody to remind right now." };
  return { ok: true, message: `Reminders sent: ${r.sent}${r.failed ? `, failed: ${r.failed}` : ""}.${r.deferred ? ` ${r.deferred} more didn't fit in this run (Message Owl allows 50 a minute): press Send again in a minute, or they go out with tomorrow morning's run.` : ""}` };
}
