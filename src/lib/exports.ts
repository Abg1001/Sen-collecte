import JSZip from "jszip";
import * as XLSX from "@e965/xlsx";
import type { Db } from "./db";
import { display, GEO_TYPES, MEDIA_TYPES, type Question } from "./form";
import { loadDefinition } from "./forms";
import { zoneAt, type ZoneShape } from "./geo";
import { STATUS_LABEL } from "./submissions";

export type Filters = { formId: string; status?: string; from?: string; to?: string; agentId?: string };
type Cell = string | number | null;
type Row = Record<string, Cell>;
export type Dataset = {
  title: string; columns: { key: string; label: string; code: string; type?: string; group?: string }[]; rows: Row[]; points: { lat: number; lng: number; row: Row; geometry?: any }[];
  repeats: { name: string; columns: { key: string; label: string; code: string }[]; rows: Row[] }[];
  media: { submission: string; id: string; name: string; mime: string; content: Buffer }[]; dictionary: Row[];
};
const BASE = ["id", "formulaire", "version", "statut", "enqueteur", "zone", "date_collecte", "date_reception", "latitude", "longitude", "precision_m", "methode_gps", "geometrie", "surface_m2", "perimetre_m", "longueur_m", "precision_geom_m"];
const BASE_LABELS: Record<string, string> = { id: "Identifiant", formulaire: "Formulaire", version: "Version", statut: "Statut", enqueteur: "Enquêteur", zone: "Zone", date_collecte: "Date de collecte",
  date_reception: "Date de réception", latitude: "Latitude", longitude: "Longitude", precision_m: "Précision GPS (m)", methode_gps: "Méthode de position", geometrie: "Type de géométrie", surface_m2: "Surface (m²)", perimetre_m: "Périmètre (m)", longueur_m: "Longueur (m)", precision_geom_m: "Précision moyenne géométrie (m)" };

