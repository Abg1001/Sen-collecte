import { fail, HttpError } from "@/lib/api";
import { currentMe, sessionToken } from "@/lib/auth";
import { withDb } from "@/lib/db";
import { googleEnabled, googleTile } from "@/lib/google-tiles";

export async function GET(_req: Request, ctx: { params: Promise<{ z: string; x: string; y: string }> }) {
  try {
    const { z, x, y } = await ctx.params;
    const [Z, X, Y] = [z, x, y].map(Number);
    if (![Z, X, Y].every(Number.isInteger) || Z < 0 || Z > 22 || X < 0 || Y < 0 || X >= 2 ** Z || Y >= 2 ** Z) throw new HttpError(400, "Tuile invalide");
    if (!googleEnabled()) throw new HttpError(404, "Google Satellite n'est pas configuré");
    const me = await withDb(await sessionToken(), (db) => currentMe(db));
    if (!me) throw new HttpError(401, "Connexion requise");
    const res = await googleTile(Z, X, Y);
    if (!res.ok) throw new HttpError(502, "Tuile indisponible");
    return new Response(res.body, { headers: { "content-type": res.headers.get("content-type") ?? "image/jpeg", "cache-control": "private, max-age=3600" } });
  } catch (e) { return fail(e); }
}
