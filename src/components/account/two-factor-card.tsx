import Link from "next/link";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { Card, CardHeader, buttonClass } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { TWO_FACTOR_REQUIRED_FROM } from "@/lib/two-factor-policy";

/** "My account": two-factor status for a staff login. */
export function TwoFactorCard({ user }: { user: { totpEnabledAt: Date | null; backupCodes: string[] } }) {
  return (
    <Card className="mt-6">
      <CardHeader title="Two-factor sign-in" />
      <div className="p-5 text-sm">
        {user.totpEnabledAt ? (
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand-700" />
            <div>
              <div className="font-semibold">On since {formatDate(user.totpEnabledAt)}</div>
              <p className="mt-1 text-muted">You sign in with your password and a code from your authenticator app. Backup codes left: <b className={user.backupCodes.length <= 2 ? "text-amber-700" : ""}>{user.backupCodes.length}</b> of 10.</p>
              <p className="mt-1 text-muted">New phone, or running out of backup codes? Ask the administrator to reset your two-factor, then set it up again at your next sign-in.</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-start gap-3">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-amber-600" />
            <div className="flex-1">
              <div className="font-semibold">Not set up</div>
              <p className="mt-1 text-muted">Staff accounts need it from {formatDate(TWO_FACTOR_REQUIRED_FROM)}. You&apos;ll need an authenticator app on your phone.</p>
            </div>
            <Link href="/login/two-factor/setup" className={buttonClass("primary", "sm")}>Set up now</Link>
          </div>
        )}
      </div>
    </Card>
  );
}
