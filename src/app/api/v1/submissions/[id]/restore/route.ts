import { notFound, route } from "@/lib/api";

export const POST = route(["group_admin"], async ({ db, me, id }) => {
  const row = (await db.query("UPDATE submissions SET deleted_at = NULL, deleted_by = NULL WHERE id = $1 AND deleted_at IS NOT NULL RETURNING tenant_id", [id])).rows[0];
  if (!row) throw notFound();
  await db.query("INSERT INTO submission_audit_logs (tenant_id, submission_id, user_id, action) VALUES ($1,$2,$3,$4)", [row.tenant_id, id, me.id, "Restaurée depuis la corbeille"]);
  return { ok: true };
});
