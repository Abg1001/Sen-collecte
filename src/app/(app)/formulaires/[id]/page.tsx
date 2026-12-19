import { notFound } from "next/navigation";
import { Builder } from "@/components/builder";
import { page } from "@/lib/auth";
import { loadDefinition } from "@/lib/forms";

export default async function EditForm({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { me, data } = await page(["super_admin", "group_admin"], async (db) => {
    if (!(await db.query("SELECT 1 FROM forms WHERE id=$1", [id])).rowCount) return null;
    const loaded = await loadDefinition(db, id);
    return {
      ...loaded,
      file: (await db.query("SELECT filename FROM form_files WHERE form_id=$1", [id])).rows[0]?.filename as string | undefined,
      groups: (await db.query("SELECT id, name FROM tenants WHERE status='active' ORDER BY name")).rows,
    };
  });
  if (!data) notFound();
  return <Builder key={data.version.id} id={id} initial={data.definition} status={data.form.status} published={!!data.version.published_at} version={data.version.version}
    template={!data.form.tenant_id} superAdmin={me.role === "super_admin"} file={data.file} groups={data.groups} />;
}
