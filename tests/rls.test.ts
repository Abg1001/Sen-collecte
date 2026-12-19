// Isolation au niveau de la base : la politique RLS est testée directement, avec le rôle restreint de l'application.
import crypto from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../src/lib/embedded.mjs";

let db: PGlite;
const ids: Record<string, string> = {};
const token = (k: string) => crypto.createHash("sha256").update(`jeton-${k}`).digest("hex");
const TABLES = ["forms", "form_versions", "form_sections", "form_questions", "form_choices", "form_deployments", "zones",
  "submissions", "submission_answers", "submission_locations", "submission_media"];

/** Exécute du SQL avec le rôle de l'application et la session d'un utilisateur, puis annule. */
async function as(user: string | null, sql: string, params: unknown[] = []) {
  await db.exec("BEGIN");
  try {
    await db.exec("SET LOCAL ROLE sencollecte_app");
    await db.query("SELECT set_config('app.session', $1, true)", [user ? token(user) : ""]);
    return await db.query<any>(sql, params);
  } finally { await db.exec("ROLLBACK"); }
}
const owner = async (sql: string, p: unknown[] = []) => (await db.query<any>(sql, p)).rows[0]?.id as string;

async function tenantData(key: string, tenant: string, agent: string) {
  const form = await owner("INSERT INTO forms (tenant_id, title, status) VALUES ($1,'Ménages','deployed') RETURNING id", [tenant]);
  const version = await owner("INSERT INTO form_versions (tenant_id, form_id, version) VALUES ($1,$2,1) RETURNING id", [tenant, form]);
  const section = await owner("INSERT INTO form_sections (tenant_id, form_version_id, title, position) VALUES ($1,$2,'S1',1) RETURNING id", [tenant, version]);
  const question = await owner("INSERT INTO form_questions (tenant_id, form_version_id, section_id, name, label, type, position) VALUES ($1,$2,$3,'nom','Nom','text',1) RETURNING id", [tenant, version, section]);
  await owner("INSERT INTO form_choices (tenant_id, question_id, value, label, position) VALUES ($1,$2,'a','A',1) RETURNING id", [tenant, question]);
  await db.query("UPDATE form_versions SET published_at = now() WHERE id = $1", [version]);
  await owner("INSERT INTO form_deployments (tenant_id, form_id, form_version_id) VALUES ($1,$2,$3) RETURNING id", [tenant, form, version]);
  const submission = await owner("INSERT INTO submissions (tenant_id, client_uuid, form_id, form_version_id, enumerator_id, collected_at) VALUES ($1,gen_random_uuid(),$2,$3,$4,now()) RETURNING id", [tenant, form, version, agent]);
  await owner("INSERT INTO submission_answers (tenant_id, submission_id, question_id, value) VALUES ($1,$2,$3,'\"Awa\"') RETURNING id", [tenant, submission, question]);
  await owner("INSERT INTO submission_locations (tenant_id, submission_id, lat, lng, accuracy_m, method, captured_at) VALUES ($1,$2,14.72,-17.43,5,'gps',now()) RETURNING id", [tenant, submission]);
  await owner("INSERT INTO submission_media (tenant_id, submission_id, kind, content, mime_type, size_bytes) VALUES ($1,$2,'photo','\\x00','image/jpeg',1) RETURNING id", [tenant, submission]);
  const zone = await owner(`INSERT INTO zones (tenant_id, name, geometry) VALUES ($1,$2,'{"type":"Polygon","coordinates":[[[0,0],[0,1],[1,1],[0,0]]]}') RETURNING id`, [tenant, `Zone ${key}`]);
  Object.assign(ids, { [`form_${key}`]: form, [`version_${key}`]: version, [`question_${key}`]: question, [`sub_${key}`]: submission, [`zone_${key}`]: zone });
}

