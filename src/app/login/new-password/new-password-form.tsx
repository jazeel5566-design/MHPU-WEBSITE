"use client";
import { useActionState } from "react";
import { setNewPassword, type PwState } from "@/app/actions/auth";
import { Field, Input, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export function NewPasswordForm({ next, min, labels }: { next: string; min: number; labels: { pw: string; again: string; save: string } }) {
  const [state, action] = useActionState<PwState, FormData>(setNewPassword, {});
  return (
    <form action={action} className="space-y-4">
      {state.error && <Notice tone="red">{state.error}</Notice>}
      <input type="hidden" name="next" value={next} />
      <Field label={labels.pw} hint={`At least ${min} characters.`}>
        <Input name="next_password" type="password" required minLength={min} autoFocus autoComplete="new-password" />
      </Field>
      <Field label={labels.again}>
        <Input name="confirm" type="password" required minLength={min} autoComplete="new-password" />
      </Field>
      <SubmitButton size="lg" className="w-full" pendingText="Saving…">{labels.save}</SubmitButton>
    </form>
  );
}
