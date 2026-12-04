"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { str } from "@/lib/utils";

/*
 * Member groups (e.g. Executive committee): named lists of members, used to invite them to events.
 * Changing them needs "Members: edit records".
 */

const back = (q: string, hash = ""): never => redirect(`/admin/members/groups?${q}${hash}`);
const msg = (k: string, v: string) => `${k}=${encodeURIComponent(v)}`;

export async function saveGroup(fd: FormData) {
  const user = await requireAccess("membersEdit", "/admin/members/groups");
  const id = str(fd, "id");
  const name = str(fd, "name").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 60) back(msg("error", "Give the group a name (2–60 characters)."));
  const clash = await db.memberGroup.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) } });
  if (clash) back(msg("error", `There's already a group called "${clash.name}".`));
  const g = id ? await db.memberGroup.update({ where: { id }, data: { name } }) : await db.memberGroup.create({ data: { name } });
  await audit(user.id, id ? "group_rename" : "group_create", "MemberGroup", g.id, name);
  revalidatePath("/admin/members/groups");
  back(msg("saved", name), `#g-${g.id}`);
}

/** Add members by membership number (several at once: separated by spaces, commas or new lines). */
export async function addToGroup(fd: FormData) {
  const user = await requireAccess("membersEdit", "/admin/members/groups");
  const id = str(fd, "id");
  const g = await db.memberGroup.findUnique({ where: { id } });
  if (!g) back(msg("error", "Group not found."));
  const raw = str(fd, "numbers").toUpperCase().split(/[\s,;]+/).filter(Boolean);
  const nos = raw.map((n) => (/^\d+$/.test(n) ? `MHPU-${n.padStart(4, "0")}` : n));
  const ids = [...new Set(fd.getAll("memberIds").map(String).filter(Boolean))];
  if (!nos.length && !ids.length) back(msg("error", "Search for a member and pick them first."), `#g-${id}`);
  const found = await db.member.findMany({ where: { OR: [{ membershipNo: { in: nos } }, { id: { in: ids } }] }, select: { id: true, membershipNo: true } });
  const missing = nos.filter((n) => !found.some((m) => m.membershipNo === n));
  const memberIds = [...new Set([...g!.memberIds, ...found.map((m) => m.id)])];
  await db.memberGroup.update({ where: { id }, data: { memberIds } });
  if (found.length) await audit(user.id, "group_add", "MemberGroup", id, `${g!.name}: +${found.map((m) => m.membershipNo).join(", ")}`);
  revalidatePath("/admin/members/groups");
  back([found.length ? msg("saved", `${g!.name}: ${found.length} added`) : "", missing.length ? msg("error", `Not found: ${missing.join(", ")}`) : ""].filter(Boolean).join("&"), `#g-${id}`);
}

export async function removeFromGroup(fd: FormData) {
  const user = await requireAccess("membersEdit", "/admin/members/groups");
  const id = str(fd, "id");
  const memberId = str(fd, "memberId");
  const g = await db.memberGroup.findUnique({ where: { id } });
  if (!g) back(msg("error", "Group not found."));
  await db.memberGroup.update({ where: { id }, data: { memberIds: g!.memberIds.filter((m) => m !== memberId) } });
  await audit(user.id, "group_remove", "MemberGroup", id, `${g!.name}: −${memberId}`);
  revalidatePath("/admin/members/groups");
  back(msg("saved", `${g!.name}: 1 removed`), `#g-${id}`);
}

export async function deleteGroup(fd: FormData) {
  const user = await requireAccess("membersEdit", "/admin/members/groups");
  const id = str(fd, "id");
  const g = await db.memberGroup.findUnique({ where: { id } });
  if (!g) back("");
  // Events that invited this group keep their other choices.
  const events = await db.event.findMany({ where: { inviteGroups: { has: `GROUP:${id}` } }, select: { id: true, inviteGroups: true } });
  await db.$transaction([
    ...events.map((e) => db.event.update({ where: { id: e.id }, data: { inviteGroups: e.inviteGroups.filter((t) => t !== `GROUP:${id}`) } })),
    db.memberGroup.delete({ where: { id } }),
  ]);
  await audit(user.id, "group_delete", "MemberGroup", id, `${g!.name} (${g!.memberIds.length} members, used by ${events.length} events)`);
  revalidatePath("/admin/members/groups");
  back(msg("deleted", g!.name));
}
