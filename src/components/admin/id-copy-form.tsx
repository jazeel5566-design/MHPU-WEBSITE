"use client";
import { useActionState, useEffect, useRef } from "react";
import { Upload } from "lucide-react";
import { uploadMemberId, type AState } from "@/app/actions/admin";
import { Field, Input, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { shrinkImage } from "@/lib/shrink-image";

/** Upload a member's ID / passport copy, or replace the one on file. */
export function IdCopyForm({ memberId, replace }: { memberId: string; replace: boolean }) {
  const [state, action] = useActionState<AState, FormData>(async (prev, fd) => {
    const f = fd.get("idFile");
    if (f instanceof File && f.size) {
      let out = f;
      try { out = await shrinkImage(f); } catch { /* keep original */ }
      if (out.size > 4 * 1024 * 1024) return { error: "That file is larger than 4 MB. Please choose a smaller photo or PDF." };
      fd.set("idFile", out);
    }
    return uploadMemberId(prev, fd);
  }, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-3">
      {state.ok && <Notice>{state.message}</Notice>}
      {state.error && <Notice tone="red">{state.error}</Notice>}
      <input type="hidden" name="id" value={memberId} />
      {/* HEIC isn't listed, so iPhones send a JPG, which every browser can show. */}
      <Field label={replace ? "Replace with a new copy" : "Upload a copy"} hint="Photo (JPG, PNG) or PDF, up to 4 MB.">
        <Input name="idFile" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" className="py-2" />
      </Field>
      <SubmitButton size="sm" variant="outline" pendingText="Uploading…" confirm={replace ? "Replace the ID copy on this member's record?" : undefined}><Upload className="size-4" /> {replace ? "Replace ID copy" : "Upload ID copy"}</SubmitButton>
    </form>
  );
}
