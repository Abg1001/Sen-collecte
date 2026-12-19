import { describe, expect, it } from "vitest";
import { client } from "./helpers";

const reg = (c: ReturnType<typeof client>, over: object = {}) =>
  c.post("/api/v1/auth/register", { fullName: "Awa Test", space: "Étude eau", username: "solo_awa", password: "Motdepasse-2026", accept: true, ...over });

const DEF = (title: string) => ({ definition: { title, sections: [{ title: "Identification", questions: [{ label: "Nom", type: "text" }] }] } });

describe("Espace personnel (inscription libre)", () => {
  it("l'accueil et l'inscription sont publics et présentent les fonctionnalités", async () => {
    const home = await client().get("/");
    expect(home.status).toBe(200);
    expect(home.text).toMatch(/Créer mon espace/);
    expect(home.text).toMatch(/Exports pour QGIS/);
    expect(home.text).not.toMatch(/"digest"|NEXT_HTTP_ERROR/);
    expect((await client().get("/inscription")).status).toBe(200);
    expect((await client().get("/dashboard")).location).toContain("/login");
  });

  it("crée un espace, connecte directement et donne un vrai espace d'administration", async () => {
    const a = client();
    const r = await reg(a);
    expect(r.status, r.text).toBe(200);
    expect(r.setCookie).toContain("HttpOnly");
    const me = (await a.get("/api/v1/me")).json;
    expect(me.role).toBe("group_admin");
    expect(me.must_change_password).toBe(false);
    expect((await a.get("/dashboard")).status).toBe(200);
    expect((await a.get("/formulaires")).status).toBe(200);
    // il peut ajouter un enquêteur (donc se faire un compte de collecte)
    expect((await a.post("/api/v1/users", { username: "solo_agent", fullName: "Moi enquêteur" })).status).toBe(200);
    // le formulaire créé reste dans son espace
    const f = await a.post("/api/v1/forms", DEF("Mon étude"));
    expect(f.status, f.text).toBe(200);
  });

  it("les espaces sont étanches entre eux et vis-à-vis des groupes existants", async () => {
    const a = client(); const b = client();
    expect((await reg(a, { username: "iso_a", space: "Étude eau" })).status).toBe(200);
    expect((await reg(b, { username: "iso_b", space: "Étude eau" })).status).toBe(200); // même nom accepté (suffixe automatique)
    await a.post("/api/v1/users", { username: "iso_agent_a", fullName: "Agent A" });
    const usersB = (await b.get("/api/v1/users")).json as any[];
    expect(usersB.map((u) => u.username)).not.toContain("iso_agent_a");
    expect(usersB.every((u) => ["iso_b"].includes(u.username))).toBe(true);
    const groupsB = (await b.get("/api/v1/groups")).json as any[];
    expect(groupsB).toHaveLength(1); // seul son propre espace est visible
    const fa = (await a.post("/api/v1/forms", DEF("Privé A"))).json;
    expect((await b.get(`/api/v1/forms/${fa.id}`)).status).toBe(404);
  });

  it("refuse un identifiant déjà pris, un mot de passe faible et un robot", async () => {
    const c = client();
    expect((await reg(c, { username: "iso_a" })).status).toBe(409);
    expect((await reg(c, { username: "faible_1", password: "court1" })).status).toBe(400);
    expect((await reg(c, { username: "faible_2", password: "uniquementdeslettres" })).status).toBe(400);
    expect((await reg(c, { username: "robot_1", website: "http://spam" })).status).toBe(400);
    expect((await reg(c, { username: "superadmin" })).status).toBe(409);
    const noOrigin = await fetch("http://localhost:3100/api/v1/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(noOrigin.status).toBe(403);
  });

  it("un espace personnel n'a aucun droit de Super Administrateur", async () => {
    const a = client();
    await reg(a, { username: "droits_a" });
    for (const p of ["/groups", "/communes"]) expect((await a.get(p)).location ?? "", p).toMatch(/dashboard|login|collecte/);
    expect((await a.post("/api/v1/communes", { name: "Pirate" })).status).toBe(403);
    expect((await a.post("/api/v1/groups", { communeId: crypto.randomUUID(), name: "X", adminUsername: "xx_yy", adminName: "X Y" })).status).toBe(403);
  });
});
