import { z } from "zod";
import { body, HttpError, notFound, route } from "@/lib/api";
import { cleanGeometry } from "@/lib/geo";
import { notifyAssignments } from "@/lib/notify";
import { name } from "@/lib/schemas";

export const PATCH = route(["super_admin", "group_admin"], async ({ db, req, id }) => {
  const p = await body(req, z.object({
    name: name.optional(), kind: z.enum(["zone", "commune"]).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    geometry: z.any().optional(), agentIds: z.array(z.uuid()).max(500).optional(),
  }));
  let geometry: string | null = null;
  if (p.geometry) {
    const geo = cleanGeometry(p.geometry);
    if (!geo.ok) throw new HttpError(400, geo.error);
    geometry = JSON.stringify(geo.geometry);
  }
  if (p.name && (await db.query("SELECT 1 FROM zones WHERE lower(name) = lower($1) AND id <> $2 AND tenant_id = (SELECT tenant_id FROM zones WHERE id = $2)", [p.name, id])).rowCount)
    throw new HttpError(409, `Une zone nommée « ${p.name} » existe déjà`);
  const row = (await db.query(`UPDATE zones SET name = coalesce($2,name), kind = coalesce($3,kind), color = coalesce($4,color), geometry = coalesce($5::jsonb,geometry)
    WHERE id = $1 RETURNING tenant_id, name`, [id, p.name, p.kind, p.color, geometry])).rows[0];
  if (!row) throw notFound();
  if (p.agentIds) {
    const before = (await db.query("SELECT user_id FROM zone_agents WHERE zone_id = $1", [id])).rows.map((r) => r.user_id as string);
    await db.query("DELETE FROM zone_agents WHERE zone_id = $1", [id]);
    if (p.agentIds.length) await db.query(`INSERT INTO zone_agents (tenant_id, zone_id, user_id)
      SELECT $1, $2, u.id FROM users u WHERE u.id = ANY($3::uuid[]) AND u.role = 'agent' AND u.tenant_id = $1`, [row.tenant_id, id, p.agentIds]);
    const after = (await db.query("SELECT user_id FROM zone_agents WHERE zone_id = $1", [id])).rows.map((r) => r.user_id as string);
    await notifyAssignments(db, row.tenant_id, id, row.name, before, after);
  } else if (geometry || p.name) {
    const ids = (await db.query("SELECT user_id FROM zone_agents WHERE zone_id = $1", [id])).rows.map((r) => r.user_id as string);
    if (ids.length) await db.query(`INSERT INTO notifications (tenant_id, user_id, kind, title, body, zone_id) SELECT $1, u, 'zone_changed', $2, $3, $4 FROM unnest($5::uuid[]) u`,
      [row.tenant_id, `Zone modifiée : ${row.name}`, "Les limites ou le nom de votre zone ont changé. Actualisez l'onglet Carte.", id, ids]);
  }
  await db.query("SELECT app.log_event('Zone modifiée', $1, $2)", [row.name, row.tenant_id]);
  return { ok: true };
});

export const DELETE = route(["super_admin", "group_admin"], async ({ db, id }) => {
  const row = (await db.query("DELETE FROM zones WHERE id = $1 RETURNING name, tenant_id", [id])).rows[0];
  if (!row) throw notFound();
  await db.query("SELECT app.log_event('Zone supprimée', $1, $2)", [row.name, row.tenant_id]);
  return { ok: true };
});
