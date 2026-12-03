import Link from "next/link";
import { redirect } from "next/navigation";
import { pendingUser, TRUST_DAYS } from "@/lib/two-factor";
import { TwoFactorShell } from "./shell";
import { VerifyForm } from "./verify-form";

export const metadata = { title: "Two-factor sign-in" };
export const dynamic = "force-dynamic";

export default async function TwoFactorPage() {
  const p = await pendingUser();
  if (!p) redirect("/login?expired=1");
  if (!p.user.totpEnabledAt) redirect("/login/two-factor/setup");
  return (
    <TwoFactorShell title="Enter your code" desc={<>Open the authenticator app on your phone and type the 6-digit code shown for <b>MHPU</b> ({p.user.email}).</>}>
      <VerifyForm trustDays={TRUST_DAYS} />
      <p className="mt-6 text-center text-xs text-muted">Lost your phone? Type one of your backup codes instead. No backup codes? Ask the administrator to reset your two-factor.</p>
      <p className="mt-2 text-center text-sm"><Link href="/login" className="font-semibold text-brand-700 hover:underline">Cancel</Link></p>
    </TwoFactorShell>
  );
}
