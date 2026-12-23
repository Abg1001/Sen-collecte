import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { activate, BASE, client } from "./helpers";

type C = ReturnType<typeof client>;
let boss: C, hann: C, mbao: C, agent: C, agent2: C, mbaoAgent: C;
let formId: string, versionId: string, subId: string;
const mine = async (c: C) => ((await c.get("/api/v1/collect/forms")).json as any[]).filter((f) => f.formId === formId);
const uuid = () => crypto.randomUUID();
const png = fs.readFileSync(new URL("fixtures/photo.png", import.meta.url)).toString("base64");
const now = () => new Date().toISOString();

async function newAgent(admin: C, username: string) {
  const r = await admin.post("/api/v1/users", { username, fullName: username });
  return activate(username, r.json.credentials.password);
}

beforeAll(async () => {
  boss = await activate("superadmin", "provisoire-test-1");
  hann = await activate("hann_bel_air", "stage2026");
  mbao = await activate("grand_mbao", "stage2026");
  agent = await newAgent(hann, "p_agent1"); agent2 = await newAgent(hann, "p_agent2"); mbaoAgent = await newAgent(mbao, "p_mbao");
}, 60000);

const body = (over: object = {}) => ({
  clientUuid: uuid(), formId, versionId, collectedAt: now(), location: { lat: 14.7, lng: -17.4, accuracy: 6, capturedAt: now(), method: "gps" },
  answers: { nom_du_chef_de_menage: "Awa", sexe: "feminin", age: 40, le_menage_possede_t_il_une_parcelle: "non" }, media: [], ...over,
});

