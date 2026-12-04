import Link from "next/link";
import { ArrowLeft, Plus, Trash2, UserMinus } from "lucide-react";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/access";
import { saveGroup, addToGroup, removeFromGroup, deleteGroup } from "@/app/actions/groups";
import { Card, CardHeader, Input, Notice, PageHeader, StatusBadge } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { GroupMemberPicker } from "@/components/admin/group-member-picker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Member groups" };

export default async function MemberGroups({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; deleted?: string }> }) {
  const user = await requireAccess("members", "/admin/members/groups");
  const sp = await searchParams;
  const edit = can(user, "membersEdit");
  const groups = await db.memberGroup.findMany({ orderBy: { name: "asc" } });
  const members = await db.member.findMany({ where: { id: { in: [...new Set(groups.flatMap((g) => g.memberIds))] } }, select: { id: true, fullName: true, membershipNo: true, employer: true, status: true } });
  const byId = new Map(members.map((m) => [m.id, m]));
  const pickable = edit ? (await db.member.findMany({ where: { status: { not: "RESIGNED" } }, select: { id: true, fullName: true, membershipNo: true, employer: true, status: true }, orderBy: { fullName: "asc" } }))
    .map((m) => ({ id: m.id, name: m.fullName, no: m.membershipNo, employer: m.employer, active: m.status === "ACTIVE" })) : [];
  return (
    <div className="space-y-6">
      <Link href="/admin/members" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> Members</Link>
      <PageHeader title="Member groups" desc="Named lists of members, such as the Executive committee. When you create an event, choose “Selected members” and tick a group to invite just them." />
      {sp.error && <Notice tone="red">{sp.error}</Notice>}
      {sp.saved && <Notice>Saved: {sp.saved}.</Notice>}
      {sp.deleted && <Notice>Group deleted: {sp.deleted}.</Notice>}

      {groups.length === 0 && <Card className="p-5 text-sm text-muted">No groups yet.{edit && " Create one below, e.g. “Executive committee”."}</Card>}
      {groups.map((g) => {
        const list = g.memberIds.map((id) => byId.get(id)).filter((m): m is NonNullable<typeof m> => !!m).sort((a, b) => a.fullName.localeCompare(b.fullName));
        return (
          <Card key={g.id} id={`g-${g.id}`} className="scroll-mt-24">
            <CardHeader title={`${g.name} (${list.length})`} action={edit ? (
              <form action={deleteGroup}><input type="hidden" name="id" value={g.id} />
                <SubmitButton size="sm" variant="ghost" className="text-red-600" confirm={`Delete the group "${g.name}"? Members aren't affected; events that invited this group stop including it.`}><Trash2 className="size-4" /> Delete group</SubmitButton>
              </form>) : undefined} />
            <ul className="divide-y divide-line text-sm">
              {list.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2">
                  <span><Link href={`/admin/members/${m.id}`} className="font-semibold hover:text-brand-700">{m.fullName}</Link> <span className="text-muted">· {m.membershipNo} · {m.employer}</span> {m.status !== "ACTIVE" && <StatusBadge status={m.status} />}</span>
                  {edit && <form action={removeFromGroup}><input type="hidden" name="id" value={g.id} /><input type="hidden" name="memberId" value={m.id} />
                    <SubmitButton size="sm" variant="ghost" aria-label={`Remove ${m.fullName} from ${g.name}`}><UserMinus className="size-4" /> Remove</SubmitButton></form>}
                </li>
              ))}
              {list.length === 0 && <li className="px-5 py-3 text-muted">No members in this group yet.</li>}
            </ul>
            {edit && (
              <div className="grid items-start gap-3 border-t border-line p-4 md:grid-cols-2">
                <GroupMemberPicker groupId={g.id} groupName={g.name} action={addToGroup} members={pickable.filter((m) => !g.memberIds.includes(m.id))} />
                <form action={saveGroup} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={g.id} />
                  <label className="min-w-0 flex-1 text-sm font-medium">Group name<Input name="name" defaultValue={g.name} className="mt-1" /></label>
                  <SubmitButton size="sm" variant="ghost">Rename</SubmitButton>
                </form>
              </div>
            )}
          </Card>
        );
      })}

      {edit && (
        <Card>
          <CardHeader title="New group" />
          <form action={saveGroup} className="flex flex-wrap items-end gap-2 p-4">
            <label className="min-w-0 flex-1 text-sm font-medium">Group name<Input name="name" required minLength={2} maxLength={60} placeholder="e.g. Executive committee" className="mt-1" /></label>
            <SubmitButton size="sm"><Plus className="size-4" /> Create group</SubmitButton>
          </form>
        </Card>
      )}
    </div>
  );
}
