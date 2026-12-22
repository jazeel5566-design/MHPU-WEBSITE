import "server-only";
import { db } from "./db";
import { getSettings } from "./settings";
import { PAYING_STATUSES, collecting, duesCollectionOf, owedFrom } from "./dues";
import { isReminderDay, monthName, monthStart } from "./reminder-days";
import { fillTemplate, sendBulk, sendSms } from "./sms";
import { normaliseMvMobile } from "./phone";
import { checkWithProvider, markIntentPaid, supportsSavedCards, chargeSavedCard } from "./payments";

const DAY = 864e5;

export type ReminderCandidate = { memberId: string; name: string; phone: string; body: string };

/**
 * Who gets this month's dues reminder: members who pay dues (not students, suspended or resigned)
 * whose dues aren't paid for now, with a mobile number, who haven't had this month's reminder yet.
 * Nothing until dues collection has started.
 */
export async function findReminderCandidates(siteUrl: string, now = new Date()): Promise<ReminderCandidate[]> {
  const s = await getSettings();
  const dues = duesCollectionOf(s);
  if (!collecting(dues, now)) return [];
  const members = await db.member.findMany({
    where: { status: { in: PAYING_STATUSES }, NOT: { profession: "Student" }, OR: [{ duesPaidUntil: null }, { duesPaidUntil: { lt: now } }] },
    select: { id: true, fullName: true, phone: true, membershipNo: true, duesPaidUntil: true, joinedAt: true },
    orderBy: { membershipNo: "asc" },
  });
  const done = new Set((await db.smsMessage.findMany({ where: { kind: "DUES_MONTHLY", status: { in: ["SENT", "TEST"] }, createdAt: { gte: monthStart(now) }, memberId: { not: null } }, select: { memberId: true }, distinct: ["memberId"] })).map((r) => r.memberId));
  const phones = new Set<string>();
  const vars = { month: monthName(now), payLink: `${siteUrl}/members/dues`, site: siteUrl.replace(/^https?:\/\//, ""), hotline: s.hotline };
  const out: ReminderCandidate[] = [];
  for (const m of members) {
    const phone = normaliseMvMobile(m.phone);
    if (!phone || done.has(m.id) || phones.has(phone)) continue;
    if (!m.duesPaidUntil && owedFrom(m.joinedAt, dues.start) > now) continue;
    phones.add(phone);
    out.push({ memberId: m.id, name: m.fullName, phone, body: fillTemplate(s.reminderMonthlyText, { ...vars, name: m.fullName.split(" ")[0], fullName: m.fullName, membershipNo: m.membershipNo }) });
  }
  return out;
}

/** Send this month's reminders. Automatic runs only send on the 3rd (and the next two days, to catch up);
 *  `now: true` (the SMS page button) sends today. The same text to everyone goes as one send;
 *  personalised texts are paced, and any not sent before `deadline` go with the next run. */
export async function sendDueReminders(siteUrl: string, sentById: string | null = null, deadline?: number, opts: { now?: boolean } = {}) {
  const s = await getSettings();
  if (s.remindersEnabled !== "true" || s.smsEnabled !== "true") return { skipped: "Reminders or SMS are switched off", sent: 0, failed: 0, deferred: 0 };
  if (!opts.now && !isReminderDay()) return { notToday: true, sent: 0, failed: 0, deferred: 0 };
  const list = await findReminderCandidates(siteUrl);
  if (!list.length) return { sent: 0, failed: 0, deferred: 0 };
  const r = await sendBulk(list.map((c) => ({ to: c.phone, body: c.body, memberId: c.memberId })), { kind: "DUES_MONTHLY", sentById, batchId: `reminders-${new Date().toISOString().slice(0, 7)}`, deadline });
  return { sent: r.sent + r.test, failed: r.failed, deferred: r.deferred };
}

/** Re-check online payments that were started but never confirmed (e.g. the member closed the tab). */
export async function reconcilePendingPayments() {
  const pending = await db.paymentIntent.findMany({ where: { status: "PENDING", provider: "BML", createdAt: { gte: new Date(Date.now() - 3 * DAY) } } });
  let paid = 0;
  for (const p of pending) {
    const st = await checkWithProvider(p);
    if (st === "PAID") { await markIntentPaid(p.id, "CARD"); paid++; }
    else if (st === "FAILED") await db.paymentIntent.update({ where: { id: p.id }, data: { status: "FAILED" } });
  }
  await db.paymentIntent.updateMany({ where: { status: "PENDING", createdAt: { lt: new Date(Date.now() - 3 * DAY) } }, data: { status: "EXPIRED" } });
  return { checked: pending.length, paid };
}

/**
 * Auto-pay: 3 days before dues fall due (or when already overdue), create a payment for
 * members who switched auto-pay on. Charge their saved card if the gateway supports it;
 * otherwise text them a one-tap payment link.
 */
export async function runAutopay(siteUrl: string) {
  const s = await getSettings();
  if (s.paymentsEnabled !== "true") return { skipped: "Online payments are switched off", charged: 0, linked: 0, failed: 0 };
  const provider = s.paymentProvider === "BML" ? "BML" : "TEST";
  const monthly = Number(s.monthlyDues) || 100;
  const now = new Date();
  const members = await db.member.findMany({
    where: { autopay: true, status: "ACTIVE", OR: [{ duesPaidUntil: null }, { duesPaidUntil: { lte: new Date(now.getTime() + 3 * DAY) } }] },
  });
  let charged = 0, linked = 0, failed = 0;
  for (const m of members) {
    const recent = await db.paymentIntent.count({ where: { memberId: m.id, auto: true, status: { in: ["PENDING", "PAID"] }, createdAt: { gte: new Date(now.getTime() - 7 * DAY) } } });
    if (recent) continue;
    const intent = await db.paymentIntent.create({ data: { memberId: m.id, months: m.autopayMonths, amount: m.autopayMonths * monthly, provider, auto: true } });
    if (m.autopayToken && supportsSavedCards(provider)) {
      const r = await chargeSavedCard(intent, m.autopayToken);
      if (r === "PAID") {
        await markIntentPaid(intent.id, provider === "TEST" ? "TEST" : "CARD");
        await sendSms({ to: m.phone, kind: "PAYMENT_RECEIPT", memberId: m.id, body: `MHPU: Your automatic dues payment of MVR ${intent.amount} (${intent.months} month${intent.months > 1 ? "s" : ""}) was successful. Your dues update once it is approved. Thank you!` });
        charged++;
        continue;
      }
      await db.paymentIntent.update({ where: { id: intent.id }, data: { status: "FAILED" } });
      failed++;
      await sendSms({ to: m.phone, kind: "DUES_UPCOMING", memberId: m.id, body: `MHPU: We couldn't charge your saved card for dues. Please pay at ${siteUrl}/members/dues or call ${s.hotline}.` });
      continue;
    }
    const r = await sendSms({ to: m.phone, kind: "DUES_UPCOMING", memberId: m.id, body: `MHPU: Your dues (MVR ${intent.amount} for ${intent.months} month${intent.months > 1 ? "s" : ""}) are due. Pay in one tap: ${siteUrl}/pay/${intent.id}` });
    if (r.ok) linked++; else failed++;
  }
  return { charged, linked, failed };
}