beforeAll(async () => {
  db = new PGlite();
  await migrate(db);
  const commune = await owner("INSERT INTO communes (name) VALUES ('Hann') RETURNING id");
  const commune2 = await owner("INSERT INTO communes (name) VALUES ('Mbao') RETURNING id");
  ids.th = await owner("INSERT INTO tenants (commune_id, name) VALUES ($1,'Groupe Hann') RETURNING id", [commune]);
  ids.tm = await owner("INSERT INTO tenants (commune_id, name) VALUES ($1,'Groupe Mbao') RETURNING id", [commune2]);
  const user = async (key: string, role: string, tenant: string | null) => {
    ids[key] = await owner("INSERT INTO users (username, full_name, role, tenant_id, password_hash, must_change_password) VALUES ($1,$1,$2,$3,'x',false) RETURNING id", [key, role, tenant]);
    await db.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1,$2, now() + interval '1 day')", [token(key), ids[key]]);
  };
  await user("boss", "super_admin", null);
  await user("admin_h", "group_admin", ids.th); await user("admin_m", "group_admin", ids.tm);
  await user("agent_h1", "agent", ids.th); await user("agent_h2", "agent", ids.th); await user("agent_m", "agent", ids.tm);
  await user("pending", "agent", ids.th);
  await db.query("UPDATE users SET must_change_password = true WHERE id = $1", [ids.pending]);
  await tenantData("h", ids.th, ids.agent_h1);
  await tenantData("m", ids.tm, ids.agent_m);
  await db.query("INSERT INTO zone_agents (tenant_id, zone_id, user_id) VALUES ($1,$2,$3)", [ids.th, ids.zone_h, ids.agent_h1]);
}, 60000);
afterAll(async () => { await db?.close(); });

