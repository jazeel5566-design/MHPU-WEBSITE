"use client";
import { useActionState } from "react";
import { verifyTwoFactor, type VerifyState } from "@/app/actions/two-factor";
import { Field, Input, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export function VerifyForm({ trustDays }: { trustDays: number }) {
  const [state, action] = useActionState<VerifyState, FormData>(verifyTwoFactor, {});
  return (
    <form action={action} className="space-y-4">
      {state.error && <Notice tone="red">{state.error}</Notice>}
      <Field label="Code from your app (or a backup code)">
        <Input name="code" required autoFocus autoComplete="one-time-code" inputMode="text" maxLength={12} placeholder="123456" className="text-center font-mono text-lg tracking-widest" />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="remember" className="mt-0.5 accent-brand-700" />
        <span>Remember this computer for {trustDays} days<span className="block text-xs text-muted">Only on your own computer, never a shared one.</span></span>
      </label>
      <SubmitButton size="lg" className="w-full" pendingText="Checking…">Verify and sign in</SubmitButton>
    </form>
  );
}
