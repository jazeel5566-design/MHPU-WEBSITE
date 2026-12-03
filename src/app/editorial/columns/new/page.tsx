import { requireRole } from "@/lib/auth";
import { writerOptions } from "@/lib/column-staff";
import { PageHeader } from "@/components/ui";
import { ColumnForm } from "@/components/editorial/column-form";

export const metadata = { title: "New column" };

export default async function NewColumn() {
  await requireRole(["ADMIN", "GENERAL_SECRETARY", "PRESIDENT", "EDITOR"], "/editorial");
  return (
    <div>
      <PageHeader kicker="Newsroom" title="New column" />
      <ColumnForm staff={await writerOptions()} c={{ name: "", nameDv: null, slug: "", description: null, descriptionDv: null, active: true, writerIds: [] }} />
    </div>
  );
}
