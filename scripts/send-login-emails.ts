/*
 * One-time: email each imported member their sign-in details and the dues start date, from info@mhpu.org via Brevo.
 * Reads .secrets/members-register-logins.tsv (temporary passwords) and the live database. Needs BREVO_API_KEY.
 *   npx tsx scripts/send-login-emails.ts                    → dry run: who gets what, who is skipped (no passwords shown)
 *   npx tsx scripts/send-login-emails.ts --test someone@x   → one sample email with made-up details
 *   npx tsx scripts/send-login-emails.ts --send             → send to everyone (safe to re-run: skips those already sent)
 * Rules:
 *  - only when the file's login is still that member's active login (e.g. a login later replaced by a staff login is skipped);
 *  - members who already chose their own password get the email without a password;
 *  - logins without a real email address (…@no-email.invalid) are skipped and listed for SMS/the office.
 * Results go to .secrets/login-emails-report.tsv (no passwords).
 */
import { readFileSync, existsSync, appendFileSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const LOGINS = ".secrets/members-register-logins.tsv";
const REPORT = ".secrets/login-emails-report.tsv";
const SENDER = { name: "MHPU", email: "info@mhpu.org" };
const SUBJECT = "Your MHPU member account is ready";
const args = process.argv.slice(2);
const SEND = args.includes("--send");
const TEST_TO = args.includes("--test") ? args[args.indexOf("--test") + 1] : null;

type Mail = { to: string; name: string; membershipNo: string; password: string | null };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function render(m: Mail) {
  const pwText = m.password
    ? `Temporary password: ${m.password}\n\nAfter signing in you'll be asked to choose your own password. Please keep it private.`
    : `Password: the one you chose (you've already set your own password).`;
  const text = `Dear ${m.name},

Your MHPU member account is ready. Sign in at https://mhpu.org/login

Username: ${m.membershipNo} (your membership number)
${pwText}

Dues: Please start paying your monthly dues of MVR 100 from January 2027 to activate your membership. The bank details are on the Dues & payments page after you sign in.

Maldives Health Professionals Union
info@mhpu.org`;
  const pwHtml = m.password
    ? `Temporary password: <b style="font-family:monospace;font-size:16px">${esc(m.password)}</b></p><p>After signing in you'll be asked to choose your own password. Please keep it private.`
    : `Password: the one you chose (you've already set your own password).`;
  const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2937;max-width:560px">
<p>Dear ${esc(m.name)},</p>
<p>Your MHPU member account is ready. Sign in at <a href="https://mhpu.org/login">mhpu.org/login</a></p>
<p>Username: <b style="font-family:monospace;font-size:16px">${esc(m.membershipNo)}</b> (your membership number)<br>${pwHtml}</p>
<p><b>Dues:</b> Please start paying your monthly dues of MVR 100 from <b>January 2027</b> to activate your membership. The bank details are on the Dues &amp; payments page after you sign in.</p>
<p>Maldives Health Professionals Union<br><a href="mailto:info@mhpu.org">info@mhpu.org</a></p>
</body></html>`;
  return { text, html };
}

async function send(m: Mail) {
  const key = process.env.BREVO_API_KEY;
  if (!key) throw new Error("BREVO_API_KEY is not set in .secrets/production.env");
  const { text, html } = render(m);
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: SENDER, replyTo: SENDER, to: [{ email: m.to, name: m.name }], subject: SUBJECT, textContent: text, htmlContent: html, tags: ["login-details"] }),
  });
  const body = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string; code?: string };
  if (!res.ok) return { ok: false, info: `${res.status} ${body.code ?? ""} ${body.message ?? ""}`.trim() };
  return { ok: true, info: body.messageId ?? "" };
}

async function main() {
  if (TEST_TO) {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(TEST_TO)) throw new Error("Give an email address after --test");
    const r = await send({ to: TEST_TO, name: "Test Member", membershipNo: "MHPU-0000", password: "abcde-fghjk" });
    console.log(r.ok ? `Test email sent to ${TEST_TO}.` : `Failed: ${r.info}`);
    return;
  }

  const db = new PrismaClient();
  const rows = readFileSync(LOGINS, "utf8").trim().split("\n").slice(1).map((l) => l.split("\t"));
  const members = await db.member.findMany({
    where: { membershipNo: { in: rows.map((r) => r[0]) } },
    select: { membershipNo: true, fullName: true, user: { select: { email: true, active: true, mustChangePassword: true } } },
  });
  const byNo = new Map(members.map((m) => [m.membershipNo, m]));
  const done = new Set(existsSync(REPORT) ? readFileSync(REPORT, "utf8").split("\n").filter((l) => l.split("\t")[2] === "sent").map((l) => l.split("\t")[0]) : []);

  const mails: Mail[] = [];
  const skipped: string[] = [];
  for (const [no, , , loginEmail, pw] of rows) {
    const m = byNo.get(no);
    if (!m?.user) { skipped.push(`${no}\tno member or login found`); continue; }
    if (m.user.email !== loginEmail || !m.user.active) { skipped.push(`${no}\tthis login is no longer the member's active login`); continue; }
    if (loginEmail.endsWith(".invalid")) { skipped.push(`${no}\tno email address on file`); continue; }
    if (done.has(no)) continue;
    mails.push({ to: loginEmail, name: m.fullName, membershipNo: no, password: m.user.mustChangePassword ? pw : null });
  }

  const withPw = mails.filter((m) => m.password).length;
  console.log(`${rows.length} logins in the file · ${done.size} already emailed · ${mails.length} to send now (${withPw} with a temporary password, ${mails.length - withPw} without — they set their own) · ${skipped.length} skipped`);
  const reasons = skipped.reduce<Record<string, number>>((a, s) => ((a[s.split("\t")[1]] = (a[s.split("\t")[1]] ?? 0) + 1), a), {});
  for (const [r, n] of Object.entries(reasons)) console.log(`  skipped — ${r}: ${n}`);
  writeFileSync(".secrets/login-emails-skipped.tsv", "membershipNo\treason\n" + skipped.join("\n") + "\n", { mode: 0o600 });

  if (!SEND) {
    console.log(`\nDry run — nothing sent. Skipped members listed in .secrets/login-emails-skipped.tsv. Add --send to send.`);
    await db.$disconnect();
    return;
  }
  if (mails.length > 290) { console.log("More than 290 emails: the free Brevo plan allows 300 a day. Stopping."); process.exit(1); }

  if (!existsSync(REPORT)) writeFileSync(REPORT, "membershipNo\temail\tstatus\tdetail\ttime\n", { mode: 0o600 });
  let sent = 0, failed = 0;
  for (const m of mails) {
    const r = await send(m);
    appendFileSync(REPORT, [m.membershipNo, m.to, r.ok ? "sent" : "failed", r.info, new Date().toISOString()].join("\t") + "\n");
    r.ok ? sent++ : failed++;
    if (!r.ok) console.log(`  ${m.membershipNo}: failed (${r.info})`);
    if (!r.ok && /unauthori|not allowed|ip/i.test(r.info) && sent === 0) { console.log("Stopping: Brevo refused the first email. Check the message above."); break; }
    await new Promise((res) => setTimeout(res, 250));
  }
  console.log(`\nDone: ${sent} sent, ${failed} failed. Details in ${REPORT}.`);
  await db.$disconnect();
}

main().catch((e) => { console.error(e.message); process.exit(1); });
