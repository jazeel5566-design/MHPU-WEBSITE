import "server-only";
import { db } from "./db";
import { accessFor, rolesOf, type AreaKey } from "./access";

/** Ids of active staff logins that have this access area (from any of their roles, custom ones included). */
export async function staffIdsWithAccess(area: AreaKey): Promise<string[]> {
  const [users, custom] = await Promise.all([
    db.user.findMany({ where: { active: true, role: { not: "MEMBER" } }, select: { id: true, role: true, extraRoles: true, customRoleIds: true } }),
    db.staffRole.findMany({ select: { id: true, areas: true } }),
  ]);
  const areasOf = new Map(custom.map((r) => [r.id, r.areas]));
  return users.filter((u) => accessFor(rolesOf(u), u.customRoleIds.flatMap((id) => areasOf.get(id) ?? [])).includes(area)).map((u) => u.id);
}
