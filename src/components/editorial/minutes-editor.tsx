"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Save, Send, EyeOff, Trash2, UserPlus, X } from "lucide-react";
import type { Minutes } from "@/lib/minutes";
import { pollSummary, pollsByItem, type PollResult } from "@/lib/meeting-polls";
import { Card, CardHeader, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

type Person = { memberId: string; name: string; no: string };

type Props = {
  eventId: string;
  initial: Minutes;
  agenda: string[]; // set on the event before the meeting
  joined: Person[]; // joined online through the website
  people: Person[]; // invited members, for adding people who came in person
  published: boolean;
  polls?: PollResult[]; // closed votes, shown under their agenda item
  actions: { draft: (fd: FormData) => Promise<void>; publish: (fd: FormData) => Promise<void>; unpublish: (fd: FormData) => Promise<void> };
};

const small = "inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-semibold text-brand-700 hover:bg-sand-50";
const icon = "inline-flex size-8 items-center justify-center rounded-full text-muted hover:bg-sand-100 hover:text-ink disabled:opacity-30";

export function MinutesEditor({ eventId, initial, agenda, joined, people, published, polls = [], actions }: Props) {
  const [m, setM] = useState<Minutes>(initial);
  const [q, setQ] = useState("");
  const saving = useRef(false);
  const savedJson = useRef(JSON.stringify(initial));
  const json = JSON.stringify(m);
  // Warn before leaving the page with changes that aren't saved.
  useEffect(() => {
    const warn = (ev: BeforeUnloadEvent) => { if (!saving.current && json !== savedJson.current) ev.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [json]);
  const votes = pollsByItem(m, polls);
  const set = <K extends keyof Minutes>(k: K, v: Minutes[K]) => setM((x) => ({ ...x, [k]: v }));

  const presentIds = useMemo(() => new Set(m.present.map((p) => p.memberId).filter(Boolean)), [m.present]);
  const missingJoined = joined.filter((j) => !presentIds.has(j.memberId));
  const missingAgenda = agenda.filter((a) => !m.items.some((i) => i.title.trim().toLowerCase() === a.trim().toLowerCase()));
  const results = q.trim().length < 2 ? [] : people.filter((p) => !presentIds.has(p.memberId) && (p.name.toLowerCase().includes(q.trim().toLowerCase()) || p.no.toLowerCase().includes(q.trim().toLowerCase()))).slice(0, 8);

  const addPerson = (p: Person, online = false) => set("present", [...m.present, { memberId: p.memberId, name: p.name, no: p.no, online }]);
  const removePerson = (i: number) => set("present", m.present.filter((_, j) => j !== i));

  const setItem = (i: number, patch: Partial<Minutes["items"][number]>) => set("items", m.items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const removeItem = (i: number) => setM((x) => ({
    ...x,
    items: x.items.filter((_, j) => j !== i),
    decisions: x.decisions.map((d) => ({ ...d, item: d.item === null || d.item === i ? null : d.item > i ? d.item - 1 : d.item })),
  }));
  const moveItem = (i: number, by: -1 | 1) => setM((x) => {
    const j = i + by;
    if (j < 0 || j >= x.items.length) return x;
    const items = [...x.items];
    [items[i], items[j]] = [items[j], items[i]];
    const map = (n: number | null) => (n === i ? j : n === j ? i : n);
    return { ...x, items, decisions: x.decisions.map((d) => ({ ...d, item: map(d.item) })) };
  });

  const setDecision = (i: number, patch: Partial<Minutes["decisions"][number]>) => set("decisions", m.decisions.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  return (
    <form className="mixed-script space-y-6" onSubmit={() => { saving.current = true; savedJson.current = json; }}>
      <input type="hidden" name="id" value={eventId} />
      <input type="hidden" name="data" value={json} />

      {/* ── Attendance ───────────────────────── */}
      <Card>
        <CardHeader title={`1. Attendance · ${m.present.length} present`} desc="Members who joined online are added for you. Add anyone who came in person." />
        <div className="space-y-4 p-5">
          {missingJoined.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              <span>{missingJoined.length} member{missingJoined.length === 1 ? "" : "s"} joined online but {missingJoined.length === 1 ? "isn't" : "aren't"} in the list.</span>
              <button type="button" className="font-semibold underline" onClick={() => set("present", [...m.present, ...missingJoined.map((p) => ({ ...p, online: true }))])}>Add {missingJoined.length === 1 ? "them" : `all ${missingJoined.length}`}</button>
            </div>
          )}
          {m.present.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {m.present.map((p, i) => (
                <li key={(p.memberId ?? p.name) + i} className="inline-flex items-center gap-1 rounded-full border border-line bg-sand-50 py-1 ps-3 pe-1 text-sm">
                  <span className="font-semibold">{p.name}</span>
                  {p.no && <span className="text-muted">{p.no}</span>}
                  {p.online && <span className="rounded-full bg-emerald-100 px-1.5 text-[11px] font-semibold text-emerald-800">online</span>}
                  <button type="button" aria-label={`Remove ${p.name}`} className="inline-flex size-6 items-center justify-center rounded-full text-muted hover:bg-sand-200 hover:text-ink" onClick={() => removePerson(i)}><X className="size-3.5" /></button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">Nobody in the list yet.</p>}
          <div className="relative max-w-md">
            <Field label="Add a member who was present">
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name or member number" autoComplete="off"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (results[0]) { addPerson(results[0]); setQ(""); } } }} />
            </Field>
            {results.length > 0 && (
              <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-line bg-white shadow-lg">
                {results.map((p) => (
                  <li key={p.memberId}><button type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm hover:bg-sand-50" onClick={() => { addPerson(p); setQ(""); }}>
                    <span className="font-semibold">{p.name}</span><span className="inline-flex items-center gap-1 text-muted">{p.no} <UserPlus className="size-4" /></span>
                  </button></li>
                ))}
              </ul>
            )}
            {q.trim().length >= 2 && results.length === 0 && <p className="mt-1 text-xs text-muted">No invited member matches. Write guests under “Also present”.</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Also present" hint="Guests, staff or others who aren't members"><Textarea rows={2} dir="auto" value={m.othersPresent} onChange={(e) => set("othersPresent", e.target.value)} maxLength={5000} /></Field>
            <Field label="Apologies" hint="People who sent apologies for not attending"><Textarea rows={2} dir="auto" value={m.apologies} onChange={(e) => set("apologies", e.target.value)} maxLength={5000} /></Field>
          </div>
        </div>
      </Card>

      {/* ── Agenda ───────────────────────────── */}
      <Card>
        <CardHeader title={`2. Agenda · ${m.items.length} item${m.items.length === 1 ? "" : "s"}`} desc={agenda.length ? "Items from the meeting's agenda are filled in. Add anything raised at the meeting with “Add item”." : "No agenda was set for this meeting. Add the items that were discussed."} />
        <div className="space-y-4 p-5">
          {missingAgenda.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <span>On the agenda but not in the minutes: {missingAgenda.join(", ")}.</span>
              <button type="button" className="font-semibold underline" onClick={() => set("items", [...m.items, ...missingAgenda.map((title) => ({ title, notes: "", added: false }))])}>Add {missingAgenda.length === 1 ? "it" : "them"}</button>
            </div>
          )}
          {m.items.map((it, i) => (
            <div key={i} className="rounded-xl border border-line p-4">
              <div className="flex items-start gap-2">
                <span className="mt-2 w-6 shrink-0 text-sm font-bold text-muted">{i + 1}.</span>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Input aria-label={`Item ${i + 1} title`} value={it.title} onChange={(e) => setItem(i, { title: e.target.value })} maxLength={300} dir="auto" placeholder="Item title" className="min-w-0 flex-1 basis-48 font-semibold" />
                    {it.added && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">Added at the meeting</span>}
                  </div>
                  <Textarea aria-label={`Item ${i + 1} notes`} value={it.notes} onChange={(e) => setItem(i, { notes: e.target.value })} rows={4} maxLength={20000} dir="auto" placeholder="What was discussed" className="leading-relaxed" />
                  {(votes.byItem.get(i) ?? []).map((p) => <p key={p.id} dir="auto" className="rounded-lg bg-sand-50 px-3 py-2 text-sm"><b>Vote:</b> {p.question} · {pollSummary(p)}</p>)}
                </div>
                <div className="flex shrink-0 flex-col">
                  <button type="button" className={icon} aria-label="Move up" disabled={i === 0} onClick={() => moveItem(i, -1)}><ArrowUp className="size-4" /></button>
                  <button type="button" className={icon} aria-label="Move down" disabled={i === m.items.length - 1} onClick={() => moveItem(i, 1)}><ArrowDown className="size-4" /></button>
                  <button type="button" className={`${icon} hover:text-red-600`} aria-label="Remove item" onClick={() => { if (!(it.notes || m.decisions.some((d) => d.item === i)) || window.confirm("Remove this item and its notes?")) removeItem(i); }}><Trash2 className="size-4" /></button>
                </div>
              </div>
            </div>
          ))}
          <button type="button" className={small} onClick={() => set("items", [...m.items, { title: "", notes: "", added: true }])}><Plus className="size-4" /> Add item</button>
        </div>
      </Card>

      {votes.other.length > 0 && (
        <Notice tone="amber">Votes not matched to an agenda item (they show under “Votes” in the minutes): {votes.other.map((p) => p.question).join("; ")}. A vote is matched by the item&apos;s title.</Notice>
      )}

      {/* ── Decisions ────────────────────────── */}
      <Card>
        <CardHeader title={`3. Decisions · ${m.decisions.length}`} desc="What the meeting decided. Link each decision to its agenda item if you like." />
        <div className="space-y-3 p-5">
          {m.decisions.map((d, i) => (
            <div key={i} className="flex flex-wrap items-start gap-2 rounded-xl border border-line p-3 sm:flex-nowrap">
              <span className="mt-2 w-6 shrink-0 text-sm font-bold text-muted">{i + 1}.</span>
              <Textarea aria-label={`Decision ${i + 1}`} value={d.text} onChange={(e) => setDecision(i, { text: e.target.value })} rows={2} maxLength={3000} dir="auto" placeholder="The meeting decided to…" className="min-w-0 flex-1 basis-60" />
              <Select aria-label={`Decision ${i + 1} agenda item`} value={d.item ?? ""} onChange={(e) => setDecision(i, { item: e.target.value === "" ? null : Number(e.target.value) })} className="w-full sm:w-52">
                <option value="">No agenda item</option>
                {m.items.map((it, j) => <option key={j} value={j}>{j + 1}. {(it.title || "Untitled item").slice(0, 40)}</option>)}
              </Select>
              <button type="button" className={`${icon} hover:text-red-600`} aria-label="Remove decision" onClick={() => set("decisions", m.decisions.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button>
            </div>
          ))}
          <button type="button" className={small} onClick={() => set("decisions", [...m.decisions, { text: "", item: null }])}><Plus className="size-4" /> Add decision</button>
        </div>
      </Card>

      {/* ── Other notes ──────────────────────── */}
      <Card>
        <CardHeader title="4. Other notes" desc="Anything else: next meeting date, closing, notes." />
        <div className="p-5">
          <Textarea aria-label="Other notes" value={m.other} onChange={(e) => set("other", e.target.value)} rows={4} maxLength={20000} dir="auto" className="leading-relaxed" />
          <p className="mt-2 text-xs text-muted">Plain text. Line breaks are kept. You can write in Dhivehi or English.</p>
        </div>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap gap-2 border-t border-line bg-white/95 px-1 py-3 backdrop-blur">
        <SubmitButton formAction={actions.draft} variant="outline"><Save className="size-4" /> Save draft</SubmitButton>
        <SubmitButton formAction={actions.publish}><Send className="size-4" /> {published ? "Save & keep published" : "Publish to invited members"}</SubmitButton>
        {published && <SubmitButton formAction={actions.unpublish} variant="ghost" confirm="Hide these minutes from members?"><EyeOff className="size-4" /> Unpublish</SubmitButton>}
      </div>
    </form>
  );
}
