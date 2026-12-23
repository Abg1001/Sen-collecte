/** Cartographie thématique : construction des couches (selon le type de carte) puis mise en page d'une carte complète en SVG
 *  (titre, cadre, graticule, flèche du nord, barre d'échelle, légende, source). Aucune dépendance : fonctionne dans le navigateur et en test. */
import { countBy, fmt, numbers, numStats, pct, type Col, type Row } from "./analyse";
import { nearestNeighbour, pText } from "./stats";
import { PALETTE } from "@/components/chart";
import type { ZoneShape } from "./geo";
import { zoneAt } from "./geo";

export type MapKind = "situation" | "results" | "proportional" | "density" | "choropleth" | "classes";
export const MAP_KINDS: { id: MapKind; label: string; help: string }[] = [
  { id: "situation", label: "Situation géographique", help: "Où se trouve l'étude : limites, zones d'intervention et toutes les enquêtes." },
  { id: "results", label: "Localisation des résultats", help: "Chaque enquête colorée selon la réponse à une question." },
  { id: "proportional", label: "Symboles proportionnels", help: "Cercles dont la taille dépend d'une valeur numérique." },
  { id: "classes", label: "Classes d'une valeur (surface, montant…)", help: "Points, lignes et polygones colorés par classes d'une valeur numérique." },
  { id: "density", label: "Densité", help: "Concentration des enquêtes (carte de chaleur par carreaux)." },
  { id: "choropleth", label: "Zones colorées (choroplèthe)", help: "Chaque zone colorée selon un nombre, une moyenne ou une somme." },
];

export type Geo = { id: string; kind: "point" | "line" | "polygon"; geometry: any };
export type Feat = { id: string; kind: "point" | "line" | "polygon"; coords: any; lat: number; lng: number; category: string; value: number | null };
export type Draw = {
  zones: { geometry: any; fill: string; fillOpacity: number; stroke: string; dash?: boolean; label?: string }[];
  shapes: { kind: "line" | "polygon"; coords: any; color: string; fillOpacity: number; weight: number }[];
  points: { lng: number; lat: number; color: string; r: number }[];
  cells: { s: number; w: number; n: number; e: number; color: string; opacity: number }[];
};
export type LegendItem = { color: string; label: string; shape?: "circle" | "square" | "line" | "dash"; r?: number };
export type Legend = { title: string; items: LegendItem[]; gradient?: { colors: string[]; min: string; max: string } };
export type Params = { kind: MapKind; by: string; num: string; agg: "count" | "mean" | "sum"; classes: number; method: "quantile" | "equal"; showZones: boolean };

const SEQ = ["#e8f5ee", "#b7e0c9", "#74c69d", "#2f9e6b", "#0c7a52", "#064e35"];
const CLASS_RAMP: Record<number, string[]> = { 3: ["#fde68a", "#f59e0b", "#b45309"], 4: ["#fef3c7", "#fbbf24", "#d97706", "#92400e"], 5: ["#fef3c7", "#fcd34d", "#f59e0b", "#c2410c", "#7c2d12"], 6: ["#fef3c7", "#fde68a", "#fbbf24", "#f59e0b", "#c2410c", "#7c2d12"], 7: ["#fffbeb", "#fef3c7", "#fcd34d", "#fbbf24", "#f59e0b", "#c2410c", "#7c2d12"] };
const BRAND = "#0c7a52";
export const catColors = (cats: string[]) => Object.fromEntries(cats.map((c, i) => [c, c === "Sans réponse" ? "#9ca3af" : i < PALETTE.length - 1 ? PALETTE[i] : "#9ca3af"]));

const ring0 = (f: Feat) => (f.kind === "polygon" ? f.coords[0] : f.kind === "line" ? f.coords : [[f.lng, f.lat]]) as number[][];
/** Entités cartographiques : la vraie géométrie relevée quand elle existe, sinon la position de l'enquête. */
export function features(rows: Row[], geoms: Geo[], by: string, num: string): Feat[] {
  const g = new Map(geoms.map((x) => [x.id, x]));
  const out: Feat[] = [];
  for (const r of rows) {
    const id = String(r.id), geo = g.get(id);
    const category = by && r[by] != null && r[by] !== "" ? String(r[by]) : "Sans réponse";
    const value = num && r[num] != null && r[num] !== "" && !isNaN(Number(r[num])) ? Number(r[num]) : null;
    if (geo?.geometry?.coordinates) {
      const c = geo.geometry.coordinates, pts: number[][] = geo.kind === "polygon" ? c[0] : geo.kind === "line" ? c : [c];
      const lat = pts.reduce((a, p) => a + p[1], 0) / pts.length, lng = pts.reduce((a, p) => a + p[0], 0) / pts.length;
      out.push({ id, kind: geo.kind, coords: c, lat, lng, category, value });
    } else if (r.latitude != null && r.longitude != null) out.push({ id, kind: "point", coords: [Number(r.longitude), Number(r.latitude)], lat: Number(r.latitude), lng: Number(r.longitude), category, value });
  }
  return out;
}

