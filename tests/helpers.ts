export const BASE = "http://localhost:3100";

export function client(cookie = "") {
  async function send(method: string, path: string, data?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(BASE + path, {
      method, redirect: "manual",
      headers: { Cookie: cookie, ...(method === "GET" ? {} : { Origin: BASE, "Content-Type": "application/json" }), ...headers },
      body: method === "GET" ? undefined : JSON.stringify(data ?? {}),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const text = await res.text();
    let json: any;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text, location: res.headers.get("location"), setCookie: set };
  }
  return {
    send, get: (p: string) => send("GET", p), post: (p: string, d?: unknown) => send("POST", p, d),
    patch: (p: string, d: unknown) => send("PATCH", p, d), del: (p: string) => send("DELETE", p),
    bin: async (p: string) => Buffer.from(await (await fetch(BASE + p, { headers: { Cookie: cookie } })).arrayBuffer()),
    token: () => cookie.split("=")[1],
  };
}

/** Connexion puis changement du mot de passe provisoire. */
export async function activate(username: string, temporary: string, password = "Nouveau-pass-2026") {
  const c = client();
  // compte déjà activé par un autre fichier de test
  if ((await c.post("/api/v1/auth/login", { username, password })).status === 200) return c;
  const login = await c.post("/api/v1/auth/login", { username, password: temporary });
  if (login.status !== 200) throw new Error(`connexion ${username}: ${login.text}`);
  const change = await c.post("/api/v1/auth/password", { current: temporary, password });
  if (change.status !== 200) throw new Error(`mot de passe ${username}: ${change.text}`);
  return c;
}