/** Rassemble les soumissions d'un formulaire en tableau, sur l'ensemble des versions du formulaire. */
export async function collect(db: Db, f: Filters, withMedia: boolean): Promise<Dataset> {
  const subs = (await db.query(`SELECT s.id, s.status, s.collected_at, s.received_at, s.form_version_id, v.version, u.full_name AS agent, fo.title,
      l.lat, l.lng, l.accuracy_m, l.method
    FROM submissions s JOIN form_versions v ON v.id = s.form_version_id JOIN users u ON u.id = s.enumerator_id JOIN forms fo ON fo.id = s.form_id
    LEFT JOIN LATERAL (SELECT lat, lng, accuracy_m, method FROM submission_locations WHERE submission_id = s.id ORDER BY (method='gps') DESC, accuracy_m NULLS LAST LIMIT 1) l ON true
    WHERE s.deleted_at IS NULL AND s.form_id = $1 AND ($2::text IS NULL OR s.status = $2) AND ($3::timestamptz IS NULL OR s.collected_at >= $3) AND ($4::timestamptz IS NULL OR s.collected_at < $4::timestamptz + interval '1 day')
      AND ($5::uuid IS NULL OR s.enumerator_id = $5) ORDER BY s.collected_at`, [f.formId, f.status ?? null, f.from ?? null, f.to ?? null, f.agentId ?? null])).rows;
  const zones = (await db.query("SELECT id, kind, name, color, geometry FROM zones WHERE tenant_id = (SELECT tenant_id FROM forms WHERE id = $1)", [f.formId])).rows as ZoneShape[];
  const versions = [...new Set(subs.map((s) => s.form_version_id as string))];
  const defs = new Map<string, Awaited<ReturnType<typeof loadDefinition>>>();
  for (const v of versions) defs.set(v, await loadDefinition(db, f.formId, v));
  const title = (await db.query("SELECT title FROM forms WHERE id=$1", [f.formId])).rows[0]?.title ?? "formulaire";

  // colonnes = union des questions de toutes les versions, dans l'ordre d'apparition
  const cols = new Map<string, { key: string; label: string; code: string; q: Question; group: string; repeat: string | null }>();
  for (const { definition } of defs.values()) for (const [i, s] of definition.sections.entries())
    for (const q of s.questions) if (!cols.has(q.name) && q.type !== "note") cols.set(q.name, { key: q.name, label: q.label, code: q.name, q, group: `${s.code ? s.code + ". " : ""}${s.title}`, repeat: s.repeatable ? `groupe_${i + 1}` : null });
  const flat = [...cols.values()].filter((c) => !c.repeat);
  const BASE_TYPES: Record<string, string> = { date_collecte: "datetime", date_reception: "datetime", latitude: "decimal", longitude: "decimal", precision_m: "decimal", version: "integer", surface_m2: "decimal", perimetre_m: "decimal", longueur_m: "decimal", precision_geom_m: "decimal" };
  const columns = [...BASE.map((k) => ({ key: k, label: BASE_LABELS[k], code: k, type: BASE_TYPES[k] ?? "meta", group: "Informations générales" })), ...flat.map(({ key, label, code, q, group }) => ({ key, label, code, type: q.type, group }))];

  const answers = new Map<string, { name: string; i: number; value: any }[]>();
  for (const r of (await db.query(`SELECT a.submission_id, q.name, a.repeat_index AS i, a.value FROM submission_answers a JOIN form_questions q ON q.id = a.question_id
      WHERE a.submission_id = ANY($1::uuid[])`, [subs.map((s) => s.id)])).rows) {
    if (!answers.has(r.submission_id)) answers.set(r.submission_id, []);
    answers.get(r.submission_id)!.push(r);
  }
  const geoms = new Map<string, any>();
  if (subs.length) for (const g of (await db.query("SELECT submission_id, kind, geometry, area_m2, perimeter_m, length_m, accuracy_mean_m FROM submission_geometries WHERE submission_id = ANY($1::uuid[])", [subs.map((s) => s.id)])).rows) geoms.set(g.submission_id, g);
  const rows: Row[] = [], points: Dataset["points"] = [];
  const repeatRows = new Map<string, Row[]>();
  for (const s of subs) {
    const z = s.lat != null ? zoneAt(s.lat, s.lng, zones.filter((x) => x.kind === "zone")) : undefined;
    const row: Row = { id: s.id, formulaire: s.title, version: s.version, statut: STATUS_LABEL[s.status] ?? s.status, enqueteur: s.agent, zone: z?.name ?? (s.lat != null && zones.length ? "Hors zone" : null),
      date_collecte: new Date(s.collected_at).toISOString(), date_reception: new Date(s.received_at).toISOString(), latitude: s.lat, longitude: s.lng, precision_m: s.accuracy_m != null ? Math.round(s.accuracy_m * 10) / 10 : null, methode_gps: s.method,
      geometrie: geoms.get(s.id)?.kind ?? null, surface_m2: geoms.get(s.id)?.area_m2 ?? null, perimetre_m: geoms.get(s.id)?.perimeter_m ?? null, longueur_m: geoms.get(s.id)?.length_m ?? null, precision_geom_m: geoms.get(s.id)?.accuracy_mean_m ?? null };
    const reps = new Map<string, Row>();
    for (const a of answers.get(s.id) ?? []) {
      const c = cols.get(a.name);
      if (!c) continue;
      const text = display(c.q, a.value);
      const cell: Cell = text === "—" ? null : ["integer", "decimal"].includes(c.q.type) && !isNaN(Number(a.value)) ? Number(a.value) : text;
      if (c.repeat) {
        const k = `${c.repeat}|${a.i}`;
        if (!reps.has(k)) reps.set(k, { id: s.id, ligne: a.i + 1 });
        reps.get(k)![c.key] = cell;
        if (!repeatRows.has(c.repeat)) repeatRows.set(c.repeat, []);
      } else row[c.key] = cell;
    }
    for (const [k, r] of reps) repeatRows.get(k.split("|")[0])!.push(r);
    rows.push(row);
    if (s.lat != null) points.push({ lat: s.lat, lng: s.lng, row, geometry: geoms.get(s.id)?.geometry });
  }
  const repeats = [...repeatRows.entries()].map(([key, rs]) => {
    const own = [...cols.values()].filter((c) => c.repeat === key);
    return { name: key, columns: [{ key: "id", label: "Identifiant", code: "id" }, { key: "ligne", label: "Ligne", code: "ligne" }, ...own.map(({ key, label, code }) => ({ key, label, code }))], rows: rs };
  });
  const media: Dataset["media"] = [];
  if (withMedia && subs.length) for (const m of (await db.query("SELECT id, submission_id, filename, mime_type, content FROM submission_media WHERE submission_id = ANY($1::uuid[])", [subs.map((s) => s.id)])).rows)
    media.push({ submission: m.submission_id, id: m.id, name: m.filename, mime: m.mime_type, content: Buffer.from(m.content) });
  const dictionary = [...cols.values()].map((c) => ({ code: c.code, libelle: c.label, type: c.q.type, groupe: c.group, repetable: c.repeat ? "oui" : "non",
    choix: c.q.choices?.map((x) => `${x.value}=${x.label}`).join(" ; ") ?? null }));
  return { title, columns, rows, points, repeats, media, dictionary };
}

