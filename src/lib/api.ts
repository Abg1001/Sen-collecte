import { NextResponse } from "next/server";
import { z } from "zod";
import { currentMe, sessionToken, type Me, type Role } from "./auth";
import { withDb, type Db } from "./db";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const notFound = () => new HttpError(404, "Ressource introuvable");

export function fail(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof z.ZodError) return NextResponse.json({ error: e.issues[0]?.message ?? "Données invalides" }, { status: 400 });
  const code = (e as { code?: string }).code;
  if (code === "23505") return NextResponse.json({ error: "Ce nom ou cet identifiant existe déjà" }, { status: 409 });
  if (code === "23503") return NextResponse.json({ error: "Suppression impossible : des données y sont rattachées. Suspendez plutôt." }, { status: 409 });
  if (code === "42501") return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  if (code === "23514") return NextResponse.json({ error: "Valeur non autorisée" }, { status: 400 });
  if (code === "22P02") return NextResponse.json({ error: "Ressource introuvable" }, { status: 404 });
  console.error(e);
  return NextResponse.json({ error: "Erreur interne" }, { status: 500 });
}

/** Protection CSRF : les écritures doivent venir de l'application, en JSON. */
export function checkWrite(req: Request) {
  if (req.method === "GET") return;
  const origin = req.headers.get("origin");
  let host = "";
  try { host = origin ? new URL(origin).host : ""; } catch {}
  const hosts = [req.headers.get("host"), req.headers.get("x-forwarded-host"), process.env.APP_URL ? new URL(process.env.APP_URL).host : null];
  if (!host || !hosts.includes(host)) throw new HttpError(403, "Origine non autorisée");
  if (!req.headers.get("content-type")?.startsWith("application/json")) throw new HttpError(415, "JSON attendu");
}

export async function body<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  return schema.parse(await req.json().catch(() => ({})));
}

type Ctx = { db: Db; me: Me; req: Request; id: string };

export function route(roles: Role[], handler: (ctx: Ctx) => Promise<unknown>) {
  return async (req: Request, context: { params: Promise<Record<string, string> | undefined> }) => {
    try {
      checkWrite(req);
      const id = (await context.params)?.id; // absent sur les routes sans paramètre
      if (id !== undefined && !z.uuid().safeParse(id).success) throw notFound();
      const data = await withDb(await sessionToken(), async (db) => {
        const me = await currentMe(db);
        if (!me) throw new HttpError(401, "Connexion requise");
        if (me.must_change_password) throw new HttpError(403, "Changez d'abord votre mot de passe provisoire");
        if (!roles.includes(me.role)) throw new HttpError(403, "Accès refusé");
        return handler({ db, me, req, id: id! });
      });
      return NextResponse.json(data);
    } catch (e) { return fail(e); }
  };
}
