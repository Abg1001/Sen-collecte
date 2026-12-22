import { z } from "zod";
import { body, HttpError, notFound, route } from "@/lib/api";
import { STATUS_LABEL } from "@/lib/submissions";

export const POST = route(["super_admin", "group_admin"], async ({ db, me, req, id }) => {
  const r = await body(req, z.object({ decision: z.enum(["approved", "pending_review", "rejected", "to_correct"]), comment: z.string().trim().max(2000).optional() }));
  if ((r.decision === "rejected" || r.decision === "to_correct") && !r.comment) throw new HttpError(400, "Expliquez la raison à l'agent");
  const row = (await db.query("UPDATE submissions SET status=$2 WHERE id=$1 AND deleted_at IS NULL RETURNING tenant_id", [id, r.decision])).rows[0];
  if (!row) throw notFound();
  await db.query("INSERT INTO submission_reviews (tenant_id, submission_id, reviewer_id, decision, comment) VALUES ($1,$2,$3,$4,$5)",
    [row.tenant_id, id, me.id, r.decision === "pending_review" ? "comment" : r.decision, r.comment || (r.decision === "pending_review" ? "Mise en attente par l'administrateur" : null)]);
  await db.query("INSERT INTO submission_audit_logs (tenant_id, submission_id, user_id, action) VALUES ($1,$2,$3,$4)", [row.tenant_id, id, me.id, STATUS_LABEL[r.decision]]);
  await db.query("SELECT app.log_event($1, $2, $3)", [`Enquête : ${STATUS_LABEL[r.decision].toLowerCase()}`, id.slice(0, 8), row.tenant_id]);
  return { ok: true };
});
