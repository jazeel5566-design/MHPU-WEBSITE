"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRightLeft } from "lucide-react";
import { Select } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

/**
 * Around one organiser's list: tick members there, pick another organiser, move them.
 * The tick boxes in the list are <input type="checkbox" name="memberIds" form={`move-${from.id}`}>.
 */
export function MoveMembers({ from, others, action, children }: { from: { id: string; name: string }; others: { id: string; name: string; n: number }[]; action: (fd: FormData) => Promise<void>; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(0);
  const [total, setTotal] = useState(0);
  const [to, setTo] = useState("");
  const boxes = () => [...(box.current?.querySelectorAll<HTMLInputElement>('input[name="memberIds"]') ?? [])];
  const count = () => { const all = boxes(); setTotal(all.length); setN(all.filter((x) => x.checked).length); };
  useEffect(count); // the list changes after members move
  const target = others.find((o) => o.id === to);
  return (
    <div ref={box} onChange={count}>
      <form id={`move-${from.id}`} action={action} className="sticky top-16 z-10 flex lg:top-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-sand-50 px-5 py-2.5 text-sm">
        <input type="hidden" name="from" value={from.id} />
        <label className="flex items-center gap-2.5 font-semibold">
          <input type="checkbox" className="size-4" checked={total > 0 && n === total} onChange={(e) => { for (const x of boxes()) x.checked = e.target.checked; }} />
          {n ? `${n} selected` : "Select all"}
        </label>
        {n === 0 ? <span className="text-muted">Tick members to move them to another organiser.</span> : (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <Select name="id" value={to} onChange={(e) => setTo(e.target.value)} aria-label={`Move ${from.name}'s selected members to`} className="w-auto min-w-0 max-w-full py-1.5">
              <option value="">Move to…</option>
              {others.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.n})</option>)}
            </Select>
            <SubmitButton size="sm" disabled={!target} pendingText="Moving…" confirm={`Move ${n} member${n === 1 ? "" : "s"} from ${from.name} to ${target?.name}?`}><ArrowRightLeft className="size-4" /> Move</SubmitButton>
          </div>
        )}
      </form>
      {children}
    </div>
  );
}
