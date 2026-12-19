import { z } from "zod";
import { body, HttpError, route } from "@/lib/api";
import { hash, temporaryPassword } from "@/lib/password";
import { name, username } from "@/lib/schemas";

const COLUMNS = "id, tenant_id, role, username, full_name, active, must_change_password, last_login_at";

export const GET = route(["super_admin", "group_admin"], async ({ db }) =>
  (await db.query(`SELECT ${COLUMNS} FROM users ORDER BY role, full_name`)).rows);

export const POST = route(["super_admin", "group_admin"], async ({ db, req, me }) => {
  const u = await body(req, z.object({ username, fullName: name, role: z.enum(["group_admin", "agent"]).default("agent"), groupId: z.uuid().optional() }));
  if (me.role === "group_admin" && (u.role !== "agent" || (u.groupId && u.groupId !== me.tenant_id)))
    throw new HttpError(403, "Vous ne pouvez créer que des enquêteurs de votre groupe");
  const tenant = me.role === "group_admin" ? me.tenant_id : u.groupId;
  if (!tenant) throw new HttpError(400, "Choisissez un groupe");
  const password = temporaryPassword();
  const row = (await db.query(`INSERT INTO users (tenant_id, role, username, full_name, password_hash) VALUES ($1,$2,$3,$4,$5) RETURNING id, username`,
    [tenant, u.role, u.username, u.fullName, await hash(password)])).rows[0];
  await db.query("SELECT app.log_event('Compte créé', $1, $2)", [row.username, tenant]);
  return { ...row, credentials: { username: row.username, password } };
});
