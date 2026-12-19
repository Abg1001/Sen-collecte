import { z } from "zod";
import { body, notFound, route } from "@/lib/api";
import { name, status } from "@/lib/schemas";

// La RLS limite la lecture : un administrateur obtient 404 pour tout autre groupe que le sien.
export const GET = route(["super_admin", "group_admin"], async ({ db, id }) => {
  const row = (await db.query("SELECT id, name, status FROM tenants WHERE id = $1", [id])).rows[0];
  if (!row) throw notFound();
  return row;
});

export const PATCH = route(["super_admin"], async ({ db, req, id }) => {
  const g = await body(req, z.object({ name: name.optional(), status: status.optional() }));
  const row = (await db.query("UPDATE tenants SET name = coalesce($2,name), status = coalesce($3,status) WHERE id = $1 RETURNING id, name, status",
    [id, g.name, g.status])).rows[0];
  if (!row) throw notFound();
  await db.query("SELECT app.log_event($1, $2, $3)", [g.status ? (g.status === "active" ? "Groupe réactivé" : "Groupe suspendu") : "Groupe modifié", row.name, row.id]);
  return row;
});

// Refusé par la base si le groupe possède des formulaires ou des enquêtes ; sinon ses comptes sont supprimés.
export const DELETE = route(["super_admin"], async ({ db, id }) => {
  const row = (await db.query("DELETE FROM tenants WHERE id = $1 RETURNING name", [id])).rows[0];
  if (!row) throw notFound();
  await db.query("SELECT app.log_event('Groupe supprimé', $1, NULL)", [row.name]);
  return { ok: true };
});
