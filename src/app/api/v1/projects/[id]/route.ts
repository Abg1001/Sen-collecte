import { z } from "zod";
import { body, notFound, route } from "@/lib/api";

/** Le titulaire modifie son projet ou l'archive ; un projet suspendu ne peut être réactivé que par le Super Administrateur. */
export const PATCH = route(["group_admin"], async ({ db, req, id }) => {
  const d = await body(req, z.object({ name: z.string().trim().min(2).max(120).optional(), description: z.string().trim().max(1000).optional(), status: z.enum(["active", "archived"]).optional() }));
  const r = await db.query(`UPDATE projects SET name = coalesce($2, name), description = coalesce($3, description), status = coalesce($4, status)
    WHERE id = $1 AND status <> 'suspended' RETURNING id`, [id, d.name ?? null, d.description ?? null, d.status ?? null]);
  if (!r.rowCount) throw notFound();
  return { ok: true };
});
