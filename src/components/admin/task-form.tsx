"use client";
import { useActionState, useEffect, useRef, useState, startTransition } from "react";
import { addTask, type TaskState } from "@/app/actions/organiser-tasks";
import { Button, Checkbox, Field, Input, Notice, Textarea } from "@/components/ui";

/** Give a task to one, several or all organisers. */
export function TaskForm({ organisers, today, sms }: { organisers: { id: string; name: string }[]; today: string; sms: boolean }) {
  const [state, action, pending] = useActionState<TaskState, FormData>(addTask, {});
  const [picked, setPicked] = useState<string[]>([]);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) { ref.current?.reset(); setPicked([]); } }, [state]);
  const all = picked.length === organisers.length;
  return (
    // Sent from onSubmit so what was typed stays if something needs correcting.
    <form ref={ref} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} className="space-y-4">
      {state.error && <Notice tone="red">{state.error}</Notice>}
      {state.ok && <Notice>{state.message}</Notice>}
      <Field label="Task" required><Input name="title" required minLength={3} maxLength={150} placeholder="e.g. Call everyone who owes dues" /></Field>
      <Field label="Details"><Textarea name="details" maxLength={2000} rows={3} className="min-h-20" /></Field>
      <Field label="Finish by" className="max-w-52"><Input type="date" name="dueOn" min={today} /></Field>
      <fieldset>
        <legend className="mb-1.5 flex flex-wrap items-center gap-3 text-sm font-medium">Who is it for?
          <button type="button" onClick={() => setPicked(all ? [] : organisers.map((o) => o.id))} className="font-semibold text-brand-700">{all ? "Clear" : "Everyone"}</button></legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {organisers.map((o) => <Checkbox key={o.id} name="organiserIds" value={o.id} checked={picked.includes(o.id)} onChange={(e) => setPicked((p) => e.target.checked ? [...p, o.id] : p.filter((x) => x !== o.id))} label={o.name} />)}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Checkbox name="email" defaultChecked label="Email them about it" />
        {sms && <Checkbox name="sms" label="Send an SMS too" />}
      </div>
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Give task"}</Button>
    </form>
  );
}
