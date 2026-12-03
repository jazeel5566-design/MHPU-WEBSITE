import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/lib/auth";
import { CODES_COOKIE, decryptSecret } from "@/lib/two-factor";
import { safePath } from "@/lib/security";
import { Notice } from "@/components/ui";
import { TwoFactorShell } from "../shell";
import { BackupCodes } from "./backup-codes";

export const metadata = { title: "Your backup codes" };
export const dynamic = "force-dynamic";

/** Shown once, straight after two-factor is turned on (the codes cookie lasts 5 minutes). */
export default async function BackupCodesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const raw = (await cookies()).get(CODES_COOKIE)?.value;
  const data = raw ? decryptSecret(raw) : null;
  if (!data) redirect(homeFor(user.role));
  const { codes, next } = JSON.parse(data) as { codes: string[]; next: string };
  return (
    <TwoFactorShell title="Save your backup codes">
      <div className="space-y-4 text-sm">
        <Notice>Two-factor sign-in is on.</Notice>
        <p className="text-muted">If you lose your phone, each of these codes lets you sign in once. Keep them somewhere safe (print them, or save them in a password manager). They won&apos;t be shown again.</p>
        <BackupCodes codes={codes} next={safePath(next, homeFor(user.role))} />
      </div>
    </TwoFactorShell>
  );
}
