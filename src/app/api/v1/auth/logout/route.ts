import { NextResponse } from "next/server";
import { checkWrite, fail } from "@/lib/api";
import { COOKIE, sessionToken } from "@/lib/auth";
import { withDb } from "@/lib/db";

export async function POST(req: Request) {
  try {
    checkWrite(req);
    await withDb(await sessionToken(), (db) => db.query("SELECT app.logout()"));
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(COOKIE);
    return res;
  } catch (e) { return fail(e); }
}
