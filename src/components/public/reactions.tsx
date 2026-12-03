"use client";
import { useState, useTransition } from "react";
import { Heart, ThumbsDown, ThumbsUp } from "lucide-react";
import { reactToPost } from "@/app/actions/public";
import { cn } from "@/lib/utils";

type Kind = "LIKE" | "DISLIKE" | "HEART";
type Counts = Record<Kind, number>;

const BUTTONS: { kind: Kind; Icon: typeof ThumbsUp; on: string }[] = [
  { kind: "LIKE", Icon: ThumbsUp, on: "border-brand-600 bg-brand-50 text-brand-800" },
  { kind: "DISLIKE", Icon: ThumbsDown, on: "border-slate-500 bg-slate-100 text-slate-800" },
  { kind: "HEART", Icon: Heart, on: "border-coral-500 bg-coral-50 text-coral-600" },
];

/** 👍 / 👎 / ❤️ with public counts. One per browser: tap another to switch, the same one again to take it back. */
export function Reactions({ postId, counts: start, mine: startMine, labels }: { postId: string; counts: Counts; mine: Kind | null; labels: Record<Kind, string> }) {
  const [counts, setCounts] = useState(start);
  const [mine, setMine] = useState(startMine);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const react = (kind: Kind) => {
    // Show the change at once; the server's answer then replaces it.
    const next = { ...counts };
    if (mine) next[mine] = Math.max(0, next[mine] - 1);
    if (mine !== kind) next[kind] += 1;
    const before = { counts, mine };
    setCounts(next);
    setMine(mine === kind ? null : kind);
    setError("");
    startTransition(async () => {
      const r = await reactToPost(postId, kind);
      if (r.error || !r.counts) { setCounts(before.counts); setMine(before.mine); setError(r.error ?? "Something went wrong."); return; }
      setCounts(r.counts);
      setMine((r.mine as Kind | null) ?? null);
    });
  };

  return (
    <div>
      <div className="flex flex-wrap gap-2" dir="ltr">
        {BUTTONS.map(({ kind, Icon, on }) => (
          <button
            key={kind} type="button" onClick={() => react(kind)} disabled={pending}
            aria-pressed={mine === kind} aria-label={`${labels[kind]} (${counts[kind]})`} title={labels[kind]}
            className={cn("inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition disabled:cursor-wait", mine === kind ? on : "border-line bg-white text-ink hover:bg-sand-50")}
          >
            <Icon className={cn("size-4", mine === kind && kind === "HEART" && "fill-current")} />
            <span className="tabular-nums">{counts[kind]}</span>
          </button>
        ))}
      </div>
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
    </div>
  );
}
