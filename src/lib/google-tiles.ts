/**
 * Fond Google Satellite via l'API officielle « Map Tiles API » (clé GOOGLE_MAPS_API_KEY).
 * La clé reste sur le serveur : les tuiles passent par /api/v1/map/tiles et rien n'est enregistré sur disque.
 */
type Session = { token: string; until: number };
const g = globalThis as unknown as { senGoogle?: Promise<Session> };

export const googleEnabled = () => !!process.env.GOOGLE_MAPS_API_KEY;

async function createSession(): Promise<Session> {
  const res = await fetch(`https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(process.env.GOOGLE_MAPS_API_KEY!)}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ mapType: "satellite", language: "fr-FR", region: "SN" }),
  });
  if (!res.ok) throw new Error(`Google a refusé la clé (${res.status}). Vérifiez que « Map Tiles API » est activée et que la facturation est configurée.`);
  const j = await res.json();
  return { token: j.session as string, until: Date.now() + 6 * 3600_000 };
}
async function session(force = false) {
  if (force || !g.senGoogle) g.senGoogle = createSession();
  const s = await g.senGoogle.catch((e) => { g.senGoogle = undefined; throw e; });
  if (s.until < Date.now()) { g.senGoogle = undefined; return session(); }
  return s;
}
export async function googleTile(z: number, x: number, y: number): Promise<Response> {
  const fetchTile = async (force: boolean) => {
    const s = await session(force);
    return fetch(`https://tile.googleapis.com/v1/2dtiles/${z}/${x}/${y}?session=${s.token}&key=${encodeURIComponent(process.env.GOOGLE_MAPS_API_KEY!)}`);
  };
  let res = await fetchTile(false);
  if (res.status === 400 || res.status === 403) res = await fetchTile(true); // session expirée
  return res;
}
