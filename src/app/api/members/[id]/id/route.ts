import path from "node:path";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getPortalUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { readApplicationFile, mimeFor } from "@/lib/storage";
import { canViewIdCopy, memberIdCopy } from "@/lib/member-id";

/** A member's ID / passport copy: authorised staff only, never cached, every view audited. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getPortalUser();
  if (!user || !canViewIdCopy(user)) return new NextResponse("Forbidden", { status: 403 });
  const { id } = await params;
  const [m, copy] = await Promise.all([db.member.findUnique({ where: { id }, select: { membershipNo: true } }), memberIdCopy(id)]);
  if (!m || !copy) return new NextResponse("Not found", { status: 404 });
  try {
    const buf = await readApplicationFile(copy.file);
    await audit(user.id, "view_id", "Member", id, m.membershipNo);
    const name = `${m.membershipNo.replace(/[^\w-]/g, "")}-ID${path.extname(copy.file)}`;
    return new NextResponse(new Uint8Array(buf), {
      headers: { "Content-Type": mimeFor(copy.file), "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new NextResponse("File missing", { status: 404 });
  }
}
