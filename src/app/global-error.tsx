"use client";
import "./globals.css";
import { ErrorScreen } from "@/components/error-screen";

/** Errors in the site's outer layout itself: this replaces the whole page, so it brings its own <html>. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">
        <main id="main"><ErrorScreen error={error} /></main>
      </body>
    </html>
  );
}
