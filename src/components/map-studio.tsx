"use client";
import { Download, Image as ImageIcon, Map as MapIcon, Printer } from "lucide-react";
import { useMemo, useState } from "react";

import { download } from "./chart";
import { Empty } from "./ui";
import { kindOf, type Col, type Row } from "@/lib/analyse";
import { BASEMAPS, buildMap, composeMap, MAP_KINDS, PAPER, type Basemap, type Geo, type Layout, type Params } from "@/lib/cartography";
import type { ZoneShape } from "@/lib/geo";

type Data = { title: string; columns: Col[]; rows: Row[]; zones: ZoneShape[]; geoms?: Geo[] };
const safe = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").slice(0, 40);
const sel = "input mt-1 py-2";

/** Atelier de cartes thématiques : choix du type, des variables et des éléments de mise en page ; aperçu = export (SVG identique). */
export function MapStudio({ d }: { d: Data }) {
  const cats = d.columns.filter((c) => ["cat", "multi"].includes(kindOf(c)));
  const nums = d.columns.filter((c) => kindOf(c) === "num" || ["surface_m2", "perimetre_m", "longueur_m"].includes(c.key));
  const [p, setP] = useState<Params>({ kind: "situation", by: cats.find((c) => c.key === "statut")?.key ?? cats[0]?.key ?? "statut", num: nums[0]?.key ?? "", agg: "count", classes: 5, method: "quantile", showZones: true });
  const [L, setL] = useState<Layout>({ title: "", subtitle: "", author: "", source: `Source : enquête « ${d.title} », SEN Collecte`, paper: "A4l", north: true, scale: true, legend: true, graticule: true, frame: true, showTitle: true, background: "white", basemap: "osm" });
  const built = useMemo(() => buildMap({ title: d.title, columns: d.columns, rows: d.rows, zones: d.zones, geoms: d.geoms ?? [] }, p), [d, p]);
  const layout = { ...L, title: L.title || built.title };
  const out = useMemo(() => composeMap(built.draw, built.legends, layout), [built, L]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = <K extends keyof Params>(k: K, v: Params[K]) => setP((x) => ({ ...x, [k]: v }));
  const lay = <K extends keyof Layout>(k: K, v: Layout[K]) => setL((x) => ({ ...x, [k]: v }));
  const kind = MAP_KINDS.find((k) => k.id === p.kind)!;
  const needNum = ["classes", "proportional"].includes(p.kind) || (p.kind === "choropleth" && p.agg !== "count");
  const needBy = ["results", "proportional"].includes(p.kind);
  const name = `carte_${safe(layout.title)}`;
  const [exporting, setExporting] = useState("");
  /** Les tuiles sont téléchargées puis incrustées dans l'image : le PNG contient donc bien le fond de carte. */
  async function svgWithTiles() {
    const data: Record<string, string> = {}; let failed = 0;
    await Promise.all(out.tiles.map(async (u) => { try { const r = await fetch(u, { mode: "cors" }); if (!r.ok) throw 0; const b = await r.blob(); data[u] = await new Promise<string>((ok) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.readAsDataURL(b); }); } catch { failed++; } }));
    return { svg: composeMap(built.draw, built.legends, layout, { tileData: data }).svg, failed };
  }
  async function png() {
    setExporting("Préparation de l'image…");
    const { svg, failed } = await svgWithTiles();
    const img = new Image();
    img.onload = () => { const c = document.createElement("canvas"); c.width = out.width * 2; c.height = out.height * 2; const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); c.toBlob((b) => b && download(`${name}.png`, b)); setExporting(failed ? `${failed} tuile(s) du fond n'ont pas pu être chargées (réseau) : image exportée avec un fond incomplet.` : ""); };
    img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  }
  const print = async () => { const { svg } = await svgWithTiles(); const w = window.open("", "_blank"); if (!w) return; w.document.write(`<!doctype html><title>${layout.title.replace(/</g, "")}</title><style>@page{size:${L.paper === "A4p" ? "A4 portrait" : L.paper === "A3l" ? "A3 landscape" : "A4 landscape"};margin:0}body{margin:0}svg{width:100vw;height:auto;max-height:100vh}</style>${svg}`); w.document.close(); setTimeout(() => w.print(), 400); };
  const geojson = () => download(`${name}.geojson`, new Blob([JSON.stringify({ type: "FeatureCollection", features: (built.feats ?? []).map((f) => ({ type: "Feature", properties: { id: f.id, categorie: f.category, valeur: f.value }, geometry: f.kind === "point" ? { type: "Point", coordinates: f.coords } : { type: f.kind === "line" ? "LineString" : "Polygon", coordinates: f.coords } })) })], { type: "application/geo+json" }));
  if (!d.rows.some((r) => r.latitude != null) && !(d.geoms ?? []).length) return <Empty><MapIcon className="mx-auto mb-2 text-brand-700" />Aucune soumission géolocalisée dans cette sélection.</Empty>;
  return (
    <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
      <div className="card space-y-3 text-sm">
        <label className="block font-medium">Type de carte<select className={sel} value={p.kind} onChange={(e) => set("kind", e.target.value as Params["kind"])}>{MAP_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
        <p className="-mt-1 text-xs text-gray-500">{kind.help}</p>
        {needBy && <label className="block">Question (couleur)<select className={sel} value={p.by} onChange={(e) => set("by", e.target.value)}>{p.kind === "proportional" && <option value="">— aucune —</option>}{cats.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>}
        {p.kind === "choropleth" && <label className="block">Mesure<select className={sel} value={p.agg} onChange={(e) => set("agg", e.target.value as Params["agg"])}><option value="count">Nombre d'enquêtes</option>{nums.length > 0 && <><option value="mean">Moyenne</option><option value="sum">Somme</option></>}</select></label>}
        {needNum && <label className="block">Valeur numérique<select className={sel} value={p.num} onChange={(e) => set("num", e.target.value)}>{nums.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>}
        {p.kind === "classes" && <div className="grid grid-cols-2 gap-2"><label>Classes<select className={sel} value={p.classes} onChange={(e) => set("classes", +e.target.value)}>{[3, 4, 5, 6, 7].map((n) => <option key={n}>{n}</option>)}</select></label>
          <label>Méthode<select className={sel} value={p.method} onChange={(e) => set("method", e.target.value as Params["method"])}><option value="quantile">Quantiles</option><option value="equal">Intervalles égaux</option></select></label></div>}
        <label className="flex items-center gap-2"><input type="checkbox" checked={p.showZones} onChange={(e) => set("showZones", e.target.checked)} />Afficher communes et zones</label>
        <hr />
        <p className="font-medium">Mise en page</p>
        <label className="block">Titre<input className={sel} value={L.title} placeholder={built.title} onChange={(e) => lay("title", e.target.value)} /></label>
        <label className="block">Sous-titre<input className={sel} value={L.subtitle} onChange={(e) => lay("subtitle", e.target.value)} /></label>
        <label className="block">Auteur / organisme<input className={sel} value={L.author} onChange={(e) => lay("author", e.target.value)} /></label>
        <label className="block">Source<input className={sel} value={L.source} onChange={(e) => lay("source", e.target.value)} /></label>
        <div className="grid grid-cols-2 gap-2"><label>Format<select className={sel} value={L.paper} onChange={(e) => lay("paper", e.target.value as Layout["paper"])}>{Object.entries(PAPER).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
          <label className="col-span-2">Fond de carte<select className={sel} value={L.basemap} onChange={(e) => lay("basemap", e.target.value as Basemap)}>{Object.entries(BASEMAPS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
          <label>Fond uni<select className={sel} value={L.background} onChange={(e) => lay("background", e.target.value as Layout["background"])}><option value="white">Blanc</option><option value="grey">Gris clair</option><option value="water">Bleuté</option></select></label></div>
        <div className="grid grid-cols-2 gap-1">
          {([["showTitle", "Titre"], ["north", "Flèche du nord"], ["scale", "Barre d'échelle"], ["legend", "Légende"], ["graticule", "Coordonnées"], ["frame", "Cadre"]] as const).map(([k, l]) =>
            <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={L[k]} onChange={(e) => lay(k, e.target.checked)} />{l}</label>)}
        </div>
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2"><button className="btn-light" onClick={png}><ImageIcon size={15} />Image PNG</button><button className="btn-light" onClick={async () => download(`${name}.svg`, new Blob([(await svgWithTiles()).svg], { type: "image/svg+xml" }))}><Download size={15} />SVG</button><button className="btn-light" onClick={print}><Printer size={15} />Imprimer / PDF</button><button className="btn-light" onClick={geojson}><Download size={15} />GeoJSON</button></div>
        {exporting && <p className="rounded-lg bg-brand-50 p-3 text-sm">{exporting}</p>}
        {built.warn && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{built.warn}</p>}
        {out.svg ? <div className="overflow-auto rounded-xl border bg-gray-100 p-2" data-testid="map-sheet"><div className="mx-auto w-full" style={{ maxWidth: out.width }} dangerouslySetInnerHTML={{ __html: out.svg.replace(/ width="\d+" height="\d+"/, ' style="width:100%;height:auto;display:block"') }} /></div> : <Empty>Rien à cartographier avec ces réglages.</Empty>}
        {built.notes.length > 0 && <div className="rounded-xl bg-brand-50 p-4 text-sm"><b>Lecture de la carte</b><ul className="mt-1 list-disc space-y-1 pl-5 text-gray-700">{built.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></div>}
        <p className="text-xs text-gray-500">{built.count} enquête(s) cartographiée(s) sur {d.rows.length}. Le fond de carte (OpenStreetMap, Carto ou satellite Esri) est chargé depuis internet : sans réseau, la carte s'affiche sans fond. Son crédit figure automatiquement en pied de carte.</p>
      </div>
    </div>
  );
}
