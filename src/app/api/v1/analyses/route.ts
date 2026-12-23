import { z } from "zod";
import { HttpError, notFound, route } from "@/lib/api";
import { collect } from "@/lib/exports";
import { ZONE_SQL } from "@/lib/zone-sql";

const MAX = 20000;
/** Tableau des soumissions d'un formulaire (sans médias), pour les graphiques et cartes côté navigateur. */
export const GET = route(["super_admin", "group_admin"], async ({ db, req }) => {
  const q = z.object({ formId: z.uuid(), status: z.enum(["submitted", "pending_review", "approved", "rejected", "to_correct"]).optional(),
    from: z.iso.date().optional(), to: z.iso.date().optional(), agentId: z.uuid().optional() })
    .parse(Object.fromEntries([...new URL(req.url).searchParams].filter(([, v]) => v !== "")));
  if (!(await db.query("SELECT 1 FROM forms WHERE id=$1", [q.formId])).rowCount) throw notFound();
  const d = await collect(db, q, false);
  if (d.rows.length > MAX) throw new HttpError(413, `Trop de soumissions (${d.rows.length}) : réduisez la période.`);
  const zones = (await db.query(`${ZONE_SQL} WHERE z.tenant_id = (SELECT tenant_id FROM forms WHERE id = $1) ORDER BY z.name`, [q.formId])).rows;
  // Géométries relevées (point / ligne / polygone) des soumissions retenues : permettent de cartographier tout type de géométrie.
  const geoms = (await db.query(`SELECT g.submission_id AS id, g.kind, g.geometry FROM submission_geometries g JOIN submissions s ON s.id = g.submission_id WHERE s.form_id = $1 AND s.deleted_at IS NULL`, [q.formId])).rows;
  return { title: d.title, columns: d.columns, rows: d.rows, zones, geoms };
});
