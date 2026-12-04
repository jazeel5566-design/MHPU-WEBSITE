"use client";
import { useState } from "react";
import { FileUp, FileText, X } from "lucide-react";
import { Field, Input } from "@/components/ui";
import { CopyButton } from "@/components/members/copy-button";
import { shrinkImage } from "@/lib/shrink-image";
import { useT } from "@/components/lang-provider";

export type JoinPayment = {
  registration: number; dues: number; months: number; total: number;
  bankName: string; accountName: string; accountNumber: string; details: string;
};

/** Join form step: pay the joining fee by bank transfer and upload the slip (required). */
export function JoinPaymentStep({ payment, maxBytes, onSize }: { payment: JoinPayment; maxBytes: number; onSize: (bytes: number) => void }) {
  const T = useT();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [err, setErr] = useState("");

  async function pick(f: File | null, input?: HTMLInputElement) {
    setErr(""); setPreview("");
    if (!f) { setFile(null); onSize(0); return; }
    let out = f;
    try { out = await shrinkImage(f); } catch { /* keep original */ }
    if (out.size > maxBytes) {
      setFile(null); onSize(0);
      if (input) input.value = "";
      setErr(T("That file is too large. Please upload a smaller photo or PDF (max 4 MB)."));
      return;
    }
    if (input && out !== f) { const dt = new DataTransfer(); dt.items.add(out); input.files = dt.files; }
    setFile(out); onSize(out.size);
    if (out.type.startsWith("image/")) setPreview(URL.createObjectURL(out));
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        {payment.months > 0
          ? T("Transfer the registration fee and your first month's dues to the union's account, then upload the transfer slip.")
          : T("Transfer the registration fee to the union's account, then upload the transfer slip.")}
      </p>
      <div className="rounded-xl border border-line bg-sand-50 p-4 text-sm">
        <div className="flex justify-between"><span className="text-muted">{T("Registration fee")}</span><span className="font-semibold">MVR {payment.registration}</span></div>
        {payment.months > 0 && <div className="mt-1 flex justify-between"><span className="text-muted">{T("First month's dues")}</span><span className="font-semibold">MVR {payment.dues}</span></div>}
        <div className="mt-2 flex justify-between border-t border-line pt-2 text-base"><span className="font-bold">{T("Total to pay")}</span><span className="font-extrabold">MVR {payment.total}</span></div>
      </div>
      <div className="rounded-xl bg-brand-900 p-4 text-white">
        <div className="text-xs text-brand-200">{payment.bankName}</div>
        <div className="mt-1 text-sm">{payment.accountName}</div>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="font-mono text-xl font-extrabold tracking-wide">{payment.accountNumber}</span>
          <CopyButton value={payment.accountNumber} label={T("Copy")} />
        </div>
        {payment.details && <p className="mt-2 whitespace-pre-line text-xs text-brand-100">{payment.details}</p>}
      </div>
      <Field label={T("Transfer slip")} required hint={T("A photo, screenshot or PDF of the transfer receipt.")}>
        {file ? (
          <div className="flex items-center gap-3 rounded-xl border border-line bg-sand-50 p-3">
            {preview
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={preview} alt={T("Slip preview")} className="h-16 w-24 rounded-lg object-cover" />
              : <span className="grid h-16 w-24 place-items-center rounded-lg bg-white"><FileText className="size-7 text-brand-600" /></span>}
            <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{file.name}</div><div className="text-xs text-muted">{(file.size / 1024 / 1024).toFixed(2)} MB</div></div>
            <button type="button" onClick={(e) => { e.preventDefault(); pick(null); (document.getElementById("paymentSlip") as HTMLInputElement).value = ""; }} className="grid size-8 place-items-center rounded-full hover:bg-white" aria-label={T("Remove file")}><X className="size-4" /></button>
          </div>
        ) : (
          <span className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed border-sand-200 bg-sand-50 px-4 py-6 text-center hover:border-brand-400">
            <FileUp className="size-7 text-brand-500" />
            <span className="text-sm font-semibold">{T("Tap to upload the slip")}</span>
            <span className="text-xs text-muted">{T("Photo or PDF · PDFs up to 4 MB")}</span>
          </span>
        )}
        <input id="paymentSlip" name="paymentSlip" type="file" accept="image/*,.pdf" required className="sr-only" onChange={(e) => pick(e.target.files?.[0] ?? null, e.currentTarget)} />
      </Field>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <Field label={T("Transfer reference (optional)")} className="max-w-sm"><Input name="paymentReference" maxLength={60} /></Field>
    </div>
  );
}
