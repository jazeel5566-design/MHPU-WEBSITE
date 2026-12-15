import { ListOrdered } from "lucide-react";

/** A meeting's agenda for members (set by staff on the event). Folds away; open by default. */
export function AgendaList({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <details open className="group mixed-script rounded-xl border border-line bg-sand-50 px-3 py-2 text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold text-ink [&::-webkit-details-marker]:hidden">
        <ListOrdered className="size-4 text-brand-700" /> Agenda · {items.length} item{items.length === 1 ? "" : "s"}
        <span className="ms-auto text-xs font-medium text-muted group-open:hidden">Show</span>
        <span className="ms-auto hidden text-xs font-medium text-muted group-open:inline">Hide</span>
      </summary>
      <ol className="mt-1.5 list-decimal space-y-0.5 ps-6 text-ink">
        {items.map((a, i) => <li key={i} dir="auto" className="break-words">{a}</li>)}
      </ol>
    </details>
  );
}
