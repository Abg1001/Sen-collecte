/** Géométrie d'étude : un point, une ligne ou un polygone relevé sur le terrain (côté téléphone et côté serveur). */
import area from "@turf/area";

export type GeometryKind = "point" | "line" | "polygon";
export const KIND_LABEL: Record<GeometryKind, string> = { point: "Point (centroïde)", line: "Ligne (tracé)", polygon: "Polygone (bâti, parcelle, bornes)" };
export const KIND_UNIT: Record<GeometryKind, string> = { point: "un point", line: "une ligne (au moins 2 points)", polygon: "un polygone (au moins 3 bornes)" };
export type GeometrySetting = { kind: GeometryKind; required: boolean; maxAccuracy?: number };
export type Vertex = { lat: number; lng: number; accuracy?: number | null; method: "gps" | "manual" | "averaged"; at?: string };
export type Captured = { kind: GeometryKind; vertices: Vertex[] };

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
export function distance(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
const path = (v: Vertex[], closed: boolean) => v.reduce((n, p, i) => n + (i ? distance(v[i - 1], p) : 0), 0) + (closed && v.length > 2 ? distance(v[v.length - 1], v[0]) : 0);

function cross(o: Vertex, a: Vertex, b: Vertex) { return (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng); }
function segmentsCross(a: Vertex, b: Vertex, c: Vertex, d: Vertex) {
  const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}
/** Vrai si deux côtés non voisins du polygone se croisent (« nœud papillon »). */
export function selfIntersects(v: Vertex[]) {
  const n = v.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || (i === 0 && j === n - 1)) continue;
    if (segmentsCross(v[i], v[(i + 1) % n], v[j], v[(j + 1) % n])) return true;
  }
  return false;
}

export const geojson = (g: Captured) => {
  const c = g.vertices.map((p) => [round(p.lng), round(p.lat)]);
  if (g.kind === "point") return { type: "Point" as const, coordinates: c[0] };
  if (g.kind === "line") return { type: "LineString" as const, coordinates: c };
  return { type: "Polygon" as const, coordinates: [[...c, c[0]]] };
};
const round = (n: number) => Math.round(n * 1e8) / 1e8;

export function measure(g: Captured) {
  const acc = g.vertices.map((v) => v.accuracy).filter((a): a is number => typeof a === "number");
  const out = { areaM2: null as number | null, perimeterM: null as number | null, lengthM: null as number | null,
    accuracyMean: acc.length ? Math.round((acc.reduce((a, b) => a + b, 0) / acc.length) * 10) / 10 : null, accuracyMax: acc.length ? Math.round(Math.max(...acc) * 10) / 10 : null };
  if (g.kind === "polygon" && g.vertices.length >= 3) {
    out.areaM2 = Math.round(area({ type: "Feature", properties: {}, geometry: geojson(g) as any }) * 100) / 100;
    out.perimeterM = Math.round(path(g.vertices, true) * 100) / 100;
  }
  if (g.kind === "line" && g.vertices.length >= 2) out.lengthM = Math.round(path(g.vertices, false) * 100) / 100;
  return out;
}

/** Contrôle une géométrie ; retourne un message lisible ou null. */
export function check(g: Captured, setting?: Pick<GeometrySetting, "maxAccuracy">): string | null {
  const min = g.kind === "point" ? 1 : g.kind === "line" ? 2 : 3;
  if (g.vertices.length < min) return `Il faut ${KIND_UNIT[g.kind]}.`;
  if (g.kind === "point" && g.vertices.length > 1) return "Un seul point est attendu.";
  for (const v of g.vertices) if (!(Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180)) return "Coordonnées invalides.";
  if (g.kind === "polygon") {
    if (selfIntersects(g.vertices)) return "Le contour se croise : déplacez ou supprimez la borne fautive.";
    const m = measure(g);
    if (!m.areaM2 || m.areaM2 < 0.01) return "Le polygone n'a pas de surface : vérifiez les bornes.";
  }
  if (setting?.maxAccuracy) {
    const bad = g.vertices.filter((v) => v.method === "gps" && typeof v.accuracy === "number" && v.accuracy > setting.maxAccuracy!).length;
    if (bad) return `${bad} point(s) dépassent la précision exigée de ${setting.maxAccuracy} m : reprenez-les ou placez-les à la main sur l'image satellite.`;
  }
  return null;
}

/** Moyenne de plusieurs relevés GPS : réduit le bruit d'un point fixe (borne). */
export function average(samples: { lat: number; lng: number; accuracy: number }[]): Vertex {
  const w = samples.map((s) => 1 / Math.max(0.5, s.accuracy) ** 2), sum = w.reduce((a, b) => a + b, 0);
  const lat = samples.reduce((n, s, i) => n + s.lat * w[i], 0) / sum, lng = samples.reduce((n, s, i) => n + s.lng * w[i], 0) / sum;
  const accuracy = Math.max(0.3, Math.round(Math.sqrt(1 / sum) * 10) / 10);
  return { lat: round(lat), lng: round(lng), accuracy, method: "averaged", at: new Date().toISOString() };
}
export const centroid = (v: Vertex[]) => ({ lat: v.reduce((n, p) => n + p.lat, 0) / v.length, lng: v.reduce((n, p) => n + p.lng, 0) / v.length });
export const fmtArea = (m2: number) => m2 >= 10000 ? `${(m2 / 10000).toFixed(2)} ha` : `${m2.toFixed(1)} m²`;
export const fmtLen = (m: number) => m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m.toFixed(1)} m`;
