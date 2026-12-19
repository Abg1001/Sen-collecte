import { NextResponse } from "next/server";
import { z } from "zod";
import { body, checkWrite, fail, HttpError } from "@/lib/api";
import { currentMe, sessionToken } from "@/lib/auth";
import { withDb } from "@/lib/db";
import { hash, verify } from "@/lib/password";
import { newPassword } from "@/lib/schemas";

export async function POST(req: Request) {
  try {
    checkWrite(req);
    const input = await body(req, z.object({ current: z.string().max(200), password: newPassword }));
    if (input.password === input.current) throw new HttpError(400, "Choisissez un mot de passe différent");
    await withDb(await sessionToken(), async (db) => {
      if (!(await currentMe(db))) throw new HttpError(401, "Connexion requise");
      const old = (await db.query("SELECT app.own_password_hash() AS h")).rows[0].h;
      if (!(await verify(old, input.current))) throw new HttpError(400, "Mot de passe actuel incorrect");
      await db.query("SELECT app.change_password($1)", [await hash(input.password)]);
    });
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}
