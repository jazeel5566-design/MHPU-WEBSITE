import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { featureForPath, featureOn, offPageFor } from "@/lib/features";
import { PORTAL_ACCESS, STAFF_ROLES } from "@/lib/constants";

// Switched-off features, cached briefly per server instance (the middleware can't query the database).
let offCache: { at: number; disabled: Set<string> } | null = null;
async function disabledFeatures(req: NextRequest): Promise<Set<string>> {
  if (offCache && Date.now() - offCache.at < 5000) return offCache.disabled;
  try {
    const r = await fetch(new URL("/api/features", req.nextUrl.origin), { cache: "no-store", headers: { "x-internal": "features" } });
    const { disabled } = (await r.json()) as { disabled: string[] };
    offCache = { at: Date.now(), disabled: new Set(disabled) };
  } catch {
    if (!offCache) return new Set(); // fail open: never take the site down because this check failed
  }
  return offCache!.disabled;
}

const RULES: [string, string[]][] = [
  // Staff only. A login's access comes from several roles (some made by admins), so each portal
  // layout, page and action checks the exact access against the database.
  ["/admin", STAFF_ROLES],
  ["/editorial", STAFF_ROLES],
  ["/print", STAFF_ROLES], // printable pages (meeting minutes PDF)
  // Any login linked to a member record, staff included (the page checks the link).
  ["/members", PORTAL_ACCESS.members],
];

/**
 * Content-Security-Policy with a fresh nonce per request: only scripts Next.js renders
 * (which it tags with this nonce) may run. Blocks injected scripts and clickjacking.
 */
function csp(nonce: string) {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://images.unsplash.com https://*.supabase.co",
    "font-src 'self' data:",
    // Videos embedded in articles (see videoEmbed in lib/markdown-safe.ts).
    "frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://www.instagram.com https://www.facebook.com",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self' https://*.bankofmaldives.com.mv",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;

  // The live site also answers on Vercel's own addresses (mhpu-website.vercel.app and each
  // deployment's address). Send visitors to mhpu.org so there is one address for search engines,
  // links and sign-in cookies. /api/ is left alone so the daily job and payment callbacks still work.
  const host = (req.headers.get("host") ?? "").toLowerCase();
  if (process.env.VERCEL_ENV === "production" && host.endsWith(".vercel.app") && !path.startsWith("/api/")) {
    return NextResponse.redirect(new URL(path + req.nextUrl.search, "https://mhpu.org"), 308);
  }

  // Portal access gate (pages and actions re-check roles against the database).
  const rule = RULES.find(([prefix]) => path === prefix || path.startsWith(prefix + "/"));
  if (rule) {
    const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
    if (!session) {
      const url = new URL("/login", req.url);
      url.searchParams.set("next", path);
      return NextResponse.redirect(url);
    }
    if (!rule[1].includes(session.role)) return NextResponse.redirect(new URL("/login?denied=1", req.url));
  }

  // Pages & features the admin has switched off → show the "switched off" notice instead.
  let rewriteTo: URL | null = null;
  const feature = featureForPath(path);
  if (feature && !featureOn(await disabledFeatures(req), feature.key)) {
    if (path.startsWith("/api/")) return new NextResponse("This feature is switched off.", { status: 404 });
    rewriteTo = new URL(offPageFor(path), req.url);
    rewriteTo.searchParams.set("f", feature.key);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = csp(nonce);
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("x-path", path);
  requestHeaders.set("Content-Security-Policy", policy); // Next.js reads this to tag its scripts
  const res = rewriteTo ? NextResponse.rewrite(rewriteTo, { request: { headers: requestHeaders } }) : NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", policy);
  return res;
}

export const config = {
  // Everything except static files and images.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand/|fonts/|uploads/).*)"],
};
