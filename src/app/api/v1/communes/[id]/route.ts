import { z } from "zod";
import { body, notFound, route } from "@/lib/api";
import { name, status } from "@/lib/schemas";

export const PATCH = route(["super_admin"], async ({ db, req, id }) => {
  const c = await body(req, z.object({ name: name.optional(), region: name.optional(), status: status.optional() }));
  const row = (await db.query(
    "UPDATE communes SET name = coalesce($2,name), region = coalesce($3,region), status = coalesce($4,status) WHERE id = $1 RETURNING id, name, region, status",
    [id, c.name, c.region, c.status])).rows[0];
  if (!row) throw notFound();
  await db.query("SELECT app.log_event($1, $2, NULL)", [c.status ? (c.status === "active" ? "Commune réactivée" : "Commune suspendue") : "Commune modifiée", row.name]);
  return row;
});

export const DELETE = route(["super_admin"], async ({ db, id }) => {
  const row = (await db.query("DELETE FROM communes WHERE id = $1 RETURNING name", [id])).rows[0];
  if (!row) throw notFound();
  await db.query("SELECT app.log_event('Commune supprimée', $1, NULL)", [row.name]);
  return { ok: true };
});