const cleanTitle = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "export";
export const fileBase = (d: Dataset) => `${cleanTitle(d.title)}_${new Date().toISOString().slice(0, 10)}`;

const csvCell = (v: Cell) => { if (v == null) return ""; const s = String(v); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCsv(cols: { key: string; label: string }[], rows: Row[]) {
  return "﻿" + [cols.map((c) => csvCell(c.label)).join(";"), ...rows.map((r) => cols.map((c) => csvCell(r[c.key] ?? null)).join(";"))].join("\r\n");
}
export function toXlsx(d: Dataset): Buffer {
  const wb = XLSX.utils.book_new();
  const sheet = (cols: { key: string; label: string }[], rows: Row[]) => XLSX.utils.json_to_sheet(rows.map((r) => Object.fromEntries(cols.map((c) => [c.label, r[c.key] ?? null]))), { header: cols.map((c) => c.label) });
  const ws = sheet(d.columns, d.rows);
  ws["!cols"] = d.columns.map((c) => ({ wch: Math.min(40, Math.max(10, c.label.length + 2)) }));
  XLSX.utils.book_append_sheet(wb, ws, "Soumissions");
  for (const r of d.repeats) XLSX.utils.book_append_sheet(wb, sheet(r.columns, r.rows), r.name.replace("groupe_", "Répétition ").slice(0, 31));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(d.dictionary), "Dictionnaire");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
/** GeoJSON : la vraie géométrie relevée (point, ligne, polygone) quand elle existe, sinon la position de l'enquête. */
export function toGeoJson(d: Dataset) {
  return JSON.stringify({ type: "FeatureCollection", name: cleanTitle(d.title), crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } },
    features: d.points.map((p) => ({ type: "Feature", geometry: p.geometry ?? { type: "Point", coordinates: [p.lng, p.lat] },
      properties: Object.fromEntries(d.columns.filter((c) => !["latitude", "longitude"].includes(c.key)).map((c) => [c.key, p.row[c.key] ?? null])) })) });
}

/** Noms de champs courts (10 caractères, limite du Shapefile), uniques. */
export function shortNames(keys: string[], max = 10) {
  const used = new Set<string>(), out: Record<string, string> = {};
  for (const k of keys) {
    const base = k.replace(/[^A-Za-z0-9_]/g, "_").slice(0, max) || "champ";
    let n = base, i = 1;
    while (used.has(n.toLowerCase())) { const suf = String(i++); n = base.slice(0, max - suf.length) + suf; }
    used.add(n.toLowerCase()); out[k] = n;
  }
  return out;
}

export type LayerKind = "point" | "line" | "polygon";
export const LAYER_SUFFIX: Record<LayerKind, string> = { point: "", line: "_lignes", polygon: "_polygones" };
type Shape = { row: Row; parts: number[][][] }; // parts : [lng, lat][] ; un point = une partie à un sommet

