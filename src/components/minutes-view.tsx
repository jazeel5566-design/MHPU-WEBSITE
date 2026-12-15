import type { Minutes } from "@/lib/minutes";
import { OUTCOME_LABEL, pollsByItem, total, type PollResult } from "@/lib/meeting-polls";

function PollBox({ p, print }: { p: PollResult; print: boolean }) {
  const n = total(p);
  return (
    <div className={`mt-2 break-inside-avoid rounded-lg border px-3 py-2 ${print ? "border-black/30" : "border-line bg-sand-50"}`}>
      <p dir="auto"><b>Vote:</b> {p.question}</p>
      <p className="mt-0.5">
        {p.options.map((o, i) => <span key={i} className="me-3 inline-block"><span dir="auto">{o}</span>: <b>{p.counts[i] ?? 0}</b></span>)}
        <span className={print ? "text-black/70" : "text-muted"}>({n} vote{n === 1 ? "" : "s"})</span>
      </p>
      {p.outcome && <p className="mt-0.5 font-bold">Result: {OUTCOME_LABEL[p.outcome] ?? p.outcome}</p>}
    </div>
  );
}

/** Minutes in sections, for members (portal) and the printable PDF page. */
export function MinutesView({ m, print = false, polls = [] }: { m: Minutes; print?: boolean; polls?: PollResult[] }) {
  const { byItem, other } = pollsByItem(m, polls);
  const h = print ? "mt-7 mb-2 border-b border-black/20 pb-1 text-[13pt] font-bold uppercase tracking-wide" : "mb-2 mt-6 text-base font-bold text-ink first:mt-0";
  const body = "whitespace-pre-wrap break-words leading-relaxed";
  return (
    <div className={`mixed-script ${print ? "text-[11pt]" : "text-[15px] text-ink"}`}>
      <h2 className={h}>Attendance</h2>
      <p><b>Present ({m.present.length}):</b> {m.present.length ? m.present.map((p) => p.name + (p.no ? ` (${p.no})` : "")).join(", ") : "none recorded"}</p>
      {m.othersPresent && <p dir="auto" className={`mt-1 ${body}`}><b>Also present:</b> {m.othersPresent}</p>}
      {m.apologies && <p dir="auto" className={`mt-1 ${body}`}><b>Apologies:</b> {m.apologies}</p>}

      <h2 className={h}>Agenda</h2>
      {m.items.length === 0 && <p className="text-muted">No agenda items.</p>}
      <ol className="space-y-4">
        {m.items.map((it, i) => (
          <li key={i} className="break-inside-avoid-page">
            <h3 dir="auto" className="font-bold">{i + 1}. {it.title}{it.added && <span className="ms-2 text-xs font-semibold text-muted">(added at the meeting)</span>}</h3>
            {it.notes && <div dir="auto" className={`mt-1 ${body}`}>{it.notes}</div>}
            {(byItem.get(i) ?? []).map((p) => <PollBox key={p.id} p={p} print={print} />)}
          </li>
        ))}
      </ol>

      <h2 className={h}>Decisions</h2>
      {m.decisions.length === 0 ? <p className="text-muted">No decisions recorded.</p> : (
        <ol className="space-y-1.5">
          {m.decisions.map((d, i) => (
            <li key={i} dir="auto" className={`break-inside-avoid ${body}`}>
              <b>{i + 1}.</b> {d.text}
              {d.item !== null && m.items[d.item] && <span className="text-muted"> (item {d.item + 1})</span>}
            </li>
          ))}
        </ol>
      )}

      {other.length > 0 && (<>
        <h2 className={h}>Votes</h2>
        {other.map((p) => <PollBox key={p.id} p={p} print={print} />)}
      </>)}

      {m.other && (<>
        <h2 className={h}>Other notes</h2>
        <div dir="auto" className={body}>{m.other}</div>
      </>)}
    </div>
  );
}
