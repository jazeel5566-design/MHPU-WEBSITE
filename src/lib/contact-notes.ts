/*
 * Organisers' contact log: one dated entry per call or message to a member they look after.
 * The newest entry is the member's current state (an older follow-up date or "needs help" no longer counts).
 * Seen by the member's current organiser and staff who can view members; never by the member.
 * Plain data and helpers, so client components can use it too.
 */
import { toLocalInput } from "./dates";

export const CONTACT_RESULTS = [
  { key: "REACHED", label: "Reached", tone: "green" },
  { key: "NO_ANSWER", label: "No answer", tone: "gray" },
  { key: "WRONG_NUMBER", label: "Wrong number", tone: "red" },
  { key: "WILL_PAY", label: "Will pay", tone: "brand" },
  { key: "NEEDS_HELP", label: "Needs help from the union", tone: "amber" },
] as const;
export type ContactResult = (typeof CONTACT_RESULTS)[number]["key"];


/** An entry can have several results, stored as "REACHED,WILL_PAY". Returned in the order of the list above. */
export const resultsOf = (stored: string) => {
  const keys = stored.split(",");
  return CONTACT_RESULTS.filter((r) => keys.includes(r.key));
};
export const hasResult = (stored: string, key: ContactResult) => stored.split(",").includes(key);

/** "No answer" can't go with having spoken to them; everything else combines. */
const clashes = (a: string, b: string) => (a === "NO_ANSWER" && (b === "REACHED" || b === "WILL_PAY")) || (b === "NO_ANSWER" && (a === "REACHED" || a === "WILL_PAY"));
/** Tick or untick a result; ticking clears any that contradict it. */
export const toggleResult = (picked: string[], key: string) => (picked.includes(key) ? picked.filter((k) => k !== key) : [...picked.filter((k) => !clashes(k, key)), key]);
export const validResults = (keys: string[]) => keys.length > 0 && keys.every((k) => CONTACT_RESULTS.some((r) => r.key === k)) && !keys.some((a) => keys.some((b) => clashes(a, b)));

export const MAX_REMARKS = 1000;
/** How long organisers can correct or delete their own entry. */
export const EDIT_HOURS = 24;

export const canStillEdit = (createdAt: Date, now = new Date()) => now.getTime() - createdAt.getTime() < EDIT_HOURS * 36e5;

/** Today in the Maldives, "YYYY-MM-DD". */
export const todayMv = (now = new Date()) => toLocalInput(now)!.slice(0, 10);

/** A real calendar date written "YYYY-MM-DD". */
export function isDay(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !isNaN(+d) && d.toISOString().slice(0, 10) === s;
}

/** "2026-12-20" → "20 Dec 2026". */
export const formatDay = (s: string) => new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Follow-up is due when the newest entry's date is today or earlier. */
export const followUpDue = (latest: { followUpOn: string | null } | undefined, today = todayMv()) => !!latest?.followUpOn && latest.followUpOn <= today;
