"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** One-click copy (e.g. the bank account number). */
export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Older browsers / non-secure pages: fall back to a hidden text box.
      const t = document.createElement("textarea");
      t.value = value; t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  };
  return (
    <button type="button" onClick={copy} aria-label={`${label}: ${value}`}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${done ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-line bg-white text-ink hover:bg-sand-50"}`}>
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      <span aria-live="polite">{done ? "Copied" : label}</span>
    </button>
  );
}
