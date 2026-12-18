import { Badge } from "@/components/ui";
import { resultsOf } from "@/lib/contact-notes";

/** The results of one contact-log entry, as badges. */
export function ContactResults({ result }: { result: string }) {
  return <>{resultsOf(result).map((r) => <Badge key={r.key} tone={r.tone}>{r.label}</Badge>)}</>;
}
