import { beforeAll, describe, expect, it } from "vitest";
import { activate, client } from "./helpers";
import { average, check, measure, selfIntersects, type Vertex } from "../src/lib/geometry";
import JSZip from "jszip";
import { CHANGELOG, compareVersions, releasesBetween } from "../src/lib/changelog";
import { instruction, parseItinerary, routeUrl } from "../src/lib/routing";

type C = ReturnType<typeof client>;
let admin: C, other: C, agent: C, boss: C;
let formId = "", versionId = "";
const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const v = (lat: number, lng: number, accuracy = 1.2, method: Vertex["method"] = "gps"): Vertex => ({ lat, lng, accuracy, method });
// bâti d'environ 10 m x 8 m
const SQUARE = [v(14.7, -17.4), v(14.7, -17.39990), v(14.70007, -17.39990), v(14.70007, -17.4)];
const submit = (over: object = {}) => ({ clientUuid: uuid(), formId, versionId, collectedAt: now(), answers: { nom: "Bâti A" }, media: [], geometry: { kind: "polygon", vertices: SQUARE }, ...over });

beforeAll(async () => {
  boss = await activate("superadmin", "provisoire-test-1");
  admin = client(); other = client();
  for (const [c, u] of [[admin, "geo_admin"], [other, "geo_autre"]] as const)
    expect((await c.post("/api/v1/auth/register", { fullName: "Geo " + u, space: "Géo " + u, username: u, password: "Motdepasse-2026", accept: true })).status).toBe(200);
  const r = await admin.post("/api/v1/users", { username: "geo_agent", fullName: "Agent Géo" });
  agent = await activate("geo_agent", r.json.credentials.password);
  const f = await admin.post("/api/v1/forms", { definition: { title: "Levé de bâti", geometry: { kind: "polygon", required: true, maxAccuracy: 2 }, sections: [{ title: "Bâti", questions: [{ name: "nom", label: "Nom du bâti", type: "text", required: true }] }] } });
  expect(f.status, f.text).toBe(200);
  formId = f.json.id;
  expect((await admin.post(`/api/v1/forms/${formId}/deploy`, {})).status).toBe(200);
  versionId = ((await agent.get("/api/v1/collect/forms")).json as any[]).find((x) => x.formId === formId).versionId;
}, 90000);

describe("Calculs de géométrie", () => {
  it("surface, périmètre et contrôles", () => {
    const m = measure({ kind: "polygon", vertices: SQUARE });
    expect(m.areaM2!).toBeGreaterThan(60); expect(m.areaM2!).toBeLessThan(90);
    expect(m.perimeterM!).toBeGreaterThan(30);
    expect(check({ kind: "polygon", vertices: SQUARE.slice(0, 2) })).toMatch(/polygone/);
    expect(check({ kind: "polygon", vertices: SQUARE })).toBeNull();
    const bow = [SQUARE[0], SQUARE[2], SQUARE[1], SQUARE[3]];
    expect(selfIntersects(bow)).toBe(true);
    expect(check({ kind: "polygon", vertices: bow })).toMatch(/croise/);
    expect(check({ kind: "polygon", vertices: SQUARE.map((p) => v(p.lat, p.lng, 5)) }, { maxAccuracy: 2 })).toMatch(/précision/);
    expect(check({ kind: "polygon", vertices: SQUARE.map((p) => ({ ...p, method: "manual" as const, accuracy: null })) }, { maxAccuracy: 2 })).toBeNull();
    expect(measure({ kind: "line", vertices: [v(14.7, -17.4), v(14.7, -17.399)] }).lengthM!).toBeGreaterThan(90);
    expect(check({ kind: "point", vertices: [v(14.7, -17.4), v(14.7, -17.4)] })).toMatch(/seul/);
  });
  it("la moyenne de relevés réduit l'incertitude", () => {
    const a = average([{ lat: 14.7, lng: -17.4, accuracy: 3 }, { lat: 14.70001, lng: -17.40001, accuracy: 3 }, { lat: 14.69999, lng: -17.39999, accuracy: 3 }]);
    expect(a.accuracy!).toBeLessThan(3); expect(a.method).toBe("averaged");
  });
});

describe("Mises à jour", () => {
  it("la version publiée est publique et suit package.json", async () => {
    const r = await client().get("/api/version");
    expect(r.status).toBe(200); expect(r.json.version).toBe((await import("../package.json")).default.version);
    expect(r.json.version).toBe(CHANGELOG[0].version); // chaque version publiée a ses nouveautés
  });
  it("calcule les nouveautés entre deux versions", () => {
    expect(compareVersions("1.10.0", "1.9.9")).toBeGreaterThan(0);
    expect(releasesBetween("1.0.1", "1.2.1").map((x) => x.version)).toEqual(["1.2.1", "1.2.0", "1.1.1"]);
    expect(releasesBetween("1.2.1", "1.2.1")).toEqual([]);
  });
});

