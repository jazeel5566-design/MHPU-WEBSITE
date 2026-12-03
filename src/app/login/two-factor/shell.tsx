import Link from "next/link";
import { Logo } from "@/components/logo";

/** Plain centred page for the two-factor steps (outside the portals). */
export function TwoFactorShell({ title, desc, children }: { title: string; desc?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-sand-50/60 px-6 py-8">
      <Link href="/"><Logo /></Link>
      <div className="mx-auto mt-10 w-full max-w-md rounded-2xl border border-line bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
        {desc && <div className="mt-2 text-sm text-muted">{desc}</div>}
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}
