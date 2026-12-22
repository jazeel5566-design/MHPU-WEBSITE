import "server-only";
import { db } from "./db";
import { normaliseMvMobile } from "./phone";
import { siteUrl } from "./security";
import { sendSms, smsReady } from "./sms";

/**
 * Text a member their username and temporary password, each on its own line.
 * The SMS log keeps the message with the password hidden.
 */
export async function smsLoginDetails(o: { phone: string | null | undefined; username: string; password: string; welcome: boolean; memberId: string | null; sentById: string }) {
  if (!(await smsReady())) return { sent: false as const, why: "SMS isn't switched on" };
  const to = normaliseMvMobile(o.phone);
  if (!to) return { sent: false as const, why: "no valid Maldivian mobile number on file" };
  const site = (await siteUrl()).replace(/^https?:\/\//, "");
  const head = o.welcome ? "MHPU: Welcome! Your membership is approved." : "MHPU: Your new login details.";
  const body = (pw: string) => `${head}\nLogin: ${site}/login\nUsername: ${o.username}\nPassword: ${pw}\nChange it after you log in.`;
  const r = await sendSms({ to, body: body(o.password), logBody: body("(hidden)"), kind: "LOGIN_DETAILS", memberId: o.memberId, sentById: o.sentById });
  return r.ok ? { sent: true as const, to } : { sent: false as const, why: r.error ?? "the SMS could not be sent" };
}

/** The member's sign-in name: membership number for members, the login email for staff. */
export async function usernameOf(userId: string) {
  const u = await db.user.findUnique({ where: { id: userId }, select: { email: true, role: true, member: { select: { id: true, membershipNo: true, phone: true } } } });
  if (!u) return null;
  return { username: u.member?.membershipNo ?? u.email, phone: u.member?.phone ?? null, memberId: u.member?.id ?? null };
}
