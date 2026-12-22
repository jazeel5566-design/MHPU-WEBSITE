import "server-only";
import { db } from "./db";
import { getSettings } from "./settings";
import { normaliseMvMobile } from "./phone";

/*
 * SMS sending with three drivers:
 *  - TEST: nothing is sent; messages are logged with status TEST (safe for trying things out).
 *  - MSGOWL: Message Owl REST API (https://msgowl.com/docs). Env: MSGOWL_API_KEY (an access key
 *    with message.write, made in the Message Owl console) and MSGOWL_SENDER_ID (the approved
 *    sender name, e.g. MHPU). Message Owl accepts 50 sends a minute, so sends are paced; the
 *    same text to many people goes as one send.
 *  - DHIRAAGU: Dhiraagu Bulk SMS XML gateway (as used by the community SDKs
 *    dash8x/dhiraagu-sms and ronguagency/sms). Credentials from env:
 *      DHIRAAGU_SMS_USERNAME (usually your approved sender name)
 *      DHIRAAGU_SMS_PASSWORD
 *      DHIRAAGU_SMS_URL (optional, default https://bulksms.dhiraagu.com.mv/partners/xmlMessage.jsp)
 *    Confirm the endpoint with Dhiraagu Business when your Bulk SMS account is opened.
 */

export type SmsKind = "MANUAL" | "DUES_UPCOMING" | "DUES_OVERDUE" | "MEETING" | "PAYMENT_RECEIPT" | "NOTICE" | "LOGIN_DETAILS" | "DUES_MONTHLY";
/** DEFERRED: not tried because the time allowed ran out (not logged, so reminders retry next run). */
export type SmsResult = { ok: boolean; status: "SENT" | "FAILED" | "TEST" | "DEFERRED"; providerRef?: string; error?: string };
type Provider = "TEST" | "DHIRAAGU" | "MSGOWL";
const providerOf = (v: string): Provider => (v === "DHIRAAGU" || v === "MSGOWL" ? v : "TEST");

