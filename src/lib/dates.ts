/**
 * MHPU works in Maldives time (UTC+5, no daylight saving). The server runs in UTC,
 * so times typed into the site are read as Maldives time here, and
 * src/instrumentation.ts sets the server's time zone so dates are shown in Maldives time.
 */
export const SITE_TIME_ZONE = "Indian/Maldives";
const OFFSET = "+05:00";
const OFFSET_MS = 5 * 60 * 60 * 1000;

/** Format a Date for <input type="datetime-local">, in Maldives time. */
export function toLocalInput(d: Date | null | undefined) {
  if (!d) return null;
  return new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 16);
}

/** Read a value from <input type="datetime-local"> ("2026-12-06T20:55") as Maldives time. */
export function fromLocalInput(v: string | null | undefined): Date | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s) ? s + OFFSET : s);
  return isNaN(+d) ? null : d;
}
