"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireMember, requireRole } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/utils";
import { formLimit } from "@/lib/security";
import { featureOffError } from "@/lib/features-server";
import { getSettings } from "@/lib/settings";
import { saveDuesSlip } from "@/lib/storage";
import { duesBase, duesCollection, statusAfterPayment } from "@/lib/dues";
import { sendSms } from "@/lib/sms";
import { DUES_APPROVERS, DUES_MONTHS } from "@/lib/constants";

export type SlipState = { ok?: boolean; error?: string };

/** Member: "I paid by bank transfer" — the slip is required; the payment waits for approval. */
export async function submitDuesSlip(_: SlipState, fd: FormData): Promise<SlipState> {
  { const off = await featureOffError("members.dues"); if (off) return { error: off }; }
  const { user, member } = await requireMember();
  const limited = await formLimit("dues-slip", 10);
  if (limited) return { error: limited };
  const months = Number(str(fd, "months"));
  if (!(DUES_MONTHS as readonly number[]).includes(months)) return { error: "Choose how many months you paid for." };
  const slip = fd.get("slip");
  if (!(slip instanceof File) || slip.size === 0) return { error: "Upload your transfer slip (a photo or PDF)." };
  const reference = str(fd, "reference").slice(0, 60) || null;
  const pending = await db.duesSubmission.count({ where: { memberId: member.id, status: "PENDING" } });
  if (pending >= 3) return { error: "You already have 3 payments waiting for approval. Please wait, or contact the office." };

  let slipFile: string;
  try { slipFile = await saveDuesSlip(slip); } catch (e) { return { error: (e as Error).message }; }
  const amount = months * (Number((await getSettings()).monthlyDues) || 100);
  const sub = await db.duesSubmission.create({ data: { memberId: member.id, months, amount, method: "BANK_TRANSFER", slipFile, reference } });
  await audit(user.id, "dues_slip_submitted", "DuesSubmission", sub.id, `MVR ${amount}, ${months} month(s)`);
  revalidatePath("/members/dues");
  revalidatePath("/admin", "layout");
  return { ok: true };
}

const plural = (n: number) => `${n} month${n > 1 ? "s" : ""}`;

/** Treasurer / General Secretary / Admin: approve → record the payment and extend the member's dues. */
export async function approveDues(fd: FormData) {
  const staff = await requireRole([...DUES_APPROVERS], "/admin/dues");
  const id = str(fd, "id");
  const start = (await duesCollection()).start;
  const done = await db.$transaction(async (tx) => {
    const sub = await tx.duesSubmission.findUnique({ where: { id }, include: { member: true } });
    if (!sub || sub.status !== "PENDING") return null;
    const until = duesBase(sub.member.duesPaidUntil, start);
    until.setMonth(until.getMonth() + sub.months);
    const payment = await tx.payment.create({
      data: { memberId: sub.memberId, amount: sub.amount, period: plural(sub.months), method: sub.method === "TEST" ? "CARD" : sub.method, reference: sub.reference, paidAt: sub.createdAt },
    });
    await tx.member.update({ where: { id: sub.memberId }, data: { duesPaidUntil: until, status: statusAfterPayment(sub.member.status) } });
    await tx.duesSubmission.update({ where: { id }, data: { status: "APPROVED", reviewedById: staff.id, reviewedAt: new Date(), paymentId: payment.id } });
    if (sub.intentId) await tx.paymentIntent.update({ where: { id: sub.intentId }, data: { paymentId: payment.id } });
    return { sub, until };
  });
  if (!done) return;
  const { sub, until } = done;
  await audit(staff.id, "dues_approved", "DuesSubmission", id, `${sub.member.membershipNo} MVR ${sub.amount}`);
  await sendSms({
    to: sub.member.phone, kind: "PAYMENT_RECEIPT", memberId: sub.memberId, sentById: staff.id,
    body: `MHPU: Your dues payment of MVR ${sub.amount} (${plural(sub.months)}) is approved. Paid until ${until.toLocaleDateString("en-GB")}. Thank you!`,
  }).catch(() => {});
  revalidatePath("/admin", "layout");
}

/** Reject with a reason the member can see (e.g. the slip is unreadable or the amount is wrong). */
export async function rejectDues(fd: FormData) {
  const staff = await requireRole([...DUES_APPROVERS], "/admin/dues");
  const id = str(fd, "id");
  const note = str(fd, "note").slice(0, 300);
  if (note.length < 3) return;
  const sub = await db.duesSubmission.findUnique({ where: { id }, include: { member: true } });
  if (!sub || sub.status !== "PENDING") return;
  await db.duesSubmission.update({ where: { id }, data: { status: "REJECTED", reviewNote: note, reviewedById: staff.id, reviewedAt: new Date() } });
  await audit(staff.id, "dues_rejected", "DuesSubmission", id, `${sub.member.membershipNo}: ${note}`);
  await sendSms({
    to: sub.member.phone, kind: "PAYMENT_RECEIPT", memberId: sub.memberId, sentById: staff.id,
    body: `MHPU: We couldn't approve your dues payment of MVR ${sub.amount}: ${note}. Please check Dues & payments in the member portal or call us.`,
  }).catch(() => {});
  revalidatePath("/admin", "layout");
}
