import Link from "next/link";
import { ArrowLeft, UserMinus, UserX } from "lucide-react";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/access";
import { getSettings } from "@/lib/settings";
import { duesCollectionOf, duesOwed } from "@/lib/dues";
import { formatDate, mvr } from "@/lib/utils";
import { addOrganiser, removeOrganiser, assignToOrganiser, unassignFromOrganiser } from "@/app/actions/organisers";
import { Badge, Card, CardHeader, Notice, PageHeader, StatusBadge } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { GroupMemberPicker } from "@/components/admin/group-member-picker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Organisers" };

export default async function Organisers({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const user = await requireAccess("members", "/admin/members/organisers");
  const sp = await searchParams;
  const edit = can(user, "membersEdit");
  const s = await getSettings();
  const collection = duesCollectionOf(s);
  const monthly = Number(s.monthlyDues) || 100;
  const now = new Date();

  const organisers = await db.member.findMany({
    where: { isOrganiser: true },
    orderBy: { fullName: "asc" },
    select: {
      id: true, fullName: true, membershipNo: true, employer: true, phone: true, status: true, userId: true,
      organisedMembers: { orderBy: { fullName: "asc" }, select: { id: true, fullName: true, membershipNo: true, employer: true, status: true, duesPaidUntil: true, joinedAt: true, profession: true } },
    },
  });
  const pickable = edit
    ? await db.member.findMany({ where: { status: { not: "RESIGNED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, membershipNo: true, employer: true, status: true, isOrganiser: true, organiserId: true } })
    : [];
  const nameOf = new Map(organisers.map((o) => [o.id, o.fullName]));
  const toPick = (m: (typeof pickable)[number]) => ({ id: m.id, name: m.fullName, no: m.membershipNo, employer: m.employer + (m.organiserId ? ` · now with ${nameOf.get(m.organiserId) ?? "another organiser"}` : ""), active: m.status === "ACTIVE" });

  return (
    <div className="space-y-6">
      <Link href="/admin/members" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> Members</Link>
      <PageHeader title="Organisers" desc="Members who follow up a list of members. An organiser signs in as a member and sees “My members”: each member's status, paid-until date, dues owed and phone number. Only the members assigned here — nobody else." />
      {sp.error && <Notice tone="red">{sp.error}</Notice>}
      {sp.saved && <Notice>{sp.saved}</Notice>}

      {organisers.length === 0 && <Card className="p-5 text-sm text-muted">No organisers yet.{edit && " Choose one below."}</Card>}
      {organisers.map((o) => {
        const rows = o.organisedMembers.map((m) => ({ ...m, owed: duesOwed(m, collection, monthly, now) }));
        const owing = rows.filter((r) => r.owed.amount > 0);
        return (
          <Card key={o.id} id={`o-${o.id}`} className="scroll-mt-24">
            <CardHeader
              title={`${o.fullName} (${rows.length} member${rows.length === 1 ? "" : "s"})`}
              desc={`${o.membershipNo} · ${o.employer} · ${o.phone}${owing.length ? ` · ${owing.length} owe ${mvr(owing.reduce((a, r) => a + r.owed.amount, 0))} in total` : ""}`}
              action={edit ? (
                <form action={removeOrganiser}><input type="hidden" name="id" value={o.id} />
                  <SubmitButton size="sm" variant="ghost" className="text-red-600" confirm={`Stop ${o.fullName} being an organiser? Their ${rows.length} members will have no organiser.`}><UserX className="size-4" /> Stop being organiser</SubmitButton>
                </form>) : undefined}
            />
            {(!o.userId || o.status !== "ACTIVE") && (
              <div className="border-b border-line px-5 py-3"><Notice tone="amber">{!o.userId ? "No portal login yet, so they can't see “My members” until an admin creates one." : `Their membership is ${o.status.toLowerCase()}, so “My members” is hidden from them until they are active again.`}</Notice></div>
            )}
            <ul className="divide-y divide-line text-sm">
              {rows.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2">
                  <span className="min-w-0">
                    <Link href={`/admin/members/${m.id}`} className="font-semibold hover:text-brand-700">{m.fullName}</Link> <span className="text-muted">· {m.membershipNo} · {m.employer}</span>{" "}
                    <StatusBadge status={m.status} />{" "}
                    {m.owed.amount > 0 ? <Badge tone="amber">Owes {mvr(m.owed.amount)}</Badge> : m.owed.exempt ? <Badge>Student</Badge> : null}
                    <span className="block text-xs text-muted">{m.duesPaidUntil ? `Paid until ${formatDate(m.duesPaidUntil)}` : "Never paid"}</span>
                  </span>
                  {edit && <form action={unassignFromOrganiser}><input type="hidden" name="memberId" value={m.id} />
                    <SubmitButton size="sm" variant="ghost" aria-label={`Remove ${m.fullName} from ${o.fullName}`}><UserMinus className="size-4" /> Remove</SubmitButton></form>}
                </li>
              ))}
              {rows.length === 0 && <li className="px-5 py-3 text-muted">No members assigned yet.</li>}
            </ul>
            {edit && (
              <div className="border-t border-line p-4 md:max-w-xl">
                <GroupMemberPicker groupId={o.id} groupName={o.fullName} action={assignToOrganiser}
                  emptyText="No match (their own members and the organiser aren't listed)."
                  members={pickable.filter((m) => m.id !== o.id && m.organiserId !== o.id).map(toPick)} />
              </div>
            )}
          </Card>
        );
      })}

      {edit && (
        <Card>
          <CardHeader title="New organiser" desc="Pick an active member. They need a portal login to see their members." />
          <div className="p-4 md:max-w-xl">
            <GroupMemberPicker groupId="" groupName="organisers" action={addOrganiser} single title="Member" button="Make organiser"
              emptyText="No match (only active members who aren't organisers yet are listed)."
              members={pickable.filter((m) => !m.isOrganiser && m.status === "ACTIVE").map((m) => ({ ...toPick(m), employer: m.employer }))} />
          </div>
        </Card>
      )}
    </div>
  );
}
