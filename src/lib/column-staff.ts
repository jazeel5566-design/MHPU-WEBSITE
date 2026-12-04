import "server-only";
import { db } from "./db";
import { ROLE_LABELS, type Role } from "./constants";
import { staffIdsWithAccess } from "@/lib/staff-access";

/** People who can be picked as a column's writers: active staff with editorial access, plus anyone already writing for it. */
export async function writerOptions(currentIds: string[] = []) {
  const users = await db.user.findMany({
    where: { OR: [{ id: { in: await staffIdsWithAccess("write") } }, { id: { in: currentIds } }] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, role: true },
  });
  return users.map((u) => ({ id: u.id, name: u.name, role: ROLE_LABELS[u.role as Role]?.replace(/ \(.*\)$/, "") ?? u.role }));
}
