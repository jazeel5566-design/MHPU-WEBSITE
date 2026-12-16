"use client";
import { ErrorScreen } from "@/components/error-screen";
import { useT } from "@/components/lang-provider";

/** Errors inside any page (the site's layout still works). */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const T = useT();
  return <main id="main"><ErrorScreen error={error} reset={reset} T={T} /></main>;
}