describe("Isolation des groupes dans la base (RLS)", () => {
  it("sans session, aucune donnée n'est visible", async () => {
    for (const t of [...TABLES, "tenants", "communes", "audit_logs"]) expect((await as(null, `SELECT * FROM ${t}`)).rows.length, t).toBe(0);
    expect((await as(null, "SELECT id FROM users")).rows.length).toBe(0);
  });

  it("un compte à mot de passe provisoire ne voit rien", async () => {
    for (const t of ["forms", "submissions", "zones"]) expect((await as("pending", `SELECT * FROM ${t}`)).rows.length, t).toBe(0);
  });

  it("chaque administrateur ne voit que son groupe, table par table", async () => {
    for (const [who, tenant] of [["admin_h", ids.th], ["admin_m", ids.tm]] as const)
      for (const t of TABLES) {
        const rows = (await as(who, `SELECT tenant_id FROM ${t}`)).rows;
        expect(rows.length, `${who} ${t}`).toBeGreaterThan(0);
        expect(rows.every((r) => r.tenant_id === tenant), `${who} ${t}`).toBe(true);
      }
  });

  it("le Super Administrateur voit tous les groupes", async () => {
    expect(new Set((await as("boss", "SELECT tenant_id FROM submissions")).rows.map((r) => r.tenant_id)).size).toBe(2);
    expect((await as("boss", "SELECT 1 FROM zones")).rows.length).toBe(2);
  });

  it("modifier ou supprimer chez l'autre groupe est sans effet ou refusé", async () => {
    expect((await as("admin_h", "UPDATE submissions SET status='approved' WHERE id=$1", [ids.sub_m])).rowCount ?? 0).toBe(0);
    expect((await as("admin_h", "DELETE FROM forms WHERE id=$1", [ids.form_m])).rowCount ?? 0).toBe(0);
    expect((await as("admin_h", "DELETE FROM zones WHERE id=$1", [ids.zone_m])).rowCount ?? 0).toBe(0);
    await expect(as("admin_h", "INSERT INTO forms (tenant_id, title) VALUES ($1,'intrus')", [ids.tm])).rejects.toThrow(/row-level security/);
    await expect(as("admin_h", `INSERT INTO zones (tenant_id, name, geometry) VALUES ($1,'intrus','{}')`, [ids.tm])).rejects.toThrow(/row-level security/);
  });

  it("impossible de rattacher ses lignes aux données d'un autre groupe", async () => {
    await expect(as("admin_h", "INSERT INTO form_versions (tenant_id, form_id, version) VALUES ($1,$2,9)", [ids.th, ids.form_m])).rejects.toThrow(/foreign key/);
    await expect(as("admin_h", "INSERT INTO zone_agents (tenant_id, zone_id, user_id) VALUES ($1,$2,$3)", [ids.th, ids.zone_h, ids.agent_m])).rejects.toThrow(/foreign key/);
  });

  it("un agent ne voit que ses propres enquêtes, même dans son groupe", async () => {
    expect((await as("agent_h1", "SELECT id FROM submissions")).rows.map((r) => r.id)).toEqual([ids.sub_h]);
    for (const t of ["submissions", "submission_answers", "submission_locations", "submission_media"])
      expect((await as("agent_h2", `SELECT * FROM ${t}`)).rows.length, t).toBe(0);
    const forms = (await as("agent_h2", "SELECT id, tenant_id FROM forms")).rows;
    expect(forms.map((r) => r.id)).toContain(ids.form_h);
    expect(forms.every((r) => r.tenant_id === ids.th)).toBe(true);
  });

  it("notifications : chacun ne lit que les siennes, l'agent ne peut que les marquer lues", async () => {
    await db.query("INSERT INTO notifications (tenant_id, user_id, kind, title) VALUES ($1,$2,'info','pour agent_h1')", [ids.th, ids.agent_h1]);
    expect((await as("agent_h1", "SELECT title FROM notifications")).rows).toHaveLength(1);
    expect((await as("agent_h2", "SELECT title FROM notifications")).rows).toHaveLength(0);
    expect((await as("agent_m", "SELECT title FROM notifications")).rows).toHaveLength(0);
    expect((await as("admin_m", "SELECT title FROM notifications")).rows).toHaveLength(0);
    await expect(as("agent_h1", "UPDATE notifications SET title = 'truqué'")).rejects.toThrow(/permission denied/);
    expect((await as("agent_h1", "UPDATE notifications SET read_at = now() RETURNING id")).rows).toHaveLength(1);
    await expect(as("agent_h1", "INSERT INTO notifications (tenant_id, user_id, kind, title) VALUES ($1,$2,'info','faux')", [ids.th, ids.agent_h1])).rejects.toThrow();
    await db.query("DELETE FROM notifications");
  });

  it("un agent ne voit que les zones qui lui sont attribuées", async () => {
    expect((await as("agent_h1", "SELECT id FROM zones")).rows.map((r) => r.id)).toEqual([ids.zone_h]);
    expect((await as("agent_h2", "SELECT id FROM zones")).rows).toHaveLength(0);
    expect((await as("agent_m", "SELECT id FROM zones")).rows).toHaveLength(0);
    await expect(as("agent_h1", "INSERT INTO zones (tenant_id, name, geometry) VALUES ($1,'x','{}')", [ids.th])).rejects.toThrow(/row-level security/);
  });

  it("un agent ne peut ni créer un formulaire ni soumettre au nom d'un autre", async () => {
    await expect(as("agent_h1", "INSERT INTO forms (tenant_id, title) VALUES ($1,'x')", [ids.th])).rejects.toThrow(/row-level security/);
    await expect(as("agent_h2", "INSERT INTO submissions (tenant_id, client_uuid, form_id, form_version_id, enumerator_id, collected_at) VALUES ($1,gen_random_uuid(),$2,$3,$4,now())",
      [ids.th, ids.form_h, ids.version_h, ids.agent_h1])).rejects.toThrow(/row-level security/);
  });

  it("l'agent ne peut remplacer une enquête que si elle est à corriger ou non validée", async () => {
    const edit = (sub: string) => as("agent_h1", "UPDATE submissions SET status='submitted' WHERE id=$1", [sub]);
    expect((await edit(ids.sub_h)).rowCount ?? 0).toBe(0);
    for (const status of ["to_correct", "rejected"]) {
      await db.query("UPDATE submissions SET status=$2 WHERE id=$1", [ids.sub_h, status]);
      expect((await edit(ids.sub_h)).rowCount, status).toBe(1);
      expect((await as("agent_h1", "DELETE FROM submission_answers WHERE submission_id=$1", [ids.sub_h])).rowCount, status).toBe(1);
    }
    await db.query("UPDATE submissions SET status='approved' WHERE id=$1", [ids.sub_h]);
    expect((await as("agent_h1", "DELETE FROM submission_answers WHERE submission_id=$1", [ids.sub_h])).rowCount ?? 0).toBe(0);
    await db.query("UPDATE submissions SET status='submitted' WHERE id=$1", [ids.sub_h]);
  });

  it("une version publiée est figée", async () => {
    await expect(as("admin_h", "UPDATE form_questions SET label='x' WHERE id=$1", [ids.question_h])).rejects.toThrow(/version publiée/);
  });

  it("le compte applicatif ne lit ni les hachages ni les sessions et ne change pas un rôle", async () => {
    await expect(as("boss", "SELECT password_hash FROM users")).rejects.toThrow(/permission denied/);
    await expect(as("boss", "SELECT * FROM sessions")).rejects.toThrow(/permission denied/);
    await expect(as("admin_h", "UPDATE users SET role='super_admin' WHERE id=$1", [ids.agent_h1])).rejects.toThrow(/permission denied/);
  });
});
