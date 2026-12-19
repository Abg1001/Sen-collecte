import crypto from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import "../scripts/env.mjs";
import { activate, client, ownerDb } from "./helpers";

type Client = ReturnType<typeof client>;
let boss: Client, hann: Client, mbao: Client, agentHann: Client, agentHann2: Client;
let owner: pg.Client, app: pg.Client;
const ids: Record<string, any> = {};
const TABLES = ["forms", "form_versions", "form_sections", "form_questions", "form_choices", "form_deployments",
  "submissions", "submission_answers", "submission_locations", "submission_media"];

/** Exécute du SQL avec le compte applicatif et la session d'un utilisateur, puis annule. */
async function as(c: Client | null, sql: string, params: unknown[] = []) {
  await app.query("BEGIN");
  try {
    const hash = c ? crypto.createHash("sha256").update(c.token()).digest("hex") : "";
    await app.query("SELECT set_config('app.session', $1, true)", [hash]);
    return await app.query(sql, params);
  } finally { await app.query("ROLLBACK"); }
}

/** Un formulaire déployé et une enquête complète pour un groupe. */
async function fixture(tenant: string, agent: string) {
  const one = async (sql: string, p: unknown[]) => (await owner.query(sql + " RETURNING id", p)).rows[0].id;
  const form = await one("INSERT INTO forms (tenant_id, title, status) VALUES ($1,'Ménages','deployed')", [tenant]);
  const version = await one("INSERT INTO form_versions (tenant_id, form_id, version) VALUES ($1,$2,1)", [tenant, form]);
  const section = await one("INSERT INTO form_sections (tenant_id, form_version_id, title, position) VALUES ($1,$2,'S1',1)", [tenant, version]);
  const question = await one("INSERT INTO form_questions (tenant_id, form_version_id, section_id, name, label, type, position) VALUES ($1,$2,$3,'nom','Nom','text',1)", [tenant, version, section]);
  await one("INSERT INTO form_choices (tenant_id, question_id, value, label, position) VALUES ($1,$2,'a','A',1)", [tenant, question]);
  await owner.query("UPDATE form_versions SET published_at = now() WHERE id = $1", [version]);
  await one("INSERT INTO form_deployments (tenant_id, form_id, form_version_id) VALUES ($1,$2,$3)", [tenant, form, version]);
  const submission = await one("INSERT INTO submissions (tenant_id, client_uuid, form_id, form_version_id, enumerator_id, collected_at) VALUES ($1,gen_random_uuid(),$2,$3,$4,now())", [tenant, form, version, agent]);
  await one("INSERT INTO submission_answers (tenant_id, submission_id, question_id, value) VALUES ($1,$2,$3,'\"Awa\"')", [tenant, submission, question]);
  await one("INSERT INTO submission_locations (tenant_id, submission_id, geom, accuracy_m, method, captured_at) VALUES ($1,$2,ST_SetSRID(ST_MakePoint(-17.43,14.72),4326),5,'gps',now())", [tenant, submission]);
  await one("INSERT INTO submission_media (tenant_id, submission_id, kind, storage_key, mime_type, size_bytes) VALUES ($1,$2,'photo','x','image/jpeg',1)", [tenant, submission]);
  return { form, version, question, submission };
}

beforeAll(async () => {
  owner = await ownerDb();
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = "/sencollecte_test";
  app = new pg.Client({ connectionString: url.href });
  await app.connect();

  boss = await activate("superadmin", "provisoire-test-1");
  hann = await activate("hann_bel_air", "stage2026");
  mbao = await activate("grand_mbao", "stage2026");
  ids.hann = (await hann.get("/api/v1/me")).json;
  ids.mbao = (await mbao.get("/api/v1/me")).json;
  const agent = async (admin: Client, username: string) => {
    const r = await admin.post("/api/v1/users", { username, fullName: username });
    if (r.status !== 200) throw new Error(`création ${username}: ${r.status} ${r.text}`);
    return { id: r.json.id as string, c: await activate(username, r.json.credentials.password) };
  };
  const a1 = await agent(hann, "agent_hann"), a2 = await agent(hann, "agent_hann2"), a3 = await agent(mbao, "agent_mbao");
  agentHann = a1.c; agentHann2 = a2.c; ids.agentHann = a1.id; ids.agentMbao = a3.id;
  ids.dataHann = await fixture(ids.hann.tenant_id, a1.id);
  ids.dataMbao = await fixture(ids.mbao.tenant_id, a3.id);
}, 60000);
afterAll(async () => { await owner?.end(); await app?.end(); });

