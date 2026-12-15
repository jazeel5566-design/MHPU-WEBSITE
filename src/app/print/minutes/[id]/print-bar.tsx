"use client";
import { useEffect } from "react";
import { FileDown, X } from "lucide-react";

/** Opens the print window once the page (and its fonts) have loaded; choose "Save as PDF" there. */
export function PrintBar() {
  useEffect(() => {
    let done = false;
    const go = () => { if (!done) { done = true; window.print(); } };
    const t = setTimeout(() => (document.fonts?.ready ?? Promise.resolve()).then(() => setTimeout(go, 300)), 200);
    return () => { clearTimeout(t); done = true; };
  }, []);
  return (
    <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-2 print:hidden">
      <p className="text-sm text-ink">To get a PDF, choose <b>Save as PDF</b> as the printer, then Save.</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => window.print()} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"><FileDown className="size-4" /> Save as PDF</button>
        <button type="button" onClick={() => window.close()} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-4 text-sm font-semibold"><X className="size-4" /> Close</button>
      </div>
    </div>
  );
}
