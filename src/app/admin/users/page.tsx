import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { updateStaff, deleteStaff, linkStaffMember, unlinkStaffMember, saveStaffRole, deleteStaffRole, saveRoleAccess, resetRoleAccess } from "@/app/actions/admin";
import { Check, Link2, Plus, RotateCcw, Trash2, Unlink } from "lucide-react";
import { resetStaffTwoFactor } from "@/app/actions/two-factor";
import { ROLE_LABELS, ROLES } from "@/lib/constants";
import { AREAS, EDITABLE_ROLES, accessFor, areasOfRole, defaultAreasOf, roleNames } from "@/lib/access";
import { getRoleAccess } from "@/lib/staff-access";
import { timeAgo } from "@/lib/utils";
import { Badge, Card, CardHeader, Input, Notice, PageHeader, Select, Table, Td, Th } from "@/components/ui";
import { StaffForm } from "@/components/admin/forms";
import { SubmitButton } from "@/components/submit-button";

export const dynamic = "force-dynamic";

export default async function UsersAdmin({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string; linked?: string; unlinked?: string; reset2fa?: string; saved?: string; roleDeleted?: string; accessSaved?: string; accessReset?: string }> }) {
  const me = await requireAdmin("/admin");
  const sp = await searchParams;
  const [staff, members, customRoles, roleAccess] = await Promise.all([
    db.user.findMany({ where: { role: { not: "MEMBER" } }, include: { member: { select: { membershipNo: true, status: true } } }, orderBy: [{ role: "asc" }, { name: "asc" }] }),
    db.member.findMany({ select: { membershipNo: true, fullName: true, user: { select: { role: true } } } }),
    db.staffRole.findMany({ orderBy: { name: "asc" } }),
    getRoleAccess(),
  ]);
  const changedRoles = EDITABLE_ROLES.filter((r) => areasOfRole(r, roleAccess).join() !== defaultAreasOf(r).join());
  const builtIn = ROLES.filter((r) => r !== "MEMBER" && r !== "STAFF");
  const customName = new Map(customRoles.map((r) => [r.id, r.name]));
  const holders = (id: string) => staff.filter((u) => u.customRoleIds.includes(id)).length;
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
      {sp.saved && <Notice>Role saved: {sp.saved}.</Notice>}
      {sp.accessSaved && <Notice>{sp.accessSaved === "1" ? "Access saved." : "No changes to save."}</Notice>}
      {sp.accessReset && <Notice>Every built-in role is back to its original access.</Notice>}
      {sp.roleDeleted && <Notice>Role deleted: {sp.roleDeleted}. Staff who had it lost that access.</Notice>}
      <Card id="access" className="scroll-mt-24">
        <CardHeader title="What each role can do" desc="Tick or untick to change what a built-in role can use, then press Save access. Staff with several roles get everything their roles allow. The Administrator always has everything; Staff & roles, Site settings, two-factor resets, member passwords, deletions and CSV exports stay with the Administrator only. Roles you make (in blue) are changed under Roles below." />
        <form action={saveRoleAccess}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line text-start">
                <th className="px-4 py-2 text-start font-semibold">Access</th>
                <th className="px-2 py-2 text-center text-xs font-semibold">{ROLE_LABELS.ADMIN}<div className="font-normal text-muted">always all</div></th>
                {EDITABLE_ROLES.map((r) => <th key={r} className="px-2 py-2 text-center text-xs font-semibold">{ROLE_LABELS[r].replace(/ \(.*\)$/, "")}{changedRoles.includes(r) && <div className="font-normal text-amber-700">changed</div>}</th>)}
                {customRoles.map((r) => <th key={r.id} className="px-2 py-2 text-center text-xs font-semibold text-brand-700">{r.name}</th>)}
              </tr></thead>
              <tbody>
                {AREAS.map((a) => (
                  <tr key={a.key} className="border-b border-line last:border-0">
                    <td className="px-4 py-2">{a.label}{a.desc && <span className="block text-xs text-muted">{a.desc}</span>}</td>
                    <td className="px-2 py-2 text-center"><Check className="mx-auto size-4 text-emerald-600" aria-label="Yes" /></td>
                    {EDITABLE_ROLES.map((r) => (
                      <td key={r} className="px-2 py-2 text-center">
                        <input type="checkbox" name={`role_${r}`} value={a.key} defaultChecked={areasOfRole(r, roleAccess).includes(a.key)} className="size-4 accent-brand-700" aria-label={`${ROLE_LABELS[r]}: ${a.label}`} />
                      </td>
                    ))}
                    {customRoles.map((r) => <td key={r.id} className="px-2 py-2 text-center">{accessFor([], r.areas).includes(a.key) ? <Check className="mx-auto size-4 text-brand-600" aria-label="Yes" /> : <span className="text-sand-300" aria-label="No">–</span>}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-line p-4">
            <SubmitButton size="sm">Save access</SubmitButton>
            {changedRoles.length > 0 && <SubmitButton size="sm" variant="ghost" formAction={resetRoleAccess} confirm="Put every built-in role back to its original access?"><RotateCcw className="size-4" /> Reset to original</SubmitButton>}
            <span className="text-xs text-muted">Changes apply to everyone with that role at their next page load.</span>
          </div>
        </form>
      </Card>
      <Card id="roles" className="scroll-mt-24">
        <CardHeader title="Roles" desc="Make your own roles (e.g. Vice President, Membership Officer): name them and tick what they can use. Then give them to staff under More roles in the list below." />
        <div className="space-y-3 p-5">
          {customRoles.length === 0 && <p className="text-sm text-muted">No roles made yet.</p>}
          {customRoles.map((r) => (
            <details key={r.id} className="rounded-xl border border-line">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-4 py-3">
                <span className="font-semibold">{r.name}</span>
                <span className="text-xs text-muted">{r.areas.length ? `${r.areas.length} area${r.areas.length > 1 ? "s" : ""}` : "no access yet"} · held by {holders(r.id)}</span>
              </summary>
              <div className="border-t border-line p-4">
                <RoleForm id={r.id} name={r.name} areas={r.areas} />
                <form action={deleteStaffRole} className="mt-3 border-t border-line pt-3">
                  <input type="hidden" name="id" value={r.id} />
                  <SubmitButton size="sm" variant="ghost" className="text-red-600" confirm={`Delete the role "${r.name}"? ${holders(r.id)} staff ${holders(r.id) === 1 ? "has" : "have"} it and will lose that access.`}><Trash2 className="size-4" /> Delete role</SubmitButton>
                </form>
              </div>
            </details>
          ))}
          <details className="rounded-xl border border-dashed border-brand-300">
            <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 font-semibold text-brand-700"><Plus className="size-4" /> New role</summary>
            <div className="border-t border-line p-4"><RoleForm /></div>
          </details>
        </div>
      </Card>
      <Card><CardHeader title="Add a staff account" /><div className="p-5"><StaffForm /></div></Card>
      <Card>
        <Table>
          <thead><tr><Th>Name</Th><Th>Title, role & access</Th><Th>Member record</Th><Th>Two-factor</Th><Th>Last login</Th><Th /></tr></thead>
          <tbody>
            {staff.map((u) => (
              <tr key={u.id}>
                <Td><div className="font-semibold">{u.name}</div><div className="text-xs text-muted">{u.email}</div>{u.title && <div className="mt-0.5 text-xs font-semibold text-brand-700">{u.title}</div>}<div className="mt-0.5 text-xs text-muted">{roleNames({ ...u, customRoleNames: u.customRoleIds.map((c) => customName.get(c)).filter((n): n is string => !!n) }).join(" · ")}</div></Td>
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
                      <details className="w-full" open={u.extraRoles.length + u.customRoleIds.length > 0 || u.role === "STAFF"}>
                        <summary className="cursor-pointer text-xs font-semibold text-brand-700">More roles{u.extraRoles.length + u.customRoleIds.length > 0 ? ` (${u.extraRoles.length + u.customRoleIds.length})` : ""}</summary>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 rounded-lg bg-sand-50 p-3 text-sm">
                          {builtIn.filter((r) => r !== u.role).map((r) => <label key={r} className="flex items-center gap-1.5"><input type="checkbox" name="extraRoles" value={r} defaultChecked={u.extraRoles.includes(r)} className="accent-brand-700" /> {ROLE_LABELS[r].replace(/ \(.*\)$/, "")}</label>)}
                          {customRoles.map((r) => <label key={r.id} className="flex items-center gap-1.5 font-medium text-brand-800"><input type="checkbox" name="customRoles" value={r.id} defaultChecked={u.customRoleIds.includes(r.id)} className="accent-brand-700" /> {r.name}</label>)}
                          <p className="w-full text-xs text-muted">Tick and press Save. They get everything these roles allow, on top of the main role.</p>
                        </div>
                      </details>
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

/** Name a role and tick what it can use. */
function RoleForm({ id, name = "", areas = [] }: { id?: string; name?: string; areas?: string[] }) {
  const groups = [["Admin portal", AREAS.filter((a) => a.portal === "admin")], ["Editorial portal", AREAS.filter((a) => a.portal === "editorial")]] as const;
  return (
    <form action={saveStaffRole} className="space-y-4">
      {id && <input type="hidden" name="id" value={id} />}
      <label className="block max-w-sm text-sm font-medium">Role name<Input name="name" defaultValue={name} required minLength={2} maxLength={40} placeholder="e.g. Membership Officer" className="mt-1.5" /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        {groups.map(([title, list]) => (
          <fieldset key={title} className="space-y-1.5">
            <legend className="mb-1 text-xs font-bold uppercase tracking-wider text-muted">{title}</legend>
            {list.map((a) => (
              <label key={a.key} className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="areas" value={a.key} defaultChecked={areas.includes(a.key)} className="mt-0.5 accent-brand-700" />
                <span>{a.label}{a.desc && <span className="block text-xs text-muted">{a.desc}</span>}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <SubmitButton size="sm">{id ? "Save role" : "Create role"}</SubmitButton>
    </form>
  );
}
