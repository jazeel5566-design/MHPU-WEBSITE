"use client";
import { useActionState } from "react";
import { MailCheck } from "lucide-react";
import { requestPasswordReset, type ForgotState } from "@/app/actions/auth";
import { Field, Input, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { useT } from "@/components/lang-provider";

export function ForgotForm() {
  const T = useT();
  const [state, action] = useActionState<ForgotState, FormData>(requestPasswordReset, {});
  if (state.done) {
    return (
      <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
        <p className="flex items-center gap-2 font-semibold"><MailCheck className="size-5" /> {T("Check your email")}</p>
        <p>{T("If that matches an MHPU account with an email address, we have sent a new password to it. It can take a few minutes, and may land in your spam or junk folder.")}</p>
        <p>{T("The new password works for 24 hours. Your old password keeps working until you use the new one.")}</p>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      {state.error && <Notice tone="red">{state.error}</Notice>}
      <input type="text" name="company_website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <Field label={T("Email or membership number")}><Input name="email" required maxLength={200} autoComplete="username" placeholder={T("you@example.com or MHPU-0123")} /></Field>
      <SubmitButton size="lg" className="w-full" pendingText={T("Sending…")}>{T("Email me a new password")}</SubmitButton>
    </form>
  );
}
