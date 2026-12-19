import { z } from "zod";
import { body, HttpError, route } from "@/lib/api";
import { cleanGeometry } from "@/lib/geo";
import { zoneInput } from "@/lib/schemas";
import { notifyAssignments } from "@/lib/notify";
import { ZONE_SQL } from "@/lib/zone-sql";


export const GET = route(["super_admin", "group_admin"], async ({ db }) => (await db.query(`${ZONE_SQL} ORDER BY z.kind DESC, z.name`)).rows);

/** Création d'une ou plusieurs zones (import GeoJSON ou dessin). */
export const POST = route(["super_admin", "group_admin"], async ({ db, me, req }) => {
  const input = await body(req, z.object({ groupId: z.uuid().optional(), zones: z.array(zoneInput).min(1).max(300) }));
  const tenant = me.role === "group_admin" ? me.tenant_id : input.groupId;
  if (!tenant || (me.role === "group_admin" && input.groupId && input.groupId !== me.tenant_id)) throw new HttpError(me.role === "group_admin" ? 403 : 400, "Choisissez un groupe");
  const created: string[] = [];
  const taken = new Set((await db.query("SELECT lower(name) AS n FROM zones WHERE tenant_id = $1", [tenant])).rows.map((r) => r.n as string));
  const unique = (name: string) => { let n = name, i = 2; while (taken.has(n.toLowerCase())) n = `${name} (${i++})`; taken.add(n.toLowerCase()); return n; };
  for (const [i, zone] of input.zones.entries()) {
    const geo = cleanGeometry(zone.geometry);
    if (!geo.ok) throw new HttpError(400, `${zone.name} : ${geo.error}`);
    const row = (await db.query("INSERT INTO zones (tenant_id, kind, name, color, geometry, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
      [tenant, zone.kind, (zone.name = unique(zone.name)), zone.color, JSON.stringify(geo.geometry), me.id])).rows[0];
    created.push(row.id);
    if (zone.agentIds.length) await db.query(`INSERT INTO zone_agents (tenant_id, zone_id, user_id)
      SELECT $1, $2, u.id FROM users u WHERE u.id = ANY($3::uuid[]) AND u.role = 'agent' AND u.tenant_id = $1`, [tenant, row.id, zone.agentIds]);
    if (zone.agentIds.length) {
      await notifyAssignments(db, tenant, row.id, zone.name, [], (await db.query("SELECT user_id FROM zone_agents WHERE zone_id = $1", [row.id])).rows.map((r) => r.user_id as string));
    }
    void i;
  }
  await db.query("SELECT app.log_event('Zones créées', $1, $2)", [`${created.length} zone(s)`, tenant]);
  return { ids: created };
});
