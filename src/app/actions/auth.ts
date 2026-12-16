"use server";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, destroySession, homeFor, getCurrentUser } from "@/lib/auth";
import { withAccess } from "@/lib/staff-access";
import { audit } from "@/lib/audit";
import { str } from "@/lib/utils";
import { MIN_PASSWORD_LENGTH, MIN_STAFF_PASSWORD_LENGTH } from "@/lib/constants";
import { clientIp, hit, isLimited, clearLimit, safePath } from "@/lib/security";
import { isTrustedDevice, startPending } from "@/lib/two-factor";
import { isStaffRole, twoFactorEnforced } from "@/lib/two-factor-policy";

// bcrypt hash of a random string, compared against when the account doesn't exist.
const DUMMY_HASH = "$2b$10$CwTycUXWue0Thq9StjUM0uJ8.6U7HYQvTPEwWkFZ6m5H0n5Nq7cYe";

export type LoginState = { error?: string };

export async function login(_: LoginState, fd: FormData): Promise<LoginState> {
  const identifier = str(fd, "email").toLowerCase();
  const password = str(fd, "password");
  const next = str(fd, "next");
  if (!identifier || !password) return { error: "Enter your email (or membership number) and password." };

  // Brute-force protection: 5 failures per account (15 min lock) and 30 per connection.
  const ip = await clientIp();
  const acctKey = `login:acct:${identifier}`, ipKey = `login:ip:${ip}`;
  const [acct, net] = await Promise.all([isLimited(acctKey, 5), isLimited(ipKey, 30)]);
  if (acct.limited || net.limited) {
    return { error: `Too many failed sign-in attempts. Please wait ${Math.max(acct.retryAfterMin, net.retryAfterMin)} minutes and try again, or contact the office.` };
  }

  // Members can sign in with their membership number as well as email.
  let user = await db.user.findUnique({ where: { email: identifier } });
  if (!user) {
    const m = await db.member.findUnique({ where: { membershipNo: identifier.toUpperCase() }, include: { user: true } });
    user = m?.user ?? null;
  }
  // Always run bcrypt so response time doesn't reveal whether the account exists.
  const mainOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  // Or the new password emailed by "Forgot password" (until it expires).
  const viaReset = !mainOk && !!user?.resetPasswordHash && !!user.resetPasswordExpires && user.resetPasswordExpires > new Date()
    && (await bcrypt.compare(password, user.resetPasswordHash));
  const ok = (mainOk || viaReset) && !!user && user.active;
  if (!ok || !user) {
    await Promise.all([hit(acctKey, 5, 15 * 60), hit(ipKey, 30, 15 * 60)]);
    if (user) await audit(user.id, "login_failed", "User", user.id, ip);
    return { error: "Those details don't match our records." };
  }

  await clearLimit(acctKey);
  if (viaReset) {
    // The emailed password becomes the password; they choose their own next (new-password page).
    user = await db.user.update({ where: { id: user.id }, data: { passwordHash: user.resetPasswordHash!, resetPasswordHash: null, resetPasswordExpires: null, mustChangePassword: true, sessionVersion: { increment: 1 } } });
    await audit(user.id, "password_reset_used", "User", user.id, ip);
  } else if (user.resetPasswordHash) {
    // They remembered their password: the emailed one stops working.
    user = await db.user.update({ where: { id: user.id }, data: { resetPasswordHash: null, resetPasswordExpires: null } });
  }

  // Staff: second step (code from the authenticator app), unless this computer was remembered.
  if (isStaffRole(user.role)) {
    if (user.totpEnabledAt && !(await isTrustedDevice(user))) {
      await startPending(user, next);
      redirect("/login/two-factor");
    }
    if (!user.totpEnabledAt && twoFactorEnforced()) {
      await startPending(user, next);
      redirect("/login/two-factor/setup");
    }
  }

  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await createSession(user);
  await audit(user.id, "login", "User", user.id);
  redirect(safePath(next, homeFor(await withAccess(user))));
}

export async function logout() {
  await destroySession();
  redirect("/login?out=1");
}

export async function setLanguage(fd: FormData) {
  const { isDhivehiEnabled } = await import("@/lib/i18n");
  const lang = str(fd, "lang") === "dv" && (await isDhivehiEnabled()) ? "dv" : "en";
  (await cookies()).set("lang", lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  let back = str(fd, "back");
  if (!back) {
    try { const r = new URL((await headers()).get("referer") ?? "/", "http://x"); back = r.pathname + r.search; } catch { back = "/"; }
  }
  redirect(safePath(back, "/"));
}

export type PwState = { ok?: boolean; error?: string };

/** Any signed-in user (staff or member) can change their own password. */
export async function changeOwnPassword(_: PwState, fd: FormData): Promise<PwState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };
  const current = str(fd, "current");
  const next = str(fd, "next");
  const min = user.role === "MEMBER" ? MIN_PASSWORD_LENGTH : MIN_STAFF_PASSWORD_LENGTH;
  if (next.length < min) return { error: `Use at least ${min} characters for your new password.` };
  if (next !== str(fd, "confirm")) return { error: "New passwords don't match." };
  if (!(await bcrypt.compare(current, user.passwordHash))) return { error: "Current password is incorrect." };
  // New password → sign out every other device, keep this one signed in.
  const updated = await db.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 12), sessionVersion: { increment: 1 }, mustChangePassword: false, resetPasswordHash: null, resetPasswordExpires: null } });
  await createSession(updated);
  await audit(user.id, "change_password", "User", user.id);
  return { ok: true };
}

