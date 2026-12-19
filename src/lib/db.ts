import crypto from "node:crypto";
import pg from "pg";
import { openEmbedded } from "./embedded.mjs";
import { cleanUrl } from "./migrate-pg.mjs";
import { dbUrl } from "./db-url.mjs";

type Result = { rows: any[]; rowCount: number | null };
export type Db = { query: (text: string, params?: unknown[]) => Promise<Result> };
export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

const g = globalThis as unknown as { senPool?: pg.Pool; senUser?: string; senMem?: ReturnType<typeof openEmbedded>; senQueue?: Promise<unknown> };

/** Sans DATABASE_URL : base intégrée dans le dossier « data ». Avec DATABASE_URL : PostgreSQL externe. */
export const usesExternalDb = () => {
  if (dbUrl()) return true;
  if (process.env.VERCEL) throw new Error("Aucune base de données configurée : ajoutez DATABASE_URL dans Vercel (Settings > Environment Variables), puis redéployez.");
  return false;
};

/** Toute requête passe par ici : une transaction portant le jeton de session, lu par les politiques RLS. */
export async function withDb<T>(token: string | undefined, fn: (db: Db) => Promise<T>): Promise<T> {
  const session = token ? sha256(token) : "";

  if (!usesExternalDb()) {
    // base intégrée : une seule connexion, les transactions se suivent ; le rôle restreint rend la RLS effective
    g.senMem ??= openEmbedded(process.env.DATA_DIR || "data");
    const mem = await g.senMem;
    const db: Db = { query: async (t, p) => {
      const r = await mem.query(t, p as any[]);
      return { rows: r.rows as any[], rowCount: r.affectedRows ? r.affectedRows : r.rows.length };
    } };
    const run = async () => {
      await db.query("BEGIN");
      try {
        await db.query("SET LOCAL ROLE sencollecte_app");
        await db.query("SELECT set_config('app.session', $1, true)", [session]);
        const result = await fn(db);
        await db.query("COMMIT");
        return result;
      } catch (e) { await db.query("ROLLBACK").catch(() => {}); throw e; }
    };
    const turn = (g.senQueue ?? Promise.resolve()).then(run, run);
    g.senQueue = turn.catch(() => {});
    return turn;
  }

  if (!g.senPool) {
    g.senPool = new pg.Pool({ connectionString: cleanUrl(dbUrl()), max: process.env.VERCEL ? 3 : 10 });
    g.senUser = decodeURIComponent(new URL(dbUrl()).username);
  }
  const client = await g.senPool.connect();
  try {
    const db: Db = { query: (t, p) => client.query(t, p as any[]) as unknown as Promise<Result> };
    await client.query("BEGIN");
    // compte unique d'un hébergeur géré : on bascule vers le rôle restreint (soumis à la RLS) pour la transaction
    if (g.senUser !== "sencollecte_app") await client.query("SET LOCAL ROLE sencollecte_app");
    await client.query("SELECT set_config('app.session', $1, true)", [session]);
    const result = await fn(db);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally { client.release(); }
}
