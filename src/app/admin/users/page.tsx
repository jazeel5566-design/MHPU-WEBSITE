import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { updateStaff, deleteStaff, linkStaffMember, unlinkStaffMember } from "@/app/actions/admin";
import { Link2, RotateCcw, Trash2, Unlink } from "lucide-react";
import { resetStaffTwoFactor } from "@/app/actions/two-factor";
import { ROLE_LABELS, ROLES } from "@/lib/constants";
import { timeAgo } from "@/lib/utils";
import { Badge, Card, CardHeader, Input, Notice, PageHeader, Select, Table, Td, Th } from "@/components/ui";
import { StaffForm } from "@/components/admin/forms";
import { SubmitButton } from "@/components/submit-button";

export const dynamic = "force-dynamic";

export default async function UsersAdmin({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string; linked?: string; unlinked?: string; reset2fa?: string }> }) {
  const me = await requireRole(["ADMIN"], "/admin");
  const sp = await searchParams;
  const [staff, members] = await Promise.all([
    db.user.findMany({ where: { role: { not: "MEMBER" } }, include: { member: { select: { membershipNo: true, status: true } } }, orderBy: [{ role: "asc" }, { name: "asc" }] }),
    db.member.findMany({ select: { membershipNo: true, fullName: true, user: { select: { role: true } } } }),
  ]);
  // Suggest the member record with the same name (not already linked to another staff account).
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const suggest = (name: string) => members.find((m) => norm(m.fullName) === norm(name) && (!m.user || m.user.role === "MEMBER"));
  return (
    <div className="space-y-6">
      <PageHeader title="Staff & roles" desc="Who can access the admin and editorial portals. Staff who are union members: link their member record to use one login for both." />
      {sp.error && <Notice tone="red">{sp.error}</Notice>}
      {sp.deleted && <Notice>Account deleted: {sp.deleted}</Notice>}
      {sp.linked && <Notice>Linked: {sp.linked}. They now open their membership with their staff login (My membership).</Notice>}
      {sp.unlinked && <Notice>Unlinked: {sp.unlinked}.</Notice>}
      {sp.reset2fa && <Notice>Two-factor reset for {sp.reset2fa}. They set it up again at their next sign-in.</Notice>}
      <Card>
        <CardHeader title="What each role can do" />
        <div className="grid gap-4 p-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {[["Administrator", "Everything: members, applications, dues, ballots, settings, staff and all editorial."], ["President / General Secretary", "All editorial rights (publish, events and meeting links), member casework, the public inbox, and approving membership applications."], ["Treasurer", "Financial reports, online payments, recording dues, approving membership applications, correcting member records, site photos and photo stories."], ["Editor", "Review, publish and schedule articles; manage campaigns, events, documents and media."], ["Author", "Write drafts and submit them for review. Cannot publish."], ["Caseworker", "Handle member cases and view member records (read-only)."]].map(([t, d]) => (
            <div key={t} className="rounded-xl bg-sand-50 p-4"><div className="font-bold">{t}</div><div className="mt-1 text-muted">{d}</div></div>
          ))}
        </div>
      </Card>
      <Card><CardHeader title="Add a staff account" /><div className="p-5"><StaffForm /></div></Card>
      <Card>
        <Table>
          <thead><tr><Th>Name</Th><Th>Title, role & access</Th><Th>Member record</Th><Th>Two-factor</Th><Th>Last login</Th><Th /></tr></thead>
          <tbody>
            {staff.map((u) => (
              <tr key={u.id}>
                <Td><div className="font-semibold">{u.name}</div><div className="text-xs text-muted">{u.email}</div>{u.title && <div className="mt-0.5 text-xs font-semibold text-brand-700">{u.title}</div>}</Td>
                <Td>
                  {u.id === me.id ? (
                    <form action={updateStaff} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={u.id} />
                      <span className="text-sm text-muted">{ROLE_LABELS[u.role as keyof typeof ROLE_LABELS]} (you)</span>
                      <Input name="title" defaultValue={u.title ?? ""} placeholder="Title, e.g. President" className="h-9 w-48 py-1.5" aria-label="Title / position" />
                      <SubmitButton size="sm" variant="outline">Save</SubmitButton>
                    </form>
                  ) : (
                    <form action={updateStaff} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={u.id} />
                      <Input name="title" defaultValue={u.title ?? ""} placeholder="Title, e.g. Treasurer" className="h-9 w-44 py-1.5" aria-label="Title / position" />
                      <Select name="role" defaultValue={u.role} className="h-9 w-auto py-1.5">{ROLES.filter((r) => r !== "MEMBER").map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select>
                      <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="active" defaultChecked={u.active} className="accent-brand-700" /> Active</label>
                      <SubmitButton size="sm" variant="outline">Save</SubmitButton>
                    </form>
                  )}
                </Td>
                <Td>
                  {u.member ? (
                    <form action={unlinkStaffMember} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={u.id} />
                      <span className="text-sm font-semibold">{u.member.membershipNo}</span>
                      <Badge tone={u.member.status === "ACTIVE" ? "green" : "gray"}>{u.member.status.charAt(0) + u.member.status.slice(1).toLowerCase()}</Badge>
                      <SubmitButton size="sm" variant="ghost" aria-label={`Unlink ${u.name}'s member record`} confirm={`Unlink ${u.member.membershipNo} from ${u.name}'s login? Their separate member login is switched back on if they had one.`}><Unlink className="size-4" /> Unlink</SubmitButton>
                    </form>
                  ) : (
                    <form action={linkStaffMember} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={u.id} />
                      <Input name="membershipNo" defaultValue={suggest(u.name)?.membershipNo ?? ""} placeholder="MHPU-0000" className="h-9 w-32 py-1.5" aria-label={`Membership number for ${u.name}`} />
                      <SubmitButton size="sm" variant="outline" confirm={`Link this member record to ${u.name}'s login? They'll open their membership with this login, and their separate member login (if any) is switched off.`}><Link2 className="size-4" /> Link</SubmitButton>
                      {suggest(u.name) && <div className="w-full text-xs text-muted">Same name as member {suggest(u.name)!.membershipNo}</div>}
                    </form>
                  )}
                </Td>
                <Td>
                  {u.totpEnabledAt ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="green">On</Badge>
                      {u.id !== me.id && (
                        <form action={resetStaffTwoFactor}>
                          <input type="hidden" name="id" value={u.id} />
                          <SubmitButton size="sm" variant="ghost" aria-label={`Reset two-factor for ${u.name}`} confirm={`Reset two-factor for ${u.name}? Use this only if they lost their phone and backup codes. They are signed out and set it up again at their next sign-in.`}><RotateCcw className="size-4" /> Reset</SubmitButton>
                        </form>
                      )}
                    </div>
                  ) : <Badge tone="amber">Not set up</Badge>}
                </Td>
                <Td className="text-muted">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : "Never"}</Td>
                <Td className="text-end">
                  {u.id !== me.id && (
                    <form action={deleteStaff}>
                      <input type="hidden" name="id" value={u.id} />
                      <SubmitButton size="sm" variant="ghost" className="text-red-600" aria-label={`Delete ${u.name}`} confirm={`Permanently delete the account for ${u.name} (${u.email})? This can't be undone.`}>
                        <Trash2 className="size-4" /> Delete
                      </SubmitButton>
                    </form>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
