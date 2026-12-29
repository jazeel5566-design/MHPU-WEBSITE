"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { sendEmail } from "@/lib/email";
import { loginDetailsEmail } from "@/lib/login-email";
import { smsLoginDetails } from "@/lib/login-sms";
import { LOGIN_DETAILS_DAYS, tempPassword } from "@/lib/passwords";
import { clearLimit, hit, siteUrl } from "@/lib/security";
import { smsReady } from "@/lib/sms";
import { RESENT, neverSignedIn } from "@/lib/never-signed-in";

export type ResendResult = { ok?: boolean; error?: string; done: number; emailSent: number; smsSent: number; failed: number; remaining: number };

const BATCH = 40; // Message Owl takes about 45 personal texts a minute; a batch fits well inside one request
const LOCK = "resend-logins";

/**
 * Send the next batch of members who never signed in a new temporary password, by email and/or SMS
 * (the same password in both). Their current password keeps working until they use the new one.
 * The page calls this again and again until nobody is left.
 */
export async function resendLoginBatch(channels: { email: boolean; sms: boolean }): Promise<ResendResult> {
  const admin = await requireAdmin("/admin");
  const none = { done: 0, emailSent: 0, smsSent: 0, failed: 0, remaining: 0 };
  const useSms = channels.sms && (await smsReady());
  if (!channels.email && !useSms) return { ...none, error: "Tick email, SMS or both." };
  const lock = await hit(LOCK, 1, 5 * 60);
  if (!lock.ok) return { ...none, error: "Login details are already being sent (maybe in another tab). Wait a few minutes, then reload this page." };
  try {
    const all = (await neverSignedIn()).filter((m) => !m.sentAt);
    const batch = all.slice(0, BATCH);
    const site = await siteUrl();
    let emailSent = 0, smsSent = 0, failed = 0;
    const one = async (m: (typeof batch)[number]) => {
      const pw = tempPassword();
      await db.user.update({ where: { id: m.userId }, data: { resetPasswordHash: await bcrypt.hash(pw, 10), resetPasswordExpires: new Date(Date.now() + LOGIN_DETAILS_DAYS * 864e5) } });
      const notes: string[] = [];
      let any = false;
      if (channels.email && m.email) {
        const r = await sendEmail({ to: m.email, name: m.fullName, tag: "login-details-resent", ...loginDetailsEmail({ fullName: m.fullName, membershipNo: m.membershipNo, to: m.email, loginEmail: m.loginEmail, password: pw, site }) });
        if (r.ok) { emailSent++; any = true; } notes.push(r.ok ? "email sent" : `email failed: ${r.error}`);
      } else if (channels.email) notes.push("no email address");
      if (useSms && m.phone) {
        const r = await smsLoginDetails({ phone: m.phone, username: m.membershipNo, password: pw, welcome: false, memberId: m.memberId, sentById: admin.id });
        if (r.sent) { smsSent++; any = true; } notes.push(r.sent ? "SMS sent" : `SMS failed: ${r.why}`);
      } else if (useSms) notes.push("no mobile number");
      if (!any) failed++;
      await audit(admin.id, RESENT, "User", m.userId, `${m.membershipNo}: ${notes.join(", ")}`);
    };
    // Emails go 5 at a time; texts are paced inside the SMS sender.
    const queue = [...batch];
    await Promise.all(Array.from({ length: 5 }, async () => { for (let m = queue.shift(); m; m = queue.shift()) await one(m); }));
    revalidatePath("/admin/members/never-signed-in");
    return { ok: true, done: batch.length, emailSent, smsSent, failed, remaining: all.length - batch.length };
  } finally {
    await clearLimit(LOCK);
  }
}
