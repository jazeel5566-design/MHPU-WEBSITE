import { SITE_TIME_ZONE } from "@/lib/dates";

/** Runs once when the server starts: show every date and time in Maldives time. */
export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") process.env.TZ = SITE_TIME_ZONE;
}