describe("Itinéraire", () => {
  it("construit l'URL, les phrases et lit une réponse OSRM", () => {
    expect(routeUrl("foot", { lat: 1, lng: 2 }, { lat: 3, lng: 4 }, undefined)).toContain("routed-foot");
    expect(routeUrl("car", { lat: 1, lng: 2 }, { lat: 3, lng: 4 }, "https://osrm.exemple/")).toBe("https://osrm.exemple/route/v1/driving/2,1;4,3?overview=full&geometries=geojson&steps=true&alternatives=false");
    expect(instruction({ type: "turn", modifier: "left" }, "Rue 10")).toBe("Tournez à gauche sur Rue 10");
    const it = parseItinerary({ code: "Ok", routes: [{ distance: 1234.4, duration: 300, geometry: { coordinates: [[-17.4, 14.7], [-17.39, 14.71]] },
      legs: [{ steps: [{ distance: 600, duration: 100, name: "Av. Cheikh Anta Diop", maneuver: { type: "depart", location: [-17.4, 14.7] } }, { distance: 0, duration: 0, name: "", maneuver: { type: "arrive", location: [-17.39, 14.71] } }] }] }] }, "test");
    expect(it.distance).toBe(1234); expect(it.line[0]).toEqual([14.7, -17.4]); expect(it.steps.map((s) => s.text)).toEqual(["Départ sur Av. Cheikh Anta Diop", "Vous êtes arrivé à destination"]);
    expect(() => parseItinerary({ code: "NoRoute" }, "t")).toThrow(/Aucune route/);
  });
  it("l'API exige une connexion et valide les coordonnées", async () => {
    expect((await client().get("/api/v1/map/route?from=1,2&to=3,4")).status).toBe(401);
    expect((await agent.get("/api/v1/map/route?from=abc&to=3,4")).status).toBe(400);
    expect((await agent.get("/api/v1/map/route?from=95,2&to=3,4")).status).toBe(400);
  });
});

