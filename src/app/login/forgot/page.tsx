import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/logo";
import { getT } from "@/lib/i18n";
import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Forgot password" };

export default async function ForgotPage() {
  const T = await getT();
  return (
    <div className="flex min-h-screen flex-col px-6 py-8 sm:px-12">
      <Link href="/"><Logo /></Link>
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
        <Link href="/login" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" /> {T("Back to sign in")}</Link>
        <h1 className="text-3xl font-extrabold tracking-tight">{T("Forgot your password?")}</h1>
        <p className="mt-2 text-muted">{T("Enter your email or membership number. We'll email a new password to the email address on your MHPU record.")}</p>
        <div className="mt-6"><ForgotForm /></div>
        <p className="mt-6 text-center text-sm text-muted">{T("No email address on your record, or no longer have access to it? Call the help line or email the membership office.")}</p>
      </div>
    </div>
  );
}
