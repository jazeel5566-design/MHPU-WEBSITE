"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { createSession, homeFor, requireAdmin } from "@/lib/auth";
import { withAccess } from "@/lib/staff-access";
import { audit } from "@/lib/audit";
import { str } from "@/lib/utils";
import { clientIp, clearLimit, hit, isLimited, safePath } from "@/lib/security";
import { CODES_COOKIE, clearPending, consumeBackupCode, decryptSecret, encryptSecret, matchTotp, newBackupCodes, pendingUser, setupSubject, trustThisDevice } from "@/lib/two-factor";

export type SetupState = { error?: string };

/** Confirm the authenticator app with its first code; turns two-factor on and returns the backup codes (shown once). */
export async function confirmTwoFactorSetup(_: SetupState, fd: FormData): Promise<SetupState> {
  const s = await setupSubject();
  if (!s) return { error: "Your sign-in has expired. Please sign in again." };
  const { user } = s;
  if (user.totpEnabledAt) return { error: "Two-factor sign-in is already on for this account." };
  const limitKey = `2fa-setup:${user.id}`;
  if ((await isLimited(limitKey, 10)).limited) return { error: "Too many wrong codes. Please wait 15 minutes and try again." };
  const secret = user.totpSecret ? decryptSecret(user.totpSecret) : null;
  if (!secret) return { error: "Something went wrong with the setup key. Reload this page to get a new one." };
  const step = matchTotp(secret, str(fd, "code"));
  if (step === null) {
    await hit(limitKey, 10, 15 * 60);
    return { error: "That code didn't match. Check the app shows MHPU and type the current 6-digit code." };
  }
  await clearLimit(limitKey);
  const { codes, hashes } = newBackupCodes();
  // Signs out every other device; this one gets a fresh session below.
  const updated = await db.user.update({
    where: { id: user.id },
    data: { totpEnabledAt: new Date(), totpLastStep: step, backupCodes: hashes, sessionVersion: { increment: 1 }, ...(s.mode === "pending" ? { lastLoginAt: new Date() } : {}) },
  });
  await createSession(updated);
  await clearPending();
  await audit(user.id, "2fa_enabled", "User", user.id);
  if (s.mode === "pending") await audit(user.id, "login", "User", user.id, "two-factor set up at sign-in");
  // Show the backup codes once, on their own page (this page reloads as the session changes).
  (await cookies()).set(CODES_COOKIE, encryptSecret(JSON.stringify({ codes, next: safePath(s.next, homeFor(await withAccess(updated))) })), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/login/two-factor/backup-codes", maxAge: 5 * 60,
  });
  redirect("/login/two-factor/backup-codes");
}

export type VerifyState = { error?: string };

/** Second step of staff sign-in: a code from the app, or a backup code. */
export async function verifyTwoFactor(_: VerifyState, fd: FormData): Promise<VerifyState> {
  const p = await pendingUser();
  if (!p) redirect("/login?expired=1");
  const { user, next } = p;
  const limitKey = `2fa:${user.id}`;
  const lim = await isLimited(limitKey, 5);
  if (lim.limited) return { error: `Too many wrong codes. Please wait ${lim.retryAfterMin} minutes and try again, or use a backup code later.` };
  const secret = user.totpSecret ? decryptSecret(user.totpSecret) : null;
  if (!secret || !user.totpEnabledAt) return { error: "Two-factor sign-in can't be checked for this account. Please contact the administrator." };

  const code = str(fd, "code");
  let data: { totpLastStep?: number; backupCodes?: string[] } | null = null;
  let how = "app code";
  const step = matchTotp(secret, code);
  if (step !== null && step > (user.totpLastStep ?? -1)) data = { totpLastStep: step };
  else if (step === null) {
    const left = consumeBackupCode(user.backupCodes, code);
    if (left) { data = { backupCodes: left }; how = `backup code (${left.length} left)`; }
  }
  if (!data) {
    await hit(limitKey, 5, 15 * 60);
    await audit(user.id, "2fa_failed", "User", user.id, await clientIp());
    return { error: step !== null ? "That code was already used. Wait for the next code in the app." : "That code didn't match. Type the current 6-digit code from your app, or a backup code." };
  }
  await clearLimit(limitKey);
  const updated = await db.user.update({ where: { id: user.id }, data: { ...data, lastLoginAt: new Date() } });
  await createSession(updated);
  await clearPending();
  if (fd.get("remember") === "on") await trustThisDevice(updated);
  await audit(user.id, "login", "User", user.id, `two-factor: ${how}`);
  redirect(safePath(next, homeFor(await withAccess(updated))));
}

/** Admin: turn off a staff member's two-factor (lost phone and backup codes). They set it up again at next sign-in. */
export async function resetStaffTwoFactor(fd: FormData) {
  const admin = await requireAdmin("/admin");
  const id = str(fd, "id");
  if (id === admin.id) redirect("/admin/users?error=" + encodeURIComponent("You can't reset your own two-factor. Use a backup code, or ask another administrator."));
  const u = await db.user.update({
    where: { id },
    data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null, backupCodes: [], sessionVersion: { increment: 1 } },
  });
  await audit(admin.id, "2fa_reset", "User", id, u.name);
  revalidatePath("/admin/users");
  redirect("/admin/users?reset2fa=" + encodeURIComponent(u.name));
}