describe("Géométrie d'étude côté serveur", () => {
  let id = "";
  it("le réglage suit le formulaire déployé", async () => {
    const f = ((await agent.get("/api/v1/collect/forms")).json as any[]).find((x) => x.formId === formId);
    expect(f.definition.geometry).toEqual({ kind: "polygon", required: true, maxAccuracy: 2 });
  });
  it("refuse l'absence de géométrie, un mauvais type, un contour croisé ou trop imprécis", async () => {
    expect((await agent.post("/api/v1/collect/submissions", submit({ geometry: null }))).text).toMatch(/obligatoire/);
    expect((await agent.post("/api/v1/collect/submissions", submit({ geometry: { kind: "point", vertices: [v(14.7, -17.4)] } }))).status).toBe(422);
    expect((await agent.post("/api/v1/collect/submissions", submit({ geometry: { kind: "polygon", vertices: [SQUARE[0], SQUARE[2], SQUARE[1], SQUARE[3]] } }))).status).toBe(422);
    expect((await agent.post("/api/v1/collect/submissions", submit({ geometry: { kind: "polygon", vertices: SQUARE.map((p) => v(p.lat, p.lng, 6)) } }))).status).toBe(422);
  });
  it("enregistre le polygone, la surface et la position (centroïde)", async () => {
    const r = await agent.post("/api/v1/collect/submissions", submit());
    expect(r.status, r.text).toBe(200); id = r.json.id;
    const page = await admin.get(`/enquetes/${id}`);
    expect(page.status).toBe(200); expect(page.text).toContain("surface");
    const full = (await agent.get(`/api/v1/collect/submissions/${id}`)).json;
    expect(full.geometry.kind).toBe("polygon"); expect(full.geometry.areaM2).toBeGreaterThan(60); expect(full.geometry.vertices).toHaveLength(4);
    expect(full.locations).toHaveLength(1);
  });
  it("l'autre espace ne voit pas la géométrie", async () => {
    expect((await other.get(`/enquetes/${id}`)).status).not.toBe(200);
  });
  it("l'export GeoJSON contient le vrai polygone", async () => {
    const r = await admin.get(`/api/v1/exports?formId=${formId}&format=geojson`);
    expect(r.status, r.text.slice(0, 200)).toBe(200);
    expect(r.json.features[0].geometry.type).toBe("Polygon");
    expect(r.json.features[0].properties.surface_m2).toBeGreaterThan(60);
  });

  it("Shapefile et GeoPackage contiennent le vrai polygone", async () => {
    const get = (fmt: string) => admin.bin(`/api/v1/exports?formId=${formId}&format=${fmt}`);
    const raw = await get("shp");
    if (process.env.DUMP_EXPORT) (await import("node:fs")).writeFileSync(process.env.DUMP_EXPORT, raw);
    const zip = await JSZip.loadAsync(raw);
    const names = Object.keys(zip.files);
    expect(names).toContain("soumissions_polygones.shp"); expect(names).toContain("soumissions_polygones.dbf");
    const shp = await zip.file("soumissions_polygones.shp")!.async("nodebuffer");
    expect(shp.readInt32BE(0)).toBe(9994); expect(shp.readInt32LE(32)).toBe(5);
    expect(shp.readInt32BE(24) * 2).toBe(shp.length); // longueur déclarée = longueur réelle
    expect(shp.readInt32LE(100 + 8)).toBe(5); expect(shp.readInt32LE(100 + 8 + 36)).toBe(1); expect(shp.readInt32LE(100 + 8 + 40)).toBe(5); // 1 anneau, 5 sommets (fermé)
    const shx = await zip.file("soumissions_polygones.shx")!.async("nodebuffer");
    expect(shx.readInt32BE(100)).toBe(50); // 1er enregistrement à l'octet 100
    const init = (await import("sql.js")).default; const SQL = await init();
    const db = new SQL.Database(await get("gpkg"));
    const t = db.exec("SELECT table_name FROM gpkg_contents ORDER BY 1")[0].values.flat();
    expect(t).toContain("soumissions_polygones");
    expect(db.exec("SELECT geometry_type_name FROM gpkg_geometry_columns WHERE table_name='soumissions_polygones'")[0].values[0][0]).toBe("POLYGON");
    const blob = Buffer.from(db.exec("SELECT geom FROM soumissions_polygones")[0].values[0][0] as Uint8Array);
    expect(blob.readUInt32LE(8 + 1)).toBe(3); expect(blob.readUInt32LE(8 + 5)).toBe(1); expect(blob.readUInt32LE(8 + 9)).toBe(5);
    const area = db.exec(`SELECT "surface_m2" FROM soumissions_polygones`)[0].values[0][0] as number;
    expect(area).toBeGreaterThan(60);
  });

  describe("Vérification par l'administrateur", () => {
    it("liste en tableau, statuts, motif obligatoire, l'agent voit le motif", async () => {
      const list = await admin.get("/enquetes");
      expect(list.status).toBe(200); expect(list.text).toContain("submission-table");
      expect((await admin.post(`/api/v1/submissions/${id}/review`, { decision: "pending_review" })).status).toBe(200);
      expect(((await agent.get("/api/v1/collect/submissions")).json as any[]).find((x) => x.id === id).status).toBe("pending_review");
      expect((await admin.post(`/api/v1/submissions/${id}/review`, { decision: "to_correct" })).status).toBe(400);
      expect((await admin.post(`/api/v1/submissions/${id}/review`, { decision: "to_correct", comment: "Bornes 2 et 3 trop imprécises" })).status).toBe(200);
      const s = ((await agent.get("/api/v1/collect/submissions")).json as any[]).find((x) => x.id === id);
      expect(s.status).toBe("to_correct"); expect(s.comment).toBe("Bornes 2 et 3 trop imprécises");
    });
    it("l'agent refait l'enquête avec sa géométrie corrigée", async () => {
      const full = (await agent.get(`/api/v1/collect/submissions/${id}`)).json;
      const fixed = SQUARE.map((p, i) => (i === 1 ? v(p.lat, p.lng, 0.8) : p));
      const r = await agent.post("/api/v1/collect/submissions", submit({ clientUuid: full.client_uuid, geometry: { kind: "polygon", vertices: fixed } }));
      expect(r.status, r.text).toBe(200);
      expect(((await agent.get(`/api/v1/collect/submissions/${id}`)).json).geometry.accuracyMax).toBe(1.2);
      expect(((await agent.get("/api/v1/collect/submissions")).json as any[]).find((x) => x.id === id).status).toBe("submitted");
    });
    it("l'administrateur modifie les réponses ; l'agent et l'autre espace ne le peuvent pas", async () => {
      expect((await admin.patch(`/api/v1/submissions/${id}`, { answers: { nom: "Bâti corrigé" } })).status).toBe(200);
      expect((await admin.get(`/enquetes/${id}`)).text).toContain("Bâti corrigé");
      expect((await admin.patch(`/api/v1/submissions/${id}`, { answers: { nom: "" } })).status).toBe(422);
      expect((await agent.patch(`/api/v1/submissions/${id}`, { answers: { nom: "x" } })).status).toBe(403);
      expect((await other.patch(`/api/v1/submissions/${id}`, { answers: { nom: "x" } })).status).toBe(404);
      expect((await other.del(`/api/v1/submissions/${id}`)).status).toBe(404);
    });
    it("supprime vers la corbeille puis restaure ; exclu des exports et de la liste agent", async () => {
      expect((await agent.del(`/api/v1/submissions/${id}`)).status).toBe(403);
      expect((await admin.del(`/api/v1/submissions/${id}`)).status).toBe(200);
      expect(((await agent.get("/api/v1/collect/submissions")).json as any[]).some((x) => x.id === id)).toBe(false);
      expect((await admin.get(`/api/v1/exports?formId=${formId}&format=geojson`)).json.features).toHaveLength(0);
      expect((await admin.post(`/api/v1/submissions/${id}/review`, { decision: "approved" })).status).toBe(404);
      expect((await admin.get("/enquetes?corbeille=1")).text).toContain("Restaurer");
      expect((await admin.post(`/api/v1/submissions/${id}/restore`, {})).status).toBe(200);
      expect((await admin.get(`/api/v1/exports?formId=${formId}&format=geojson`)).json.features).toHaveLength(1);
      expect((await admin.post(`/api/v1/submissions/${id}/review`, { decision: "approved" })).status).toBe(200);
    });
  });
});