/** First sign-in (or after an admin reset): replace the temporary password before using the portal. */
export async function setNewPassword(_: PwState, fd: FormData): Promise<PwState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?expired=1");
  const home = homeFor(user);
  const next = safePath(str(fd, "next"), home);
  if (!user.mustChangePassword) redirect(next);
  const pw = str(fd, "next_password");
  const min = user.role === "MEMBER" ? MIN_PASSWORD_LENGTH : MIN_STAFF_PASSWORD_LENGTH;
  if (pw.length < min) return { error: `Use at least ${min} characters for your new password.` };
  if (pw !== str(fd, "confirm")) return { error: "The two passwords don't match." };
  if (await bcrypt.compare(pw, user.passwordHash)) return { error: "Choose a password different from the temporary one." };
  // Sign out every other device, keep this one signed in.
  const updated = await db.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(pw, 12), mustChangePassword: false, sessionVersion: { increment: 1 }, resetPasswordHash: null, resetPasswordExpires: null } });
  await createSession(updated);
  await audit(user.id, "change_password", "User", user.id, "replaced temporary password");
  redirect(next);
}

// ─── Forgot password ────────────────────────────────────────────────

export type ForgotState = { done?: boolean; error?: string };

/**
 * Email a new temporary password to the address on the account. The same answer is shown whether
 * or not the account exists. The old password keeps working until the new one is used.
 */
export async function requestPasswordReset(_: ForgotState, fd: FormData): Promise<ForgotState> {
  const identifier = str(fd, "email").toLowerCase().slice(0, 200);
  if (!identifier) return { error: "Enter your email address or membership number." };
  if (str(fd, "company_website")) return { done: true }; // bot trap
  const ip = await clientIp();
  const net = await hit(`forgot:ip:${ip}`, 5, 60 * 60);
  if (!net.ok) return { error: `Too many requests from your connection. Please try again in ${net.retryAfterMin} minutes.` };

  let user = await db.user.findUnique({ where: { email: identifier }, include: { member: { select: { email: true, fullName: true } } } });
  if (!user) {
    const m = await db.member.findUnique({ where: { membershipNo: identifier.toUpperCase() }, select: { user: { include: { member: { select: { email: true, fullName: true } } } } } });
    user = m?.user ?? null;
  }
  if (!user || !user.active) return { done: true };
  // Three emails an hour per account at most, so nobody can flood a member's inbox.
  const acct = await hit(`forgot:acct:${user.id}`, 3, 60 * 60);
  if (!acct.ok) return { done: true };

  const { realEmail } = await import("@/lib/event-invites");
  const to = realEmail(user.email) ? user.email : realEmail(user.member?.email) ? user.member!.email! : null;
  if (!to) { await audit(user.id, "password_reset_no_email", "User", user.id, ip); return { done: true }; }

  const { tempPassword, RESET_HOURS } = await import("@/lib/passwords");
  const { sendEmail } = await import("@/lib/email");
  const { siteUrl } = await import("@/lib/security");
  const pw = tempPassword();
  await db.user.update({ where: { id: user.id }, data: { resetPasswordHash: await bcrypt.hash(pw, 10), resetPasswordExpires: new Date(Date.now() + RESET_HOURS * 3600 * 1000) } });
  const name = (user.member?.fullName ?? user.name).split(" ")[0];
  const site = await siteUrl();
  const r = await sendEmail({
    to: to.trim(), name: user.member?.fullName ?? user.name, tag: "password-reset",
    subject: "Your new MHPU password",
    paragraphs: [
      `Dear ${name},`,
      "You (or someone using your email or membership number) asked for a new password for the MHPU website.",
      `**New password:** ${pw}\n**Sign in at:** ${site}/login\nSign in with your email or membership number and this password. You will then choose your own password.`,
      `This password works for ${RESET_HOURS} hours. Your old password still works until you use the new one.`,
      "If you didn't ask for this, you can ignore this email. Nothing has changed on your account.",
      "Maldives Health Professionals Union (MHPU)",
    ],
  });
  await audit(user.id, r.ok ? "password_reset_emailed" : "password_reset_email_failed", "User", user.id, r.ok ? ip : `${ip} · ${r.error}`);
  return { done: true };
}
