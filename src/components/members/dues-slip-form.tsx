"use client";
import { useActionState, useEffect, useRef } from "react";
import { submitDuesSlip, type SlipState } from "@/app/actions/dues";
import { Field, Input, Notice, Select } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { shrinkImage } from "@/lib/shrink-image";

/** Upload the bank-transfer slip (required) and submit the payment for approval. */
export function DuesSlipForm({ choices }: { choices: { months: number; amount: number }[] }) {
  const [state, action] = useActionState<SlipState, FormData>(async (prev, fd) => {
    const f = fd.get("slip");
    if (f instanceof File && f.size) fd.set("slip", await shrinkImage(f)); // phone photos are often over 4 MB
    return submitDuesSlip(prev, fd);
  }, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-4">
      {state.ok && <Notice>Thank you, your slip was sent. Your dues will be updated once the treasurer approves it.</Notice>}
      {state.error && <Notice tone="red">{state.error}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="I paid for" required>
          <Select name="months" defaultValue="1" required>
            {choices.map((c) => <option key={c.months} value={c.months}>{c.months} month{c.months > 1 ? "s" : ""} — MVR {c.amount.toLocaleString()}</option>)}
          </Select>
        </Field>
        <Field label="Transfer reference (optional)" hint="The reference number on your slip, if there is one.">
          <Input name="reference" maxLength={60} autoComplete="off" />
        </Field>
      </div>
      <Field label="Transfer slip" required hint="A photo or screenshot of the slip, or the PDF. Up to 4 MB.">
        <Input name="slip" type="file" required accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" className="py-2" />
      </Field>
      <SubmitButton pendingText="Sending…">Submit payment</SubmitButton>
    </form>
  );
}
