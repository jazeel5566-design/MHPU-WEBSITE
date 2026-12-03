/*
 * Safety net: turn on row-level security (RLS) for every table in the `mhpu` schema.
 * No policies are added, so Supabase's public keys (anon / authenticated) can read nothing
 * even if the schema is ever exposed to the Supabase API by mistake.
 * The website is unaffected: it connects as `postgres`, which owns the tables and bypasses RLS.
 * Safe to run again; run it after every `prisma db push` that adds a table.
 *   npx tsx scripts/enable-rls.ts           → dry run: lists tables without RLS
 *   npx tsx scripts/enable-rls.ts --write   → turns RLS on for them
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const WRITE = process.argv.includes("--write");

async function main() {
  const [me] = await db.$queryRawUnsafe<{ user: string; bypass: boolean }[]>(
    `select current_user as "user", rolbypassrls as bypass from pg_roles where rolname = current_user`,
  );
  if (!me.bypass) throw new Error(`The site's database login (${me.user}) doesn't bypass RLS: turning it on would hide the data from the website. Stopping.`);
  const tables = await db.$queryRawUnsafe<{ name: string; rls: boolean }[]>(
    `select c.relname as name, c.relrowsecurity as rls from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'mhpu' and c.relkind in ('r', 'p') order by 1`,
  );
  const off = tables.filter((t) => !t.rls);
  console.log(`${tables.length} tables in mhpu · ${tables.length - off.length} already protected · ${off.length} without RLS`);
  if (!off.length) return;
  if (!WRITE) { console.log(off.map((t) => `  ${t.name}`).join("\n") + "\n\nDry run — nothing changed. Add --write to turn RLS on."); return; }
  for (const t of off) await db.$executeRawUnsafe(`alter table mhpu."${t.name.replace(/"/g, '""')}" enable row level security`);
  console.log(`Done: RLS turned on for ${off.length} tables.`);
}

main().finally(() => db.$disconnect());
