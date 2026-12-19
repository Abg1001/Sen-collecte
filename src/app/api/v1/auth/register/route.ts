import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { body, checkWrite, fail, HttpError } from "@/lib/api";
import { COOKIE } from "@/lib/auth";
import { sha256, withDb } from "@/lib/db";
import { hash } from "@/lib/password";
import { TERMS_VERSION } from "@/lib/legal";
import { name, newPassword, username } from "@/lib/schemas";

/** Création d'un espace personnel (public) : un groupe indépendant + son administrateur, puis connexion directe. */
export async function POST(req: Request) {
  try {
    checkWrite(req);
    if (process.env.REGISTRATION_OPEN === "false") throw new HttpError(403, "La création d'espace est fermée sur ce serveur");
    const d = await body(req, z.object({ fullName: name, space: name, username, password: newPassword, website: z.string().max(200).optional(), accept: z.literal(true, "Acceptez les conditions d'utilisation et la politique de confidentialité") }));
    if (d.website) throw new HttpError(400, "Données invalides"); // champ piège pour les robots
    const token = crypto.randomBytes(32).toString("base64url");
    const error = await withDb(undefined, async (db) => {
      const r = (await db.query("SELECT * FROM app.register_space($1,$2,$3,$4,$5)", [d.space, d.username, d.fullName, await hash(d.password), TERMS_VERSION])).rows[0];
      if (r.error) return r.error as string;
      await db.query("SELECT app.create_session($1,$2)", [r.user_id, sha256(token)]);
      return null;
    });
    if (error === "username_taken") throw new HttpError(409, "Cet identifiant est déjà utilisé, choisissez-en un autre");
    if (error) throw new HttpError(429, "Trop de créations d'espaces en ce moment, réessayez dans une heure");
    const res = NextResponse.json({ ok: true });
    res.cookies.set(COOKIE, token, {
      httpOnly: true, sameSite: "lax", path: "/", maxAge: 7 * 24 * 3600,
      secure: req.headers.get("x-forwarded-proto") === "https" || (process.env.APP_URL ?? "").startsWith("https:"),
    });
    return res;
  } catch (e) { return fail(e); }
}
