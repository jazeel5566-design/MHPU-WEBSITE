import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { readApplicationFile, mimeFor } from "@/lib/storage";
import { DUES_APPROVERS } from "@/lib/constants";

/** A dues transfer slip: dues approvers, or the member who uploaded it. Never cached; staff views are audited. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Forbidden", { status: 403 });
  const { id } = await params;
  const sub = await db.duesSubmission.findUnique({ where: { id }, select: { memberId: true, slipFile: true } });
  const approver = (DUES_APPROVERS as readonly string[]).includes(user.role);
  if (!sub || !sub.slipFile || !(approver || user.member?.id === sub.memberId)) return new NextResponse("Not found", { status: 404 });
  try {
    const buf = await readApplicationFile(sub.slipFile);
    if (approver) await audit(user.id, "view_dues_slip", "DuesSubmission", id);
    return new NextResponse(new Uint8Array(buf), {
      headers: { "Content-Type": mimeFor(sub.slipFile), "Content-Disposition": "inline", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new NextResponse("File missing", { status: 404 });
  }
}
