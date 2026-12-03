"use client";
import { useActionState, useState } from "react";
import { saveColumn, type EState } from "@/app/actions/editorial";
import { Card, Field, Input, Notice, Textarea, Checkbox } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { slugify } from "@/lib/utils";

type Col = { id?: string; name: string; nameDv: string | null; slug: string; description: string | null; descriptionDv: string | null; active: boolean; writerIds: string[] };
type Writer = { id: string; name: string; role: string };

export function ColumnForm({ c, staff, savedMsg }: { c: Col; staff: Writer[]; savedMsg?: string }) {
  const [state, action] = useActionState<EState, FormData>(saveColumn, savedMsg ? { ok: true, message: savedMsg } : {});
  const [slug, setSlug] = useState(c.slug);
  const [slugTouched, setSlugTouched] = useState(!!c.id);
  // React clears the form after each save: remount the fields so they show what was saved.
  const [seen, setSeen] = useState({ state, saves: 0 });
  if (seen.state !== state) setSeen({ state, saves: seen.saves + 1 });

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_320px]">
      {c.id && <input type="hidden" name="columnId" value={c.id} />}
      <div key={seen.saves} className="space-y-4">
        {state.error && <Notice tone="red">{state.error}</Notice>}
        {state.ok && <Notice>{state.message}</Notice>}
        <Field label="Column name" required hint="e.g. Nursing Matters, The Junior Doctor, Pay & Grades">
          <Input name="name" defaultValue={c.name} required onChange={(e) => { if (!slugTouched) setSlug(slugify(e.target.value)); }} />
        </Field>
        <Field label="Column name (ދިވެހި)"><Input name="nameDv" defaultValue={c.nameDv ?? ""} dir="rtl" className="dv-text" /></Field>
        <Field label="What the column covers" hint="One or two sentences, shown at the top of the column's page."><Textarea name="description" defaultValue={c.description ?? ""} rows={3} /></Field>
        <Field label="What the column covers (ދިވެހި)"><Textarea name="descriptionDv" defaultValue={c.descriptionDv ?? ""} rows={3} dir="rtl" className="dv-text" /></Field>
        <Field label="Web address" hint={`/news/columns/${slug || "…"}`}>
          <Input name="slug" value={slug} onChange={(e) => { setSlug(slugify(e.target.value)); setSlugTouched(true); }} />
        </Field>
      </div>
      <aside key={`a${seen.saves}`} className="space-y-4">
        <Card className="space-y-3 p-4">
          <div>
            <div className="text-sm font-semibold">Writers</div>
            <p className="mt-0.5 text-xs text-muted">Only these people can file articles in this column. Editors and officers can still edit and publish them. A new writer first needs an Author account: an administrator adds it under Admin → Staff &amp; roles.</p>
          </div>
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {staff.map((w) => (
              <Checkbox key={w.id} name="writers" value={w.id} defaultChecked={c.writerIds.includes(w.id)} label={<span>{w.name} <span className="text-xs text-muted">· {w.role}</span></span>} />
            ))}
            {staff.length === 0 && <p className="text-sm text-muted">No staff accounts yet.</p>}
          </div>
        </Card>
        <Card className="space-y-4 p-4">
          <Checkbox name="active" defaultChecked={c.active} label="Open for new articles" />
          <p className="-mt-2 text-xs text-muted">Closing a column stops new articles. Its page and articles stay on the website.</p>
          <SubmitButton className="w-full">Save column</SubmitButton>
        </Card>
      </aside>
    </form>
  );
}
