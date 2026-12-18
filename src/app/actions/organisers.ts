"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/utils";

/*
 * Organisers: members who follow up a list of assigned members (status, dues owed, phone).
 * They see these on "My members" in their member area. Each member has at most one organiser;
 * assigning a member to a new organiser moves them. Changing this needs the "Organisers" access.
 */

const PAGE = "/admin/members/organisers";
const back = (q: string, hash = ""): never => redirect(`${PAGE}?${q}${hash}`);
const msg = (k: string, v: string) => `${k}=${encodeURIComponent(v)}`;
const refresh = () => { revalidatePath(PAGE); revalidatePath("/members", "layout"); };

/** Make a member an organiser (picked by search on the Organisers page). */
export async function addOrganiser(fd: FormData) {
  const user = await requireAccess("organisers", PAGE);
  const id = fd.getAll("memberIds").map(String).find(Boolean) ?? str(fd, "memberId");
  const m = id ? await db.member.findUnique({ where: { id }, select: { id: true, fullName: true, membershipNo: true, status: true, isOrganiser: true } }) : null;
  if (!m) back(msg("error", "Search for a member and pick them first."));
  if (m!.status !== "ACTIVE") back(msg("error", `${m!.fullName} isn't an active member, so they can't be an organiser.`));
  if (!m!.isOrganiser) {
    await db.member.update({ where: { id: m!.id }, data: { isOrganiser: true } });
    await audit(user.id, "organiser_add", "Member", m!.id, m!.membershipNo);
  }
  refresh();
  back(msg("saved", `${m!.fullName} is now an organiser. Choose their members below. To move some from the other organisers, use “Tick a fair share”, or pick an organiser under “Show”.`) + `&to=${m!.id}&new=1`, "#assign");
}

/** Stop someone being an organiser. Their members are left without an organiser. */
export async function removeOrganiser(fd: FormData) {
  const user = await requireAccess("organisers", PAGE);
  const id = str(fd, "id");
  const m = await db.member.findUnique({ where: { id }, select: { id: true, fullName: true, membershipNo: true } });
  if (!m) back(msg("error", "Organiser not found."));
  const [freed] = await db.$transaction([
    db.member.updateMany({ where: { organiserId: id }, data: { organiserId: null } }),
    db.member.update({ where: { id }, data: { isOrganiser: false } }),
  ]);
  await audit(user.id, "organiser_remove", "Member", id, `${m!.membershipNo} (${freed.count} members unassigned)`);
  refresh();
  back(msg("saved", `${m!.fullName} is no longer an organiser.`));
}

/** Assign members to an organiser (several at once). Members who had another organiser move to this one. */
export async function assignToOrganiser(fd: FormData) {
  const user = await requireAccess("organisers", PAGE);
  const id = str(fd, "id");
  const o = await db.member.findUnique({ where: { id }, select: { id: true, fullName: true, isOrganiser: true } });
  if (!o?.isOrganiser) back(msg("error", "Organiser not found."));
  const ids = [...new Set(fd.getAll("memberIds").map(String).filter((x) => x && x !== id))];
  if (!ids.length) back(msg("error", "Tick the members to assign first."), "#assign");
  const found = await db.member.findMany({ where: { id: { in: ids } }, select: { id: true, membershipNo: true, organiserId: true, organiser: { select: { fullName: true } } } });
  const movedFrom = found.filter((m) => m.organiserId && m.organiserId !== id);
  const moved = movedFrom.length;
  await db.member.updateMany({ where: { id: { in: found.map((m) => m.id) } }, data: { organiserId: id } });
  await audit(user.id, "organiser_assign", "Member", id, `${o!.fullName}: +${found.map((m) => m.membershipNo + (movedFrom.includes(m) ? ` (from ${m.organiser!.fullName})` : "")).join(", ")}`);
  refresh();
  // Moved from inside another organiser's list: stay on that list.
  const from = str(fd, "from");
  if (/^[\w-]+$/.test(from)) back(msg("saved", `${found.length} member${found.length === 1 ? "" : "s"} moved to ${o!.fullName}.`) + `&open=${from}`, `#o-${from}`);
  back(msg("saved", `${o!.fullName}: ${found.length} added${moved ? ` (${moved} moved from another organiser)` : ""}`) + `&to=${id}`, `#o-${id}`);
}

export async function unassignFromOrganiser(fd: FormData) {
  const user = await requireAccess("organisers", PAGE);
  const memberId = str(fd, "memberId");
  const m = await db.member.findUnique({ where: { id: memberId }, select: { id: true, membershipNo: true, organiserId: true, organiser: { select: { fullName: true } } } });
  if (!m?.organiserId) back(msg("error", "That member has no organiser."));
  await db.member.update({ where: { id: memberId }, data: { organiserId: null } });
  await audit(user.id, "organiser_unassign", "Member", m!.organiserId!, `${m!.organiser?.fullName}: −${m!.membershipNo}`);
  refresh();
  back(msg("saved", `${m!.organiser?.fullName}: 1 removed`), `#o-${m!.organiserId}`);
}
