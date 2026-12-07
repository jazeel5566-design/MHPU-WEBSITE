/** Members can join from 15 minutes before the start until the end (or 4 hours after the start). */
export function meetingWindow(e: { startsAt: Date; endsAt: Date | null }) {
  const opens = new Date(e.startsAt.getTime() - 15 * 60 * 1000);
  const closes = e.endsAt ?? new Date(e.startsAt.getTime() + 4 * 60 * 60 * 1000);
  return { opens, closes };
}

export function meetingState(e: { startsAt: Date; endsAt: Date | null }, now = new Date()): "SOON" | "LIVE" | "ENDED" {
  const { opens, closes } = meetingWindow(e);
  return now < opens ? "SOON" : now <= closes ? "LIVE" : "ENDED";
}

/** Accept Google Meet (and other https meeting) links only. */
export function cleanMeetingUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  try {
    const u = new URL(v.startsWith("http") ? v : `https://${v}`);
    if (u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** "Sun 6 Dec 2026, 21:40" (Maldives time, see src/instrumentation.ts). */
export const formatWhen = (d: Date) =>
  d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * For a meeting that is over: "Ended on Sun 6 Dec 2026, 21:40" when the end time is known
 * (set on the event, or recorded with "End meeting now"), otherwise when it was held.
 */
export function endedLabel(e: { startsAt: Date; endsAt: Date | null }, now = new Date()): string | null {
  if (meetingState(e, now) !== "ENDED" && !(e.endsAt && e.endsAt <= now)) return null;
  return e.endsAt ? `Ended on ${formatWhen(e.endsAt)}` : `Held on ${formatWhen(e.startsAt)}`;
}
