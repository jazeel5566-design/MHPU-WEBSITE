"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { resendLoginBatch } from "@/app/actions/resend-logins";
import { Button, Checkbox, Notice } from "@/components/ui";

/** Sends batch after batch until everyone on the list has had new login details. */
export function ResendLogins({ pending, withEmail, withPhone, sms }: { pending: number; withEmail: number; withPhone: number; sms: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState(true);
  const [text, setText] = useState(sms);
  const [busy, setBusy] = useState(false);
  const [p, setP] = useState({ done: 0, emailSent: 0, smsSent: 0, failed: 0, remaining: pending });
  const [msg, setMsg] = useState<{ tone: "red" | "green"; text: string } | null>(null);

  async function run() {
    const how = [email && "email", text && "SMS"].filter(Boolean).join(" and ");
    if (!confirm(`Send new login details by ${how} to ${pending} member${pending === 1 ? "" : "s"}? Keep this page open until it finishes.`)) return;
    setBusy(true); setMsg(null);
    const total = { done: 0, emailSent: 0, smsSent: 0, failed: 0, remaining: pending };
    try {
      for (;;) {
        const r = await resendLoginBatch({ email, sms: text });
        if (r.error) { setMsg({ tone: "red", text: r.error }); break; }
        total.done += r.done; total.emailSent += r.emailSent; total.smsSent += r.smsSent; total.failed += r.failed; total.remaining = r.remaining;
        setP({ ...total });
        if (!r.remaining || !r.done) { setMsg({ tone: "green", text: `Finished: ${total.done} members, ${total.emailSent} emails and ${total.smsSent} SMS sent${total.failed ? `, ${total.failed} could not be reached (see the list)` : ""}.` }); break; }
      }
    } catch {
      setMsg({ tone: "red", text: "The connection dropped. Reload the page: members already sent to are marked, so pressing Send again carries on with the rest." });
    }
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {msg && <Notice tone={msg.tone === "red" ? "red" : undefined}>{msg.text}</Notice>}
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Checkbox checked={email} onChange={(e) => setEmail(e.target.checked)} disabled={busy} label={`Email (${withEmail} have an email address)`} />
        {sms && <Checkbox checked={text} onChange={(e) => setText(e.target.checked)} disabled={busy} label={`SMS (${withPhone} have a mobile number)`} />}
      </div>
      {busy ? (
        <div className="space-y-2">
          <div className="h-2 overflow-hidden rounded-full bg-sand-100"><div className="h-full bg-brand-600 transition-all" style={{ width: `${pending ? Math.round((p.done / pending) * 100) : 100}%` }} /></div>
          <p className="text-sm"><b>Sending… {p.done} of {pending}</b> · {p.emailSent} emails · {p.smsSent} SMS. Keep this page open; texts go out about 45 a minute.</p>
        </div>
      ) : (
        <Button type="button" onClick={run} disabled={!pending || (!email && !text)}><Send className="size-4" /> Send login details to {pending} member{pending === 1 ? "" : "s"}</Button>
      )}
    </div>
  );
}
