import Link from "next/link";
import { ArrowLeft, ChartNoAxesColumn, UserMinus, UserPlus, UserX } from "lucide-react";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/access";
import { getSettings } from "@/lib/settings";
import { duesCollectionOf, duesOwed } from "@/lib/dues";
import { type ContactResult, followUpDue, hasResult, todayMv } from "@/lib/contact-notes";
import { ContactResults } from "@/components/contact-results";
import { formatDate, mvr } from "@/lib/utils";
import { addOrganiser, removeOrganiser, assignToOrganiser, unassignFromOrganiser } from "@/app/actions/organisers";
import { Badge, Card, CardHeader, Notice, PageHeader, StatusBadge, buttonClass } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { GroupMemberPicker } from "@/components/admin/group-member-picker";
import { AssignMembers } from "@/components/admin/assign-members";
import { MoveMembers } from "@/components/admin/move-members";
import { ExpandCard } from "@/components/admin/expand-card";

export const dynamic = "force-dynamic";
export const metadata = { title: "Organisers" };

export default async function Organisers({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; to?: string; new?: string; open?: string }> }) {
  const user = await requireAccess("members", "/admin/members/organisers");
  const sp = await searchParams;
  const edit = can(user, "organisers");
  const s = await getSettings();
  const collection = duesCollectionOf(s);
  const monthly = Number(s.monthlyDues) || 100;
  const now = new Date();

  const organisers = await db.member.findMany({
    where: { isOrganiser: true },
    orderBy: { fullName: "asc" },
    select: {
      id: true, fullName: true, membershipNo: true, employer: true, phone: true, status: true, userId: true,
      organisedMembers: { orderBy: { fullName: "asc" }, select: { id: true, fullName: true, membershipNo: true, employer: true, status: true, duesPaidUntil: true, joinedAt: true, profession: true, contactNotes: { orderBy: { createdAt: "desc" }, take: 1, select: { result: true, followUpOn: true, createdAt: true } } } },
    },
  });
  const pickable = edit
    ? await db.member.findMany({ where: { status: { not: "RESIGNED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, membershipNo: true, employer: true, atoll: true, profession: true, status: true, isOrganiser: true, organiserId: true, _count: { select: { contactNotes: true } } } })
    : [];

  return (
    <div className="space-y-6">
      <Link href="/admin/members" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> Members</Link>
      <PageHeader title="Organisers" actions={edit && <Link href="/admin/members/organisers/work" className={buttonClass("outline")}><ChartNoAxesColumn className="size-4" /> Work & tasks</Link>} desc="Members who follow up a list of members. An organiser signs in as a member and sees “My members”: each member's status, paid-until date, dues owed and phone number. Only the members assigned here — nobody else." />
      {sp.error && <Notice tone="red">{sp.error}</Notice>}
      {sp.saved && !organisers.some((o) => o.id === sp.open) && <Notice>{sp.saved}</Notice>}

      {edit && organisers.length > 0 && (
        <Card id="assign" className="scroll-mt-24">
          <CardHeader title="Assign members" desc="Filter by workplace, atoll or profession (tick as many of each as you need), tick the members, then assign them. The same workplace can be spelled in different ways, so look for every spelling." />
          {/* A fresh key after each save clears the ticks. */}
          <AssignMembers key={now.getTime()} action={assignToOrganiser} initialOrganiser={organisers.some((o) => o.id === sp.to) ? sp.to : ""}
            organisers={organisers.map((o) => ({ id: o.id, name: o.fullName, no: o.membershipNo }))}
            members={pickable.map((m) => ({ id: m.id, name: m.fullName, no: m.membershipNo, employer: m.employer, atoll: m.atoll, profession: m.profession, status: m.status, organiserId: m.organiserId, contacted: m._count.contactNotes > 0 }))} />
        </Card>
      )}

      {organisers.length === 0 && <Card className="p-5 text-sm text-muted">No organisers yet.{edit && " Choose one below."}</Card>}
      {organisers.map((o) => {
        const rows = o.organisedMembers.map((m) => ({ ...m, owed: duesOwed(m, collection, monthly, now) }));
        const owing = rows.filter((r) => r.owed.amount > 0);
        // Where the contact log stands, by each member's newest entry.
        const latest = rows.flatMap((r) => r.contactNotes);
        const of = (k: ContactResult) => latest.filter((n) => hasResult(n.result, k)).length;
        const due = latest.filter((n) => followUpDue(n, todayMv(now))).length;
        // Tick members here to move them to another organiser.
        const others = organisers.filter((x) => x.id !== o.id).map((x) => ({ id: x.id, name: x.fullName, n: x.organisedMembers.length }));
        const canMove = edit && others.length > 0 && rows.length > 0;
        const wrap = (list: React.ReactNode) => canMove ? <MoveMembers from={{ id: o.id, name: o.fullName }} others={others} action={assignToOrganiser}>{list}</MoveMembers> : list;
        return (
          <ExpandCard key={o.id} id={`o-${o.id}`} openNow={sp.open === o.id || (!!sp.saved && !sp.new && sp.to === o.id)}
            title={`${o.fullName} (${rows.length} member${rows.length === 1 ? "" : "s"})`}
            desc={`${o.membershipNo} · ${o.employer} · ${o.phone}${owing.length ? ` · ${owing.length} owe ${mvr(owing.reduce((a, r) => a + r.owed.amount, 0))} in total` : ""}`}
            summary={<>
              {(!o.userId || o.status !== "ACTIVE") && (
                <div className="border-t border-line px-5 py-3"><Notice tone="amber">{!o.userId ? "No portal login yet, so they can't see “My members” until an admin creates one." : `Their membership is ${o.status.toLowerCase()}, so “My members” is hidden from them until they are active again.`}</Notice></div>
              )}
              {rows.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-2.5 text-sm">
                  <span className="font-semibold">{latest.length} of {rows.length} contacted or tried</span>
                  {of("NEEDS_HELP") > 0 && <Badge tone="amber">{of("NEEDS_HELP")} need{of("NEEDS_HELP") === 1 ? "s" : ""} help</Badge>}
                  {of("WRONG_NUMBER") > 0 && <Badge tone="red">{of("WRONG_NUMBER")} wrong number{of("WRONG_NUMBER") === 1 ? "" : "s"}</Badge>}
                  {due > 0 && <Badge>{due} follow-up{due === 1 ? "" : "s"} due</Badge>}
                </div>
              )}
            </>}>
            {sp.saved && sp.open === o.id && <div className="px-5 py-3"><Notice>{sp.saved}</Notice></div>}
            {wrap(
            <ul className="divide-y divide-line text-sm">
              {rows.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2">
                  <span className="flex min-w-0 items-start gap-2.5">
                    {canMove && <input type="checkbox" name="memberIds" value={m.id} form={`move-${o.id}`} aria-label={`Select ${m.fullName}`} className="mt-0.5 size-4 shrink-0" />}
                    <span className="min-w-0">
                    <Link href={`/admin/members/${m.id}`} className="font-semibold hover:text-brand-700">{m.fullName}</Link> <span className="text-muted">· {m.membershipNo} · {m.employer}</span>{" "}
                    <StatusBadge status={m.status} />{" "}
                    {m.owed.amount > 0 ? <Badge tone="amber">Owes {mvr(m.owed.amount)}</Badge> : m.owed.exempt ? <Badge>Student</Badge> : null}{" "}
                    {m.contactNotes[0] && <span className="inline-flex flex-wrap gap-1"><ContactResults result={m.contactNotes[0].result} /></span>}
                    <span className="block text-xs text-muted">{m.duesPaidUntil ? `Paid until ${formatDate(m.duesPaidUntil)}` : "Never paid"}{m.contactNotes[0] ? ` · Last contact ${formatDate(m.contactNotes[0].createdAt)}` : " · Not contacted yet"}</span>
                    </span>
                  </span>
                  {edit && <form action={unassignFromOrganiser}><input type="hidden" name="memberId" value={m.id} />
                    <SubmitButton size="sm" variant="ghost" aria-label={`Remove ${m.fullName} from ${o.fullName}`}><UserMinus className="size-4" /> Remove</SubmitButton></form>}
                </li>
              ))}
              {rows.length === 0 && <li className="px-5 py-3 text-muted">No members assigned yet.</li>}
            </ul>
            )}
            {edit && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3">
                <Link href={`/admin/members/organisers?to=${o.id}#assign`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700"><UserPlus className="size-4" /> Add members</Link>
                <form action={removeOrganiser}><input type="hidden" name="id" value={o.id} />
                  <SubmitButton size="sm" variant="ghost" className="text-red-600" confirm={`Stop ${o.fullName} being an organiser? Their ${rows.length} members will have no organiser.`}><UserX className="size-4" /> Stop being organiser</SubmitButton></form>
              </div>
            )}
          </ExpandCard>
        );
      })}

      {edit && (
        <Card>
          <CardHeader title="New organiser" desc="Pick an active member. They need a portal login to see their members." />
          <div className="p-4 md:max-w-xl">
            <GroupMemberPicker groupId="" groupName="organisers" action={addOrganiser} single title="Member" button="Make organiser"
              emptyText="No match (only active members who aren't organisers yet are listed)."
              members={pickable.filter((m) => !m.isOrganiser && m.status === "ACTIVE").map((m) => ({ id: m.id, name: m.fullName, no: m.membershipNo, employer: m.employer, active: true }))} />
          </div>
        </Card>
      )}
    </div>
  );
}
