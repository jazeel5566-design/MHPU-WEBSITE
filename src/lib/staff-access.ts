import "server-only";
import { cache } from "react";
import { db } from "./db";
import { accessFor, parseRoleAccess, rolesOf, type AreaKey, type RoleAccess } from "./access";

/** Setting that holds the admin's changes to built-in roles' access (JSON: role → areas). */
export const ROLE_ACCESS_KEY = "roleAccess";

/** The admin's changes to built-in roles' access; read once per request. */
export const getRoleAccess = cache(async (): Promise<RoleAccess> =>
  parseRoleAccess((await db.setting.findUnique({ where: { key: ROLE_ACCESS_KEY } }))?.value));

type StaffLike = { role: string; extraRoles?: string[] | null; customRoleIds?: string[] | null };

/** Everything this login can do, from all its roles (built-in, with the admin's changes, and custom). */
export async function accessOfUser(u: StaffLike, custom?: { areas: string[] }[]): Promise<AreaKey[]> {
  if (u.role === "MEMBER") return [];
  const ids = u.customRoleIds ?? [];
  const roles = custom ?? (ids.length ? await db.staffRole.findMany({ where: { id: { in: ids } }, select: { areas: true } }) : []);
  return accessFor(rolesOf(u), roles.flatMap((r) => r.areas), await getRoleAccess());
}

/** The login with its access worked out, for homeFor() and other checks outside a page. */
export async function withAccess<T extends StaffLike>(u: T): Promise<T & { access: AreaKey[] }> {
  return { ...u, access: await accessOfUser(u) };
}

/** Ids of active staff logins that have this access area (from any of their roles, custom ones included). */
export async function staffIdsWithAccess(area: AreaKey): Promise<string[]> {
  const [users, custom, changes] = await Promise.all([
    db.user.findMany({ where: { active: true, role: { not: "MEMBER" } }, select: { id: true, role: true, extraRoles: true, customRoleIds: true } }),
    db.staffRole.findMany({ select: { id: true, areas: true } }),
    getRoleAccess(),
  ]);
  const areasOf = new Map(custom.map((r) => [r.id, r.areas]));
  return users.filter((u) => accessFor(rolesOf(u), u.customRoleIds.flatMap((id) => areasOf.get(id) ?? []), changes).includes(area)).map((u) => u.id);
}
