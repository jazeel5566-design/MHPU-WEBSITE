import "server-only";

/*
 * Email from MHPU <info@mhpu.org> through Brevo (mhpu.org is authenticated there).
 * Needs BREVO_API_KEY. Without it (local machines, preview sites) nothing is sent and
 * the caller gets { ok: false, skipped: true } so it can fall back to showing the details.
 */

export const EMAIL_SENDER = { name: "MHPU", email: "info@mhpu.org" };

export type EmailResult = { ok: boolean; skipped?: boolean; error?: string; messageId?: string };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Plain paragraphs → a simple HTML email. Lines starting with "**" are bold; URLs become links. */
export function simpleHtml(paragraphs: string[]) {
  const body = paragraphs
    .map((p) => esc(p).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(https:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, "<br>"))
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