/** Entités d'une couche : points (position simple ou géométrie « point »), lignes, polygones (anneaux extérieurs et trous). */
export function layerShapes(d: Dataset, kind: LayerKind): Shape[] {
  const out: Shape[] = [];
  for (const p of d.points) {
    const g = p.geometry;
    if (kind === "point" && (!g || g.type === "Point")) out.push({ row: p.row, parts: [[g?.coordinates ?? [p.lng, p.lat]]] });
    if (kind === "line" && g?.type === "LineString") out.push({ row: p.row, parts: [g.coordinates] });
    if (kind === "polygon" && g?.type === "Polygon") out.push({ row: p.row, parts: g.coordinates });
  }
  return out;
}
/** Couches présentes : les points toujours (comme avant), lignes et polygones seulement s'il y en a. */
export const layersOf = (d: Dataset): LayerKind[] => (["point", "line", "polygon"] as LayerKind[]).filter((k) => k === "point" || layerShapes(d, k).length > 0);

const ring = (pts: number[][], clockwise: boolean) => {
  // aire signée : > 0 = sens antihoraire (x = lng, y = lat)
  let a = 0; for (let i = 0; i < pts.length - 1; i++) a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
  return (a < 0) === clockwise ? pts : [...pts].reverse();
};

export function toShapefile(d: Dataset, kind: LayerKind = "point"): { shp: Buffer; shx: Buffer; dbf: Buffer; prj: string; cpg: string; names: Record<string, string> } {
  const cols = d.columns.filter((c) => !["latitude", "longitude"].includes(c.key));
  const names = shortNames(cols.map((c) => c.key));
  const shapes = layerShapes(d, kind);
  const n = shapes.length, type = kind === "point" ? 1 : kind === "line" ? 3 : 5;
  // contenu de chaque enregistrement
  const bodies = shapes.map((s) => {
    if (kind === "point") { const b = Buffer.alloc(20); b.writeInt32LE(1, 0); b.writeDoubleLE(s.parts[0][0][0], 4); b.writeDoubleLE(s.parts[0][0][1], 12); return b; }
    // polygone : 1er anneau extérieur horaire, trous antihoraires (convention Shapefile)
    const parts = kind === "polygon" ? s.parts.map((r, i) => ring(r, i === 0)) : s.parts;
    const pts = parts.flat();
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const b = Buffer.alloc(44 + 4 * parts.length + 16 * pts.length);
    b.writeInt32LE(type, 0);
    [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].forEach((v, i) => b.writeDoubleLE(v, 4 + i * 8));
    b.writeInt32LE(parts.length, 36); b.writeInt32LE(pts.length, 40);
    let at = 0; parts.forEach((r, i) => { b.writeInt32LE(at, 44 + i * 4); at += r.length; });
    pts.forEach((p, i) => { const o = 44 + 4 * parts.length + i * 16; b.writeDoubleLE(p[0], o); b.writeDoubleLE(p[1], o + 8); });
    return b;
  });
  const shpLen = 100 + bodies.reduce((a, b) => a + 8 + b.length, 0);
  const shp = Buffer.alloc(shpLen), shx = Buffer.alloc(100 + n * 8);
  const all = shapes.flatMap((s) => s.parts.flat());
  const bb = all.length ? [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))] : [0, 0, 0, 0];
  for (const [b, len] of [[shp, shp.length], [shx, shx.length]] as const) {
    b.writeInt32BE(9994, 0); b.writeInt32BE(len / 2, 24); b.writeInt32LE(1000, 28); b.writeInt32LE(type, 32);
    bb.forEach((v, i) => b.writeDoubleLE(v, 36 + i * 8));
  }
  let off = 100;
  bodies.forEach((body, i) => {
    shp.writeInt32BE(i + 1, off); shp.writeInt32BE(body.length / 2, off + 4); body.copy(shp, off + 8);
    shx.writeInt32BE(off / 2, 100 + i * 8); shx.writeInt32BE(body.length / 2, 104 + i * 8);
    off += 8 + body.length;
  });
  // DBF : tous les champs en texte (254 max) ; les nombres restent lisibles
  const width = 254, header = 32 + cols.length * 32 + 1, rec = 1 + cols.length * width;
  const dbf = Buffer.alloc(header + n * rec + 1, 0x20);
  dbf[0] = 3; const now = new Date(); dbf[1] = now.getFullYear() - 1900; dbf[2] = now.getMonth() + 1; dbf[3] = now.getDate();
  dbf.writeUInt32LE(n, 4); dbf.writeUInt16LE(header, 8); dbf.writeUInt16LE(rec, 10);
  dbf.fill(0, 12, 32);
  cols.forEach((c, i) => { const o = 32 + i * 32; dbf.fill(0, o, o + 32); dbf.write(names[c.key], o, "ascii"); dbf[o + 11] = 0x43; dbf[o + 16] = width; });
  dbf[32 + cols.length * 32] = 0x0d;
  shapes.forEach((p, r) => {
    const o = header + r * rec; dbf[o] = 0x20;
    cols.forEach((c, i) => {
      const v = p.row[c.key]; let b = Buffer.from(v == null ? "" : String(v), "utf8");
      if (b.length > width) { let s = String(v).slice(0, width); while (Buffer.byteLength(s) > width) s = s.slice(0, -1); b = Buffer.from(s, "utf8"); }
      b.copy(dbf, o + 1 + i * width);
    });
  });
  dbf[dbf.length - 1] = 0x1a;
  const prj = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';
  return { shp, shx, dbf, prj, cpg: "UTF-8", names };
}

