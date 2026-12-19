import { z } from "zod";
import { body, HttpError, notFound, route } from "@/lib/api";
import { name } from "@/lib/schemas";

const COLUMNS = "id, tenant_id, role, username, full_name, active, must_change_password, last_login_at";

export const GET = route(["super_admin", "group_admin"], async ({ db, id }) => {
  const row = (await db.query(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id])).rows[0];
  if (!row) throw notFound();
  return row;
});

export const PATCH = route(["super_admin", "group_admin"], async ({ db, req, id, me }) => {
  const u = await body(req, z.object({ fullName: name.optional(), active: z.boolean().optional() }));
  if (id === me.id && u.active === false) throw new HttpError(400, "Vous ne pouvez pas désactiver votre propre compte");
  const row = (await db.query("UPDATE users SET full_name = coalesce($2,full_name), active = coalesce($3,active) WHERE id = $1 RETURNING username, tenant_id, active",
    [id, u.fullName, u.active])).rows[0];
  if (!row) throw notFound();
  await db.query("SELECT app.log_event($1, $2, $3)", [u.active === undefined ? "Compte modifié" : u.active ? "Compte réactivé" : "Compte désactivé", row.username, row.tenant_id]);
  return row;
});
