import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/lib/auth";
import { safePath } from "@/lib/security";
import { MIN_PASSWORD_LENGTH, MIN_STAFF_PASSWORD_LENGTH } from "@/lib/constants";
import { getT } from "@/lib/i18n";
import { TwoFactorShell } from "../two-factor/shell";
import { NewPasswordForm } from "./new-password-form";

export const metadata = { title: "Choose a new password" };

export default async function NewPasswordPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const T = await getT();
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const next = safePath(sp.next, homeFor(user.role));
  if (!user.mustChangePassword) redirect(next);
  const min = user.role === "MEMBER" ? MIN_PASSWORD_LENGTH : MIN_STAFF_PASSWORD_LENGTH;
  return (
    <TwoFactorShell
      title={T("Choose a new password")}
      desc={<>{T("You signed in with a temporary password. Choose your own password to continue.")} {T("Don't share it with anyone, including MHPU staff.")}</>}
    >
      <NewPasswordForm next={next} min={min} labels={{ pw: T("New password"), again: T("Type it again"), save: T("Save and continue") }} />
    </TwoFactorShell>
  );
}
