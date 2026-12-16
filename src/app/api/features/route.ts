import { NextResponse } from "next/server";
import { getDisabled } from "@/lib/features-server";

export const dynamic = "force-dynamic";

/** Which parts of the site are switched off. Read by the middleware (which can't query the database). */
export async function GET() {
  const disabled = [...(await getDisabled())];
  // Kept by Vercel's servers for 15 seconds (then refreshed in the background), so the middleware
  // doesn't start a function and a database query on most page visits. Browsers don't keep it.
  return NextResponse.json({ disabled }, { headers: { "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": "max-age=15, stale-while-revalidate=45" } });
}
