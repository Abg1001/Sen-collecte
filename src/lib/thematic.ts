import { zoneAt, type ZoneShape } from "./geo";
import { PALETTE } from "@/components/chart";

export type Pt = { lat: number; lng: number; category: string; value?: number | null; id?: string };
/** Grille de densité : chaque case reçoit le nombre de points qu'elle contient. */
export function densityGrid(pts: Pt[], cells = 28) {
  if (!pts.length) return [];
  const s = Math.min(...pts.map((p) => p.lat)), n = Math.max(...pts.map((p) => p.lat)), w = Math.min(...pts.map((p) => p.lng)), e = Math.max(...pts.map((p) => p.lng));
  const size = Math.max(n - s, e - w, 0.002) / cells, m = new Map<string, { i: number; j: number; k: number }>();
  for (const p of pts) { const i = Math.floor((p.lat - s) / size), j = Math.floor((p.lng - w) / size), key = `${i}|${j}`; const c = m.get(key) ?? { i, j, k: 0 }; c.k++; m.set(key, c); }
  const max = Math.max(...[...m.values()].map((c) => c.k));
  return [...m.values()].map((c) => ({ s: s + c.i * size, n: s + (c.i + 1) * size, w: w + c.j * size, e: w + (c.j + 1) * size, n_: c.k, color: "#c2410c", opacity: 0.2 + 0.6 * (c.k / max), label: `${c.k} point(s)` }))
    .map(({ n_, ...r }) => ({ ...r, label: `${n_} point(s)` }));
}
const RAMP = ["#e8f5ee", "#b7e0c9", "#74c69d", "#2f9e6b", "#0c7a52", "#064e35"];
export const rampColor = (t: number) => RAMP[Math.min(RAMP.length - 1, Math.max(0, Math.floor(t * RAMP.length)))];
/** Coloration des zones selon le nombre de points ou la moyenne/somme d'une valeur. */
export function choropleth(pts: Pt[], zones: ZoneShape[], mode: "count" | "mean" | "sum") {
  const stat = new Map<string, { n: number; sum: number; k: number }>();
  for (const p of pts) { const z = zoneAt(p.lat, p.lng, zones); if (!z) continue; const c = stat.get(z.id) ?? { n: 0, sum: 0, k: 0 }; c.n++; if (p.value != null) { c.sum += p.value; c.k++; } stat.set(z.id, c); }
  const val = (id: string) => { const c = stat.get(id); return !c ? 0 : mode === "count" ? c.n : mode === "sum" ? c.sum : c.k ? c.sum / c.k : 0; };
  const ids = zones.filter((z) => z.kind === "zone").map((z) => z.id), max = Math.max(1e-9, ...ids.map(val));
  const fills: Record<string, { color: string; label: string }> = {};
  for (const id of ids) fills[id] = { color: stat.has(id) ? rampColor(val(id) / max) : "#f3f4f6", label: `${Math.round(val(id) * 10) / 10}${mode === "count" ? " soumission(s)" : ""}` };
  return { fills, max, values: ids.map((id) => ({ id, v: val(id), n: stat.get(id)?.n ?? 0 })) };
}
export const categoryColors = (cats: string[]) => Object.fromEntries(cats.map((c, i) => [c, i < PALETTE.length - 1 ? PALETTE[i] : "#9ca3af"]));

/** Carte statique (sans fond) exportable en SVG/PNG : zones, points et légende. */
export function mapSvg(o: { title: string; zones: ZoneShape[]; pins: { lat: number; lng: number; color: string; r?: number }[]; legend: { color: string; label: string }[]; fills?: Record<string, { color: string }> }) {
  const lon: number[] = [], lat: number[] = [];
  const eachCoord = (c: any) => { if (typeof c[0] === "number") { lon.push(c[0]); lat.push(c[1]); } else c.forEach(eachCoord); };
  o.zones.forEach((z) => eachCoord(z.geometry.coordinates)); o.pins.forEach((p) => { lon.push(p.lng); lat.push(p.lat); });
  if (!lon.length) return "";
  const W = 800, H = 560, mx = (l: number) => (l * Math.PI) / 180, merc = (la: number) => Math.log(Math.tan(Math.PI / 4 + mx(la) / 2));
  const x0 = Math.min(...lon), x1 = Math.max(...lon), y0 = merc(Math.min(...lat)), y1 = merc(Math.max(...lat));
  const sc = Math.min((W - 60) / Math.max(mx(x1 - x0), 1e-6), (H - 140) / Math.max(y1 - y0, 1e-6));
  const px = (l: number) => 30 + mx(l - x0) * sc, py = (la: number) => 80 + (y1 - merc(la)) * sc;
  const ring = (r: number[][]) => "M" + r.map((c) => `${px(c[0]).toFixed(1)},${py(c[1]).toFixed(1)}`).join("L") + "Z";
  const path = (z: ZoneShape) => (z.geometry.type === "Polygon" ? [z.geometry.coordinates] : z.geometry.coordinates).map((poly: number[][][]) => poly.map(ring).join("")).join("");
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="Arial, sans-serif"><rect width="${W}" height="${H}" fill="#fff"/><text x="30" y="40" font-size="22" font-weight="700" fill="#1f2937">${esc(o.title)}</text>
${o.zones.map((z) => `<path d="${path(z)}" fill="${o.fills?.[z.id]?.color ?? z.color}" fill-opacity="${z.kind === "commune" ? 0 : o.fills?.[z.id] ? 0.8 : 0.18}" stroke="${z.color}" stroke-width="2" ${z.kind === "commune" ? 'stroke-dasharray="8 5"' : ""} fill-rule="evenodd"/>`).join("")}
${o.pins.map((p) => `<circle cx="${px(p.lng).toFixed(1)}" cy="${py(p.lat).toFixed(1)}" r="${p.r ?? 5}" fill="${p.color}" stroke="#fff" stroke-width="1.5"/>`).join("")}
${o.legend.slice(0, 12).map((l, i) => `<g transform="translate(${W - 230},${70 + i * 22})"><rect width="14" height="14" rx="3" fill="${l.color}"/><text x="22" y="12" font-size="13" fill="#1f2937">${esc(l.label.slice(0, 30))}</text></g>`).join("")}
<text x="30" y="${H - 12}" font-size="11" fill="#6b7280">Projection Web Mercator · SEN Collecte · sans fond de carte</text></svg>`;
}