describe("Isolation des groupes dans la base (RLS)", () => {
  it("sans session, aucune donnée n'est visible", async () => {
    for (const t of [...TABLES, "tenants", "communes", "audit_logs"])
      expect((await as(null, `SELECT * FROM ${t}`)).rowCount, t).toBe(0);
    expect((await as(null, "SELECT id FROM users")).rowCount).toBe(0);
  });

  it("chaque administrateur ne voit que les lignes de son groupe, table par table", async () => {
    for (const [c, me] of [[hann, ids.hann], [mbao, ids.mbao]] as const)
      for (const t of TABLES) {
        const rows = (await as(c, `SELECT tenant_id FROM ${t}`)).rows;
        expect(rows.length, t).toBeGreaterThan(0);
        // les modèles généraux (groupe vide) sont lisibles par les administrateurs
        expect(rows.every((r) => r.tenant_id === me.tenant_id || (r.tenant_id === null && t.startsWith("form"))), t).toBe(true);
      }
  });

  it("modifier l'autre groupe est sans effet ou refusé", async () => {
    expect((await as(hann, "UPDATE submissions SET status='approved' WHERE id=$1", [ids.dataMbao.submission])).rowCount).toBe(0);
    expect((await as(hann, "DELETE FROM forms WHERE id=$1", [ids.dataMbao.form])).rowCount).toBe(0);
    await expect(as(hann, "INSERT INTO forms (tenant_id, title) VALUES ($1,'intrus')", [ids.mbao.tenant_id])).rejects.toThrow(/row-level security/);
  });

  it("impossible de rattacher ses lignes aux données d'un autre groupe", async () => {
    await expect(as(hann, "INSERT INTO form_versions (tenant_id, form_id, version) VALUES ($1,$2,9)",
      [ids.hann.tenant_id, ids.dataMbao.form])).rejects.toThrow(/foreign key/);
  });

  it("un agent ne voit que ses propres enquêtes, y compris au sein de son groupe", async () => {
    expect((await as(agentHann, "SELECT id FROM submissions")).rows.map((r) => r.id)).toEqual([ids.dataHann.submission]);
    for (const t of ["submissions", "submission_answers", "submission_locations", "submission_media"])
      expect((await as(agentHann2, `SELECT * FROM ${t}`)).rowCount, t).toBe(0);
    const seen = (await as(agentHann2, "SELECT id, tenant_id FROM forms")).rows;
    expect(seen.map((r) => r.id)).toContain(ids.dataHann.form);
    expect(seen.every((r) => r.tenant_id === ids.hann.tenant_id)).toBe(true);
  });

  it("un agent ne peut ni créer un formulaire ni soumettre au nom d'un autre", async () => {
    await expect(as(agentHann, "INSERT INTO forms (tenant_id, title) VALUES ($1,'x')", [ids.hann.tenant_id])).rejects.toThrow(/row-level security/);
    await expect(as(agentHann2, "INSERT INTO submissions (tenant_id, client_uuid, form_id, form_version_id, enumerator_id, collected_at) VALUES ($1,gen_random_uuid(),$2,$3,$4,now())",
      [ids.hann.tenant_id, ids.dataHann.form, ids.dataHann.version, ids.agentHann])).rejects.toThrow(/row-level security/);
  });

  it("une version publiée est figée", async () => {
    await expect(as(hann, "UPDATE form_questions SET label='x' WHERE id=$1", [ids.dataHann.question])).rejects.toThrow(/version publiée/);
  });

  it("le compte applicatif ne lit ni les hachages ni les sessions et ne change pas un rôle", async () => {
    await expect(as(boss, "SELECT password_hash FROM users")).rejects.toThrow(/permission denied/);
    await expect(as(boss, "SELECT * FROM sessions")).rejects.toThrow(/permission denied/);
    await expect(as(hann, "UPDATE users SET role='super_admin' WHERE id=$1", [ids.agentHann])).rejects.toThrow(/permission denied/);
  });
});

describe("Isolation à travers l'API", () => {
  it("les listes ne contiennent que le groupe de l'administrateur", async () => {
    const users = (await hann.get("/api/v1/users")).json;
    expect(users.every((u: any) => u.tenant_id === ids.hann.tenant_id)).toBe(true);
    expect((await hann.get("/api/v1/groups")).json.map((g: any) => g.id)).toEqual([ids.hann.tenant_id]);
    expect((await hann.get("/api/v1/audit")).text).not.toMatch(/mbao/i);
    for (const path of ["/users", "/journal", "/dashboard"]) expect((await hann.get(path)).text, path).not.toMatch(/mbao/i);
  });

  it("changer l'identifiant dans l'URL donne « introuvable »", async () => {
    expect((await hann.get(`/api/v1/groups/${ids.mbao.tenant_id}`)).status).toBe(404);
    expect((await hann.get(`/api/v1/users/${ids.agentMbao}`)).status).toBe(404);
    expect((await hann.patch(`/api/v1/users/${ids.agentMbao}`, { active: false })).status).toBe(404);
    expect((await hann.post(`/api/v1/users/${ids.agentMbao}/reset-password`)).status).toBe(404);
    expect((await hann.get("/api/v1/users/pas-un-uuid")).status).toBe(404);
  });

  it("un administrateur ne peut pas sortir de son périmètre", async () => {
    expect((await hann.post("/api/v1/users", { username: "intrus", fullName: "Intrus", groupId: ids.mbao.tenant_id })).status).toBe(403);
    expect((await hann.post("/api/v1/users", { username: "intrus", fullName: "Intrus", role: "group_admin" })).status).toBe(403);
    expect((await hann.get("/api/v1/communes")).status).toBe(403);
    expect((await hann.post("/api/v1/groups", {})).status).toBe(403);
    expect((await hann.get("/communes")).location).toContain("/dashboard");
  });

  it("un agent n'a accès à aucune fonction d'administration", async () => {
    for (const p of ["/api/v1/users", "/api/v1/groups", "/api/v1/audit", "/api/v1/communes"])
      expect((await agentHann.get(p)).status, p).toBe(403);
    expect((await agentHann.get("/users")).location).toContain("/collecte");
  });
});