/** Tous les fichiers Shapefile : soumissions.* (points), soumissions_lignes.*, soumissions_polygones.* selon ce qui a été relevé. */
export function shapefileFiles(d: Dataset): { name: string; data: Buffer | string }[] {
  const files: { name: string; data: Buffer | string }[] = [];
  for (const kind of layersOf(d)) {
    const s = toShapefile(d, kind), base = `soumissions${LAYER_SUFFIX[kind]}`;
    for (const [ext, data] of [["shp", s.shp], ["shx", s.shx], ["dbf", s.dbf], ["prj", s.prj], ["cpg", s.cpg]] as const) files.push({ name: `${base}.${ext}`, data });
  }
  return files;
}

/** WKB (little endian) d'une entité. */
function wkb(kind: LayerKind, parts: number[][][]): Buffer {
  const pt = (p: number[]) => { const b = Buffer.alloc(16); b.writeDoubleLE(p[0], 0); b.writeDoubleLE(p[1], 8); return b; };
  const head = (t: number) => { const b = Buffer.alloc(5); b[0] = 1; b.writeUInt32LE(t, 1); return b; };
  const cnt = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n, 0); return b; };
  if (kind === "point") return Buffer.concat([head(1), pt(parts[0][0])]);
  if (kind === "line") return Buffer.concat([head(2), cnt(parts[0].length), ...parts[0].map(pt)]);
  return Buffer.concat([head(3), cnt(parts.length), ...parts.map((r) => Buffer.concat([cnt(r.length), ...ring(r, false).map(pt)]))]);
}

