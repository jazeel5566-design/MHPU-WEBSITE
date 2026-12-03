"use client";
import { useActionState } from "react";
import { confirmTwoFactorSetup, type SetupState } from "@/app/actions/two-factor";
import { Field, Input, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export function SetupForm({ qr, secret }: { qr: string; secret: string }) {
  const [state, action] = useActionState<SetupState, FormData>(confirmTwoFactorSetup, {});

  return (
    <div className="space-y-5 text-sm">
      <div>
        <div className="font-bold">1. Install an authenticator app</div>
        <p className="mt-1 text-muted">For example Google Authenticator or Microsoft Authenticator, free from the App Store or Google Play.</p>
      </div>
      <div>
        <div className="font-bold">2. Scan this code with the app</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="QR code for the authenticator app" width={180} height={180} className="mx-auto mt-3 rounded-lg border border-line" />
        <p className="mt-2 text-center text-xs text-muted">Can&apos;t scan? In the app choose &ldquo;enter a setup key&rdquo; and type:</p>
        <p className="mt-1 select-all text-center font-mono text-sm tracking-wider">{secret}</p>
      </div>
      <form action={action} className="space-y-3">
        <div className="font-bold">3. Type the 6-digit code the app shows</div>
        {state.error && <Notice tone="red">{state.error}</Notice>}
        <Field label="Code"><Input name="code" required autoComplete="one-time-code" inputMode="numeric" maxLength={7} placeholder="123456" className="text-center font-mono text-lg tracking-widest" /></Field>
        <SubmitButton size="lg" className="w-full" pendingText="Checking…">Turn on two-factor</SubmitButton>
      </form>
    </div>
  );
}
