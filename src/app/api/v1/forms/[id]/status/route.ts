import { z } from "zod";
import { body, notFound, route } from "@/lib/api";

export const POST = route(["super_admin", "group_admin"], async ({ db, req, id }) => {
  const { status } = await body(req, z.object({ status: z.enum(["suspended", "archived", "deployed"]) }));
  const row = (await db.query("UPDATE forms SET status=$2 WHERE id=$1 RETURNING title, tenant_id", [id, status])).rows[0];
  if (!row) throw notFound();
  await db.query("UPDATE form_deployments SET status=$2 WHERE form_id=$1", [id, status]);
  await db.query("SELECT app.log_event($1, $2, $3)", [`Formulaire ${status === "deployed" ? "réactivé" : status === "suspended" ? "suspendu" : "archivé"}`, row.title, row.tenant_id]);
  return { ok: true };
});