/** Bornes de classes (quantiles ou intervalles égaux) ; au plus `k` classes distinctes. */
export function breaks(v: number[], k: number, method: "quantile" | "equal"): number[] {
  if (!v.length) return [];
  const s = [...v].sort((a, b) => a - b), min = s[0], max = s[s.length - 1];
  if (min === max) return [min, max];
  const b = [min];
  for (let i = 1; i < k; i++) b.push(method === "equal" ? min + ((max - min) * i) / k : s[Math.min(s.length - 1, Math.floor((s.length * i) / k))]);
  b.push(max);
  return b.filter((x, i) => i === 0 || x > b[i - 1]);
}
const classOf = (x: number, b: number[]) => { for (let i = 1; i < b.length; i++) if (x <= b[i]) return i - 1; return b.length - 2; };
const range = (a: number, b: number, u = "") => `${fmt(Math.round(a * 100) / 100)} – ${fmt(Math.round(b * 100) / 100)}${u}`;

const empty = (): Draw => ({ zones: [], shapes: [], points: [], cells: [] });
const drawFeat = (d: Draw, f: Feat, color: string, o: { r?: number; fill?: number; weight?: number } = {}) => {
  if (f.kind === "point") d.points.push({ lng: f.lng, lat: f.lat, color, r: o.r ?? 5 });
  else d.shapes.push({ kind: f.kind, coords: f.coords, color, fillOpacity: f.kind === "polygon" ? o.fill ?? 0.55 : 0, weight: o.weight ?? (f.kind === "line" ? 3 : 1.5) });
};
function zoneLayer(zones: ZoneShape[], show: boolean, fills?: Record<string, { color: string }>, labels = true): Draw["zones"] {
  if (!show) return [];
  return zones.map((z) => ({ geometry: z.geometry, stroke: z.color, dash: z.kind === "commune", fill: fills?.[z.id]?.color ?? z.color, fillOpacity: z.kind === "commune" ? 0 : fills?.[z.id] ? 0.85 : 0.1, label: labels && z.kind === "zone" ? z.name : undefined }));
}
export const colLabel = (cols: Col[], key: string) => cols.find((c) => c.key === key)?.label ?? key;