// ─── Message Owl ────────────────────────────────────────────────────
const MSGOWL_PER_MINUTE = 45; // their limit is 50 sends a minute per account; keep a margin
const msgowlSends: number[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DEFERRED: SmsResult = { ok: false, status: "DEFERRED", error: "Not sent yet: Message Owl allows 50 sends a minute." };

/** Wait for a free send slot; false if that would pass `deadline`. */
async function msgowlSlot(deadline?: number) {
  for (;;) {
    const now = Date.now();
    while (msgowlSends.length && now - msgowlSends[0] >= 60_000) msgowlSends.shift();
    if (msgowlSends.length < MSGOWL_PER_MINUTE) { msgowlSends.push(now); return true; }
    const wait = 60_000 - (now - msgowlSends[0]) + 100;
    if (deadline && now + wait > deadline) return false;
    await sleep(wait);
  }
}

/** One send to one or more numbers (all get the same text). */
async function sendMsgOwl(to: string[], body: string, deadline?: number): Promise<SmsResult> {
  const key = process.env.MSGOWL_API_KEY, sender = process.env.MSGOWL_SENDER_ID;
  if (!key || !sender) return { ok: false, status: "FAILED", error: "Message Owl is not configured (MSGOWL_API_KEY / MSGOWL_SENDER_ID)." };
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!(await msgowlSlot(deadline))) return DEFERRED;
    try {
      const res = await fetch(process.env.MSGOWL_URL || "https://rest.msgowl.com/messages", {
        method: "POST",
        headers: { Authorization: `AccessKey ${key}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ recipients: to.join(","), sender_id: sender, body }),
        signal: AbortSignal.timeout(15000),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: number | string; message?: string; retry_after?: number };
      if (res.status === 429) {
        const wait = Math.min(60, Math.max(1, Number(data.retry_after) || 30)) * 1000;
        if (deadline && Date.now() + wait > deadline) return DEFERRED;
        await sleep(wait);
        continue;
      }
      if (res.ok && data.id != null) return { ok: true, status: "SENT", providerRef: String(data.id) };
      const why = res.status === 401 ? "the access key was refused" : data.message || `HTTP ${res.status}`;
      return { ok: false, status: "FAILED", error: `Message Owl error: ${why}` };
    } catch (e) {
      return { ok: false, status: "FAILED", error: `Could not reach Message Owl: ${(e as Error).message}` };
    }
  }
  return { ok: false, status: "FAILED", error: "Message Owl is busy (too many requests). Try again in a few minutes." };
}


const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

async function sendDhiraagu(to: string, body: string): Promise<SmsResult> {
  const user = process.env.DHIRAAGU_SMS_USERNAME, pass = process.env.DHIRAAGU_SMS_PASSWORD;
  if (!user || !pass) return { ok: false, status: "FAILED", error: "Dhiraagu SMS credentials are not configured (DHIRAAGU_SMS_USERNAME / DHIRAAGU_SMS_PASSWORD)." };
  const url = process.env.DHIRAAGU_SMS_URL || "https://bulksms.dhiraagu.com.mv/partners/xmlMessage.jsp";
  const xml = `<?xml version="1.0" encoding="UTF-8" ?>
<TELEMESSAGE><TELEMESSAGE_CONTENT><MESSAGE>
<MESSAGE_INFORMATION><SUBJECT></SUBJECT></MESSAGE_INFORMATION>
<USER_FROM><CIML><NAML><LOGIN_DETAILS><USER_NAME>${xmlEscape(user)}</USER_NAME><PASSWORD>${xmlEscape(pass)}</PASSWORD></LOGIN_DETAILS></NAML></CIML></USER_FROM>
<MESSAGE_CONTENT><TEXT_MESSAGE><MESSAGE_INDEX>0</MESSAGE_INDEX><TEXT>${xmlEscape(body)}</TEXT></TEXT_MESSAGE></MESSAGE_CONTENT>
<USER_TO><CIML><DEVICE_INFORMATION><DEVICE_TYPE DEVICE_TYPE="SMS"/><DEVICE_VALUE>${to}</DEVICE_VALUE></DEVICE_INFORMATION></CIML></USER_TO>
</MESSAGE></TELEMESSAGE_CONTENT><VERSION>1.6</VERSION></TELEMESSAGE>`;
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/xml" }, body: xml, signal: AbortSignal.timeout(15000) });
    const text = await res.text();
    const status = /<RESPONSE_STATUS>\s*(\d+)\s*<\/RESPONSE_STATUS>/.exec(text)?.[1];
    const desc = /<RESPONSE_STATUS_DESC>([^<]*)<\/RESPONSE_STATUS_DESC>/.exec(text)?.[1];
    const id = /<MESSAGE_ID>\s*([^<\s]+)\s*<\/MESSAGE_ID>/.exec(text)?.[1];
    if (res.ok && (status === "100" || status === "0")) return { ok: true, status: "SENT", providerRef: id };
    return { ok: false, status: "FAILED", error: `Dhiraagu error ${status ?? res.status}${desc ? `: ${desc}` : ""}` };
  } catch (e) {
    return { ok: false, status: "FAILED", error: `Could not reach Dhiraagu SMS: ${(e as Error).message}` };
  }
}

/** The chosen provider's login is set in Vercel. */
export const providerConfigured = (provider: string) =>
  provider === "MSGOWL" ? !!process.env.MSGOWL_API_KEY && !!process.env.MSGOWL_SENDER_ID
    : provider === "DHIRAAGU" ? !!process.env.DHIRAAGU_SMS_USERNAME && !!process.env.DHIRAAGU_SMS_PASSWORD : false;

/** SMS really works on this site: switched on, a real provider chosen, and its login set. Until then SMS choices stay hidden. */
export async function smsReady() {
  const s = await getSettings();
  return s.smsEnabled === "true" && providerConfigured(s.smsProvider);
}

/** Check the Message Owl key and sender name without sending anything: balance, and the sender name's status. */
export async function checkMsgOwl(): Promise<{ ok: boolean; lines: string[] }> {
  const key = process.env.MSGOWL_API_KEY, sender = process.env.MSGOWL_SENDER_ID;
  if (!key || !sender) return { ok: false, lines: [`Not set up in Vercel yet: ${[!key && "MSGOWL_API_KEY", !sender && "MSGOWL_SENDER_ID"].filter(Boolean).join(" and ")}.`] };
  const base = (process.env.MSGOWL_URL || "https://rest.msgowl.com/messages").replace(/\/messages$/, "");
  const get = async (path: string) => {
    try {
      const res = await fetch(base + path, { headers: { Authorization: `AccessKey ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(15000), cache: "no-store" });
      return { status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
    } catch (e) { return { status: 0, data: { message: (e as Error).message } }; }
  };
  const [bal, heads] = await Promise.all([get("/balance"), get("/sms_headers")]);
  if (bal.status === 0) return { ok: false, lines: [`Could not reach Message Owl: ${bal.data.message}`] };
  if (bal.status === 401 && heads.status === 401) return { ok: false, lines: ["Message Owl refused the access key. Check MSGOWL_API_KEY in Vercel (copy it again from the Message Owl console)."] };
  const lines: string[] = [];
  lines.push(bal.status === 200 ? `Balance: ${bal.data.balance}` : "Balance: not shown (the key doesn't have the “account.balance.read” permission; that's fine for sending).");
  const list = Array.isArray(heads.data) ? heads.data : Array.isArray(heads.data.data) ? heads.data.data : null;
  if (heads.status === 200 && list) {
    const mine = (list as { name?: string; status?: string }[]).find((h) => (h.name ?? "").toLowerCase() === sender.toLowerCase());
    lines.push(mine ? `Sender name “${sender}”: ${mine.status ?? "status unknown"}` : `Sender name “${sender}” wasn't found in this Message Owl account. Check MSGOWL_SENDER_ID matches it exactly.`);
    return { ok: !!mine && /approved|active/i.test(mine.status ?? ""), lines };
  }
  lines.push(`Sender name “${sender}”: can't be checked (the key doesn't have the “sms_headers.read” permission). Send a test SMS to your own number to be sure.`);
  return { ok: bal.status === 200, lines };
}

/** logBody: what the SMS log keeps instead of the text sent (e.g. with the password hidden). */
type Log = { to: string; body: string; logBody?: string; kind?: SmsKind; memberId?: string | null; sentById?: string | null; batchId?: string };
async function logSms(m: Log, provider: Provider, r: SmsResult) {
  if (r.status === "DEFERRED") return;
  await db.smsMessage.create({
    data: { to: normaliseMvMobile(m.to) ?? m.to, body: m.logBody ?? m.body, kind: m.kind ?? "MANUAL", status: r.status, provider, providerRef: r.providerRef, error: r.error, memberId: m.memberId ?? null, sentById: m.sentById ?? null, batchId: m.batchId },
  });
}

/** Send one SMS and log it. `to` may be any phone format; non-Maldivian numbers are rejected.
 *  With `deadline` (a time in ms), a send that would have to wait past it is DEFERRED instead. */
export async function sendSms(opts: Log & { deadline?: number }) {
  const s = await getSettings();
  const provider = providerOf(s.smsProvider);
  const to = normaliseMvMobile(opts.to);
  let result: SmsResult;
  if (s.smsEnabled !== "true") result = { ok: false, status: "FAILED", error: "SMS is switched off in Site settings." };
  else if (!to) result = { ok: false, status: "FAILED", error: "Not a valid Maldivian mobile number." };
  else if (provider === "TEST") result = { ok: true, status: "TEST" };
  else if (provider === "MSGOWL") result = await sendMsgOwl([to], opts.body, opts.deadline);
  else result = await sendDhiraagu(to, opts.body);
  await logSms(opts, provider, result);
  return result;
}

/** Fill {placeholders} in a template. Unknown placeholders are left as-is. */
export function fillTemplate(tpl: string, vars: Record<string, string>) {
  return tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}

/** Send to many recipients and log each. With Message Owl, people getting the same text share one send. */
export async function sendBulk(items: { to: string; body: string; memberId?: string | null }[], opts: { kind?: SmsKind; sentById?: string | null; batchId: string; deadline?: number }) {
  const s = await getSettings();
  let sent = 0, failed = 0, test = 0, deferred = 0;
  const count = (r: SmsResult, n = 1) => { if (r.status === "SENT") sent += n; else if (r.status === "TEST") test += n; else if (r.status === "DEFERRED") deferred += n; else failed += n; };
  const meta = { kind: opts.kind, sentById: opts.sentById, batchId: opts.batchId };
  if (providerOf(s.smsProvider) === "MSGOWL" && s.smsEnabled === "true") {
    const groups = new Map<string, typeof items>();
    for (const it of items) {
      if (!normaliseMvMobile(it.to)) { const r: SmsResult = { ok: false, status: "FAILED", error: "Not a valid Maldivian mobile number." }; await logSms({ ...it, ...meta }, "MSGOWL", r); count(r); continue; }
      groups.set(it.body, [...(groups.get(it.body) ?? []), it]);
    }
    for (const [body, group] of groups) {
      for (let i = 0; i < group.length; i += 500) {
        const chunk = group.slice(i, i + 500);
        const r = await sendMsgOwl(chunk.map((x) => normaliseMvMobile(x.to)!), body, opts.deadline);
        await Promise.all(chunk.map((x) => logSms({ ...x, ...meta }, "MSGOWL", r)));
        count(r, chunk.length);
      }
    }
    return { sent, failed, test, deferred };
  }
  const queue = [...items];
  const worker = async () => {
    for (let it = queue.shift(); it; it = queue.shift()) count(await sendSms({ ...it, ...meta, deadline: opts.deadline }));
  };
  await Promise.all(Array.from({ length: 5 }, worker));
  return { sent, failed, test, deferred };
}

/** How many separate sends a batch needs (Message Owl: one per different text, up to 500 people each). */
export function sendsNeeded(bodies: string[]) {
  const per = new Map<string, number>();
  for (const b of bodies) per.set(b, (per.get(b) ?? 0) + 1);
  return [...per.values()].reduce((a, n) => a + Math.ceil(n / 500), 0);
}
