import { z } from "zod";
import { body, notFound, route } from "@/lib/api";
import { replaceAnswers } from "@/lib/submissions";

/** Modification des réponses par l'administrateur du groupe. */
export const PATCH = route(["group_admin"], async ({ db, me, req, id }) => {
  const r = await body(req, z.object({ answers: z.record(z.string(), z.any()) }));
  return replaceAnswers(db, me, id, r.answers);
});

/** Suppression réversible : l'enquête part dans la corbeille (restaurable), jamais perdue d'un clic. */
export const DELETE = route(["group_admin"], async ({ db, me, id }) => {
  const row = (await db.query("UPDATE submissions SET deleted_at = now(), deleted_by = $2 WHERE id = $1 AND deleted_at IS NULL RETURNING tenant_id", [id, me.id])).rows[0];
  if (!row) throw notFound();
  await db.query("INSERT INTO submission_audit_logs (tenant_id, submission_id, user_id, action) VALUES ($1,$2,$3,$4)", [row.tenant_id, id, me.id, "Mise à la corbeille"]);
  await db.query("SELECT app.log_event($1, $2, $3)", ["Enquête : mise à la corbeille", id.slice(0, 8), row.tenant_id]);
  return { ok: true };
});
