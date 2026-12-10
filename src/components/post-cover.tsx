import { cn } from "@/lib/utils";

/** An article's cover photo, or, when it has none, the MHPU logo on dark blue
 *  (never a photo borrowed from another article). Size it with className. */
export function PostCover({ src, className }: { src?: string | null; className?: string }) {
  if (src)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={cn("object-cover", className)} loading="lazy" />;
  return (
    <div className={cn("grid place-items-center bg-brand-900", className)} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/mhpu-mark.png" alt="" className="h-1/2 max-h-28 w-auto" />
    </div>
  );
}