describe("Du document au retour de l'administrateur", () => {
  it("importe un Word et crée un brouillon avec le fichier d'origine", async () => {
    const content = fs.readFileSync(new URL("fixtures/menage.docx", import.meta.url)).toString("base64");
    const r = await hann.post("/api/v1/forms/import", { filename: "menage.docx", content });
    expect(r.status, r.text).toBe(200);
    expect(r.json.questions).toBe(8);
    formId = r.json.id;
    expect((await hann.get(`/api/v1/forms/${formId}/file`)).status).toBe(200);
    expect(await mine(agent)).toHaveLength(0);
  }, 60000);

  it("les agents ne voient le formulaire qu'après déploiement ; l'autre groupe jamais", async () => {
    const loaded = (await hann.get(`/api/v1/forms/${formId}`)).json;
    expect(loaded.version.published_at).toBeNull();
    loaded.definition.sections[0].questions[0].required = true; // l'administrateur relit et complète
    expect((await hann.patch(`/api/v1/forms/${formId}`, { definition: loaded.definition })).status).toBe(200);
    expect((await hann.post(`/api/v1/forms/${formId}/deploy`, {})).status).toBe(200);
    const forms = await mine(agent);
    expect(forms).toHaveLength(1);
    versionId = forms[0].versionId;
    expect(await mine(mbaoAgent)).toHaveLength(0);
    expect((await mbao.get(`/api/v1/forms/${formId}`)).status).toBe(404);
    const names = forms[0].definition.sections.flatMap((s: any) => s.questions.map((q: any) => q.name));
    expect(names.slice(0, 4)).toEqual(["nom_du_chef_de_menage", "sexe", "age", "le_menage_possede_t_il_une_parcelle"]);
  });

  it("refuse une enquête incomplète ou invalide, côté serveur", async () => {
    const bad = await agent.post("/api/v1/collect/submissions", body({ answers: { sexe: "feminin" } }));
    expect(bad.status).toBe(422);
    expect(bad.json.error).toMatch(/obligatoire/i);
  });

  it("reçoit une enquête avec photo et GPS, sans doublon si elle est renvoyée", async () => {
    const q = (await mine(agent))[0].definition.sections.flatMap((s: any) => s.questions);
    const sig = q.find((x: any) => x.type === "signature").name;
    const b = body({ answers: { ...body().answers, [sig]: { media: "local-1", name: "s.png", mime: "image/png" } }, media: [{ id: "local-1", name: "s.png", mime: "image/png", data: png }] });
    const first = await agent.post("/api/v1/collect/submissions", b);
    expect(first.status, first.text).toBe(200);
    expect(first.json.duplicate).toBe(false);
    subId = first.json.id;
    const again = await agent.post("/api/v1/collect/submissions", b);
    expect(again.json).toEqual({ id: subId, duplicate: true });
    expect(((await agent.get("/api/v1/collect/submissions")).json as any[]).filter((x) => x.id === subId)).toHaveLength(1);
  });

  it("l'agent voit son état ; l'administrateur voit l'enquête, la photo et le point ; les autres non", async () => {
    expect(((await agent.get("/api/v1/collect/submissions")).json as any[]).find((x) => x.id === subId).status).toBe("submitted");
    const page = await hann.get(`/enquetes/${subId}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain("Awa");
    const media = page.text.match(/\/api\/v1\/media\/([0-9a-f-]{36})/)![1];
    expect((await hann.get(`/api/v1/media/${media}`)).status).toBe(200);
    for (const other of [mbao, agent2, mbaoAgent]) { expect((await other.get(`/api/v1/media/${media}`)).status).toBe(404); expect((await other.get(`/enquetes/${subId}`)).status).not.toBe(200); }
    expect((await agent2.get("/api/v1/collect/submissions")).json).toHaveLength(0);
  });

  it("refus de valider sans motif, puis renvoi pour correction", async () => {
    expect((await hann.post(`/api/v1/submissions/${subId}/review`, { decision: "to_correct" })).status).toBe(400);
    expect((await mbao.post(`/api/v1/submissions/${subId}/review`, { decision: "approved" })).status).toBe(404);
    expect((await agent.post(`/api/v1/submissions/${subId}/review`, { decision: "approved" })).status).toBe(403);
    expect((await hann.post(`/api/v1/submissions/${subId}/review`, { decision: "to_correct", comment: "Âge à vérifier" })).status).toBe(200);
    const s = ((await agent.get("/api/v1/collect/submissions")).json as any[]).find((x) => x.id === subId);
    expect(s.status).toBe("to_correct");
    expect(s.comment).toBe("Âge à vérifier");
  });

  it("l'agent corrige et renvoie la même enquête ; l'administrateur valide ; l'agent le voit", async () => {
    const full = (await agent.get(`/api/v1/collect/submissions/${subId}`)).json;
    expect(full.answers.age).toBe(40);
    const fixed = await agent.post("/api/v1/collect/submissions", body({ clientUuid: full.client_uuid, answers: { ...full.answers, age: 41 },
      media: [] }));
    expect(fixed.status, fixed.text).toBe(200);
    expect(fixed.json.id).toBe(subId);
    expect(((await agent.get("/api/v1/collect/submissions")).json as any[]).find((x) => x.id === subId).status).toBe("submitted");
    expect((await hann.post(`/api/v1/submissions/${subId}/review`, { decision: "approved" })).status).toBe(200);
    expect(((await agent.get("/api/v1/collect/submissions")).json as any[]).find((x) => x.id === subId).status).toBe("approved");
    // une enquête validée ne peut plus être remplacée
    const replay = await agent.post("/api/v1/collect/submissions", body({ clientUuid: full.client_uuid }));
    expect(replay.json.duplicate).toBe(true);
  });

  it("non validée : l'agent voit le motif", async () => {
    const r = await agent.post("/api/v1/collect/submissions", body());
    await hann.post(`/api/v1/submissions/${r.json.id}/review`, { decision: "rejected", comment: "Doublon" });
    const s = (await agent.get("/api/v1/collect/submissions")).json.find((x: any) => x.id === r.json.id);
    expect(s).toMatchObject({ status: "rejected", comment: "Doublon" });
  });

  it("non validée : l'agent peut refaire l'enquête et la renvoyer", async () => {
    const r = await agent.post("/api/v1/collect/submissions", body());
    await hann.post(`/api/v1/submissions/${r.json.id}/review`, { decision: "rejected", comment: "Mauvais ménage" });
    const full = (await agent.get(`/api/v1/collect/submissions/${r.json.id}`)).json;
    const again = await agent.post("/api/v1/collect/submissions", body({ clientUuid: full.client_uuid, answers: { ...full.answers, nom_du_chef_de_menage: "Refait" } }));
    expect(again.status, again.text).toBe(200);
    expect(again.json).toEqual({ id: r.json.id, duplicate: false });
    expect((await agent.get("/api/v1/collect/submissions")).json.find((x: any) => x.id === r.json.id).status).toBe("submitted");
  });

  it("zones : l'agent voit les siennes, l'export indique la zone", async () => {
    const me = (await hann.get("/api/v1/users")).json.find((u: any) => u.username === "p_agent1");
    const square = { type: "Polygon", coordinates: [[[-17.5, 14.6], [-17.3, 14.6], [-17.3, 14.8], [-17.5, 14.8], [-17.5, 14.6]]] };
    const z = await hann.post("/api/v1/zones", { zones: [{ name: "Zone Nord", kind: "zone", color: "#0c7a52", geometry: square, agentIds: [me.id] }] });
    expect(z.status, z.text).toBe(200);
    const mine1 = (await agent.get("/api/v1/collect/zones")).json;
    expect(mine1.map((x: any) => x.name)).toEqual(["Zone Nord"]);
    expect((await agent2.get("/api/v1/collect/zones")).json).toEqual([]);
    // l'enquêteur concerné reçoit une notification, l'autre non
    const notes = (await agent.get("/api/v1/collect/notifications")).json as any[];
    expect(notes.map((n) => n.title)).toContain("Nouvelle zone : Zone Nord");
    expect((await agent2.get("/api/v1/collect/notifications")).json).toEqual([]);
    expect((await mbaoAgent.get("/api/v1/collect/notifications")).json).toEqual([]);
    expect((await agent.post("/api/v1/collect/notifications", {})).status).toBe(200);
    expect(((await agent.get("/api/v1/collect/notifications")).json as any[]).every((n) => n.read)).toBe(true);
    // retrait de la zone : notification « zone retirée »
    const zid = (await hann.get("/api/v1/zones")).json.find((x: any) => x.name === "Zone Nord").id;
    await hann.patch(`/api/v1/zones/${zid}`, { agentIds: [] });
    expect(((await agent.get("/api/v1/collect/notifications")).json as any[]).map((n) => n.kind)).toContain("zone_removed");
    await hann.patch(`/api/v1/zones/${zid}`, { agentIds: [me.id] });
    expect((await mbao.get("/api/v1/zones")).json).toEqual([]);
    // noms en double (import de « Z1 », « Z1 ») : suffixe automatique, jamais d'erreur interne
    const dup = await hann.post("/api/v1/zones", { zones: [{ name: "Zone Nord", kind: "zone", color: "#000000", geometry: square, agentIds: [] }, { name: "Zone Nord", kind: "zone", color: "#111111", geometry: square, agentIds: [] }] });
    expect(dup.status, dup.text).toBe(200);
    const names = ((await hann.get("/api/v1/zones")).json as any[]).map((x) => x.name).sort();
    expect(names).toEqual(["Zone Nord", "Zone Nord (2)", "Zone Nord (3)"]);
    for (const x of (await hann.get("/api/v1/zones")).json as any[]) if (x.name !== "Zone Nord") await hann.del(`/api/v1/zones/${x.id}`);
    expect((await hann.post("/api/v1/zones", { zones: [{ name: "Mauvaise", kind: "zone", color: "#000000", geometry: { type: "Polygon", coordinates: [[[300, 5], [301, 5], [301, 6], [300, 5]]] }, agentIds: [] }] })).status).toBe(400);
  });

  it("exports : xlsx, csv, geojson, gpkg, shapefile et archive sont lisibles", async () => {
    const q = (f: string, extra = "") => `/api/v1/exports?format=${f}&formId=${formId}${extra}`;
    const cr = await hann.get(q("count")); const count = cr.json; expect(cr.status, cr.text).toBe(200); expect(cr.text).toContain("count");
    expect(count.count).toBeGreaterThanOrEqual(3);
    expect(count.located).toBe(count.count);
    const bin = async (f: string) => {
      const res = await fetch(BASE + q(f), { headers: { Cookie: `sc_session=${hann.token()}` } });
      expect(res.status, f).toBe(200);
      return Buffer.from(await res.arrayBuffer());
    };
    const out = process.env.EXPORT_DUMP;
    const dump = (n: string, b: Buffer) => { if (out) { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(`${out}/${n}`, b); } };
    const XLSX = await import("@e965/xlsx");
    const wb = XLSX.read(await bin("xlsx"));
    expect(wb.SheetNames).toContain("Soumissions"); expect(wb.SheetNames).toContain("Dictionnaire");
    const rows: any[] = XLSX.utils.sheet_to_json(wb.Sheets["Soumissions"]);
    expect(rows).toHaveLength(count.count);
    expect(rows.some((r) => r["Zone"] === "Zone Nord")).toBe(true);
    expect(rows[0]["Latitude"]).toBeCloseTo(14.7, 3);
    dump("export.xlsx", await bin("xlsx"));
    const csv = (await bin("csv")).toString("utf8");
    expect(csv.charCodeAt(0)).toBe(0xfeff); expect(csv.split("\r\n")).toHaveLength(count.count + 1);
    const gj = JSON.parse((await bin("geojson")).toString());
    expect(gj.features).toHaveLength(count.count);
    expect(gj.features[0].geometry).toEqual({ type: "Point", coordinates: [-17.4, 14.7] });
    dump("export.geojson", await bin("geojson"));
    const initSql = (await import("sql.js")).default; const SQL = await initSql();
    const g = await bin("gpkg"); dump("export.gpkg", g);
    const gdb = new SQL.Database(g);
    expect(gdb.exec("SELECT count(*) FROM soumissions")[0].values[0][0]).toBe(count.count);
    expect(gdb.exec("SELECT table_name FROM gpkg_geometry_columns")[0].values[0][0]).toBe("soumissions");
    expect(gdb.exec("PRAGMA application_id")[0].values[0][0]).toBe(1196444487);
    const shp = await bin("shp"); dump("export_shapefile.zip", shp);
    const shpjs = (await import("shpjs")).default as any;
    const fc = await shpjs(shp.buffer.slice(shp.byteOffset, shp.byteOffset + shp.length));
    expect(fc.features).toHaveLength(count.count);
    expect(fc.features[0].geometry.coordinates[0]).toBeCloseTo(-17.4, 5);
    const JSZip = (await import("jszip")).default;
    const full = await JSZip.loadAsync(await bin("zip"));
    const names = Object.keys(full.files);
    expect(names.some((n) => n.endsWith(".gpkg"))).toBe(true); expect(names.some((n) => n.startsWith("medias/"))).toBe(true);
    // pas d'export d'un autre groupe
    expect((await mbao.get(q("csv"))).status).toBe(404);
    expect((await agent.get(q("csv"))).status).toBe(403);
    expect((await fetch(BASE + q("csv"))).status).toBe(401);
  });

  it("analyses : les données sont typées, isolées par groupe, et le fond Google est désactivé sans clé", async () => {
    const a = await hann.get(`/api/v1/analyses?formId=${formId}`);
    expect(a.status, a.text).toBe(200);
    expect(a.json.rows.length).toBeGreaterThan(0);
    expect(a.json.columns.find((c: any) => c.key === "age").type).toBe("integer");
    expect(Array.isArray(a.json.geoms)).toBe(true);
    expect(a.json.zones.some((z: any) => z.name === "Zone Nord")).toBe(true);
    expect((await mbao.get(`/api/v1/analyses?formId=${formId}`)).status).toBe(404);
    expect((await agent.get(`/api/v1/analyses?formId=${formId}`)).status).toBe(403);
    expect((await agent.get("/api/v1/map/config")).json).toEqual({ google: false });
    expect((await agent.get("/api/v1/map/tiles/5/10/10")).status).toBe(404);
    expect((await client().get("/api/v1/map/tiles/5/10/10")).status).toBe(404);
  });

  it("un formulaire suspendu n'accepte plus d'enquêtes", async () => {
    expect((await hann.post(`/api/v1/forms/${formId}/status`, { status: "suspended" })).status).toBe(200);
    expect(await mine(agent)).toHaveLength(0);
    expect((await agent.post("/api/v1/collect/submissions", body())).status).toBe(409);
    await hann.post(`/api/v1/forms/${formId}/status`, { status: "deployed" });
  });

  it("modifier un formulaire déployé crée une version 2 sans toucher la version 1", async () => {
    const f = (await hann.get(`/api/v1/forms/${formId}`)).json;
    f.definition.sections[0].questions[0].label = "Nom complet";
    expect((await hann.patch(`/api/v1/forms/${formId}`, { definition: f.definition })).status).toBe(200);
    expect((await mine(agent))[0].version).toBe(1);
    await hann.post(`/api/v1/forms/${formId}/deploy`, {});
    expect((await mine(agent))[0].version).toBe(2);
    const old = body({ versionId });
    expect((await agent.post("/api/v1/collect/submissions", old)).status).toBe(200);
  });

  it("le Super Administrateur diffuse un modèle ; il voit tout ; il est unique", async () => {
    const content = fs.readFileSync(new URL("fixtures/xlsform.xlsx", import.meta.url)).toString("base64");
    const t = await boss.post("/api/v1/forms/import", { filename: "xlsform.xlsx", content });
    expect(t.status, t.text).toBe(200);
    expect((await hann.get(`/api/v1/forms/${t.json.id}`)).status).toBe(404);
    const d = await boss.post(`/api/v1/forms/${t.json.id}/deploy`, {});
    expect(d.json.deployed).toBeGreaterThanOrEqual(2);
    expect(((await mbaoAgent.get("/api/v1/collect/forms")).json as any[]).some((f) => f.formId !== formId)).toBe(true);
    expect((await boss.get(`/enquetes/${subId}`)).status).toBe(200);
    expect((await boss.post(`/api/v1/submissions/${subId}/review`, { decision: "rejected", comment: "Contrôle central" })).status).toBe(200);
    expect((await boss.post("/api/v1/users", { username: "second", fullName: "Second", role: "group_admin", groupId: (await hann.get("/api/v1/me")).json.tenant_id })).status).toBe(200);
  });

  it("le modèle diffusé n'est pas modifiable par un administrateur de groupe", async () => {
    const id = (await boss.get("/api/v1/forms")).json.find((f: any) => f.tenant_id === null).id;
    expect((await hann.get(`/api/v1/forms/${id}`)).status).toBe(404);
  });

  it("toutes les pages s'affichent pour chaque rôle", async () => {
    const sain = async (c: C, p: string) => { const r = await c.get(p); expect(r.status, p).toBe(200); expect(r.text, p).not.toMatch(/"digest"|NEXT_HTTP_ERROR|Application error|could(n't| not) load/i); };
    for (const p of ["/dashboard", "/formulaires", "/enquetes", "/carte", "/zones", "/analyses", "/exports", "/users", "/journal", `/formulaires/${formId}`]) await sain(hann, p);
    for (const p of ["/dashboard", "/formulaires", "/enquetes", "/groups", "/carte", "/zones", "/analyses", "/exports", "/communes", "/users", "/journal"]) await sain(boss, p);
    expect((await agent.get("/collecte")).status).toBe(200);
    expect((await agent.get("/dashboard")).location).toContain("/collecte");
    expect((await agent.get("/formulaires")).location).toContain("/collecte");
  });
});
