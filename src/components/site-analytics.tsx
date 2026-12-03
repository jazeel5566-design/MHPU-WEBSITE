"use client";
import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

/** Private areas: never counted, so their addresses (member and case ids) aren't sent anywhere. */
const PRIVATE = /^\/(admin|editorial|members|login|pay|api)(\/|$)/;

/** Vercel Web Analytics (no cookies): visits to the public website only, without query strings (searches, references). */
function beforeSend(event: BeforeSendEvent): BeforeSendEvent | null {
  const url = new URL(event.url);
  if (PRIVATE.test(url.pathname)) return null;
  url.search = "";
  url.hash = "";
  return { ...event, url: url.toString() };
}

export function SiteAnalytics() {
  return <Analytics beforeSend={beforeSend} />;
}
