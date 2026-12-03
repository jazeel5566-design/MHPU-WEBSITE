"use client";
import { useState } from "react";
import { buttonClass } from "@/components/ui";

export function BackupCodes({ codes, next }: { codes: string[]; next: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <ul className="grid grid-cols-2 gap-2 rounded-xl bg-sand-50 p-4 font-mono text-sm">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <div className="flex flex-wrap gap-2 print:hidden">
        <button type="button" className={buttonClass("outline", "sm")} onClick={() => navigator.clipboard.writeText(codes.join("\n")).then(() => setCopied(true))}>{copied ? "Copied" : "Copy codes"}</button>
        <button type="button" className={buttonClass("outline", "sm")} onClick={() => window.print()}>Print</button>
      </div>
      <a href={next} className={buttonClass("primary", "lg", "w-full print:hidden")}>I&apos;ve saved them, continue</a>
    </>
  );
}
