import { Badge } from "@/components/ui";
import { resultsOf } from "@/lib/contact-notes";

/** The results of one contact-log entry, as badges ("Note" when it only has remarks). */
export function ContactResults({ result }: { result: string }) {
  const results = resultsOf(result);
  if (!results.length) return <Badge>Note</Badge>;
  return <>{results.map((r) => <Badge key={r.key} tone={r.tone}>{r.label}</Badge>)}</>;
}
