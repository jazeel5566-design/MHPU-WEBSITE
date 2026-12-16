"use client";
import Link from "next/link";
import { RefreshCw, RotateCcw } from "lucide-react";
import { Logo } from "@/components/logo";

/*
 * What visitors see when a page fails. The most common cause is a page left open while the site
 * was updated: its form or page files belong to the old version (Vercel's Hobby plan has no
 * "skew protection"). Reloading fetches the new version.
 */

const STALE = /server action|unexpected response was received from the server|failed to fetch dynamically imported module|loading chunk|chunkloaderror|loading css chunk|importing a module script failed/i;

export function isStaleVersionError(e: { message?: string; name?: string } | null | undefined) {
  return !!e && STALE.test(`${e.name ?? ""} ${e.message ?? ""}`);
}

const btn = "inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold";

export function ErrorScreen({ error, reset, T = (s: string) => s }: { error: Error & { digest?: string }; reset?: () => void; T?: (s: string) => string }) {
  const stale = isStaleVersionError(error);
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center px-6 py-16 text-center">
      <Link href="/" className="mb-10"><Logo /></Link>
      {stale ? (
        <>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{T("The website was just updated")}</h1>
          <p className="mt-3 max-w-md text-muted">{T("This page was opened before the update, so it couldn't finish. Reload the page to continue. If you were filling in a form, please check it and send it again.")}</p>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{T("Something went wrong")}</h1>
          <p className="mt-3 max-w-md text-muted">{T("Sorry, this page couldn't load. Please try again. If it keeps happening, contact the MHPU office.")}</p>
        </>
      )}
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => window.location.reload()} className={`${btn} bg-brand-700 text-white hover:bg-brand-800`}><RefreshCw className="size-4" /> {T("Reload page")}</button>
        {!stale && reset && <button type="button" onClick={() => reset()} className={`${btn} border border-line bg-white text-ink hover:bg-sand-50`}><RotateCcw className="size-4" /> {T("Try again")}</button>}
        <Link href="/" className={`${btn} text-brand-700 hover:bg-sand-50`}>{T("Go to the home page")}</Link>
      </div>
      {error.digest && !stale && <p className="mt-8 text-xs text-muted">{T("Error reference")}: {error.digest}</p>}
    </div>
  );
}
