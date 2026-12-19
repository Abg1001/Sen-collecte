import { beforeAll, describe, expect, it } from "vitest";
import { activate, client } from "./helpers";

type C = ReturnType<typeof client>;
let boss: C, a: C, b: C;
let projectId: string, formId: string;
const reg = (c: C, username: string, extra: object = {}) =>
  c.post("/api/v1/auth/register", { fullName: "Test " + username, space: "Étude " + username, username, password: "Motdepasse-2026", accept: true, ...extra });
const project = (over: object = {}) => ({ name: "Accès à l'eau", kind: "collecte", personalData: true, sensitiveData: false, commitment: true, templateId: "menages", ...over });

beforeAll(async () => {
  boss = await activate("superadmin", "provisoire-test-1");
  a = client(); b = client();
  expect((await reg(a, "proj_a")).status).toBe(200);
  expect((await reg(b, "proj_b")).status).toBe(200);
}, 60000);

describe("Projets et modèles", () => {
  it("l'inscription exige l'acceptation des conditions", async () => {
    expect((await reg(client(), "sans_accord", { accept: false })).status).toBe(400);
    expect((await client().post("/api/v1/auth/register", { fullName: "X Y", space: "Z Z", username: "sans_accord2", password: "Motdepasse-2026" })).status).toBe(400);
  });

  it("crée un projet avec un modèle : formulaire rempli de questions, lié au projet", async () => {
    const r = await a.post("/api/v1/projects", project());
    expect(r.status, r.text).toBe(200);
    projectId = r.json.id; formId = r.json.formId;
    expect(formId).toBeTruthy();
    const f = await a.get(`/api/v1/forms/${formId}`);
    expect(f.status).toBe(200);
    const qs = f.json.definition.sections.flatMap((s: any) => s.questions);
    expect(qs.length).toBeGreaterThanOrEqual(8);
    expect(f.json.definition.sections[0].code).toBe("A.");
    expect(qs.some((q: any) => q.type === "consent")).toBe(true);
    for (const p of ["/projets", "/projets/nouveau", `/projets/${projectId}`]) expect((await a.get(p)).status, p).toBe(200);
    expect(((await a.get("/api/v1/projects")).json as any[]).find((p) => p.id === projectId).forms).toBe(1);
  });

  it("projet libre, formulaire ajouté depuis un modèle, et validations", async () => {
    const free = await a.post("/api/v1/projects", project({ name: "Projet libre", templateId: null, personalData: false }));
    expect(free.status).toBe(200); expect(free.json.formId).toBeNull();
    const add = await a.post(`/api/v1/projects/${free.json.id}/forms`, { templateId: "satisfaction" });
    expect(add.status, add.text).toBe(200);
    expect((await a.post(`/api/v1/projects/${free.json.id}/forms`, { templateId: "inconnu" })).status).toBe(400);
    expect((await a.post("/api/v1/projects", project({ name: "x1", commitment: false }))).status).toBe(400);
    expect((await a.post("/api/v1/projects", project({ name: "x2", kind: "pirate" }))).status).toBe(400);
    expect((await a.post("/api/v1/projects", project({ name: "x3", personalData: false, sensitiveData: true }))).status).toBe(400);
    expect((await a.post("/api/v1/projects", project())).status).toBe(409); // même nom
    for (const t of ["menages", "satisfaction", "marche", "infrastructures", "suivi", "sante"]) {
      const r = await a.post("/api/v1/projects", project({ name: "Modèle " + t, templateId: t, sensitiveData: t === "sante", personalData: true }));
      expect(r.status, t + r.text).toBe(200);
      expect((await a.post(`/api/v1/forms/${r.json.formId}/deploy`, {})).status, `déploiement ${t}`).toBe(200);
    }
  });

  it("un autre espace ne voit ni ne touche le projet", async () => {
    expect(((await b.get("/api/v1/projects")).json as any[]).some((p) => p.id === projectId)).toBe(false);
    expect((await b.get(`/projets/${projectId}`)).status).toBe(404);
    expect((await b.patch(`/api/v1/projects/${projectId}`, { name: "Piraté" })).status).toBe(404);
    expect((await b.post(`/api/v1/projects/${projectId}/forms`, { templateId: "menages" })).status).toBe(404);
  });
});

