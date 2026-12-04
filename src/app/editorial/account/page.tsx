import { requireAccess } from "@/lib/auth";

import { Card, CardHeader, PageHeader } from "@/components/ui";
import { AccountPasswordForm } from "@/components/account-password-form";
import { TwoFactorCard } from "@/components/account/two-factor-card";
import { roleNames } from "@/lib/access";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireAccess("write", "/editorial/account");
  return (
    <div>
      <PageHeader title="My account" desc={`${user.name}${user.title ? ` · ${user.title}` : ""} · ${user.email} · ${roleNames(user).join(" · ")}`} />
      <Card><CardHeader title="Change password" /><div className="p-5"><AccountPasswordForm /></div></Card>
      <TwoFactorCard user={user} />
    </div>
  );
}
