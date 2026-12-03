/*
 * One-time: make members who are still on the temporary password from the import
 * (or from approval / an admin reset) choose their own password at their next sign-in.
 * Run AFTER `prisma db push` has added User.mustChangePassword.
 *   npx tsx scripts/require-new-password.ts           → dry run: shows the count only
 *   npx tsx scripts/require-new-password.ts --write   → turns it on for those members
 * A member counts as "still on a temporary password" if they never changed their password
 * themselves (no change_password entry of their own in the audit log). Staff are not touched.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const WRITE = process.argv.includes("--write");

async function main() {
  const changed = await db.auditLog.findMany({ where: { action: "change_password" }, select: { userId: true }, distinct: ["userId"] });
  const changedIds = changed.map((c) => c.userId).filter((id): id is string => !!id);
  const where = { role: "MEMBER", mustChangePassword: false, id: { notIn: changedIds } };
  const users = await db.user.findMany({ where, select: { id: true, lastLoginAt: true } });
  const signedIn = users.filter((u) => u.lastLoginAt).length;
  console.log(`${users.length} member logins still on a temporary password (${signedIn} have signed in before, ${users.length - signedIn} never).`);
  console.log(`${changedIds.length} logins already chose their own password and are left alone.`);
  if (!WRITE) { console.log("\nDry run — nothing changed. Add --write to turn it on."); return; }
  const r = await db.user.updateMany({ where: { id: { in: users.map((u) => u.id) } }, data: { mustChangePassword: true } });
  console.log(`\nDone: ${r.count} members will be asked to choose a new password at their next sign-in.`);
}

main().finally(() => db.$disconnect());
