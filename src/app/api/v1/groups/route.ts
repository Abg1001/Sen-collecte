import { z } from "zod";
import { body, route } from "@/lib/api";
import { hash, temporaryPassword } from "@/lib/password";
import { name, username } from "@/lib/schemas";

export const GET = route(["super_admin", "group_admin"], async ({ db }) =>
  (await db.query("SELECT t.id, t.name, t.status, c.name AS commune FROM tenants t JOIN communes c ON c.id = t.commune_id ORDER BY c.name, t.name")).rows);

/** Crée le groupe et le compte de son administrateur en une seule transaction. */
export const POST = route(["super_admin"], async ({ db, req }) => {
  const g = await body(req, z.object({ communeId: z.uuid("Choisissez une commune"), name, adminUsername: username, adminName: name }));
  const group = (await db.query("INSERT INTO tenants (commune_id, name) VALUES ($1,$2) RETURNING id, name", [g.communeId, g.name])).rows[0];
  const password = temporaryPassword();
  await db.query("INSERT INTO users (tenant_id, role, username, full_name, password_hash) VALUES ($1,'group_admin',$2,$3,$4)",
    [group.id, g.adminUsername, g.adminName, await hash(password)]);
  await db.query("SELECT app.log_event('Groupe créé', $1, $2)", [group.name, group.id]);
  return { ...group, credentials: { username: g.adminUsername, password } };
});
