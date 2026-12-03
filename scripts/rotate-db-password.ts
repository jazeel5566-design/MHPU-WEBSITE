/*
 * After resetting the database password in Supabase:
 *   1. paste the new password after SUPABASE_DB_PASSWORD= in .secrets/production.env and save
 *   2. npx tsx scripts/rotate-db-password.ts
 * It puts the new password into DATABASE_URL and DIRECT_URL in that file, checks that both
 * connect, then copies each one to the clipboard (macOS) for pasting into Vercel.
 * Nothing secret is printed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { PrismaClient } from "@prisma/client";

const FILE = process.env.ROTATE_FILE ?? ".secrets/production.env";

function read() {
  const lines = readFileSync(FILE, "utf8").split("\n");
  const get = (k: string) => lines.find((l) => l.startsWith(k + "="))?.slice(k.length + 1).trim().replace(/^["']|["']$/g, "");
  return { lines, get };
}

async function works(url: string) {
  const db = new PrismaClient({ datasources: { db: { url } } });
  try { await db.$queryRawUnsafe("select 1"); return true; } catch { return false; } finally { await db.$disconnect(); }
}

async function main() {
  const { lines, get } = read();
  const pw = get("SUPABASE_DB_PASSWORD");
  if (!pw) throw new Error("SUPABASE_DB_PASSWORD is empty in " + FILE);
  const out = [...lines];
  const urls: Record<string, string> = {};
  for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
    const old = get(key);
    if (!old) throw new Error(`${key} is missing in ${FILE}`);
    const u = new URL(old);
    u.password = encodeURIComponent(pw);
    urls[key] = u.toString();
    const i = out.findIndex((l) => l.startsWith(key + "="));
    out[i] = `${key}="${urls[key]}"`; // quoted: the address contains "&", which breaks `. production.env` otherwise
  }
  for (const key of Object.keys(urls)) {
    process.stdout.write(`Checking ${key} with the new password… `);
    if (!(await works(urls[key]))) {
      console.log("FAILED.\nThe file was not changed. Check the password was pasted exactly (no spaces) and that the reset in Supabase finished.");
      process.exit(1);
    }
    console.log("works.");
  }
  writeFileSync(FILE, out.join("\n"), { mode: 0o600 });
  console.log(`Saved both addresses in ${FILE}.\n`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  for (const key of Object.keys(urls)) {
    execFileSync("pbcopy", { input: urls[key] });
    await rl.question(`${key} is now on your clipboard. Paste it into Vercel → ${key} → Edit, save, then press Enter here… `);
  }
  execFileSync("pbcopy", { input: " " }); // an empty copy leaves the old text on macOS
  rl.close();
  console.log("\nDone (clipboard cleared). Now redeploy in Vercel.");
}

main().catch((e) => { console.error(e.message); process.exit(1); });
