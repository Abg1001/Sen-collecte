// Applique les migrations manquantes sur un PostgreSQL externe (local, Neon, Supabase, Vercel Postgres…).
// Fonctionne avec un seul compte (DATABASE_URL) ou avec deux (propriétaire + sencollecte_app).
import crypto from "node:crypto";
import fs from "node:fs";
import pg from "pg";
import { hash } from "@node-rs/argon2";

/** « sslmode=require » est traité comme « verify-full » par pg : on l'écrit explicitement (évite l'avertissement). */
export function cleanUrl(url) {
  return url.replace(/([?&])sslmode=(require|prefer|verify-ca)(?=&|$)/, "$1sslmode=verify-full");
}

export async function migratePg({ ownerUrl, appUrl, dir = "db/migrations", log = console.log }) {
  const db = new pg.Client({ connectionString: cleanUrl(ownerUrl) });
  await db.connect();
  let applied = 0;
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(7403001)"); // un seul démarrage à la fois (plusieurs instances serverless)
    const app = appUrl ? new URL(appUrl) : null;
    const dedicated = app && decodeURIComponent(app.username) === "sencollecte_app" && cleanUrl(ownerUrl) !== cleanUrl(appUrl);
    const exists = (await db.query("SELECT 1 FROM pg_roles WHERE rolname = 'sencollecte_app'")).rowCount;
    if (dedicated) {
      const pwd = db.escapeLiteral(decodeURIComponent(app.password));
      await db.query(`${exists ? "ALTER" : "CREATE"} ROLE sencollecte_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD ${pwd}`);
    } else if (!exists) {
      await db.query("CREATE ROLE sencollecte_app NOLOGIN NOSUPERUSER NOBYPASSRLS");
    }
    // compte unique (hébergeur géré) : il doit pouvoir « SET ROLE sencollecte_app » pour que la RLS s'applique
    const me = (await db.query("SELECT current_user AS u")).rows[0].u;
    if (me !== "sencollecte_app") {
      const ok = (await db.query("SELECT pg_has_role(current_user, 'sencollecte_app', 'SET') AS ok").catch(() => ({ rows: [{ ok: null }] }))).rows[0].ok;
      if (ok !== true) {
        await db.query("SAVEPOINT g");
        try { await db.query(`GRANT sencollecte_app TO ${db.escapeIdentifier(me)} WITH SET TRUE`); }
        catch { await db.query("ROLLBACK TO SAVEPOINT g"); await db.query(`GRANT sencollecte_app TO ${db.escapeIdentifier(me)}`); }
      }
    }
    await db.query("CREATE TABLE IF NOT EXISTS public.schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())");
    await db.query("ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY");
    for (const file of fs.readdirSync(/*turbopackIgnore: true*/ dir).filter((f) => f.endsWith(".sql")).sort()) {
      if ((await db.query("SELECT 1 FROM schema_migrations WHERE name = $1", [file])).rowCount) continue;
      try {
        await db.query(fs.readFileSync(/*turbopackIgnore: true*/ `${dir}/${file}`, "utf8"));
        await db.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        log("Migration appliquée :", file); applied++;
      } catch (e) { throw new Error(`Migration ${file} : ${e.message}`); }
    }
    // premier démarrage : Super Administrateur
    if (!(await db.query("SELECT 1 FROM users WHERE role = 'super_admin'")).rowCount) {
      const password = process.env.SUPERADMIN_PASSWORD || crypto.randomBytes(9).toString("base64url");
      await db.query("INSERT INTO users (username, full_name, role, tenant_id, password_hash) VALUES ('superadmin','Super Administrateur','super_admin',NULL,$1) ON CONFLICT (username) DO NOTHING", [await hash(password)]);
      log(process.env.SUPERADMIN_PASSWORD
        ? "Super Administrateur créé (utilisateur : superadmin, mot de passe : SUPERADMIN_PASSWORD, à changer à la première connexion)."
        : `Super Administrateur créé. Utilisateur : superadmin — mot de passe provisoire : ${password} (à changer à la première connexion)`);
    }
    await db.query("COMMIT");
    return applied;
  } catch (e) { await db.query("ROLLBACK").catch(() => {}); throw e; }
  finally { await db.end(); }
}
