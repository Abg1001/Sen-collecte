import { NextResponse } from "next/server";
import { fail, notFound } from "@/lib/api";
import { sessionToken } from "@/lib/auth";
import { withDb } from "@/lib/db";

// Visible seulement si la RLS autorise l'enquête. Seuls les types sûrs s'affichent dans la page.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const m = await withDb(await sessionToken(), async (db) => (await db.query("SELECT filename, mime_type, content FROM submission_media WHERE id=$1", [id])).rows[0]);
    if (!m) throw notFound();
    const inline = /^(image\/(jpeg|png|webp)|audio\/|video\/)/.test(m.mime_type);
    return new NextResponse(m.content, { headers: {
      "Content-Type": inline ? m.mime_type : "application/octet-stream", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(m.filename ?? "fichier")}`,
    } });
  } catch (e) { return fail(e); }
}
