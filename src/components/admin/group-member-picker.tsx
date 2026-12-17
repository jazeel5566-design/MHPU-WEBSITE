"use client";
import { useState } from "react";
import { Search, UserPlus, X } from "lucide-react";
import { SubmitButton } from "@/components/submit-button";

type M = { id: string; name: string; no: string; employer: string; active: boolean };

/** Find members by name or MHPU number, pick several, then add them to the group in one go. */
export function GroupMemberPicker({ groupId, groupName, members, action, title = "Add members", single = false, button, emptyText = "No match (members already in the group aren't listed)." }: {
  groupId: string; groupName: string; members: M[]; action: (fd: FormData) => Promise<void>;
  /** Heading above the search box. */ title?: string;
  /** Pick only one member (the search box hides once one is picked). */ single?: boolean;
  /** Button text (default "Add member" / "Add n members"). */ button?: string;
  /** Shown when the search finds nobody. */ emptyText?: string;
}) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<M[]>([]);
  const needle = q.trim().toLowerCase();
  const results = needle.length < 2 ? [] : members.filter((m) => !picked.some((p) => p.id === m.id) && (m.name.toLowerCase().includes(needle) || m.no.toLowerCase().includes(needle) || m.no.toLowerCase().endsWith(needle.padStart(4, "0")))).slice(0, 8);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={groupId} />
      {picked.map((m) => <input key={m.id} type="hidden" name="memberIds" value={m.id} />)}
      <div className="text-sm font-medium">{title}</div>
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {picked.map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pe-1 ps-3 text-xs font-semibold text-brand-800">
              {m.name} <span className="font-normal text-muted">{m.no}</span>
              <button type="button" onClick={() => setPicked((s) => s.filter((x) => x.id !== m.id))} className="rounded-full p-0.5 hover:bg-brand-100" aria-label={`Remove ${m.name}`}><X className="size-3.5" /></button>
            </span>
          ))}
        </div>
      )}
      {!(single && picked.length) && <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (results[0]) { setPicked((s) => [...s, results[0]]); setQ(""); } } }}
          placeholder="Search by name or MHPU number" aria-label={`Search members to add to ${groupName}`}
          className="h-9 w-full rounded-lg border border-line bg-white pe-3 ps-9 text-sm outline-none focus:border-brand-500" />
        {results.length > 0 && (
          <ul className="mt-1 divide-y divide-line overflow-hidden rounded-lg border border-line bg-white text-sm">
            {results.map((m) => (
              <li key={m.id}><button type="button" onClick={() => { setPicked((s) => [...s, m]); setQ(""); }} className="flex w-full justify-between gap-2 px-3 py-2 text-start hover:bg-sand-50">
                <span className="font-semibold">{m.name}</span><span className="text-xs text-muted">{m.no} · {m.employer}{m.active ? "" : " · not active"}</span>
              </button></li>
            ))}
          </ul>
        )}
        {needle.length >= 2 && results.length === 0 && <p className="mt-1 text-xs text-muted">{emptyText}</p>}
      </div>}
      <SubmitButton size="sm" variant="outline" disabled={!picked.length}><UserPlus className="size-4" /> {button ?? (picked.length > 1 ? `Add ${picked.length} members` : "Add member")}</SubmitButton>
    </form>
  );
}
