/*
 * Organisers' work, month by month, from the contact log. Each member counts once per organiser per month:
 * reached if any note says they were spoken to, otherwise tried. Plain functions, no database.
 */
import { fromLocalInput } from "./dates";
import { hasResult, spokeTo, todayMv } from "./contact-notes";

export const thisMonth = (now = new Date()) => todayMv(now).slice(0, 7);

/** "2026-12" + n months. */
export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
export const monthStart = (month: string) => fromLocalInput(`${month}-01T00:00`)!;
export const monthLabel = (month: string, style: "long" | "short" = "long") => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: style, year: "numeric", timeZone: "UTC" });
/** A month from the address bar: valid, not in the future, not before the contact log existed. */
export const cleanMonth = (s: string | undefined, now = new Date()) => s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s) && s >= FIRST_MONTH && s <= thisMonth(now) ? s : thisMonth(now);
export const FIRST_MONTH = "2026-12";

type Note = { memberId: string; result: string; createdAt: Date };
export function summarise(notes: Note[]) {
  const by = new Map<string, Note[]>();
  for (const n of notes) by.set(n.memberId, [...(by.get(n.memberId) ?? []), n]);
  const members = [...by.values()];
  const reached = members.filter((ns) => ns.some((n) => spokeTo(n.result))).length;
  const count = (k: Parameters<typeof hasResult>[1]) => members.filter((ns) => ns.some((n) => hasResult(n.result, k))).length;
  return { notes: notes.length, contacted: members.length, reached, tried: members.length - reached, willPay: count("WILL_PAY"), needsHelp: count("NEEDS_HELP"), wrongNumber: count("WRONG_NUMBER") };
}
