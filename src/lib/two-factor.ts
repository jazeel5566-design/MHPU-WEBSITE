import "server-only";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { db } from "./db";
import { getCurrentUser } from "./auth";
export { consumeBackupCode, decryptSecret, encryptSecret, matchTotp, newBackupCodes, newTotpSecret, otpauthUrl } from "./two-factor-codes";

/**
 * Two-factor sign-in for staff: 6-digit codes from an authenticator app (TOTP, RFC 6238),
 * plus one-time backup codes.
 *
 * Between the password and the code, the person holds a short-lived "pending" cookie
 * (not a session). "Remember this computer" sets a 30-day trust cookie. Both are signed
 * with keys separate from the session key, so neither can be used as a session.
 */

export const PENDING_COOKIE = "mhpu_2fa_pending";
export const TRUST_COOKIE = "mhpu_2fa_trust";
export const CODES_COOKIE = "mhpu_2fa_codes"; // backup codes, shown once right after setup
const PENDING_MAX_AGE = 10 * 60; // 10 minutes to type the code
export const TRUST_DAYS = 30;

type TwoFactorUser = { id: string; sessionVersion: number; totpEnabledAt: Date | null };

// ---------- Pending and trust cookies ----------

const jwtKey = (purpose: string) => {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (32+ chars)");
  return new TextEncoder().encode(`${s}|${purpose}`);
};
const secure = process.env.NODE_ENV === "production";

export async function startPending(user: TwoFactorUser, next: string) {
  const token = await new SignJWT({ uid: user.id, sv: user.sessionVersion, next })
    .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${PENDING_MAX_AGE}s`).sign(jwtKey("2fa-pending"));
  (await cookies()).set(PENDING_COOKIE, token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: PENDING_MAX_AGE });
}

export async function clearPending() {
  (await cookies()).delete(PENDING_COOKIE);
}

/** The staff user who has passed the password step and still needs a code (or null). */
export async function pendingUser() {
  const token = (await cookies()).get(PENDING_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, jwtKey("2fa-pending"));
    const user = await db.user.findUnique({ where: { id: String(payload.uid) } });
    if (!user || !user.active || user.sessionVersion !== payload.sv) return null;
    return { user, next: String(payload.next ?? "") };
  } catch {
    return null;
  }
}

export async function trustThisDevice(user: TwoFactorUser) {
  const token = await new SignJWT({ uid: user.id, sv: user.sessionVersion, te: user.totpEnabledAt?.getTime() ?? 0 })
    .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${TRUST_DAYS}d`).sign(jwtKey("2fa-trust"));
  (await cookies()).set(TRUST_COOKIE, token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: TRUST_DAYS * 86400 });
}

/** True if this browser was remembered for this user, and nothing changed since (password, two-factor reset). */
export async function isTrustedDevice(user: TwoFactorUser) {
  const token = (await cookies()).get(TRUST_COOKIE)?.value;
  if (!token || !user.totpEnabledAt) return false;
  try {
    const { payload } = await jwtVerify(token, jwtKey("2fa-trust"));
    return payload.uid === user.id && payload.sv === user.sessionVersion && payload.te === user.totpEnabledAt.getTime();
  } catch {
    return false;
  }
}

/** Who is setting up two-factor: a signed-in staff member, or one part-way through signing in. */
export async function setupSubject() {
  const user = await getCurrentUser();
  if (user) return { user, mode: "session" as const, next: "" };
  const p = await pendingUser();
  return p ? { user: p.user, mode: "pending" as const, next: p.next } : null;
}
