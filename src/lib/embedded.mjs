// Base de données intégrée (PostgreSQL compilé en WebAssembly) : aucune installation, aucun mot de passe de base.
// Les données sont dans le dossier « data ». Utilisée quand DATABASE_URL n'est pas défini.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { hash } from "@node-rs/argon2";
import { PGlite } from "@electric-sql/pglite";

const generated = () => crypto.randomBytes(9).toString("base64url");

/** Applique les migrations manquantes (db/migrations). */
export async function migrate(db) {
  await db.exec(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sencollecte_app') THEN CREATE ROLE sencollecte_app NOLOGIN; END IF; END $$;
    CREATE TABLE IF NOT EXISTS public.schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())`);
  const done = new Set((await db.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  const folder = path.join(process.cwd(), "db", "migrations");
  for (const file of fs.readdirSync(folder).sort()) {
    if (done.has(file)) continue;
    try {
      await db.exec(`BEGIN;\n${fs.readFileSync(path.join(folder, file), "utf8")}\nINSERT INTO schema_migrations (name) VALUES ('${file}');\nCOMMIT;`);
      console.log("[SEN Collecte] migration appliquée :", file);
    } catch (e) { await db.exec("ROLLBACK").catch(() => {}); throw e; }
  }
}

/** Ouvre (ou crée) la base du dossier donné ; sans dossier, une base en mémoire (tests). */
export async function openEmbedded(dir) {
  let db;
  if (dir) { fs.mkdirSync(dir, { recursive: true }); db = new PGlite(path.join(dir, "db")); } else db = new PGlite();
  await db.waitReady;
  await migrate(db);
  if (dir) await ensureSeed(db, dir);
  return db;
}

async function account(db, username, fullName, role, tenantId, password) {
  await db.query("INSERT INTO users (username, full_name, role, tenant_id, password_hash) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (username) DO NOTHING",
    [username, fullName, role, tenantId, await hash(password)]);
}

/** Premier démarrage : crée le Super Administrateur et affiche son mot de passe provisoire. */
async function ensureSeed(db, dir) {
  if ((await db.query("SELECT 1 FROM users WHERE role = 'super_admin'")).rows.length) return;
  const password = process.env.SUPERADMIN_PASSWORD || generated();
  await account(db, "superadmin", "Super Administrateur", "super_admin", null, password);
  const file = path.join(dir, "mot-de-passe-initial.txt");
  if (!process.env.SUPERADMIN_PASSWORD) fs.writeFileSync(file, `Utilisateur : superadmin\nMot de passe provisoire : ${password}\n(à changer à la première connexion ; supprimez ce fichier ensuite)\n`);
  console.log(`\n[SEN Collecte] Premier démarrage.\n  Utilisateur : superadmin\n  Mot de passe provisoire : ${password}\n${process.env.SUPERADMIN_PASSWORD ? "" : `  (aussi écrit dans ${file})\n`}`);

  if (process.env.SEED_DEMO === "true") { // comptes d'essai : démonstration uniquement
    for (const [commune, username] of [["Hann-Bel-Air", "hann_bel_air"], ["Grand Mbao", "grand_mbao"]]) {
      const c = (await db.query("INSERT INTO communes (name) VALUES ($1) ON CONFLICT (lower(name)) DO UPDATE SET name = excluded.name RETURNING id", [commune])).rows[0];
      const t = (await db.query("INSERT INTO tenants (commune_id, name) VALUES ($1,$2) ON CONFLICT (commune_id, lower(name)) DO UPDATE SET name = excluded.name RETURNING id", [c.id, `Groupe ${commune}`])).rows[0];
      await account(db, username, `Administrateur ${commune}`, "group_admin", t.id, "stage2026");
    }
  }
}

/** Mot de passe du Super Administrateur oublié (serveur arrêté). */
export async function resetSuperAdmin(db, password) {
  const r = await db.query("UPDATE users SET password_hash = $1, must_change_password = true, failed_attempts = 0, locked_until = NULL, active = true WHERE role = 'super_admin' RETURNING username",
    [await hash(password)]);
  return r.rows[0]?.username;
}
