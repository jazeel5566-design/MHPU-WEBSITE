"use client";
import { useState } from "react";
import { DUES_MONTHS, MAX_DUES_MONTHS } from "@/lib/constants";
import { cn } from "@/lib/utils";

/** Pick how many months of dues (quick choices, or type a number); the total updates as you choose. */
export function MonthsPicker({ dues, label, totalLabel = "Total", initial = 1 }: { dues: number; label: string; totalLabel?: string; initial?: number }) {
  const [text, setText] = useState(String(initial));
  const n = Number(text);
  const valid = Number.isInteger(n) && n >= 1 && n <= MAX_DUES_MONTHS;
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap items-center gap-2">
        {DUES_MONTHS.map((m) => (
          <button key={m} type="button" aria-pressed={valid && n === m} onClick={() => setText(String(m))}
            className={cn("h-10 rounded-full px-4 text-sm font-semibold", valid && n === m ? "bg-brand-700 text-white" : "bg-white ring-1 ring-line hover:ring-brand-400")}>
            {m} {m > 1 ? "months" : "month"}
          </button>
        ))}
        <label className="flex items-center gap-2 text-sm text-muted">
          or
          <input name="months" type="number" inputMode="numeric" min={1} max={MAX_DUES_MONTHS} step={1} required value={text}
            onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 2))} aria-label="Number of months"
            className="h-10 w-20 rounded-xl border border-line bg-white px-3 text-center font-semibold text-ink focus:border-brand-400 focus:outline-none" />
          months
        </label>
      </div>
      <p className="text-sm" aria-live="polite">
        {valid
          ? <>{totalLabel}: <span className="text-lg font-extrabold">MVR {(n * dues).toLocaleString()}</span> <span className="text-muted">({n} × MVR {dues.toLocaleString()})</span></>
          : <span className="text-red-600">Enter a number of months from 1 to {MAX_DUES_MONTHS}.</span>}
      </p>
    </fieldset>
  );
}
