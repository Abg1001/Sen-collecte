import { beforeAll, describe, expect, it } from "vitest";
import { activate, client } from "./helpers";

type C = ReturnType<typeof client>;
let boss: C, hann: C, mbao: C, agentHann: C;
const ids: Record<string, any> = {};

beforeAll(async () => {
  boss = await activate("superadmin", "provisoire-test-1");
  hann = await activate("hann_bel_air", "stage2026");
  mbao = await activate("grand_mbao", "stage2026");
  ids.hann = (await hann.get("/api/v1/me")).json;
  ids.mbao = (await mbao.get("/api/v1/me")).json;
  const make = async (admin: C, username: string) => {
    const r = await admin.post("/api/v1/users", { username, fullName: username });
    if (r.status !== 200) throw new Error(`création ${username}: ${r.text}`);
    return { id: r.json.id as string, c: await activate(username, r.json.credentials.password) };
  };
  const a = await make(hann, "sec_agent_h"); agentHann = a.c; ids.agentHann = a.id;
  ids.agentMbao = (await make(mbao, "sec_agent_m")).id;
}, 60000);

describe("Isolation à travers l'API", () => {
  it("les listes ne contiennent que le groupe de l'administrateur", async () => {
    expect((await hann.get("/api/v1/users")).json.every((u: any) => u.tenant_id === ids.hann.tenant_id)).toBe(true);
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
    for (const p of ["/api/v1/users", "/api/v1/groups", "/api/v1/audit", "/api/v1/communes", "/api/v1/zones"])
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

  it("toutes les pages s'affichent", async () => {
    for (const p of ["/dashboard", "/communes", "/groups", "/users", "/journal", "/password"]) expect((await boss.get(p)).status, p).toBe(200);
  });
});
