import { z } from "zod";
import { fail, HttpError, notFound } from "@/lib/api";
import { currentMe, sessionToken } from "@/lib/auth";
import { withDb } from "@/lib/db";
import { collect, fileBase, toCsv, toGeoJson, toGeoPackage, toShapefile, toXlsx, toZip } from "@/lib/exports";
import JSZip from "jszip";

const query = z.object({
  format: z.enum(["xlsx", "csv", "geojson", "gpkg", "shp", "zip", "count"]), formId: z.uuid(),
  status: z.enum(["submitted", "pending_review", "approved", "rejected", "to_correct"]).optional(),
  from: z.iso.date().optional(), to: z.iso.date().optional(), agentId: z.uuid().optional(), media: z.enum(["0", "1"]).optional(),
});
const TYPES: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv; charset=utf-8", geojson: "application/geo+json",
  gpkg: "application/geopackage+sqlite3", shp: "application/zip", zip: "application/zip",
};

/** Export des soumissions d'un formulaire : xlsx, csv, geojson, gpkg, shapefile (zip) ou archive complète. */
export async function GET(req: Request) {
  try {
    const q = query.parse(Object.fromEntries(new URL(req.url).searchParams.entries().map(([k, v]) => [k, v === "" ? undefined : v])));
    const out = await withDb(await sessionToken(), async (db) => {
      const me = await currentMe(db);
      if (!me) throw new HttpError(401, "Connexion requise");
      if (me.must_change_password) throw new HttpError(403, "Changez d'abord votre mot de passe provisoire");
      if (!["super_admin", "group_admin"].includes(me.role)) throw new HttpError(403, "Accès refusé");
      if (!(await db.query("SELECT 1 FROM forms WHERE id=$1", [q.formId])).rowCount) throw notFound();
      const withMedia = q.format === "zip" && q.media !== "0";
      const d = await collect(db, q, withMedia);
      if (q.format === "count") return { count: d.rows.length, located: d.points.length };
      await db.query("SELECT app.log_event('Export', $1, (SELECT tenant_id FROM forms WHERE id=$2))", [`${q.format.toUpperCase()} · ${d.rows.length} soumission(s) · ${d.title}`, q.formId]);
      const base = fileBase(d);
      let data: Buffer | string, name = `${base}.${q.format}`;
      switch (q.format) {
        case "xlsx": data = toXlsx(d); break;
        case "csv": data = toCsv(d.columns, d.rows); break;
        case "geojson": data = toGeoJson(d); break;
        case "gpkg": data = await toGeoPackage(d); break;
        case "shp": {
          const s = toShapefile(d), z = new JSZip();
          for (const [ext, v] of [["shp", s.shp], ["shx", s.shx], ["dbf", s.dbf], ["prj", s.prj], ["cpg", s.cpg]] as const) z.file(`soumissions.${ext}`, v);
          data = await z.generateAsync({ type: "nodebuffer" }); name = `${base}_shapefile.zip`; break;
        }
        default: data = await toZip(d, withMedia); name = `${base}_complet.zip`;
      }
      return { data, name };
    });
    if ("count" in out) return Response.json(out);
    return new Response(typeof out.data === "string" ? out.data : new Uint8Array(out.data), {
      headers: { "content-type": TYPES[q.format], "content-disposition": `attachment; filename="${out.name}"`, "cache-control": "no-store" } });
  } catch (e) { return fail(e); }
}
