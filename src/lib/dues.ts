import type { Prisma } from "@prisma/client";
import { getSettings, type Settings } from "./settings";

/*
 * Dues collection, shared by payments, finance, reminders and the member lists.
 * An admin starts collection for everyone from a chosen date (Finance → Dues collection).
 * Until collection is started, and before its start date, nobody is overdue and no reminders go out.
 * A payment made before the start date counts from the start date.
 */

export type DuesCollection = { on: boolean; start: Date | null };

export function duesCollectionOf(s: Pick<Settings, "duesCollectionOn" | "duesStartDate">): DuesCollection {
  const d = new Date(s.duesStartDate);
  return { on: s.duesCollectionOn === "true", start: s.duesStartDate && !isNaN(+d) ? d : null };
}

export async function duesCollection() {
  return duesCollectionOf(await getSettings());
}

/** Dues are being collected today (collection started and its start date reached). */
export const collecting = (c: DuesCollection, now = new Date()) => c.on && (!c.start || now >= c.start);

/** Date a new payment extends from: whichever is latest of paid-until, today and the start date. */
export function duesBase(paidUntil: Date | null, start: Date | null, now = new Date()) {
  const base = [paidUntil, now, start].filter((d): d is Date => !!d && d >= now).sort((a, b) => +b - +a)[0] ?? now;
  return new Date(base);
}

/** Paying dues turns a not-yet-active or lapsed member active. Suspended / resigned stay as they are. */
export const statusAfterPayment = (status: string) => (status === "INACTIVE" || status === "LAPSED" ? "ACTIVE" : status);

/** Members whose dues are overdue right now (nobody, until collection has started). */
export function overdueWhere(c: DuesCollection, now = new Date()): Prisma.MemberWhereInput {
  if (!collecting(c, now)) return { id: { in: [] } };
  return { OR: [{ duesPaidUntil: null }, { duesPaidUntil: { lt: now } }] };
}

/** When dues became owed for a member who has never paid: joining date, but never before the start date. */
export const owedFrom = (joinedAt: Date, start: Date | null) => (start && start > joinedAt ? start : joinedAt);

/** What a new applicant pays with the join form: the registration fee, plus the first month once dues collection has started. */
export function joiningFee(s: Pick<Settings, "registrationFee" | "monthlyDues" | "duesCollectionOn" | "duesStartDate">, now = new Date()) {
  const registration = Number(s.registrationFee) || 0;
  const months = collecting(duesCollectionOf(s), now) ? 1 : 0;
  const dues = months * (Number(s.monthlyDues) || 100);
  return { registration, months, dues, total: registration + dues };
}

/** Statuses that pay dues (suspended and resigned members owe nothing new). */
export const PAYING_STATUSES = ["ACTIVE", "INACTIVE", "LAPSED"];

/**
 * Dues a member owes today: whole months overdue × monthly dues (the same estimate as the finance
 * report's arrears). Nothing until collection has started; students and non-paying statuses owe nothing.
 */
export function duesOwed(
  m: { duesPaidUntil: Date | null; joinedAt: Date; status: string; profession: string },
  c: DuesCollection, monthly: number, now = new Date(),
): { months: number; amount: number; exempt: boolean } {
  const exempt = m.profession === "Student";
  if (exempt || !collecting(c, now) || !PAYING_STATUSES.includes(m.status)) return { months: 0, amount: 0, exempt };
  const from = m.duesPaidUntil ?? owedFrom(m.joinedAt, c.start);
  if (from >= now) return { months: 0, amount: 0, exempt };
  const months = Math.max(1, Math.ceil((now.getTime() - from.getTime()) / (30.44 * 864e5)));
  return { months, amount: months * monthly, exempt };
}

/** The thank-you SMS when a dues payment is approved or recorded. */
export function thankYouSms(amount: number, months: number, paidUntil: Date) {
  return `MHPU: Thank you for paying your union dues! We received MVR ${amount} for ${months} month${months > 1 ? "s" : ""}. Your dues are paid until ${paidUntil.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.`;
}
