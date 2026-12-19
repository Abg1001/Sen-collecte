import { HttpError, notFound, route } from "@/lib/api";
import { hash, temporaryPassword } from "@/lib/password";

export const POST = route(["super_admin", "group_admin"], async ({ db, id, me }) => {
  if (id === me.id) throw new HttpError(400, "Utilisez « Mon mot de passe » pour votre propre compte");
  const password = temporaryPassword();
  const row = (await db.query(
    "UPDATE users SET password_hash = $2, must_change_password = true, failed_attempts = 0, locked_until = NULL WHERE id = $1 RETURNING username, tenant_id",
    [id, await hash(password)])).rows[0];
  if (!row) throw notFound();
  await db.query("SELECT app.log_event('Mot de passe réinitialisé', $1, $2)", [row.username, row.tenant_id]);
  return { credentials: { username: row.username, password } };
});
