import area from "@turf/area";
import bbox from "@turf/bbox";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { point } from "@turf/helpers";

export type Geometry = { type: "Polygon" | "MultiPolygon"; coordinates: any };
export type ZoneShape = { id: string; name: string; kind: "zone" | "commune"; color: string; geometry: Geometry; agentIds?: string[] };

const COLORS = ["#16a870", "#1d6fd0", "#e6a017", "#c2410c", "#7c3aed", "#0891b2", "#be185d", "#4d7c0f"];
export const zoneColor = (i: number) => COLORS[i % COLORS.length];

/** Première zone d'intervention qui contient le point (la limite de commune n'est pas une zone). */
export function zoneAt(lat: number, lng: number, zones: ZoneShape[]): ZoneShape | undefined {
  const p = point([lng, lat]);
  return zones.find((z) => z.kind === "zone" && inside(p, z.geometry));
}
export const insideAny = (lat: number, lng: number, zones: ZoneShape[]) => {
  const p = point([lng, lat]);
  return zones.some((z) => inside(p, z.geometry));
};
function inside(p: ReturnType<typeof point>, g: Geometry) {
  try { return booleanPointInPolygon(p, { type: "Feature", properties: {}, geometry: g as any }); } catch { return false; }
}
export const areaKm2 = (g: Geometry) => area({ type: "Feature", properties: {}, geometry: g as any }) / 1e6;
export const boundsOf = (g: Geometry) => bbox({ type: "Feature", properties: {}, geometry: g as any }) as [number, number, number, number];

/** Valide un GeoJSON, ferme les anneaux, arrondit à 6 décimales. Retourne une erreur lisible sinon. */
export function cleanGeometry(input: any): { ok: true; geometry: Geometry } | { ok: false; error: string } {
  if (!input || (input.type !== "Polygon" && input.type !== "MultiPolygon") || !Array.isArray(input.coordinates))
    return { ok: false, error: "La limite doit être un polygone." };
  const polygons: any[] = input.type === "Polygon" ? [input.coordinates] : input.coordinates;
  let count = 0;
  const out: number[][][][] = [];
  for (const poly of polygons) {
    if (!Array.isArray(poly) || !poly.length) return { ok: false, error: "Polygone vide." };
    const rings: number[][][] = [];
    for (const ring of poly) {
      if (!Array.isArray(ring) || ring.length < 3) return { ok: false, error: "Un contour doit avoir au moins 3 points." };
      const pts: number[][] = [];
      for (const c of ring) {
        const [x, y] = Array.isArray(c) ? c : [];
        if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, error: "Coordonnées invalides." };
        if (Math.abs(x) > 180 || Math.abs(y) > 90)
          return { ok: false, error: "Les coordonnées ne sont pas en latitude/longitude. Enregistrez la couche en EPSG:4326 (WGS 84) depuis QGIS avant l'import." };
        pts.push([Math.round(x * 1e6) / 1e6, Math.round(y * 1e6) / 1e6]);
      }
      const [a, b] = [pts[0], pts[pts.length - 1]];
      if (a[0] !== b[0] || a[1] !== b[1]) pts.push([...a]);
      if (pts.length < 4) return { ok: false, error: "Un contour doit avoir au moins 3 points." };
      count += pts.length;
      rings.push(pts);
    }
    out.push(rings);
  }
  if (count > 150_000) return { ok: false, error: "Limite trop détaillée (plus de 150 000 points) : simplifiez-la dans QGIS." };
  return { ok: true, geometry: input.type === "Polygon" ? { type: "Polygon", coordinates: out[0] } : { type: "MultiPolygon", coordinates: out } };
}

/** Extrait les polygones d'un GeoJSON (Feature, FeatureCollection ou géométrie), avec un nom si disponible. */
export function polygonsFrom(json: any): { name: string; geometry: any }[] {
  const feats: any[] = json?.type === "FeatureCollection" ? json.features : json?.type === "Feature" ? [json] : json?.type ? [{ type: "Feature", properties: {}, geometry: json }] : [];
  const out: { name: string; geometry: any }[] = [];
  feats.forEach((f, i) => {
    const g = f?.geometry;
    if (!g) return;
    const p = f.properties ?? {};
    const name = String(p.name ?? p.nom ?? p.NOM ?? p.NAME ?? p.zone ?? p.Zone ?? p.quartier ?? p.QUARTIER ?? p.libelle ?? `Zone ${i + 1}`).trim();
    if (g.type === "Polygon" || g.type === "MultiPolygon") out.push({ name, geometry: g });
    else if (g.type === "GeometryCollection") for (const h of g.geometries ?? []) if (h.type === "Polygon" || h.type === "MultiPolygon") out.push({ name, geometry: h });
  });
  return out;
}

/** Limites d'intervention d'un enquêteur : ses zones ; à défaut, la limite de la commune ; sinon aucune restriction. */
export function limitsOf(zones: ZoneShape[]): ZoneShape[] {
  const own = zones.filter((z) => z.kind === "zone");
  return own.length ? own : zones.filter((z) => z.kind === "commune");
}
/** Position par rapport aux limites. Au-delà de 100 m d'imprécision, le relevé est jugé trop flou pour conclure. */
export function checkPosition(zones: ZoneShape[], lat: number, lng: number, accuracy?: number | null): "free" | "inside" | "outside" | "unsure" {
  const limits = limitsOf(zones);
  if (!limits.length) return "free";
  if (insideAny(lat, lng, limits)) return "inside";
  return accuracy != null && accuracy > 100 ? "unsure" : "outside";
}