/** Construit les couches, la légende et les commentaires d'un type de carte. */
export function buildMap(o: { title: string; columns: Col[]; rows: Row[]; zones: ZoneShape[]; geoms: Geo[] }, p: Params) {
  const f = features(o.rows, o.geoms, p.by, p.num), d = empty(), legends: Legend[] = [], notes: string[] = [];
  const zonesOnly = o.zones.filter((z) => z.kind === "zone");
  let title = o.title, warn = "";
  const kinds = { point: f.filter((x) => x.kind === "point").length, line: f.filter((x) => x.kind === "line").length, polygon: f.filter((x) => x.kind === "polygon").length };
  const mix = [kinds.point && `${kinds.point} point(s)`, kinds.line && `${kinds.line} ligne(s)`, kinds.polygon && `${kinds.polygon} polygone(s)`].filter(Boolean).join(", ");
  if (!f.length) return { draw: d, legends, notes, title, warn: "Aucune enquête géolocalisée dans cette sélection.", count: 0 };
  const byLabel = colLabel(o.columns, p.by), numLabel = colLabel(o.columns, p.num);

  if (p.kind === "situation") {
    title = `Situation géographique de l'enquête « ${o.title} »`;
    d.zones = zoneLayer(o.zones, p.showZones);
    for (const x of f) drawFeat(d, x, BRAND, { r: 4.5 });
    const items: LegendItem[] = [];
    if (o.zones.some((z) => z.kind === "commune")) items.push({ color: "#6b7280", label: "Limite de commune", shape: "dash" });
    if (zonesOnly.length) items.push({ color: zonesOnly[0].color, label: "Zone d'intervention", shape: "square" });
    if (kinds.point) items.push({ color: BRAND, label: "Enquête (point)", shape: "circle" });
    if (kinds.line) items.push({ color: BRAND, label: "Enquête (ligne)", shape: "line" });
    if (kinds.polygon) items.push({ color: BRAND, label: "Enquête (polygone)", shape: "square" });
    legends.push({ title: "Légende", items });
    notes.push(`${f.length} enquête(s) localisée(s) : ${mix}.`);
    const nn = nearestNeighbour(f);
    if (nn) notes.push(nn.p < 0.05 ? (nn.r < 1 ? "Les enquêtes sont regroupées en îlots : certains secteurs ne sont pas couverts." : "Les enquêtes sont réparties de façon régulière : bonne couverture du terrain.") : "La répartition des enquêtes ne diffère pas d'une répartition aléatoire.");
    if (zonesOnly.length) { const by = countBy(o.rows, "zone").counts; if (by.length) notes.push(`Zone la plus couverte : ${by[0].label} (${by[0].n} soumission(s)).`); }
  }

  if (p.kind === "results") {
    title = `${o.title} : ${byLabel}`;
    const cats = countBy(f.map((x) => ({ c: x.category })), "c").counts.map((c) => c.label), col = catColors(cats);
    d.zones = zoneLayer(o.zones, p.showZones);
    for (const x of f) drawFeat(d, x, col[x.category] ?? "#9ca3af", { r: 5 });
    const total = f.length;
    legends.push({ title: byLabel, items: cats.slice(0, 11).map((c) => ({ color: col[c], label: `${c} (${f.filter((x) => x.category === c).length})`, shape: "circle" as const })) });
    const top = countBy(f.map((x) => ({ c: x.category })), "c").counts;
    notes.push(`Localisation des ${total} enquête(s) selon « ${byLabel} » : « ${top[0].label} » domine (${pct(top[0].n, total)}).`);
    if (zonesOnly.length >= 2 && top.length >= 2) {
      const per = zonesOnly.map((z) => { const inz = f.filter((x) => zoneAt(x.lat, x.lng, [z])); const c = countBy(inz.map((x) => ({ c: x.category })), "c").counts[0]; return inz.length >= 3 && c ? `${z.name} : « ${c.label} » (${pct(c.n, inz.length)})` : null; }).filter(Boolean);
      if (per.length) notes.push(`Réponse dominante par zone — ${per.join(" ; ")}.`);
    }
  }

  if (p.kind === "classes" || p.kind === "proportional") {
    const v = f.map((x) => x.value).filter((x): x is number => x != null);
    if (!p.num || !v.length) warn = "Choisissez une valeur numérique renseignée dans les enquêtes localisées.";
    else if (p.kind === "classes") {
      title = `${o.title} : ${numLabel} par classes`;
      const b = breaks(v, Math.min(7, Math.max(3, p.classes)), p.method), colors = CLASS_RAMP[Math.min(7, Math.max(3, b.length - 1))] ?? CLASS_RAMP[5];
      const ramp = (i: number) => colors[Math.min(colors.length - 1, Math.round((i * (colors.length - 1)) / Math.max(1, b.length - 2)))];
      d.zones = zoneLayer(o.zones, p.showZones, undefined, false);
      const counts = b.slice(1).map(() => 0);
      for (const x of f) { if (x.value == null) { drawFeat(d, x, "#cbd5e1", { r: 4 }); continue; } const i = classOf(x.value, b); counts[i]++; drawFeat(d, x, ramp(i), { r: 6, weight: 4 }); }
      legends.push({ title: numLabel, items: [...b.slice(1).map((hi, i) => ({ color: ramp(i), label: `${range(b[i], hi)} (${counts[i]})`, shape: "square" as const })), ...(f.some((x) => x.value == null) ? [{ color: "#cbd5e1", label: "Valeur absente", shape: "square" as const }] : [])] });
      const st = numStats(v)!;
      notes.push(`« ${numLabel} » : médiane ${fmt(st.median)}, de ${fmt(st.min)} à ${fmt(st.max)} sur ${st.n} enquête(s). Classes par ${p.method === "quantile" ? "quantiles (effectifs comparables)" : "intervalles égaux"}.`);
      const hi = f.filter((x) => x.value != null && x.value >= b[b.length - 2]), c = zonesOnly.map((z) => ({ z, n: hi.filter((x) => zoneAt(x.lat, x.lng, [z])).length })).sort((a, b2) => b2.n - a.n)[0];
      if (c && c.n > 0) notes.push(`La classe la plus élevée (≥ ${fmt(b[b.length - 2])}) se concentre surtout dans la zone « ${c.z.name} » (${c.n} sur ${hi.length}).`);
    } else {
      title = `${o.title} : ${numLabel} (symboles proportionnels)`;
      const max = Math.max(...v), r = (x: number) => 3 + 17 * Math.sqrt(Math.max(0, x) / (max || 1));
      const cats = p.by ? countBy(f.map((x) => ({ c: x.category })), "c").counts.map((c) => c.label) : [], col = catColors(cats);
      d.zones = zoneLayer(o.zones, p.showZones, undefined, false);
      for (const x of [...f].sort((a, b2) => (b2.value ?? 0) - (a.value ?? 0))) if (x.value != null) d.points.push({ lng: x.lng, lat: x.lat, color: p.by ? col[x.category] ?? "#9ca3af" : BRAND, r: r(x.value) });
      legends.push({ title: numLabel, items: [max, max / 2, max / 10].map((x) => ({ color: "#d1d5db", label: fmt(Math.round(x * 100) / 100), shape: "circle" as const, r: r(x) })) });
      if (p.by) legends.push({ title: byLabel, items: cats.slice(0, 10).map((c) => ({ color: col[c], label: c, shape: "circle" as const })) });
      const top = [...f].filter((x) => x.value != null).sort((a, b2) => (b2.value ?? 0) - (a.value ?? 0))[0];
      notes.push(`Le plus grand symbole correspond à ${fmt(top.value!)} (${p.num ? numLabel : ""}). Total ${fmt(v.reduce((a, b2) => a + b2, 0))}, moyenne ${fmt(v.reduce((a, b2) => a + b2, 0) / v.length)}.`);
    }
  }

  if (p.kind === "density") {
    title = `Densité des enquêtes « ${o.title} »`;
    const cells = 24, s = Math.min(...f.map((x) => x.lat)), n = Math.max(...f.map((x) => x.lat)), w = Math.min(...f.map((x) => x.lng)), e = Math.max(...f.map((x) => x.lng));
    const size = Math.max(n - s, e - w, 0.002) / cells, m = new Map<string, { i: number; j: number; k: number }>();
    for (const x of f) { const i = Math.floor((x.lat - s) / size), j = Math.floor((x.lng - w) / size), key = `${i}|${j}`, c = m.get(key) ?? { i, j, k: 0 }; c.k++; m.set(key, c); }
    const max = Math.max(...[...m.values()].map((c) => c.k));
    d.zones = zoneLayer(o.zones, p.showZones, undefined, false);
    for (const c of m.values()) d.cells.push({ s: s + c.i * size, n: s + (c.i + 1) * size, w: w + c.j * size, e: w + (c.j + 1) * size, color: SEQ[Math.min(SEQ.length - 1, Math.floor((c.k / max) * (SEQ.length - 0.001)))], opacity: 0.9 });
    legends.push({ title: "Enquêtes par carreau", items: [], gradient: { colors: SEQ, min: "1", max: String(max) } });
    const dense = [...m.values()].filter((c) => c.k >= max * 0.5).length;
    notes.push(`${m.size} carreau(x) contiennent au moins une enquête ; le plus dense en compte ${max}. ${dense} carreau(x) atteignent au moins la moitié de ce maximum : ce sont les foyers de concentration.`);
    const nn = nearestNeighbour(f); if (nn) notes.push(`Indice du plus proche voisin : R = ${nn.r.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} (${nn.r < 1 ? "regroupement" : "dispersion"}), ${pText(nn.p)}.`);
  }

  if (p.kind === "choropleth") {
    if (!zonesOnly.length) warn = "Aucune zone d'intervention définie : créez des zones (menu Zones) pour colorer les zones.";
    const mode = p.agg === "count" || !p.num ? "count" : p.agg;
    const stat = new Map<string, { n: number; sum: number; k: number }>();
    for (const x of f) { const z = zoneAt(x.lat, x.lng, zonesOnly); if (!z) continue; const c = stat.get(z.id) ?? { n: 0, sum: 0, k: 0 }; c.n++; if (x.value != null) { c.sum += x.value; c.k++; } stat.set(z.id, c); }
    const val = (id: string) => { const c = stat.get(id); return !c ? 0 : mode === "count" ? c.n : mode === "sum" ? c.sum : c.k ? c.sum / c.k : 0; };
    const max = Math.max(1e-9, ...zonesOnly.map((z) => val(z.id)));
    const fills: Record<string, { color: string }> = {};
    for (const z of zonesOnly) fills[z.id] = { color: stat.has(z.id) ? SEQ[Math.min(SEQ.length - 1, Math.floor((val(z.id) / max) * (SEQ.length - 0.001)))] : "#f3f4f6" };
    const what = mode === "count" ? "Nombre d'enquêtes" : `${mode === "mean" ? "Moyenne" : "Somme"} de ${numLabel}`;
    title = `${what} par zone — ${o.title}`;
    d.zones = zoneLayer(o.zones, true, fills, true).map((z, i) => ({ ...z, label: o.zones[i].kind === "zone" ? `${o.zones[i].name} : ${fmt(Math.round(val(o.zones[i].id) * 10) / 10)}` : undefined }));
    for (const x of f) drawFeat(d, x, "rgba(0,0,0,.35)", { r: 1.8, weight: 1 });
    legends.push({ title: what, items: [{ color: "#f3f4f6", label: "Aucune enquête", shape: "square" }], gradient: { colors: SEQ, min: "0", max: fmt(Math.round(max * 10) / 10) } });
    const ranked = zonesOnly.map((z) => ({ z, v: val(z.id) })).sort((a, b2) => b2.v - a.v);
    if (ranked.length) { notes.push(`« ${ranked[0].z.name} » a la valeur la plus élevée (${fmt(Math.round(ranked[0].v * 10) / 10)}), « ${ranked[ranked.length - 1].z.name} » la plus faible (${fmt(Math.round(ranked[ranked.length - 1].v * 10) / 10)}).`); const out = f.length - [...stat.values()].reduce((a, c) => a + c.n, 0); if (out) notes.push(`${out} enquête(s) se situent hors des zones définies et ne sont pas comptées.`); }
  }
  if (warn) notes.unshift(warn);
  return { draw: d, legends, notes, title, warn, count: f.length, feats: f };
}

