import { z } from "zod";
import { body, route } from "@/lib/api";

/** Notifications de l'enquêteur (affectation de zone, etc.). */
export const GET = route(["agent"], async ({ db }) => (await db.query(
  `SELECT id, kind, title, body, zone_id AS "zoneId", created_at AS "createdAt", read_at IS NOT NULL AS read FROM notifications ORDER BY created_at DESC LIMIT 50`)).rows);

export const POST = route(["agent"], async ({ db, req }) => {
  const { ids } = await body(req, z.object({ ids: z.array(z.uuid()).max(100).optional() }));
  await db.query("UPDATE notifications SET read_at = now() WHERE read_at IS NULL AND ($1::uuid[] IS NULL OR id = ANY($1::uuid[]))", [ids ?? null]);
  return { ok: true };
});
