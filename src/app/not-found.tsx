import Link from "next/link";
import { Logo } from "@/components/logo";
import { getT } from "@/lib/i18n";

export const metadata = { title: "Page not found" };

/** Addresses that don't exist. */
export default async function NotFound() {
  const T = await getT();
  const btn = "inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-semibold";
  return (
    <main id="main" className="flex min-h-[70vh] flex-col items-center justify-center px-6 py-16 text-center">
      <Link href="/" className="mb-10"><Logo /></Link>
      <p className="text-sm font-bold uppercase tracking-[0.14em] text-coral-600">404</p>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{T("Page not found")}</h1>
      <p className="mt-3 max-w-md text-muted">{T("The page you were looking for isn't here. It may have moved, or the address may be mistyped.")}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/" className={`${btn} bg-brand-700 text-white hover:bg-brand-800`}>{T("Go to the home page")}</Link>
        <Link href="/news" className={`${btn} border border-line bg-white text-ink hover:bg-sand-50`}>{T("News")}</Link>
        <Link href="/contact" className={`${btn} text-brand-700 hover:bg-sand-50`}>{T("Contact us")}</Link>
      </div>
    </main>
  );
}
