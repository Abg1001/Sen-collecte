import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { body, checkWrite, fail, HttpError } from "@/lib/api";
import { COOKIE } from "@/lib/auth";
import { sha256, withDb } from "@/lib/db";
import { hash, verify } from "@/lib/password";

const dummy = hash("compte-inexistant"); // même durée de réponse si l'identifiant n'existe pas

export async function POST(req: Request) {
  try {
    checkWrite(req);
    const { username, password } = await body(req, z.object({ username: z.string().trim().max(50), password: z.string().max(200) }));
    const token = crypto.randomBytes(32).toString("base64url");
    // l'échec est retourné (et non levé) pour que le compteur de tentatives soit enregistré
    const error = await withDb(undefined, async (db) => {
      const u = (await db.query("SELECT * FROM app.auth_lookup($1)", [username])).rows[0];
      const ok = await verify(u?.password_hash ?? (await dummy), password);
      if (u?.locked) return "Compte verrouillé 15 minutes après plusieurs échecs";
      if (!u || !ok) {
        if (u) await db.query("SELECT app.login_failed($1)", [u.id]);
        return "Identifiant ou mot de passe incorrect";
      }
      if (!u.enabled) return "Ce compte est désactivé ou son groupe est suspendu";
      await db.query("SELECT app.create_session($1,$2)", [u.id, sha256(token)]);
      return null;
    });
    if (error) throw new HttpError(401, error);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(COOKIE, token, {
      httpOnly: true, sameSite: "lax", path: "/", maxAge: 7 * 24 * 3600, // la base fait expirer les sessions (12 h admin, 7 j agent)
      secure: req.headers.get("x-forwarded-proto") === "https" || (process.env.APP_URL ?? "").startsWith("https:"),
    });
    return res;
  } catch (e) { return fail(e); }
}