describe("Authentification", () => {
  it("le mot de passe provisoire bloque tout jusqu'à son changement", async () => {
    const r = await hann.post("/api/v1/users", { username: "nouvel_agent", fullName: "Nouvel Agent" });
    const c = client();
    const login = await c.post("/api/v1/auth/login", { username: "nouvel_agent", password: r.json.credentials.password });
    expect(login.setCookie).toMatch(/HttpOnly/i);
    expect(login.setCookie).toMatch(/SameSite=lax/i);
    expect((await c.get("/api/v1/me")).status).toBe(403);
    expect((await c.get("/dashboard")).location).toContain("/password");
    expect((await as(c, "SELECT * FROM forms")).rowCount).toBe(0);
    expect((await c.post("/api/v1/auth/password", { current: r.json.credentials.password, password: "court1" })).status).toBe(400);
  });

  it("refuse une écriture venant d'une autre origine ou sans JSON", async () => {
    const data = { username: "pirate", fullName: "Pirate" };
    expect((await hann.send("POST", "/api/v1/users", data, { Origin: "https://exemple.org" })).status).toBe(403);
    expect((await hann.send("POST", "/api/v1/users", data, { "Content-Type": "text/plain" })).status).toBe(415);
  });

  it("verrouille le compte après 5 échecs", async () => {
    await hann.post("/api/v1/users", { username: "cible", fullName: "Cible" });
    const c = client();
    for (let i = 0; i < 5; i++) expect((await c.post("/api/v1/auth/login", { username: "cible", password: "faux" })).status).toBe(401);
    expect((await c.post("/api/v1/auth/login", { username: "cible", password: "faux" })).json.error).toMatch(/verrouillé/);
  });

  it("désactiver un compte ou suspendre un groupe coupe l'accès immédiatement", async () => {
    expect((await hann.patch(`/api/v1/users/${ids.agentHann}`, { active: false })).status).toBe(200);
    expect((await agentHann.get("/api/v1/me")).status).toBe(401);
    expect((await boss.patch(`/api/v1/groups/${ids.mbao.tenant_id}`, { status: "suspended" })).status).toBe(200);
    expect((await mbao.get("/api/v1/me")).status).toBe(401);
    expect((await client().post("/api/v1/auth/login", { username: "grand_mbao", password: "Nouveau-pass-2026" })).status).toBe(401);
    await boss.patch(`/api/v1/groups/${ids.mbao.tenant_id}`, { status: "active" });
  });

  it("la déconnexion invalide le jeton", async () => {
    const c = client();
    await c.post("/api/v1/auth/login", { username: "hann_bel_air", password: "Nouveau-pass-2026" });
    const stolen = client(`sc_session=${c.token()}`);
    await c.post("/api/v1/auth/logout");
    expect((await stolen.get("/api/v1/me")).status).toBe(401);
  });
});

describe("Gestion des communes, groupes et comptes", () => {
  it("parcours complet du Super Administrateur", async () => {
    const commune = (await boss.post("/api/v1/communes", { name: "Pikine", region: "Dakar" })).json;
    expect(commune.status).toBe("active");
    expect((await boss.post("/api/v1/communes", { name: "pikine" })).status).toBe(409);
    const group = await boss.post("/api/v1/groups", { communeId: commune.id, name: "Groupe Pikine", adminName: "Admin Pikine", adminUsername: "pikine" });
    expect(group.status).toBe(200);
    const pikine = await activate("pikine", group.json.credentials.password);
    expect((await pikine.get("/api/v1/users")).json).toHaveLength(1);
    expect((await boss.del(`/api/v1/communes/${commune.id}`)).status).toBe(409);
    expect((await boss.patch(`/api/v1/communes/${commune.id}`, { status: "suspended" })).status).toBe(200);
    expect((await pikine.get("/api/v1/me")).status).toBe(401);
    expect((await boss.del(`/api/v1/groups/${group.json.id}`)).status).toBe(200);
    expect((await boss.del(`/api/v1/communes/${commune.id}`)).status).toBe(200);
  });

  it("un groupe qui possède des données ne peut pas être supprimé", async () => {
    expect((await boss.del(`/api/v1/groups/${ids.hann.tenant_id}`)).status).toBe(409);
  });

  it("toutes les pages s'affichent", async () => {
    for (const p of ["/dashboard", "/communes", "/groups", "/users", "/journal", "/password"])
      expect((await boss.get(p)).status, p).toBe(200);
  });
});
