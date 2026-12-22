"use client";
import { useMemo, useState } from "react";
import { Mail, Search, Users, X } from "lucide-react";

/** Everything the "Who's invited" picker needs (sent from the server page). */
export type InviteOptions = {
  unions: { id: string; name: string }[];
  professions: string[];
  atolls: string[];
  groups: { id: string; name: string; memberIds: string[] }[];
  members: { id: string; name: string; no: string; aff: string | null; prof: string; atoll: string; rep: boolean; status: string; email: boolean }[];
};

type Props = {
  options: InviteOptions;
  visibility: string;
  inviteGroups: string[];
  inviteMemberIds: string[];
  includeInactive: boolean;
  emailedAt: string | null;
  emailedCount: number;
  /** SMS is set up: offer to text the invited members too. */
  sms?: boolean;
};

const AUDIENCES = [
  { v: "PUBLIC", label: "Everyone", desc: "Shown on the public Events page. All members get the email." },
  { v: "MEMBERS", label: "All members", desc: "Only members see it, in their portal." },
  { v: "SELECTED", label: "Selected members", desc: "Only the groups and members you choose (and staff) see it." },
];

export function EventAudience({ options, ...init }: Props) {
  const [visibility, setVisibility] = useState(init.visibility);
  const [tokens, setTokens] = useState<string[]>(init.inviteGroups);
  const [ids, setIds] = useState<string[]>(init.inviteMemberIds);
  const [inactive, setInactive] = useState(init.includeInactive);
  const [q, setQ] = useState("");

  const toggle = (t: string) => setTokens((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
  const byId = useMemo(() => new Map(options.members.map((m) => [m.id, m])), [options.members]);

  // Who it's for, worked out the same way as the server (src/lib/event-invites.ts).
  const invited = useMemo(() => {
    const okStatus = (s: string) => (inactive ? s !== "RESIGNED" : s === "ACTIVE");
    const pool = options.members.filter((m) => okStatus(m.status));
    if (visibility !== "SELECTED") return pool;
    const groupIds = new Set(options.groups.filter((g) => tokens.includes(`GROUP:${g.id}`)).flatMap((g) => g.memberIds));
    return pool.filter((m) => ids.includes(m.id) || groupIds.has(m.id) || (m.aff && tokens.includes(`UNION:${m.aff}`)) || tokens.includes(`PROF:${m.prof}`) || tokens.includes(`ATOLL:${m.atoll}`) || (m.rep && tokens.includes("REPS")));
  }, [visibility, tokens, ids, inactive, options]);
  const withEmail = invited.filter((m) => m.email).length;

  const results = q.trim().length < 2 ? [] : options.members.filter((m) => !ids.includes(m.id) && (m.name.toLowerCase().includes(q.trim().toLowerCase()) || m.no.toLowerCase().includes(q.trim().toLowerCase()))).slice(0, 8);

  const section = (title: string, items: { t: string; label: string; n?: number }[]) => {
    const on = items.filter((i) => tokens.includes(i.t)).length;
    return (
      <details className="rounded-lg border border-line" open={on > 0}>
        <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">{title}{on > 0 && <span className="ms-2 rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-800">{on} ticked</span>}</summary>
        <div className="grid max-h-56 gap-1 overflow-y-auto border-t border-line p-3 sm:grid-cols-2">
          {items.length === 0 && <p className="text-xs text-muted">None yet.</p>}
          {items.map((i) => (
            <label key={i.t} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={tokens.includes(i.t)} onChange={() => toggle(i.t)} className="accent-brand-700" />
              <span>{i.label}{i.n !== undefined && <span className="text-xs text-muted"> · {i.n}</span>}</span>
            </label>
          ))}
        </div>
      </details>
    );
  };
  const count = (f: (m: InviteOptions["members"][number]) => boolean) => options.members.filter((m) => m.status === "ACTIVE" && f(m)).length;

  return (
    <div className="space-y-4">
      <input type="hidden" name="visibility" value={visibility} />
      {visibility === "SELECTED" && tokens.map((t) => <input key={t} type="hidden" name="inviteGroups" value={t} />)}
      {visibility === "SELECTED" && ids.map((id) => <input key={id} type="hidden" name="inviteMemberIds" value={id} />)}

      <div className="grid gap-2 sm:grid-cols-3">
        {AUDIENCES.map((a) => (
          <label key={a.v} className={`cursor-pointer rounded-xl border p-3 text-sm ${visibility === a.v ? "border-brand-600 bg-brand-50" : "border-line hover:bg-sand-50"}`}>
            <span className="flex items-center gap-2 font-semibold"><input type="radio" checked={visibility === a.v} onChange={() => setVisibility(a.v)} className="accent-brand-700" /> {a.label}</span>
            <span className="mt-1 block text-xs text-muted">{a.desc}</span>
          </label>
        ))}
      </div>

      {visibility === "SELECTED" && (
        <div className="space-y-2">
          {section("Member groups", [...options.groups.map((g) => ({ t: `GROUP:${g.id}`, label: g.name, n: g.memberIds.length })), { t: "REPS", label: "Union reps", n: count((m) => m.rep) }])}
          {section("Workplace unions", options.unions.map((u) => ({ t: `UNION:${u.id}`, label: u.name, n: count((m) => m.aff === u.id) })))}
          {section("Professions", options.professions.map((p) => ({ t: `PROF:${p}`, label: p, n: count((m) => m.prof === p) })))}
          {section("Atolls", options.atolls.map((a) => ({ t: `ATOLL:${a}`, label: a, n: count((m) => m.atoll === a) })))}
          <div className="rounded-lg border border-line p-3">
            <div className="mb-2 text-sm font-semibold">Individual members</div>
            {ids.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {ids.map((id) => (
                  <span key={id} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pe-1 ps-3 text-xs font-semibold text-brand-800">
                    {byId.get(id)?.name ?? "Removed member"} <span className="font-normal text-muted">{byId.get(id)?.no}</span>
                    <button type="button" onClick={() => setIds((s) => s.filter((x) => x !== id))} className="rounded-full p-0.5 hover:bg-brand-100" aria-label={`Remove ${byId.get(id)?.name ?? "member"}`}><X className="size-3.5" /></button>
                  </span>
                ))}
              </div>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} placeholder="Add a member: type a name or MHPU number" className="h-9 w-full rounded-lg border border-line bg-white ps-9 pe-3 text-sm outline-none focus:border-brand-500" />
            </div>
            {results.length > 0 && (
              <ul className="mt-1 divide-y divide-line rounded-lg border border-line text-sm">
                {results.map((m) => (
                  <li key={m.id}><button type="button" onClick={() => { setIds((s) => [...s, m.id]); setQ(""); }} className="flex w-full justify-between gap-2 px-3 py-2 text-start hover:bg-sand-50">
                    <span className="font-semibold">{m.name}</span><span className="text-xs text-muted">{m.no}{m.status !== "ACTIVE" ? " · not active" : ""}</span>
                  </button></li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="includeInactive" checked={inactive} onChange={(e) => setInactive(e.target.checked)} className="mt-0.5 accent-brand-700" />
        <span>Include members who are not active<span className="block text-xs text-muted">They get the email too. Members who resigned are never included.</span></span>
      </label>

      <div className="flex items-center gap-2 rounded-lg bg-sand-50 px-3 py-2 text-sm">
        <Users className="size-4 shrink-0 text-brand-700" />
        <span><b>{invited.length}</b> member{invited.length === 1 ? "" : "s"} invited · <b>{withEmail}</b> will get the email{invited.length - withEmail > 0 && <span className="text-muted"> · {invited.length - withEmail} have no email address</span>}</span>
      </div>

      <div className="rounded-lg border border-line p-3">
        {init.emailedAt && <p className="mb-2 flex items-center gap-1.5 text-xs text-muted"><Mail className="size-3.5" /> Last emailed to {init.emailedCount} on {new Date(init.emailedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>}
        {init.emailedAt ? <p className="text-sm">To send it again, save your changes, then use <b>Notify members</b> below the form.</p> : (
        <label className="flex items-start gap-2 text-sm font-medium">
          <input type="checkbox" name="notify" defaultChecked className="mt-0.5 accent-brand-700" />
          <span>Email the invited members when I save
            <span className="block text-xs font-normal text-muted">Sent only if the event is published. The email has the date, place and (for online meetings) the join link. Our email service sends up to 300 emails a day.</span></span>
        </label>)}
        {!init.emailedAt && init.sms && (
          <label className="mt-3 flex items-start gap-2 text-sm font-medium">
            <input type="checkbox" name="notifySms" className="mt-0.5 accent-brand-700" />
            <span>Also send an SMS to the invited members
              <span className="block text-xs font-normal text-muted">Says when it is and asks them to log in to the website and join the meeting. Sent only if the event is published. Each SMS is charged.</span></span>
          </label>)}
        {withEmail > 300 && <p className="mt-2 text-xs font-semibold text-amber-700">That&apos;s more than 300 emails: some may not go out today.</p>}
      </div>
    </div>
  );
}
