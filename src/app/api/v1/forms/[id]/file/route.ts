import { NextResponse } from "next/server";
import { fail, notFound } from "@/lib/api";
import { sessionToken } from "@/lib/auth";
import { withDb } from "@/lib/db";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const f = await withDb(await sessionToken(), async (db) => (await db.query("SELECT filename, content FROM form_files WHERE form_id=$1", [id])).rows[0]);
    if (!f) throw notFound();
    return new NextResponse(f.content, { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.filename)}` } });
  } catch (e) { return fail(e); }
}