// ------------------------------------------------------------------ mise en page

export type Basemap = "none" | "osm" | "carto" | "esri";
export const BASEMAPS: Record<Basemap, { label: string; url: string; credit: string }> = {
  none: { label: "Sans fond", url: "", credit: "" },
  osm: { label: "Plan OpenStreetMap", url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", credit: "Fond : © contributeurs OpenStreetMap" },
  carto: { label: "Plan clair (Carto)", url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png", credit: "Fond : © OpenStreetMap © CARTO" },
  esri: { label: "Satellite (Esri)", url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", credit: "Fond : Imagery © Esri, Maxar, Earthstar Geographics" },
};
export type Layout = { title: string; subtitle: string; author: string; source: string; paper: "A4l" | "A4p" | "A3l"; north: boolean; scale: boolean; legend: boolean; graticule: boolean; frame: boolean; showTitle: boolean; background: "white" | "grey" | "water"; basemap: Basemap };
export const PAPER: Record<Layout["paper"], { w: number; h: number; label: string }> = { A4l: { w: 1123, h: 794, label: "A4 paysage" }, A4p: { w: 794, h: 1123, label: "A4 portrait" }, A3l: { w: 1587, h: 1123, label: "A3 paysage" } };
export const tileUrl = (tpl: string, z: number, x: number, y: number) => tpl.replace("{s}", "abcd"[(x + y) % 4]).replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
export const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const R = 6371008.8, rad = (x: number) => (x * Math.PI) / 180, merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + rad(Math.max(-85, Math.min(85, lat))) / 2));
const nice = (target: number) => { const e = 10 ** Math.floor(Math.log10(target)), m = target / e; return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * e; };
const dmsStep = (span: number) => nice(span / 4);
const coordText = (v: number, ax: "lat" | "lng", step: number) => { const d = Math.max(0, Math.min(5, Math.ceil(-Math.log10(step)))); return `${Math.abs(v).toFixed(d)}° ${ax === "lat" ? (v >= 0 ? "N" : "S") : v >= 0 ? "E" : "O"}`; };

function eachCoord(c: any, f: (x: number, y: number) => void) { if (typeof c[0] === "number") f(c[0], c[1]); else c.forEach((k: any) => eachCoord(k, f)); }

/** Assemble la carte finale en SVG. Retourne aussi l'échelle réelle (mètres par pixel) pour les tests. */
export function composeMap(draw: Draw, legends: Legend[], L: Layout, extra: { notes?: string[]; date?: string; tileData?: Record<string, string> } = {}) {
  const P = PAPER[L.paper], W = P.w, H = P.h, M = 26;
  const titleH = L.showTitle ? (L.subtitle ? 96 : 74) : 0, footH = 46, legW = L.legend && legends.length ? Math.round(W * 0.2) : 0;
  const gx = L.graticule ? 62 : 0; // marge pour les coordonnées
  const mapX = M + gx, mapY = M + titleH + (L.graticule ? 22 : 0), mapW = W - 2 * M - gx - (legW ? legW + 16 : 0) - (L.graticule ? 4 : 0), mapH = H - mapY - M - footH - (L.graticule ? 4 : 0);
  const lon: number[] = [], lat: number[] = [];
  for (const z of draw.zones) eachCoord(z.geometry.coordinates, (x, y) => { lon.push(x); lat.push(y); });
  for (const s of draw.shapes) eachCoord(s.coords, (x, y) => { lon.push(x); lat.push(y); });
  for (const p of draw.points) { lon.push(p.lng); lat.push(p.lat); }
  for (const c of draw.cells) { lon.push(c.w, c.e); lat.push(c.s, c.n); }
  if (!lon.length) return { svg: "", width: W, height: H, metersPerPx: 0, tiles: [] as string[] };
  let x0 = Math.min(...lon), x1 = Math.max(...lon), y0 = Math.min(...lat), y1 = Math.max(...lat);
  const padX = Math.max((x1 - x0) * 0.05, 0.0006), padY = Math.max((y1 - y0) * 0.05, 0.0006);
  x0 -= padX; x1 += padX; y0 -= padY; y1 += padY;
  const mx0 = rad(x0), mx1 = rad(x1), my0 = merc(y0), my1 = merc(y1);
  const sc = Math.min(mapW / Math.max(mx1 - mx0, 1e-9), mapH / Math.max(my1 - my0, 1e-9));
  const ox = mapX + (mapW - (mx1 - mx0) * sc) / 2, oy = mapY + (mapH - (my1 - my0) * sc) / 2;
  const px = (l: number) => ox + (rad(l) - mx0) * sc, py = (la: number) => oy + (my1 - merc(la)) * sc;
  const fx = ox, fy = oy, fw = (mx1 - mx0) * sc, fh = (my1 - my0) * sc; // cadre ajusté à la carte
  const latC = (y0 + y1) / 2, metersPerPx = (R * Math.cos(rad(latC))) / sc;
  const ringPath = (r: number[][]) => "M" + r.map((c) => `${px(c[0]).toFixed(1)},${py(c[1]).toFixed(1)}`).join("L") + "Z";
  const polyPath = (g: any) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map((poly: number[][][]) => poly.map(ringPath).join("")).join("");
  const bg = L.background === "grey" ? "#eef0f2" : L.background === "water" ? "#dbeafe" : "#ffffff";
  // Fond de carte : tuiles Web Mercator couvrant le cadre (≈ 256 px par tuile, au plus ~80 tuiles)
  const tiles: { url: string; x: number; y: number; w: number; h: number }[] = [];
  const bm = BASEMAPS[L.basemap ?? "none"];
  if (bm.url) {
    let z = Math.min(19, Math.max(1, Math.ceil(Math.log2((2 * Math.PI * sc) / 256))));
    const span = (zz: number) => { const n = 2 ** zz, tx0 = Math.floor(((mx0 + Math.PI) / (2 * Math.PI)) * n), tx1 = Math.floor(((mx1 + Math.PI) / (2 * Math.PI)) * n), ty0 = Math.floor(((Math.PI - my1) / (2 * Math.PI)) * n), ty1 = Math.floor(((Math.PI - my0) / (2 * Math.PI)) * n); return { n, tx0, tx1, ty0, ty1, c: (tx1 - tx0 + 1) * (ty1 - ty0 + 1) }; };
    let t = span(z); while (t.c > 80 && z > 1) t = span(--z);
    const tw = ((2 * Math.PI) / t.n) * sc;
    for (let ty = t.ty0; ty <= t.ty1; ty++) for (let tx = t.tx0; tx <= t.tx1; tx++) {
      if (ty < 0 || ty >= t.n) continue;
      const wx = ((tx % t.n) + t.n) % t.n;
      tiles.push({ url: tileUrl(bm.url, z, wx, ty), x: ox + ((tx / t.n) * 2 * Math.PI - Math.PI - mx0) * sc, y: oy + (my1 - (Math.PI - (ty / t.n) * 2 * Math.PI)) * sc, w: tw, h: tw });
    }
  }
  const o: string[] = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Arial, Helvetica, sans-serif"><rect width="${W}" height="${H}" fill="#fff"/>`);
  if (L.showTitle) {
    o.push(`<text x="${M}" y="${M + 30}" font-size="26" font-weight="700" fill="#064e35">${esc(L.title)}</text>`);
    if (L.subtitle) o.push(`<text x="${M}" y="${M + 56}" font-size="14" fill="#4b5563">${esc(L.subtitle)}</text>`);
    o.push(`<line x1="${M}" y1="${M + titleH - 14}" x2="${W - M}" y2="${M + titleH - 14}" stroke="#0c7a52" stroke-width="2"/>`);
  }
  o.push(`<defs><clipPath id="clip"><rect x="${fx}" y="${fy}" width="${fw}" height="${fh}"/></clipPath></defs><rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" fill="${bg}"/><g clip-path="url(#clip)">`);
  for (const tl of tiles) o.push(`<image href="${extra.tileData?.[tl.url] ?? tl.url}" x="${tl.x.toFixed(2)}" y="${tl.y.toFixed(2)}" width="${(tl.w + 0.6).toFixed(2)}" height="${(tl.h + 0.6).toFixed(2)}" preserveAspectRatio="none"/>`);
  if (L.graticule) {
    const sx = dmsStep(x1 - x0), sy = dmsStep(y1 - y0);
    for (let v = Math.ceil(x0 / sx) * sx; v <= x1; v += sx) o.push(`<line x1="${px(v).toFixed(1)}" y1="${fy}" x2="${px(v).toFixed(1)}" y2="${fy + fh}" stroke="#9ca3af" stroke-width="0.5" stroke-dasharray="3 4"/>`);
    for (let v = Math.ceil(y0 / sy) * sy; v <= y1; v += sy) o.push(`<line x1="${fx}" y1="${py(v).toFixed(1)}" x2="${fx + fw}" y2="${py(v).toFixed(1)}" stroke="#9ca3af" stroke-width="0.5" stroke-dasharray="3 4"/>`);
  }
  for (const c of draw.cells) o.push(`<rect x="${px(c.w).toFixed(1)}" y="${py(c.n).toFixed(1)}" width="${(px(c.e) - px(c.w)).toFixed(1)}" height="${(py(c.s) - py(c.n)).toFixed(1)}" fill="${c.color}" fill-opacity="${c.opacity}" stroke="#fff" stroke-width="0.5"/>`);
  for (const z of draw.zones) o.push(`<path d="${polyPath(z.geometry)}" fill="${z.fill}" fill-opacity="${z.fillOpacity}" stroke="${z.stroke}" stroke-width="${z.dash ? 2.5 : 1.8}" ${z.dash ? 'stroke-dasharray="9 6"' : ""} fill-rule="evenodd"/>`);
  for (const s of draw.shapes) {
    if (s.kind === "polygon") o.push(`<path d="${polyPath({ type: "Polygon", coordinates: s.coords })}" fill="${s.color}" fill-opacity="${s.fillOpacity}" stroke="${s.color}" stroke-width="${s.weight}" fill-rule="evenodd"/><path d="${polyPath({ type: "Polygon", coordinates: s.coords })}" fill="none" stroke="#1f2937" stroke-opacity=".55" stroke-width="0.8"/>`);
    else o.push(`<path d="M${(s.coords as number[][]).map((c) => `${px(c[0]).toFixed(1)},${py(c[1]).toFixed(1)}`).join("L")}" fill="none" stroke="${s.color}" stroke-width="${s.weight}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  for (const p of draw.points) o.push(`<circle cx="${px(p.lng).toFixed(1)}" cy="${py(p.lat).toFixed(1)}" r="${p.r}" fill="${p.color}" fill-opacity="0.92" stroke="#fff" stroke-width="1.2"/>`);
  for (const z of draw.zones) if (z.label) {
    let sx = 0, sy = 0, n = 0; const g = z.geometry, ring = g.type === "Polygon" ? g.coordinates[0] : g.coordinates[0][0];
    for (const c of ring) { sx += c[0]; sy += c[1]; n++; }
    if (n) o.push(`<text x="${px(sx / n).toFixed(1)}" y="${py(sy / n).toFixed(1)}" font-size="12" font-weight="700" fill="#1f2937" text-anchor="middle" stroke="#fff" stroke-width="3.2" paint-order="stroke">${esc(z.label)}</text>`);
  }
  o.push("</g>");
  if (L.frame || L.graticule) o.push(`<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" fill="none" stroke="#111827" stroke-width="1.6"/>`);
  if (L.graticule) {
    const sx = dmsStep(x1 - x0), sy = dmsStep(y1 - y0);
    for (let v = Math.ceil(x0 / sx) * sx; v <= x1; v += sx) o.push(`<line x1="${px(v).toFixed(1)}" y1="${fy}" x2="${px(v).toFixed(1)}" y2="${fy - 6}" stroke="#111827"/><text x="${px(v).toFixed(1)}" y="${fy - 10}" font-size="10" text-anchor="middle" fill="#374151">${coordText(v, "lng", sx)}</text>`);
    for (let v = Math.ceil(y0 / sy) * sy; v <= y1; v += sy) o.push(`<line x1="${fx}" y1="${py(v).toFixed(1)}" x2="${fx - 6}" y2="${py(v).toFixed(1)}" stroke="#111827"/><text x="${fx - 9}" y="${(py(v) + 3).toFixed(1)}" font-size="10" text-anchor="end" fill="#374151">${coordText(v, "lat", sy)}</text>`);
  }
  if (L.north) { const cx = fx + fw - 34, cy = fy + 58; o.push(`<g aria-label="Nord"><circle cx="${cx}" cy="${cy - 4}" r="30" fill="#fff" fill-opacity=".85" stroke="#9ca3af"/><path d="M${cx},${cy - 30} L${cx + 12},${cy + 14} L${cx},${cy + 5} L${cx - 12},${cy + 14} Z" fill="#111827"/><path d="M${cx},${cy - 30} L${cx + 12},${cy + 14} L${cx},${cy + 5} Z" fill="#fff" stroke="#111827" stroke-width="1"/><text x="${cx}" y="${cy - 36}" font-size="15" font-weight="700" text-anchor="middle" fill="#111827">N</text></g>`); }
  if (L.scale) {
    const target = metersPerPx * Math.min(150, fw * 0.3), len = nice(target), wpx = len / metersPerPx, sx = fx + 18, sy = fy + fh - 28, u = (m: number) => (len >= 1000 ? `${m / 1000} km` : `${m} m`);
    o.push(`<g aria-label="Échelle"><rect x="${sx - 8}" y="${sy - 20}" width="${wpx + 52}" height="46" rx="6" fill="#fff" fill-opacity=".85"/><rect x="${sx}" y="${sy}" width="${wpx / 2}" height="7" fill="#111827"/><rect x="${sx + wpx / 2}" y="${sy}" width="${wpx / 2}" height="7" fill="#fff" stroke="#111827"/><rect x="${sx}" y="${sy}" width="${wpx}" height="7" fill="none" stroke="#111827"/>`
      + `<text x="${sx}" y="${sy - 5}" font-size="10" fill="#111827">0</text><text x="${sx + wpx / 2}" y="${sy - 5}" font-size="10" text-anchor="middle" fill="#111827">${u(len / 2)}</text><text x="${sx + wpx}" y="${sy - 5}" font-size="10" text-anchor="middle" fill="#111827">${u(len)}</text><text x="${sx}" y="${sy + 20}" font-size="9" fill="#4b5563">Échelle ≈ 1 : ${Math.round((metersPerPx / 0.000264583) / 1000) * 1000 || 1} (A4)</text></g>`);
  }
  if (legW) {
    const lx = W - M - legW; let y = fy;
    o.push(`<rect x="${lx}" y="${fy}" width="${legW}" height="${fh}" rx="6" fill="#fff" stroke="#9ca3af"/><text x="${lx + 12}" y="${y + 24}" font-size="14" font-weight="700" fill="#111827">Légende</text>`);
    y += 40;
    for (const lg of legends) {
      if (lg.title && lg.title !== "Légende") { o.push(`<text x="${lx + 12}" y="${y}" font-size="12" font-weight="700" fill="#064e35">${esc(lg.title.length > 30 ? lg.title.slice(0, 29) + "…" : lg.title)}</text>`); y += 20; }
      if (lg.gradient) { const g = lg.gradient, bw = legW - 40, n = g.colors.length; g.colors.forEach((c, i) => o.push(`<rect x="${lx + 14 + (bw / n) * i}" y="${y}" width="${bw / n + 0.5}" height="14" fill="${c}"/>`)); o.push(`<rect x="${lx + 14}" y="${y}" width="${bw}" height="14" fill="none" stroke="#6b7280"/><text x="${lx + 14}" y="${y + 28}" font-size="11" fill="#374151">${esc(g.min)}</text><text x="${lx + 14 + bw}" y="${y + 28}" font-size="11" text-anchor="end" fill="#374151">${esc(g.max)}</text>`); y += 40; }
      for (const it of lg.items) {
        const r = it.r ?? 6, h = Math.max(20, r * 2 + 6), cy = y + h / 2 - 4;
        if (it.shape === "square") o.push(`<rect x="${lx + 14}" y="${cy - 7}" width="22" height="14" fill="${it.color}" fill-opacity=".85" stroke="#374151" stroke-width=".6"/>`);
        else if (it.shape === "line") o.push(`<line x1="${lx + 14}" y1="${cy}" x2="${lx + 36}" y2="${cy}" stroke="${it.color}" stroke-width="3.5" stroke-linecap="round"/>`);
        else if (it.shape === "dash") o.push(`<line x1="${lx + 14}" y1="${cy}" x2="${lx + 36}" y2="${cy}" stroke="${it.color}" stroke-width="2.5" stroke-dasharray="6 4"/>`);
        else o.push(`<circle cx="${lx + 25}" cy="${cy}" r="${r}" fill="${it.color}" stroke="#374151" stroke-width=".8"/>`);
        const lab = it.label.length > 28 ? it.label.slice(0, 27) + "…" : it.label;
        o.push(`<text x="${lx + 46 + (r > 8 ? r - 8 : 0)}" y="${cy + 4}" font-size="11.5" fill="#1f2937">${esc(lab)}</text>`);
        y += h;
        if (y > fy + fh - 30) break;
      }
      y += 14;
    }
  }
  const foot = H - M - footH + 14;
  o.push(`<line x1="${M}" y1="${foot - 8}" x2="${W - M}" y2="${foot - 8}" stroke="#d1d5db"/><text x="${M}" y="${foot + 8}" font-size="11" fill="#374151">${esc(L.source)}</text>`
    + `<text x="${M}" y="${foot + 24}" font-size="10" fill="#6b7280">Projection : WGS 84 / Web Mercator (EPSG:3857) · ${esc(bm.credit ? bm.credit + " · " : "")}Réalisé avec SEN Collecte${L.author ? ` · ${esc(L.author)}` : ""} · ${esc(extra.date ?? new Date().toLocaleDateString("fr-FR"))}</text></svg>`);
  return { svg: o.join(""), width: W, height: H, metersPerPx, tiles: tiles.map((t) => t.url) };
}
