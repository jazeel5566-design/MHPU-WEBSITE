import "server-only";

/*
 * Email from MHPU <info@mhpu.org> through Brevo (mhpu.org is authenticated there).
 * Needs BREVO_API_KEY. Without it (local machines, preview sites) nothing is sent and
 * the caller gets { ok: false, skipped: true } so it can fall back to showing the details.
 */

export const EMAIL_SENDER = { name: "MHPU", email: "info@mhpu.org" };

export type EmailResult = { ok: boolean; skipped?: boolean; error?: string; messageId?: string };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * Plain paragraphs → a simple HTML email. Lines starting with "**" are bold.
 * Web addresses stay plain text on purpose: Brevo reroutes every <a href> through its click-tracking
 * domain (sendibt2.com), and when that fails members see "This link is temporarily unavailable".
 * Gmail, Outlook and phone mail apps still make a plain address tappable, and it goes straight to the site.
 */
export function simpleHtml(paragraphs: string[]) {
  const body = paragraphs
    .map((p) => esc(p).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>"))
    .map((p) => `<p>${p}</p>`)
    .join("\n");
  return `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2937;max-width:560px">\n${body}\n</body></html>`;
}

export async function sendEmail(opts: { to: string; name?: string; subject: string; paragraphs: string[]; tag?: string }): Promise<EmailResult> {
  const key = process.env.BREVO_API_KEY;
  if (!key) return { ok: false, skipped: true, error: "email isn't set up on this site yet" };
  const text = opts.paragraphs.map((p) => p.replace(/\*\*(.+?)\*\*/g, "$1")).join("\n\n");
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: EMAIL_SENDER, replyTo: EMAIL_SENDER, to: [{ email: opts.to, name: opts.name }],
        subject: opts.subject, textContent: text, htmlContent: simpleHtml(opts.paragraphs), tags: opts.tag ? [opts.tag] : undefined,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const body = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
    if (!res.ok) return { ok: false, error: body.message ?? `Brevo error ${res.status}` };
    return { ok: true, messageId: body.messageId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * The same email to many people in one request per 500 (Brevo "message versions"); each person only
 * sees their own address. Use {{params.name}} in the paragraphs for each person's name.
 * Brevo's free plan sends 300 emails a day.
 */
export async function sendBulkEmail(opts: { recipients: { email: string; name?: string; params?: Record<string, string> }[]; subject: string; paragraphs: string[]; tag?: string }): Promise<{ ok: boolean; sent: number; skipped?: boolean; error?: string }> {
  const key = process.env.BREVO_API_KEY;
  if (!key) return { ok: false, sent: 0, skipped: true, error: "email isn't set up on this site yet" };
  const text = opts.paragraphs.map((p) => p.replace(/\*\*(.+?)\*\*/g, "$1")).join("\n\n");
  let sent = 0;
  for (let i = 0; i < opts.recipients.length; i += 500) {
    const chunk = opts.recipients.slice(i, i + 500);
    try {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          sender: EMAIL_SENDER, replyTo: EMAIL_SENDER, subject: opts.subject, textContent: text, htmlContent: simpleHtml(opts.paragraphs),
          tags: opts.tag ? [opts.tag] : undefined,
          messageVersions: chunk.map((r) => ({ to: [{ email: r.email, name: r.name }], params: r.params ?? {} })),
        }),
        signal: AbortSignal.timeout(30000),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) return { ok: sent > 0, sent, error: body.message ?? `Brevo error ${res.status}` };
      sent += chunk.length;
    } catch (e) {
      return { ok: sent > 0, sent, error: (e as Error).message };
    }
  }
  return { ok: true, sent };
}