describe("Supervision par le Super Administrateur", () => {
  it("voit tous les projets et les espaces personnels avec l'acceptation des conditions", async () => {
    await b.post("/api/v1/projects", project({ name: "Projet de B" }));
    const list = (await boss.get("/api/v1/projects")).json as any[];
    expect(list.some((p) => p.id === projectId)).toBe(true);
    expect(list.some((p) => p.name === "Projet de B")).toBe(true);
    for (const p of ["/projets", `/projets/${projectId}`, "/espaces", "/confidentialite", "/conditions"]) expect((await boss.get(p)).status, p).toBe(200);
    const esp = await boss.get("/espaces");
    expect(esp.text).toContain("Étude proj_a");
    expect(esp.text).toMatch(/Conditions acceptées/);
    expect((await boss.post("/api/v1/projects", project({ name: "Du boss" }))).status).toBe(403);
    expect((await a.get("/espaces")).location).toContain("/dashboard");
  });

  it("seul le Super Administrateur décide ; suspendre bloque les formulaires, réactiver les restaure", async () => {
    expect((await a.post(`/api/v1/projects/${projectId}/moderate`, { decision: "compliant" })).status).toBe(403);
    expect((await a.post(`/api/v1/forms/${formId}/deploy`, {})).status).toBe(200);
    expect((await boss.post(`/api/v1/projects/${projectId}/moderate`, { decision: "suspend" })).status).toBe(400); // motif obligatoire
    const s = await boss.post(`/api/v1/projects/${projectId}/moderate`, { decision: "suspend", note: "Consentement absent du formulaire" });
    expect(s.status, s.text).toBe(200);
    const mine = (await a.get("/api/v1/projects")).json.find((p: any) => p.id === projectId);
    expect(mine.status).toBe("suspended"); expect(mine.compliance).toBe("non_compliant"); expect(mine.moderation_note).toContain("Consentement");
    expect(((await a.get("/api/v1/forms")).json as any[]).find((f) => f.id === formId).status).toBe("suspended");
    const page = await a.get(`/projets/${projectId}`);
    expect(page.text).toContain("Consentement absent");
    // le titulaire ne peut ni réactiver ni contourner
    expect((await a.patch(`/api/v1/projects/${projectId}`, { status: "active" })).status).toBe(404);
    expect((await a.post(`/api/v1/projects/${projectId}/forms`, { templateId: "menages" })).status).toBe(409);
    const r = await boss.post(`/api/v1/projects/${projectId}/moderate`, { decision: "reactivate" });
    expect(r.status, r.text).toBe(200);
    expect((await a.get("/api/v1/projects")).json.find((p: any) => p.id === projectId).status).toBe("active");
    expect(((await a.get("/api/v1/forms")).json as any[]).find((f) => f.id === formId).status).toBe("deployed");
  });

  it("conforme, mise en examen, archivage ; le journal garde la trace", async () => {
    expect((await boss.post(`/api/v1/projects/${projectId}/moderate`, { decision: "review", note: "Vérification en cours" })).status).toBe(200);
    expect((await boss.post(`/api/v1/projects/${projectId}/moderate`, { decision: "compliant" })).status).toBe(200);
    expect((await boss.post(`/api/v1/projects/${projectId}/moderate`, { decision: "archive", note: "Étude terminée" })).status).toBe(200);
    expect((await boss.post(`/api/v1/projects/${projectId}/moderate`, { decision: "inconnue" })).status).toBe(400);
    const log = await boss.get("/journal");
    expect(log.text).toMatch(/Projet suspendu|Projet archivé/);
    // le propriétaire peut archiver / désarchiver lui-même un projet non suspendu
    const own = await a.post("/api/v1/projects", project({ name: "À archiver", templateId: null }));
    expect((await a.patch(`/api/v1/projects/${own.json.id}`, { status: "archived" })).status).toBe(200);
    expect((await a.patch(`/api/v1/projects/${own.json.id}`, { status: "active" })).status).toBe(200);
  });
});