export async function toGeoPackage(d: Dataset): Promise<Buffer> {
  const init = (await import("sql.js")).default;
  const SQL = await init();
  const db = new SQL.Database();
  const cols = d.columns.filter((c) => !["latitude", "longitude"].includes(c.key));
  const names = shortNames(cols.map((c) => c.key), 60);
  db.run("PRAGMA application_id = 1196444487; PRAGMA user_version = 10300;");
  db.run(`CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT NOT NULL, srs_id INTEGER PRIMARY KEY, organization TEXT NOT NULL, organization_coordsys_id INTEGER NOT NULL, definition TEXT NOT NULL, description TEXT);
    CREATE TABLE gpkg_contents (table_name TEXT PRIMARY KEY, data_type TEXT NOT NULL, identifier TEXT UNIQUE, description TEXT DEFAULT '', last_change DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE, srs_id INTEGER);
    CREATE TABLE gpkg_geometry_columns (table_name TEXT NOT NULL, column_name TEXT NOT NULL, geometry_type_name TEXT NOT NULL, srs_id INTEGER NOT NULL, z TINYINT NOT NULL, m TINYINT NOT NULL, PRIMARY KEY (table_name, column_name));`);
  const wkt = 'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]';
  db.run("INSERT INTO gpkg_spatial_ref_sys VALUES ('WGS 84',4326,'EPSG',4326,?, 'WGS 84')", [wkt]);
  db.run("INSERT INTO gpkg_spatial_ref_sys VALUES ('Undefined cartesian SRS',-1,'NONE',-1,'undefined','')");
  db.run("INSERT INTO gpkg_spatial_ref_sys VALUES ('Undefined geographic SRS',0,'NONE',0,'undefined','')");
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const GT: Record<LayerKind, string> = { point: "POINT", line: "LINESTRING", polygon: "POLYGON" };
  for (const kind of layersOf(d)) {
    const table = `soumissions${LAYER_SUFFIX[kind]}`, shapes = layerShapes(d, kind);
    db.run(`CREATE TABLE ${table} (fid INTEGER PRIMARY KEY AUTOINCREMENT, geom BLOB, ${cols.map((c) => `${q(names[c.key])} ${["precision_m", "version"].includes(c.key) || d.rows.some((r) => typeof r[c.key] === "number") && d.rows.every((r) => r[c.key] == null || typeof r[c.key] === "number") ? "REAL" : "TEXT"}`).join(", ")})`);
    const all = shapes.flatMap((s) => s.parts.flat()), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    db.run("INSERT INTO gpkg_contents (table_name, data_type, identifier, min_x, min_y, max_x, max_y, srs_id) VALUES (?, 'features', ?, ?, ?, ?, ?, 4326)",
      [table, table, xs.length ? Math.min(...xs) : null, ys.length ? Math.min(...ys) : null, xs.length ? Math.max(...xs) : null, ys.length ? Math.max(...ys) : null]);
    db.run("INSERT INTO gpkg_geometry_columns VALUES (?, 'geom', ?, 4326, 0, 0)", [table, GT[kind]]);
    const stmt = db.prepare(`INSERT INTO ${table} (geom, ${cols.map((c) => q(names[c.key])).join(", ")}) VALUES (?, ${cols.map(() => "?").join(", ")})`);
    for (const s of shapes) {
      const head = Buffer.alloc(8);
      head[0] = 0x47; head[1] = 0x50; head[2] = 0; head[3] = 1; head.writeInt32LE(4326, 4); // en-tête GPKG, flags : sans enveloppe, little endian
      stmt.run([new Uint8Array(Buffer.concat([head, wkb(kind, s.parts)])), ...cols.map((c) => s.row[c.key] ?? null)]);
    }
    stmt.free();
  }
  const out = db.export(); db.close();
  return Buffer.from(out);
}

export async function toZip(d: Dataset, withMedia: boolean): Promise<Buffer> {
  const zip = new JSZip(), base = fileBase(d), shp = toShapefile(d);
  zip.file(`${base}.xlsx`, toXlsx(d));
  zip.file(`${base}.csv`, toCsv(d.columns, d.rows));
  for (const r of d.repeats) zip.file(`${base}_${r.name}.csv`, toCsv(r.columns, r.rows));
  zip.file(`${base}.geojson`, toGeoJson(d));
  zip.file(`${base}.gpkg`, await toGeoPackage(d));
  const dir = zip.folder("shapefile")!;
  for (const f of shapefileFiles(d)) dir.file(f.name, f.data);
  dir.file("correspondance_champs.csv", toCsv([{ key: "court", label: "Nom court" }, { key: "libelle", label: "Libellé" }], d.columns.filter((c) => shp.names[c.key]).map((c) => ({ court: shp.names[c.key], libelle: c.label }))));
  if (withMedia) for (const m of d.media) zip.file(`medias/${m.submission.slice(0, 8)}/${m.id.slice(0, 6)}_${m.name.replace(/[\\/:*?"<>|]/g, "_")}`, m.content);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
export const GEO_OR_MEDIA = [...GEO_TYPES, ...MEDIA_TYPES];
