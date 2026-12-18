"use client";
import { useState, useTransition } from "react";
import { Check, NotebookPen, Pencil, Trash2 } from "lucide-react";
import { deleteContactNote, saveContactNote } from "@/app/actions/contact-notes";
import { CONTACT_RESULTS, EMPTY_NOTE, MAX_REMARKS, formatDay, resultsOf } from "@/lib/contact-notes";
import { ContactResults } from "@/components/contact-results";
import { Input, Notice, Textarea, buttonClass } from "@/components/ui";
import { cn } from "@/lib/utils";

export type NoteView = { id: string; result: string; remarks: string | null; followUpOn: string | null; when: string; by: string; edited: boolean; canEdit: boolean };

/** The contact log under one member: newest entry, earlier ones, and the form to add or correct an entry. */
export function ContactLog({ memberId, memberName, notes, today }: { memberId: string; memberName: string; notes: NoteView[]; today: string }) {
  const [form, setForm] = useState<"" | "new" | NoteView>("");
  const [all, setAll] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const shown = all ? notes : notes.slice(0, 1);

  const remove = (n: NoteView) => {
    if (!window.confirm("Delete this note?")) return;
    const fd = new FormData(); fd.set("id", n.id);
    start(async () => { setError((await deleteContactNote(fd)).error ?? ""); });
  };

  return (
    <div className="mt-3 w-full border-t border-dashed border-line pt-3">
      {error && <div className="mb-2"><Notice tone="red">{error}</Notice></div>}
      {shown.length > 0 && (
        <ul className="space-y-2.5">
          {shown.map((n, i) => (
            <li key={n.id} className="text-sm">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <ContactResults result={n.result} />
                <span className="text-xs text-muted">{n.when} · {n.by}{n.edited && " · edited"}</span>
                {n.canEdit && (
                  <span className="flex">
                    <button type="button" onClick={() => { setError(""); setForm(n); }} className="rounded-lg p-1.5 text-brand-700 hover:bg-brand-50" aria-label={`Edit note about ${memberName}`}><Pencil className="size-3.5" /></button>
                    <button type="button" disabled={pending} onClick={() => remove(n)} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50" aria-label={`Delete note about ${memberName}`}><Trash2 className="size-3.5" /></button>
                  </span>
                )}
              </div>
              {n.remarks && <p dir="auto" className="mixed-script mt-1 whitespace-pre-wrap break-words">{n.remarks}</p>}
              {i === 0 && n.followUpOn && <p className={cn("mt-1 text-xs font-semibold", n.followUpOn <= today ? "text-amber-800" : "text-muted")}>{n.followUpOn <= today ? "Follow-up due" : "Follow up on"} {formatDay(n.followUpOn)}</p>}
            </li>
          ))}
        </ul>
      )}
      {form ? (
        <NoteForm key={form === "new" ? "new" : form.id} memberId={memberId} memberName={memberName} note={form === "new" ? null : form} today={today} close={() => setForm("")} />
      ) : (
        <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2", shown.length > 0 && "mt-2.5")}>
          <button type="button" onClick={() => { setError(""); setForm("new"); }} className={buttonClass("outline", "sm")} aria-label={`Add note about ${memberName}`}><NotebookPen className="size-4" /> Add note</button>
          {notes.length > 1 && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="text-sm font-semibold text-brand-700">{all ? "Hide earlier notes" : `Earlier notes (${notes.length - 1})`}</button>}
          {notes.length === 0 && <span className="text-xs text-muted">Not contacted yet</span>}
        </div>
      )}
    </div>
  );
}

function NoteForm({ memberId, memberName, note, today, close }: { memberId: string; memberName: string; note: NoteView | null; today: string; close: () => void }) {
  const [picked, setPicked] = useState<string[]>(note ? resultsOf(note.result).map((r) => r.key) : []);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      // Sent by hand (not a form action) so nothing typed is lost if saving fails.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        if (!picked.length && !String(fd.get("remarks") ?? "").trim()) { setError(EMPTY_NOTE); return; }
        start(async () => {
          try {
            const r = await saveContactNote(fd);
            if (r.error) setError(r.error); else close();
          } catch { setError("That didn't save. Check your connection and try again, or reload the page."); }
        });
      }}
      aria-label={`${note ? "Edit" : "New"} note about ${memberName}`} className="mt-2.5 space-y-3.5 rounded-xl bg-sand-50 p-4"
    >
      <input type="hidden" name={note ? "id" : "memberId"} value={note ? note.id : memberId} />
      {error && <Notice tone="red">{error}</Notice>}
      <fieldset>
        <legend className="text-sm font-medium">What happened? <span className="font-normal text-muted">Pick all that apply, or just write a remark</span></legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {CONTACT_RESULTS.map((r) => (
            <label key={r.key} className={cn("cursor-pointer rounded-full px-3.5 py-2 text-sm font-semibold ring-1 has-[:focus-visible]:ring-4", picked.includes(r.key) ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-ink ring-line hover:ring-brand-400")}>
              <input type="checkbox" name="result" value={r.key} checked={picked.includes(r.key)} onChange={() => { setError(""); setPicked((s) => (s.includes(r.key) ? s.filter((k) => k !== r.key) : [...s, r.key])); }} className="sr-only" />{picked.includes(r.key) && <Check className="me-1 inline size-4" aria-hidden />}{r.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block text-sm font-medium">Remarks
        <Textarea name="remarks" dir="auto" rows={3} maxLength={MAX_REMARKS} defaultValue={note?.remarks ?? ""} placeholder="e.g. Will pay after the 25th" className="mixed-script mt-1" />
        <span className="mt-1 block text-xs font-normal text-muted">Only write about contact and dues, not health or personal matters. For a problem at work, ask the member to open a case under “My cases”. The union office can read these notes.</span>
      </label>
      <label className="block text-sm font-medium sm:max-w-56">Follow up on (optional)
        <Input type="date" name="followUpOn" min={note?.followUpOn && note.followUpOn < today ? note.followUpOn : today} defaultValue={note?.followUpOn ?? ""} className="mt-1" />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClass("primary", "sm")}>{pending ? "Saving…" : "Save note"}</button>
        <button type="button" onClick={close} className={buttonClass("ghost", "sm")}>Cancel</button>
      </div>
    </form>
  );
}
