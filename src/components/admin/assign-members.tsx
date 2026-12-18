"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, UserPlus, X } from "lucide-react";
import { Select } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export type AssignableMember = { id: string; name: string; no: string; employer: string; atoll: string; profession: string; status: string; organiserId: string | null; contacted: boolean };
type Organiser = { id: string; name: string; no: string };

/** Same workplace typed with different capitals or spacing counts as one. */
const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const FIELDS = ["employer", "atoll", "profession"] as const;
type Field = (typeof FIELDS)[number];
const LABEL: Record<Field, string> = { employer: "workplace", atoll: "atoll", profession: "profession" };
const NONE: Record<Field, string[]> = { employer: [], atoll: [], profession: [] };
type Option = { value: string; label: string; n: number };

/** A filter where several choices can be ticked (a member matching any of them is shown). */
function MultiFilter({ label, options, value, onChange }: { label: string; options: Option[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const text = value.length === 0 ? `Any ${label}` : value.length === 1 ? options.find((o) => o.value === value[0])?.label ?? value[0] : `${value.length} ${label}s`;
  const listed = options.filter((o) => o.label.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <div ref={box} className="relative min-w-0 text-sm" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      <div className="font-medium capitalize">{label}</div>
      <button type="button" aria-expanded={open} aria-label={`Filter by ${label}: ${text}`} onClick={() => { setOpen(!open); setFind(""); }}
        className={`mt-1 flex w-full items-center justify-between gap-2 rounded-xl border bg-white px-3.5 py-2.5 text-start ${value.length ? "border-brand-500 font-semibold" : "border-line"}`}>
        <span className="truncate">{text}</span><ChevronDown className="size-4 shrink-0 text-muted" />
      </button>
      {open && (
        <div role="group" aria-label={`Choose ${label}s`} className="absolute inset-x-0 z-20 mt-1 overflow-hidden rounded-xl border border-line bg-white shadow-lg sm:min-w-72">
          {options.length > 8 && (
            <input type="search" autoFocus value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
              placeholder={`Find a ${label}`} aria-label={`Find a ${label}`} className="w-full border-b border-line px-3.5 py-2.5 text-sm outline-none" />
          )}
          <ul className="max-h-64 overflow-y-auto py-1">
            {listed.map((o) => (
              <li key={o.value}><label className="flex cursor-pointer items-start gap-2.5 px-3.5 py-2 hover:bg-sand-50">
                <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={value.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value))} />
                <span className="min-w-0 flex-1">{o.label}</span><span className="text-muted">{o.n}</span>
              </label></li>
            ))}
            {listed.length === 0 && <li className="px-3.5 py-2 text-muted">No match.</li>}
          </ul>
          <div className="flex justify-between border-t border-line px-3.5 py-2 font-semibold text-brand-700">
            <button type="button" disabled={!value.length} onClick={() => onChange([])} className="disabled:opacity-40">Clear</button>
            <button type="button" onClick={() => setOpen(false)}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Who to move so that `to` and the organisers they come from end up with even numbers: always from whoever
 * has the most, people nobody has contacted yet first, and people from the same workplace together.
 */
export function fairShare(members: AssignableMember[], to: string, from: string[], pick: (m: AssignableMember) => boolean): string[] {
  const size = new Map([to, ...from].map((id) => [id, members.filter((m) => m.organiserId === id).length]));
  const queue = new Map(from.map((id) => [id, members.filter((m) => m.organiserId === id && m.id !== to && pick(m))
    .sort((a, b) => Number(a.contacted) - Number(b.contacted) || key(a.employer).localeCompare(key(b.employer)) || a.no.localeCompare(b.no))]));
  const out: string[] = [];
  for (;;) {
    const next = from.filter((id) => queue.get(id)!.length && size.get(id)! > size.get(to)! + 1).sort((a, b) => size.get(b)! - size.get(a)!)[0];
    if (!next) return out;
    out.push(queue.get(next)!.shift()!.id);
    size.set(next, size.get(next)! - 1); size.set(to, size.get(to)! + 1);
  }
}

/**
 * Assign members to an organiser: filter by workplaces, atolls and professions (several of each),
 * tick people (or everyone shown), then assign. Ticks stay when the filters change.
 */
export function AssignMembers({ organisers, members, action, initialOrganiser = "" }: {
  organisers: Organiser[]; members: AssignableMember[]; action: (fd: FormData) => Promise<void>; initialOrganiser?: string;
}) {
  const [to, setTo] = useState(initialOrganiser || (organisers.length === 1 ? organisers[0].id : ""));
  const [f, setF] = useState<Record<Field, string[]>>(NONE);
  const [who, setWho] = useState(members.some((m) => !m.organiserId) ? "free" : "all");
  const [q, setQ] = useState("");
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  // "Show: Ticked" lists who was ticked when it was chosen, so an unticked person stays on screen and can be ticked again.
  const [review, setReview] = useState<Set<string>>(new Set());

  const nameOf = useMemo(() => new Map(organisers.map((o) => [o.id, o.name])), [organisers]);
  // Never offer the organiser themselves, or members they already have.
  const pool = useMemo(() => members.filter((m) => m.id !== to && (!to || m.organiserId !== to)), [members, to]);

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const base = pool.filter((m) => (who === "all" || (who === "free" ? !m.organiserId : who === "ticked" ? review.has(m.id) : m.organiserId === who)) && words.every((w) => `${m.name} ${m.no}`.toLowerCase().includes(w)));
  const passes = (m: AssignableMember, skip?: Field) => FIELDS.every((k) => k === skip || !f[k].length || f[k].includes(key(m[k])));
  const shown = base.filter((m) => passes(m));
  const chosen = pool.filter((m) => ticked.has(m.id));
  const moving = chosen.filter((m) => m.organiserId).length;
  const allShown = shown.length > 0 && shown.every((m) => ticked.has(m.id));
  const filtered = !!q || FIELDS.some((k) => f[k].length);

  /** Choices for one filter, counted within the other filters. */
  const options = (k: Field): Option[] => {
    const found = new Map<string, { label: string; n: number }>();
    for (const m of base) {
      if (!passes(m, k) || !m[k].trim()) continue;
      const e = found.get(key(m[k]));
      if (e) e.n++; else found.set(key(m[k]), { label: m[k].trim(), n: 1 });
    }
    // Keep ticked choices in the list even when the other filters leave nobody in them.
    for (const v of f[k]) if (!found.has(v)) found.set(v, { label: members.find((m) => key(m[k]) === v)?.[k].trim() ?? v, n: 0 });
    return [...found].map(([value, o]) => ({ value, ...o })).sort((a, b) => a.label.localeCompare(b.label));
  };
  const others = organisers.filter((o) => o.id !== to);
  const one = others.find((o) => o.id === who); // "Show: now with …" limits the fair share to that organiser
  const share = to ? fairShare(members, to, one ? [one.id] : others.map((o) => o.id), (m) => passes(m)) : [];
  const has = members.filter((m) => m.organiserId === to).length;
  const set = (ids: string[], on: boolean) => setTicked((s) => { const n = new Set(s); for (const id of ids) if (on) n.add(id); else n.delete(id); return n; });

  return (
    <form action={action} className="space-y-4 p-5">
      <input type="hidden" name="id" value={to} />
      {chosen.map((m) => <input key={m.id} type="hidden" name="memberIds" value={m.id} />)}

      <label className="block text-sm font-medium md:max-w-md">Organiser
        <Select value={to} onChange={(e) => { setTo(e.target.value); if (e.target.value === who) setWho("all"); }} className="mt-1">
          <option value="">Choose an organiser</option>
          {organisers.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.no})</option>)}
        </Select>
      </label>

      {share.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm">
          <p className="min-w-0 flex-1 basis-64"><b>{nameOf.get(to)} has {has} member{has === 1 ? "" : "s"}.</b> Moving {share.length} from {one ? one.name : "the other organisers"}{FIELDS.some((k) => f[k].length) ? " (within your filters)" : ""} would share them fairly. Members nobody has contacted yet are picked first. Nothing moves until you press Assign.</p>
          <button type="button" onClick={() => { setTicked(new Set(share)); setReview(new Set(share)); setQ(""); setWho("ticked"); }} className="rounded-full border border-brand-300 bg-white px-4 py-2 font-semibold text-brand-800 hover:bg-brand-100">Tick a fair share ({share.length})</button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FIELDS.map((k) => <MultiFilter key={k} label={LABEL[k]} options={options(k)} value={f[k]} onChange={(v) => setF((s) => ({ ...s, [k]: v }))} />)}
        <label className="min-w-0 text-sm font-medium">Show
          <Select value={who} onChange={(e) => { if (e.target.value === "ticked") setReview(new Set(ticked)); setWho(e.target.value); }} className="mt-1">
            <option value="free">Without an organiser</option>
            <option value="all">Everyone</option>
            {(ticked.size > 0 || who === "ticked") && <option value="ticked">Ticked ({chosen.length})</option>}
            {others.map((o) => <option key={o.id} value={o.id}>Now with {o.name} ({members.filter((m) => m.organiserId === o.id).length})</option>)}
          </Select>
        </label>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-3 size-4 text-muted" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
          placeholder="Name or MHPU number" aria-label="Search members to assign"
          className="h-10 w-full rounded-xl border border-line bg-white pe-3 ps-9 text-sm outline-none focus:border-brand-500" />
      </div>

      <div className="overflow-hidden rounded-xl border border-line">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-sand-50 px-4 py-2.5 text-sm">
          <label className="flex items-center gap-2.5 font-semibold">
            <input type="checkbox" className="size-4" checked={allShown} disabled={!shown.length} onChange={(e) => set(shown.map((m) => m.id), e.target.checked)} />
            Select all {shown.length} shown
          </label>
          {filtered && <button type="button" onClick={() => { setF(NONE); setQ(""); }} className="inline-flex items-center gap-1 font-semibold text-brand-700"><X className="size-3.5" /> Clear filters</button>}
        </div>
        <ul className="max-h-96 divide-y divide-line overflow-y-auto text-sm">
          {shown.map((m) => (
            <li key={m.id}>
              <label className="flex cursor-pointer items-start gap-2.5 px-4 py-2.5 hover:bg-sand-50">
                <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={ticked.has(m.id)} onChange={(e) => set([m.id], e.target.checked)} />
                <span className="min-w-0">
                  <span className="font-semibold">{m.name}</span> <span className="text-muted">{m.no}{m.status !== "ACTIVE" && ` · ${m.status.toLowerCase()}`}</span>
                  <span className="block text-xs text-muted">{[m.employer, m.atoll, m.profession].filter(Boolean).join(" · ")}</span>
                  {m.organiserId && <span className="block text-xs font-medium text-amber-800">Now with {nameOf.get(m.organiserId) ?? "another organiser"}{m.contacted && " · already contacted"}</span>}
                </span>
              </label>
            </li>
          ))}
          {shown.length === 0 && <li className="px-4 py-3 text-muted">No members match{who === "free" ? ". Members who already have an organiser are hidden; choose “Everyone” to see them." : "."}</li>}
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton disabled={!to || !chosen.length}
          confirm={moving ? `${moving} of these ${chosen.length} members will move from another organiser to ${nameOf.get(to)}. Continue?` : undefined}>
          <UserPlus className="size-4" /> {chosen.length ? `Assign ${chosen.length} member${chosen.length === 1 ? "" : "s"}` : "Assign members"}
        </SubmitButton>
        {chosen.length > 0 && <button type="button" onClick={() => setTicked(new Set())} className="text-sm font-semibold text-brand-700">Clear selection</button>}
        <span className="text-sm text-muted">{!to ? "Choose an organiser first." : chosen.length ? "Your ticks stay when you change the filters." : "Tick the members to assign."}</span>
      </div>
    </form>
  );
}
