"use client";
import { useActionState } from "react";
import { Send } from "lucide-react";
import { notifyMembers, type NotifyState } from "@/app/actions/notify";
import { Checkbox, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export function NotifyForm({ kind, id, emails, phones, sms, again }: { kind: string; id: string; emails: number; phones: number; sms: boolean; again: boolean }) {
  const [state, action] = useActionState<NotifyState, FormData>(notifyMembers, {});
  return (
    <form action={action} className="space-y-3">
      {state.error && <Notice tone="red">{state.error}</Notice>}
      {state.ok && <Notice>{state.message}</Notice>}
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="itemId" value={id} />
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Checkbox name="email" defaultChecked label={`Email (${emails})`} />
        {sms && <Checkbox name="sms" label={`SMS (${phones})`} />}
      </div>
      <SubmitButton size="sm" variant={again ? "outline" : "primary"} disabled={!emails && !(sms && phones)} pendingText="Sending…"
        confirm={again ? "Members were already notified about this. Send it to them again?" : "Send this to the members now? It can't be undone."}><Send className="size-4" /> {again ? "Notify again" : "Notify members"}</SubmitButton>
    </form>
  );
}
