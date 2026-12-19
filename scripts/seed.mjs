// Crée le Super Administrateur. Avec --demo : ajoute Hann-Bel-Air et Grand Mbao (essais uniquement).
import crypto from "node:crypto";
import pg from "pg";
import { hash } from "@node-rs/argon2";
import { need } from "./env.mjs";

const demo = process.argv.includes("--demo");
if (demo && process.env.NODE_ENV === "production") { console.error("--demo est interdit en production"); process.exit(1); }
const db = new pg.Client({ connectionString: need("DATABASE_OWNER_URL") });
await db.connect();

async function account(username, fullName, role, tenantId, password) {
  const r = await db.query(
    "INSERT INTO users (username, full_name, role, tenant_id, password_hash) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (username) DO NOTHING",
    [username, fullName, role, tenantId, await hash(password)]);
  console.log(r.rowCount ? `Compte créé : ${username} / ${password}  (à changer à la première connexion)` : `Compte déjà existant : ${username}`);
}

await account("superadmin", "Super Administrateur", "super_admin", null,
  process.env.SUPERADMIN_PASSWORD || crypto.randomBytes(9).toString("base64url"));

if (demo) {
  for (const [commune, username] of [["Hann-Bel-Air", "hann_bel_air"], ["Grand Mbao", "grand_mbao"]]) {
    const c = await db.query("INSERT INTO communes (name) VALUES ($1) ON CONFLICT (lower(name)) DO UPDATE SET name = excluded.name RETURNING id", [commune]);
    const t = await db.query("INSERT INTO tenants (commune_id, name) VALUES ($1,$2) ON CONFLICT (commune_id, lower(name)) DO UPDATE SET name = excluded.name RETURNING id", [c.rows[0].id, `Groupe ${commune}`]);
    await account(username, `Administrateur ${commune}`, "group_admin", t.rows[0].id, "stage2026");
  }
}
await db.end();
