import QRCode from "qrcode";
import { withAccess } from "@/lib/staff-access";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { homeFor } from "@/lib/auth";
import { decryptSecret, encryptSecret, newTotpSecret, otpauthUrl, setupSubject } from "@/lib/two-factor";
import { isStaffRole, TWO_FACTOR_REQUIRED_FROM, twoFactorEnforced } from "@/lib/two-factor-policy";
import { formatDate } from "@/lib/utils";
import { TwoFactorShell } from "../shell";
import { SetupForm } from "./setup-form";

export const metadata = { title: "Set up two-factor sign-in" };
export const dynamic = "force-dynamic";

export default async function TwoFactorSetupPage() {
  const s = await setupSubject();
  if (!s) redirect("/login?expired=1");
  const { user } = s;
  if (!isStaffRole(user.role)) redirect(homeFor(await withAccess(user)));
  if (user.totpEnabledAt) redirect(s.mode === "pending" ? "/login/two-factor" : homeFor(await withAccess(user)));

  // Keep the same key while setup is unfinished, so a reload doesn't break a half-scanned code.
  let secret = user.totpSecret ? decryptSecret(user.totpSecret) : null;
  if (!secret) {
    secret = newTotpSecret();
    await db.user.update({ where: { id: user.id }, data: { totpSecret: encryptSecret(secret) } });
  }
  const qr = await QRCode.toDataURL(otpauthUrl(secret, user.email), { margin: 1, width: 220, color: { dark: "#1f2129", light: "#ffffff" } });
  const enforced = twoFactorEnforced();

  return (
    <TwoFactorShell title="Set up two-factor sign-in"
      desc={enforced
        ? <>Staff accounts now need a code from a phone app as well as the password. This takes about 2 minutes.</>
        : <>Staff accounts need this from {formatDate(TWO_FACTOR_REQUIRED_FROM)}. It adds a 6-digit code from your phone to your password. This takes about 2 minutes.</>}>
      <SetupForm qr={qr} secret={secret.match(/.{1,4}/g)!.join(" ")} />
    </TwoFactorShell>
  );
}
