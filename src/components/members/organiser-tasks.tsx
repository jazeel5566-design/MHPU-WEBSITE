"use client";
import { useActionState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { setTaskDone, type TaskState } from "@/app/actions/organiser-tasks";
import { Badge, Card, CardHeader, Input, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export type TaskView = { id: string; title: string; details: string | null; due: string | null; late: boolean; done: string | null; doneNote: string | null };

/** An organiser's tasks from the office, above their list of members. Hidden when there are none. */
export function OrganiserTasks({ tasks }: { tasks: TaskView[] }) {
  const open = tasks.filter((t) => !t.done), done = tasks.filter((t) => t.done);
  if (!tasks.length) return null;
  return (
    <Card id="tasks" className="mb-6">
      <CardHeader title={open.length ? `My tasks (${open.length})` : "My tasks: all done"} desc="From the union office. Mark each one as done when you finish it." />
      <ul className="divide-y divide-line">{open.map((t) => <Task key={t.id} t={t} />)}</ul>
      {done.length > 0 && (
        <details className="border-t border-line px-5 py-3">
          <summary className="cursor-pointer text-sm font-semibold text-brand-700">Finished in the last 30 days ({done.length})</summary>
          <ul className="-mx-5 mt-2 divide-y divide-line">{done.map((t) => <Task key={t.id} t={t} />)}</ul>
        </details>
      )}
    </Card>
  );
}

function Task({ t }: { t: TaskView }) {
  const [state, action] = useActionState<TaskState, FormData>(setTaskDone, {});
  return (
    <li className="space-y-2 px-5 py-3.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{t.title}</span>
        {t.done ? <Badge tone="green">Done {t.done}</Badge> : t.due && <Badge tone={t.late ? "red" : "amber"}>{t.late ? "Was due" : "Due"} {t.due}</Badge>}
      </div>
      {t.details && <p className="whitespace-pre-wrap text-muted">{t.details}</p>}
      {t.done && t.doneNote && <p className="whitespace-pre-wrap text-muted">Your note: {t.doneNote}</p>}
      {state.error && <Notice tone="red">{state.error}</Notice>}
      <form action={action} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={t.id} />
        <input type="hidden" name="done" value={t.done ? "0" : "1"} />
        {!t.done && <Input name="doneNote" maxLength={1000} placeholder="Note for the office (optional)" aria-label={`Note about ${t.title}`} className="min-w-0 flex-1 basis-52 py-1.5" />}
        {t.done
          ? <SubmitButton size="sm" variant="ghost"><RotateCcw className="size-4" /> Not done yet</SubmitButton>
          : <SubmitButton size="sm" variant="outline" pendingText="Saving…"><Check className="size-4" /> Mark as done</SubmitButton>}
      </form>
    </li>
  );
}
