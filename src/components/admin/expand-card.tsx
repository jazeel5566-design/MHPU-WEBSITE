"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/utils";

/** A card showing only its heading and summary until it's clicked. Opens by itself when a link points to it (#id) or `openNow` is set. */
export function ExpandCard({ id, title, desc, summary, openNow = false, children }: { id: string; title: string; desc: string; summary?: ReactNode; openNow?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(openNow);
  useEffect(() => {
    const check = () => { if (openNow || window.location.hash === `#${id}`) setOpen(true); };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, [id, openNow]);
  return (
    <Card id={id} className="scroll-mt-24">
      <h2>
        <button type="button" aria-expanded={open} aria-controls={`${id}-list`} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-4 rounded-2xl px-5 py-4 text-start hover:bg-sand-50">
          <span className="min-w-0">
            <span className="block font-semibold text-ink">{title}</span>
            <span className="mt-0.5 block font-sans text-sm font-normal text-muted">{desc}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 font-sans text-sm font-semibold text-brand-700"><span className="hidden sm:inline">{open ? "Hide members" : "Show members"}</span><ChevronDown className={cn("size-5 transition-transform", open && "rotate-180")} /></span>
        </button>
      </h2>
      {summary}
      <div id={`${id}-list`} hidden={!open} className="border-t border-line">{children}</div>
    </Card>
  );
}
