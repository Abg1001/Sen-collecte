"use client";
import { BarChart3, Download, FileText, Image as ImageIcon, Loader2, Map as MapIcon, Printer, Sigma, Table2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { api } from "./forms-admin";
import { Chart, CHART_CHOICES, KIND_LABEL, download, savePng, svgString, type ChartKind, type ChartSpec } from "./chart";
import { MapView } from "./map";
import { Empty } from "./ui";
import { countBy, crossTab, fmt, histogram, kindOf, numbers, numStats, pct, readCategorical, readCross, readNumeric, readSeries, timeSeries, type Col, type Count, type Kind, type Row } from "@/lib/analyse";
import type { ZoneShape } from "@/lib/geo";
import { categoryColors, choropleth, densityGrid, mapSvg, type Pt } from "@/lib/thematic";

type Data = { title: string; columns: Col[]; rows: Row[]; zones: ZoneShape[] };
type Item = { id: string; title: string; sub?: string; spec: ChartSpec; notes: string[]; choices: ChartKind[] };
type Form = { id: string; title: string };
type Agent = { id: string; name: string };
const STATUS = [["", "Tous les statuts"], ["submitted", "À vérifier"], ["approved", "Validées"], ["to_correct", "À corriger"], ["rejected", "Non validées"]];

const spec = (kind: ChartKind, title: string, counts: Count[], name = "Réponses"): ChartSpec => ({ kind, title, labels: counts.map((c) => c.label), series: [{ name, values: counts.map((c) => c.n) }] });
const top = (c: Count[], n: number): Count[] => (c.length <= n ? c : [...c.slice(0, n - 1), { label: "Autres", n: c.slice(n - 1).reduce((a, x) => a + x.n, 0) }]);

function buildItems(d: Data): { overview: Item[]; questions: Item[] } {
  const total = d.rows.length;
  const overview: Item[] = [];
  const days = timeSeries(d.rows, "date_collecte", "day"), unit = days.length > 75 ? "month" : "day", series = unit === "month" ? timeSeries(d.rows, "date_collecte", "month") : days;
  overview.push({ id: "serie", title: "Collecte dans le temps", sub: `par ${unit === "day" ? "jour" : "mois"}`, spec: spec("area", "Collecte dans le temps", series, "Soumissions"), notes: readSeries("", series, unit), choices: ["area", "line", "bar"] });
  for (const [key, title, kinds] of [["statut", "Avancement de la vérification", ["donut", "pie", "bar"]], ["enqueteur", "Soumissions par enquêteur", ["hbar", "bar", "donut"]], ["zone", "Soumissions par zone", ["hbar", "bar", "donut"]]] as const) {
    const { counts, answered } = countBy(d.rows, key);
    if (!counts.length) continue;
    overview.push({ id: key, title, spec: spec(kinds[0], title, top(counts, 10)), notes: readCategorical(title, counts, answered, total), choices: [...kinds] });
  }
  const questions: Item[] = [];
  for (const c of d.columns) {
    const k: Kind = kindOf(c);
    if (k === "skip" || ["statut", "enqueteur", "zone", "date_collecte"].includes(c.key)) continue;
    if (k === "cat" || k === "multi") {
      const { counts, answered } = countBy(d.rows, c.key, k === "multi");
      if (!counts.length) continue;
      questions.push({ id: c.key, title: c.label, sub: c.group, spec: spec(counts.length > 6 ? "hbar" : "bar", c.label, top(counts, 12)), notes: readCategorical(c.label, counts, answered, total, k === "multi"), choices: CHART_CHOICES[k] });
    } else if (k === "num") {
      const v = numbers(d.rows, c.key);
      if (!v.length) continue;
      questions.push({ id: c.key, title: c.label, sub: c.group, spec: spec("bar", c.label, histogram(v), "Effectif"), notes: readNumeric(c.label, numStats(v), total), choices: CHART_CHOICES.num });
    } else if (k === "date") {
      const s = timeSeries(d.rows, c.key, "month");
      if (!s.length) continue;
      questions.push({ id: c.key, title: c.label, sub: c.group, spec: spec("bar", c.label, s, "Réponses"), notes: readSeries(c.label, s, "month"), choices: CHART_CHOICES.series });
    }
  }
  return { overview, questions };
}

const csvOf = (s: ChartSpec) => "\ufeff" + ["Modalité", ...s.series.map((x) => x.name)].join(";") + "\r\n" + s.labels.map((l, i) => [`"${l.replace(/"/g, '""')}"`, ...s.series.map((x) => x.values[i])].join(";")).join("\r\n");
const safe = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").slice(0, 40);

function Card({ item, base, onKind }: { item: Item; base: string; onKind?: (k: ChartKind) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const [kind, setKind] = useState<ChartKind>(item.spec.kind);
  const s = { ...item.spec, kind };
  return (
    <article className="card space-y-3 break-inside-avoid">
      <header className="flex flex-wrap items-start gap-2">
        <div className="mr-auto min-w-0"><h3 className="font-semibold">{item.title}</h3>{item.sub && <p className="text-xs text-gray-500">{item.sub}</p>}</div>
        <div role="group" aria-label="Type de graphique" className="flex flex-wrap gap-1">
          {item.choices.map((k) => <button key={k} onClick={() => { setKind(k); onKind?.(k); }} className={`rounded-lg px-2 py-1 text-xs font-medium ${k === kind ? "bg-brand-700 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}>{KIND_LABEL[k]}</button>)}
        </div>
      </header>
      <Chart ref={ref} spec={s} />
      <div className="rounded-xl bg-brand-50 p-3 text-sm"><p className="mb-1 flex items-center gap-1.5 font-semibold text-brand-900"><Sigma size={15} />Interprétation</p>
        <ul className="list-disc space-y-1 pl-5">{item.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></div>
      <div className="flex flex-wrap gap-2 text-xs">
        <button className="btn-light py-1.5" onClick={() => ref.current && savePng(ref.current, `${base}_${safe(item.title)}.png`)}><ImageIcon size={14} />PNG</button>
        <button className="btn-light py-1.5" onClick={() => ref.current && download(`${base}_${safe(item.title)}.svg`, new Blob([svgString(ref.current)], { type: "image/svg+xml" }))}><Download size={14} />SVG</button>
        <button className="btn-light py-1.5" onClick={() => download(`${base}_${safe(item.title)}.csv`, new Blob([csvOf(s)], { type: "text/csv;charset=utf-8" }))}><Table2 size={14} />Données (CSV)</button>
      </div>
    </article>
  );
}

function reportHtml(d: Data, items: Item[], meta: string) {
  const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  const body = items.map((it) => `<section><h2>${esc(it.title)}</h2>${it.sub ? `<p class="sub">${esc(it.sub)}</p>` : ""}${renderToStaticMarkup(<Chart spec={it.spec} />)}<div class="note"><b>Interprétation</b><ul>${it.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div></section>`).join("");
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Rapport d'analyse — ${esc(d.title)}</title><style>
body{font-family:Inter,Arial,sans-serif;max-width:860px;margin:0 auto;padding:32px;color:#1f2937}h1{color:#064e35}h2{font-size:18px;margin:0}section{break-inside:avoid;margin:28px 0;padding-bottom:18px;border-bottom:1px solid #e5e7eb}
.sub,.meta{color:#6b7280;font-size:13px}.note{background:#ecf7f1;border-radius:10px;padding:10px 16px;font-size:14px}svg{max-width:100%}@media print{body{padding:0}}</style>
<h1>Rapport d'analyse</h1><p class="meta">${esc(d.title)} · ${d.rows.length} soumission(s) · ${esc(meta)} · généré le ${new Date().toLocaleDateString("fr-FR")} avec SEN Collecte</p>
<p class="meta">Les interprétations sont automatiques et descriptives : elles décrivent les données reçues, sans en prouver les causes.</p>${body}</html>`;
}

export function AnalysesClient({ forms, agents }: { forms: Form[]; agents: Agent[] }) {
  const [f, setF] = useState({ formId: forms[0]?.id ?? "", status: "", from: "", to: "", agentId: "" });
  const [data, setData] = useState<Data>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"overview" | "questions" | "cross" | "maps">("overview");
  const items = useMemo(() => (data ? buildItems(data) : null), [data]);
  const input = "input w-auto py-2";

  async function load() {
    setBusy(true); setError("");
    try { setData(await api(`/api/v1/analyses?${new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString()}`)); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const meta = [STATUS.find((s) => s[0] === f.status)?.[1], f.from && `du ${f.from}`, f.to && `au ${f.to}`].filter(Boolean).join(", ") || "toutes les soumissions";

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-2">
        <label className="text-sm">Formulaire<select className={`${input} mt-1 block`} value={f.formId} onChange={(e) => setF({ ...f, formId: e.target.value })}>{forms.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
        <label className="text-sm">Statut<select className={`${input} mt-1 block`} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="text-sm">Enquêteur<select className={`${input} mt-1 block`} value={f.agentId} onChange={(e) => setF({ ...f, agentId: e.target.value })}><option value="">Tous</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label className="text-sm">Du<input type="date" className={`${input} mt-1 block`} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
        <label className="text-sm">Au<input type="date" className={`${input} mt-1 block`} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
        <button className="btn" disabled={busy || !f.formId} onClick={load}>{busy ? <Loader2 className="animate-spin" size={16} /> : <BarChart3 size={16} />}Analyser</button>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      {!data && !busy && <Empty><BarChart3 className="mx-auto mb-2 text-brand-700" />Choisissez un formulaire puis « Analyser » : graphiques, interprétations et cartes se génèrent à partir des soumissions reçues.</Empty>}
      {data && items && (
        data.rows.length === 0 ? <Empty>Aucune soumission ne correspond à ces filtres.</Empty> : <>
          <div className="flex flex-wrap items-center gap-2">
            <div role="tablist" className="flex gap-1 rounded-xl bg-gray-100 p-1 text-sm font-medium">
              {([["overview", "Vue d'ensemble"], ["questions", `Par question (${items.questions.length})`], ["cross", "Croisements"], ["maps", "Cartes"]] as const).map(([id, l]) => (
                <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-lg px-3 py-1.5 ${tab === id ? "bg-white shadow" : "text-gray-600"}`}>{l}</button>))}
            </div>
            <button className="btn-light ml-auto" onClick={() => download(`rapport_${safe(data.title)}.html`, new Blob([reportHtml(data, [...items.overview, ...items.questions], meta)], { type: "text/html;charset=utf-8" }))}><FileText size={15} />Rapport complet (HTML)</button>
            <button className="btn-light" onClick={() => { const w = window.open("", "_blank"); if (w) { w.document.write(reportHtml(data, [...items.overview, ...items.questions], meta)); w.document.close(); setTimeout(() => w.print(), 400); } }}><Printer size={15} />Imprimer / PDF</button>
          </div>
          {tab === "overview" && <Overview d={data} items={items.overview} />}
          {tab === "questions" && <div className="grid gap-4 lg:grid-cols-2">{items.questions.length ? items.questions.map((it) => <Card key={it.id} item={it} base={safe(data.title)} />) : <Empty>Ce formulaire n'a pas encore de réponses exploitables.</Empty>}</div>}
          {tab === "cross" && <Cross d={data} />}
          {tab === "maps" && <Maps d={data} />}
        </>)}
    </div>
  );
}

function Overview({ d, items }: { d: Data; items: Item[] }) {
  const n = d.rows.length, ok = d.rows.filter((r) => r.statut === "Validée").length, gps = d.rows.filter((r) => r.latitude != null).length;
  const acc = numStats(numbers(d.rows, "precision_m"));
  const kpi: [string, string][] = [["Soumissions", fmt(n)], ["Validées", pct(ok, n)], ["Géolocalisées", pct(gps, n)], ["Précision GPS (médiane)", acc ? `${fmt(acc.median)} m` : "—"], ["Enquêteurs actifs", fmt(new Set(d.rows.map((r) => r.enqueteur)).size)]];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">{kpi.map(([l, v]) => <div key={l} className="card"><p className="text-2xl font-bold text-brand-900">{v}</p><p className="text-xs text-gray-500">{l}</p></div>)}</div>
      <div className="grid gap-4 lg:grid-cols-2">{items.map((it) => <Card key={it.id} item={it} base={safe(d.title)} />)}</div>
    </div>
  );
}

function Cross({ d }: { d: Data }) {
  const cols = d.columns.filter((c) => kindOf(c) !== "skip" && c.key !== "date_collecte");
  const [a, setA] = useState(cols.find((c) => kindOf(c) === "cat")?.key ?? cols[0]?.key ?? "");
  const [b, setB] = useState(cols.filter((c) => kindOf(c) === "cat")[1]?.key ?? cols[1]?.key ?? "");
  const ca = cols.find((c) => c.key === a), cb = cols.find((c) => c.key === b);
  const item = useMemo<Item | null>(() => {
    if (!ca || !cb || ca.key === cb.key) return null;
    const [ka, kb] = [kindOf(ca), kindOf(cb)], isCat = (k: Kind) => k === "cat" || k === "multi";
    const title = `${ca.label} × ${cb.label}`;
    if (isCat(ka) && isCat(kb)) {
      const x = crossTab(d.rows, ca.key, ka === "multi", cb.key, kb === "multi");
      if (!x.n) return { id: "x", title, spec: { kind: "stacked", title, labels: [], series: [] }, notes: readCross(ca.label, cb.label, x), choices: CHART_CHOICES.cross };
      return { id: "x", title, spec: { kind: "stacked", title, labels: x.a, series: x.b.map((name, j) => ({ name, values: x.cells.map((r) => r[j]) })) }, notes: readCross(ca.label, cb.label, x), choices: CHART_CHOICES.cross };
    }
    if (isCat(ka) && kb === "num" || isCat(kb) && ka === "num") {
      const [cat, num, catMulti] = isCat(ka) ? [ca, cb, ka === "multi"] : [cb, ca, kb === "multi"];
      const m = new Map<string, number[]>();
      for (const r of d.rows) { const v = r[num.key]; if (v == null || v === "" || isNaN(Number(v)) || r[cat.key] == null) continue; for (const c of catMulti ? String(r[cat.key]).split(/\s*,\s*/) : [String(r[cat.key])]) m.set(c, [...(m.get(c) ?? []), Number(v)]); }
      const rows = [...m].map(([label, v]) => ({ label, mean: v.reduce((x, y) => x + y, 0) / v.length, n: v.length })).sort((p, q) => q.mean - p.mean).slice(0, 12);
      const notes = rows.length ? [`Valeur moyenne de « ${num.label} » selon « ${cat.label} » : la plus élevée pour « ${rows[0].label} » (${fmt(rows[0].mean)}), la plus faible pour « ${rows[rows.length - 1].label} » (${fmt(rows[rows.length - 1].mean)}).`,
        ...(rows.some((r) => r.n < 5) ? ["Certaines modalités comptent moins de 5 observations : leur moyenne est peu fiable."] : [])] : ["Aucune donnée commune à ces deux questions."];
      return { id: "x", title, spec: { kind: "hbar", title, labels: rows.map((r) => `${r.label} (n=${r.n})`), series: [{ name: `Moyenne de ${num.label}`, values: rows.map((r) => Math.round(r.mean * 100) / 100) }] }, notes, choices: ["hbar", "bar"] };
    }
    if (ka === "num" && kb === "num") {
      const pts = d.rows.filter((r) => r[ca.key] != null && r[cb.key] != null && !isNaN(Number(r[ca.key])) && !isNaN(Number(r[cb.key]))).map((r) => ({ x: Number(r[ca.key]), y: Number(r[cb.key]) }));
      const n = pts.length, mx = pts.reduce((s, p) => s + p.x, 0) / (n || 1), my = pts.reduce((s, p) => s + p.y, 0) / (n || 1);
      const r = n > 2 ? pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / Math.sqrt(pts.reduce((s, p) => s + (p.x - mx) ** 2, 0) * pts.reduce((s, p) => s + (p.y - my) ** 2, 0) || 1) : 0;
      const force = Math.abs(r) < 0.2 ? "très faible" : Math.abs(r) < 0.5 ? "modérée" : "forte";
      return { id: "x", title, spec: { kind: "scatter", title, labels: [], series: [], points: pts, xLabel: ca.label, yLabel: cb.label },
        notes: [`${n} couple(s) de valeurs. Corrélation ${force} (r = ${r.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}) : ${r > 0.2 ? "les deux valeurs augmentent ensemble" : r < -0.2 ? "quand l'une augmente, l'autre tend à diminuer" : "pas de relation linéaire nette"}.`, "Une corrélation n'est pas une preuve de cause à effet."], choices: ["scatter"] };
    }
    return null;
  }, [d, ca, cb]);
  const sel = "input py-2";
  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-end gap-3">
        {([["Question A", a, setA], ["Question B", b, setB]] as const).map(([l, v, set]) => (
          <label key={l} className="min-w-56 flex-1 text-sm">{l}<select className={`${sel} mt-1`} value={v} onChange={(e) => set(e.target.value)}>
            {cols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>))}
      </div>
      {item ? <div className="max-w-3xl"><Card key={a + b} item={item} base={safe(d.title)} /></div> : <Empty>Choisissez deux questions différentes (qualitatives ou numériques).</Empty>}
    </div>
  );
}

function Maps({ d }: { d: Data }) {
  const cols = d.columns.filter((c) => ["cat", "multi"].includes(kindOf(c)));
  const nums = d.columns.filter((c) => kindOf(c) === "num");
  const [mode, setMode] = useState<"points" | "size" | "density" | "zones">("points");
  const [by, setBy] = useState(cols.find((c) => c.key === "statut")?.key ?? cols[0]?.key ?? "statut");
  const [num, setNum] = useState(nums[0]?.key ?? "");
  const [agg, setAgg] = useState<"count" | "mean" | "sum">("count");
  const located = d.rows.filter((r) => r.latitude != null && r.longitude != null);
  const mapRef = useRef<HTMLDivElement>(null);
  const colored = useMemo(() => {
    const cats = countBy(located, by).counts.map((c) => c.label), colors = categoryColors(cats);
    return { cats, colors, pts: located.map((r) => ({ id: String(r.id), lat: Number(r.latitude), lng: Number(r.longitude), category: r[by] == null ? "Sans réponse" : String(r[by]), value: num && r[num] != null && !isNaN(Number(r[num])) ? Number(r[num]) : null }) as Pt) };
  }, [located, by, num]);
  const zoneList = d.zones.filter((z) => z.kind === "zone");
  const cho = useMemo(() => choropleth(colored.pts, zoneList, agg === "count" || !num ? "count" : agg), [colored.pts, zoneList, agg, num]);
  const maxV = Math.max(1, ...colored.pts.map((p) => p.value ?? 0));
  const pins = mode === "density" || mode === "zones" ? [] : colored.pts.map((p) => ({ lat: p.lat, lng: p.lng, color: colored.colors[p.category] ?? "#9ca3af", radius: mode === "size" ? 4 + 16 * Math.sqrt((p.value ?? 0) / maxV) : 7, label: `${p.category}${p.value != null ? ` · ${fmt(p.value)}` : ""}`, href: `/enquetes/${p.id}` }));
  const cells = mode === "density" ? densityGrid(colored.pts) : [];
  const title = mode === "zones" ? `${d.title} — ${agg === "count" ? "soumissions par zone" : `${agg === "mean" ? "moyenne" : "somme"} de ${d.columns.find((c) => c.key === num)?.label}`}` : mode === "density" ? `${d.title} — densité des enquêtes` : mode === "size" ? `${d.title} — taille selon ${d.columns.find((c) => c.key === num)?.label}` : `${d.title} — ${d.columns.find((c) => c.key === by)?.label}`;
  const legend = mode === "points" || mode === "size" ? colored.cats.map((c) => ({ color: colored.colors[c], label: c })) : mode === "zones" ? [{ color: "#e8f5ee", label: "valeur faible" }, { color: "#064e35", label: `valeur forte (${fmt(cho.max)})` }] : [{ color: "#c2410c", label: "plus foncé = plus d'enquêtes" }];
  const svg = () => mapSvg({ title, zones: d.zones, pins: mode === "density" || mode === "zones" ? [] : pins.map((p) => ({ lat: p.lat, lng: p.lng, color: p.color, r: p.radius })), legend, fills: mode === "zones" ? cho.fills : undefined });
  const png = () => { const s = svg(), img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = 1600; c.height = 1120; const g = c.getContext("2d")!; g.drawImage(img, 0, 0, 1600, 1120); c.toBlob((b) => b && download(`carte_${safe(title)}.png`, b)); }; img.src = URL.createObjectURL(new Blob([s], { type: "image/svg+xml" })); };
  const geojson = () => download(`carte_${safe(d.title)}.geojson`, new Blob([JSON.stringify({ type: "FeatureCollection", features: colored.pts.map((p) => ({ type: "Feature", properties: { id: p.id, [by]: p.category, valeur: p.value }, geometry: { type: "Point", coordinates: [p.lng, p.lat] } })) })], { type: "application/geo+json" }));
  void mapRef;
  if (!located.length) return <Empty><MapIcon className="mx-auto mb-2 text-brand-700" />Aucune soumission géolocalisée dans cette sélection.</Empty>;
  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-end gap-3 text-sm">
        <label>Type de carte<select className="input mt-1 py-2" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
          <option value="points">Points colorés par réponse</option><option value="size">Points proportionnels à une valeur</option><option value="density">Densité (carte de chaleur)</option><option value="zones">Zones colorées (choroplèthe)</option></select></label>
        {(mode === "points" || mode === "size") && <label>Couleur selon<select className="input mt-1 py-2" value={by} onChange={(e) => setBy(e.target.value)}>{cols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>}
        {(mode === "size" || (mode === "zones" && agg !== "count")) && <label>Valeur numérique<select className="input mt-1 py-2" value={num} onChange={(e) => setNum(e.target.value)}>{nums.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>}
        {mode === "zones" && <label>Mesure<select className="input mt-1 py-2" value={agg} onChange={(e) => setAgg(e.target.value as typeof agg)}><option value="count">Nombre de soumissions</option>{nums.length > 0 && <><option value="mean">Moyenne d'une valeur</option><option value="sum">Somme d'une valeur</option></>}</select></label>}
        <div className="ml-auto flex gap-2"><button className="btn-light" onClick={png}><ImageIcon size={15} />Image PNG</button><button className="btn-light" onClick={() => download(`carte_${safe(title)}.svg`, new Blob([svg()], { type: "image/svg+xml" }))}><Download size={15} />SVG</button><button className="btn-light" onClick={geojson}><Download size={15} />GeoJSON</button></div>
      </div>
      <MapView height="min(65vh, 620px)" zones={d.zones} pins={pins} cells={cells} zoneFills={mode === "zones" ? cho.fills : undefined} fitKey={`${mode}-${by}-${located.length}`} />
      <div className="flex flex-wrap gap-4 text-xs text-gray-600">{legend.map((l) => <span key={l.label} className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full" style={{ background: l.color }} />{l.label}</span>)}</div>
      {mode === "zones" && zoneList.length === 0 && <p className="text-sm text-amber-800">Définissez d'abord des zones d'intervention pour colorer les zones.</p>}
      <p className="text-xs text-gray-500">{located.length} point(s) affiché(s) sur {d.rows.length} soumission(s). Les images exportées n'incluent pas le fond de carte (pour respecter les licences OpenStreetMap et Google).</p>
    </div>
  );
}
