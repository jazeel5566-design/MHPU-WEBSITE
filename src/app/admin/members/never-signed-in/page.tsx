import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { neverSignedIn } from "@/lib/never-signed-in";
import { smsReady } from "@/lib/sms";
import { formatDateTime } from "@/lib/utils";
import { Card, CardHeader, Notice, PageHeader, Table, Td, Th } from "@/components/ui";
import { ResendLogins } from "@/components/admin/resend-logins";
import { LOGIN_DETAILS_DAYS } from "@/lib/passwords";

export const dynamic = "force-dynamic";
// Each batch can take a minute or two (texts are paced by Message Owl).
export const maxDuration = 300;

export default async function NeverSignedInPage() {
  await requireAdmin("/admin");
  const [list, sms] = await Promise.all([neverSignedIn(), smsReady()]);
  const pending = list.filter((m) => !m.sentAt);
  const sent = list.length - pending.length;
  return (
    <div className="space-y-6">
      <Link href="/admin/members" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> Members</Link>
      <PageHeader title="Never signed in" desc={`${list.length} members have a login but have never signed in.${sent ? ` ${sent} of them were already sent new details from this page.` : ""}`} />
      <Card>
        <CardHeader title="Send them new login details" desc={`Each member gets their username and a new temporary password (the same one by email and SMS). It works for ${LOGIN_DETAILS_DAYS} days, and their current password keeps working until they use the new one. Each member is sent to once from here.`} />
        <div className="space-y-3 p-5">
          {pending.filter((m) => m.email).length > 280 && <Notice tone="amber">The email service sends about 300 emails a day. Some emails may wait until tomorrow; press Send again then.</Notice>}
          {!sms && <Notice tone="amber">SMS isn&apos;t switched on, so only email is offered.</Notice>}
          <ResendLogins pending={pending.length} withEmail={pending.filter((m) => m.email).length} withPhone={pending.filter((m) => m.phone).length} sms={sms} />
        </div>
      </Card>
      <Card>
        <Table>
          <thead><tr><Th>Member</Th><Th>Email</Th><Th>Mobile</Th><Th>New details sent</Th></tr></thead>
          <tbody>
            {list.map((m) => (
              <tr key={m.userId}>
                <Td><Link href={`/admin/members/${m.memberId}`} className="font-semibold hover:underline">{m.fullName}</Link> <span className="text-xs text-muted">{m.membershipNo}</span></Td>
                <Td className="text-xs">{m.email ? "Yes" : <span className="text-red-700">None</span>}</Td>
                <Td className="text-xs">{m.phone ? "Yes" : <span className="text-red-700">None</span>}</Td>
                <Td className="text-xs text-muted">{m.sentAt ? formatDateTime(m.sentAt) : "Not yet"}</Td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={4} className="px-4 py-3 text-muted">Everyone with a login has signed in.</td></tr>}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
