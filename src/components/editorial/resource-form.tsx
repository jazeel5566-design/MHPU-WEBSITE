"use client";
import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { saveResource, type EState } from "@/app/actions/editorial";
import { RESOURCE_CATEGORIES } from "@/lib/constants";
import { Button, Field, Input, Notice, Select } from "@/components/ui";
import { cn } from "@/lib/utils";

type Kind = "file" | "link";
export type ResourceValues = { id: string; title: string; description: string | null; category: string; visibility: string; kind: Kind; url: string };

/** Add a document or a web link to Resources, or edit one (`r`). */
export function ResourceForm({ r }: { r?: ResourceValues }) {
  const [kind, setKind] = useState<Kind>(r?.kind ?? "file");
  const [state, action, pending] = useActionState<EState, FormData>(async (prev, fd) => {
    const f = fd.get("file");
    if (f instanceof File && f.size > 4 * 1024 * 1024) return { error: "That file is larger than 4 MB. Please upload a smaller one." };
    return saveResource(prev, fd);
  }, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state]);
  const keepsFile = r?.kind === "file";
  return (
    // Sent from onSubmit (not `action`) so what was typed stays in the boxes if something needs correcting.
    <form ref={ref} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} className="grid gap-4 sm:grid-cols-2">
      {r && <input type="hidden" name="id" value={r.id} />}
      <input type="hidden" name="kind" value={kind} />
      {state.error && <div className="sm:col-span-2"><Notice tone="red">{state.error}</Notice></div>}
      {state.ok && <div className="sm:col-span-2"><Notice>{state.message}{state.notifyHref && <> <Link href={state.notifyHref} className="font-semibold underline">Notify members about it</Link></>}</Notice></div>}
      <div className="flex flex-wrap gap-2 sm:col-span-2" role="group" aria-label="What to add">
        {([["file", "Document"], ["link", "Web link"]] as const).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cn("rounded-full px-4 py-2 text-sm font-semibold", kind === k ? "bg-brand-700 text-white" : "bg-sand-100 hover:bg-sand-200")}>{label}</button>
        ))}
      </div>
      <Field label="Title" required><Input name="title" defaultValue={r?.title} required minLength={3} /></Field>
      {kind === "file" ? (
        <Field key="file" label={keepsFile ? "Replace the file (optional)" : "File (PDF, Word, Excel · max 4 MB)"} required={!keepsFile} hint={keepsFile ? "Leave empty to keep the current file. PDF, Word, Excel or image, max 4 MB." : undefined}>
          <Input type="file" name="file" required={!keepsFile} className="file:me-3 file:rounded-full file:border-0 file:bg-brand-50 file:px-3 file:py-1 file:text-sm file:font-semibold file:text-brand-800" />
        </Field>
      ) : (
        <Field key="link" label="Web address" required hint="Opens in a new tab."><Input name="url" inputMode="url" autoComplete="off" placeholder="https://…" defaultValue={r?.url} required /></Field>
      )}
      <Field label="Category"><Select name="category" defaultValue={r?.category ?? "GUIDE"}>{RESOURCE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select></Field>
      <Field label="Who can open it?"><Select name="visibility" defaultValue={r?.visibility ?? "PUBLIC"}><option value="PUBLIC">Everyone</option><option value="MEMBERS">Members only</option></Select></Field>
      <Field label="Short description" className="sm:col-span-2"><Input name="description" defaultValue={r?.description ?? ""} /></Field>
      <div><Button type="submit" disabled={pending}>{pending ? "Saving…" : r ? "Save changes" : kind === "link" ? "Add link" : "Upload document"}</Button></div>
    </form>
  );
}
