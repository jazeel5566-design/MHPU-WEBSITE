/** Monthly dues reminders: on the 3rd of each month (Maldives time), with the next two days to catch up on any that didn't go. */
export const REMINDER_DAY = 3;
const CATCH_UP_DAYS = 2;
const MV = 5 * 36e5; // Maldives is UTC+5

const mv = (d: Date) => new Date(d.getTime() + MV);
/** Is today (Maldives) a day monthly reminders go out? */
export const isReminderDay = (now = new Date()) => { const d = mv(now).getUTCDate(); return d >= REMINDER_DAY && d <= REMINDER_DAY + CATCH_UP_DAYS; };
/** Midnight (Maldives) at the start of this month. */
export const monthStart = (now = new Date()) => { const d = mv(now); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - MV); };
/** "January 2027" */
export const monthName = (now = new Date()) => mv(now).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
/** The first reminder day on or after dues collection starts. */
export function firstReminderDay(start: Date) {
  const d = mv(start);
  const y = d.getUTCFullYear();
  let m = d.getUTCMonth();
  if (d.getUTCDate() > REMINDER_DAY) m++;
  return new Date(Date.UTC(y, m, REMINDER_DAY));
}
