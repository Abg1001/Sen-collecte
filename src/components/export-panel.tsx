"use client";
import { Download, FileArchive, FileSpreadsheet, FileText, Globe, Layers, MapPinned } from "lucide-react";
import { useEffect, useState } from "react";

type Form = { id: string; title: string; group: string | null; n: number };
type Agent = { id: string; name: string; tenant_id: string };
const FORMATS = [
  { id: "xlsx", label: "Excel", ext: ".xlsx", icon: FileSpreadsheet, help: "Soumissions, répétitions et dictionnaire des variables" },
  { id: "csv", label: "CSV", ext: ".csv", icon: FileText, help: "Séparateur « ; », ouvert directement par Excel" },
  { id: "geojson", label: "GeoJSON", ext: ".geojson", icon: Globe, help: "Points d'enquête, lisible dans QGIS, Leaflet, geojson.io" },
  { id: "gpkg", label: "GeoPackage", ext: ".gpkg", icon: Layers, help: "Couche de points pour QGIS / ArcGIS (recommandé)" },
  { id: "shp", label: "Shapefile", ext: ".zip", icon: MapPinned, help: "shp + dbf + prj en WGS84, noms de champs ≤ 10 caractères" },
  { id: "zip", label: "Archive complète", ext: ".zip", icon: FileArchive, help: "Tous les formats ci-dessus + photos et fichiers joints" },
] as const;

export function ExportPanel({ forms, agents }: { forms: Form[]; agents: Agent[] }) {
  const [formId, setFormId] = useState(forms[0]?.id ?? "");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [agentId, setAgentId] = useState("");
  const [media, setMedia] = useState(true);
  const [count, setCount] = useState<{ count: number; located: number } | null>(null);
  const params = (format: string) => new URLSearchParams({ format, formId, ...(status && { status }), ...(from && { from }), ...(to && { to }), ...(agentId && { agentId }), ...(format === "zip" && !media && { media: "0" }) });
  useEffect(() => {
    if (!formId) return;
    let live = true;
    setCount(null);
    fetch(`/api/v1/exports?${params("count")}`).then((r) => r.json()).then((c) => live && setCount(c)).catch(() => {});
    return () => { live = false; };
  }, [formId, status, from, to, agentId]); // eslint-disable-line react-hooks/exhaustive-deps
  const form = forms.find((f) => f.id === formId);
  const people = agents.filter((a) => !form?.group || true);
  return (
    <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
      <div className="card space-y-3 self-start">
        <h2 className="font-semibold">1. Que voulez-vous exporter ?</h2>
        <label className="block text-sm font-medium">Formulaire
          <select className="input mt-1 py-2" value={formId} onChange={(e) => setFormId(e.target.value)}>{forms.map((f) => <option key={f.id} value={f.id}>{f.title}{f.group ? ` — ${f.group}` : ""} ({f.n})</option>)}</select></label>
        <label className="block text-sm font-medium">Statut
          <select className="input mt-1 py-2" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Tous</option><option value="approved">Validées</option><option value="submitted">En vérification</option><option value="to_correct">À corriger</option><option value="rejected">Non validées</option></select></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-sm font-medium">Du<input type="date" className="input mt-1 py-2" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="block text-sm font-medium">Au<input type="date" className="input mt-1 py-2" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        <label className="block text-sm font-medium">Enquêteur
          <select className="input mt-1 py-2" value={agentId} onChange={(e) => setAgentId(e.target.value)}><option value="">Tous</option>{people.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={media} onChange={(e) => setMedia(e.target.checked)} />Inclure les photos dans l'archive complète</label>
        <p className="rounded-xl bg-brand-50 p-3 text-sm" aria-live="polite">{count ? <><strong>{count.count}</strong> soumission(s), dont <strong>{count.located}</strong> avec position GPS.</> : "Calcul…"}</p>
      </div>
      <div>
        <h2 className="mb-3 font-semibold">2. Choisissez le format</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {FORMATS.map(({ id, label, ext, icon: Icon, help }) => (
            <a key={id} href={formId && count?.count ? `/api/v1/exports?${params(id)}` : undefined} aria-disabled={!count?.count} download
              className={`card flex flex-col gap-2 transition ${count?.count ? "cursor-pointer hover:border-brand-500 hover:shadow-md" : "pointer-events-none opacity-50"}`}>
              <span className="flex items-center gap-2"><span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-100 text-brand-800"><Icon size={20} /></span>
                <span className="font-semibold">{label}</span><span className="ml-auto text-xs text-gray-400">{ext}</span></span>
              <span className="text-xs text-gray-500">{help}</span>
              <span className="mt-auto flex items-center gap-1 text-sm font-medium text-brand-700"><Download size={15} />Télécharger</span>
            </a>))}
        </div>
        <p className="mt-4 text-xs text-gray-500">Les positions sont en WGS 84 (EPSG:4326). Dans QGIS : Couche › Ajouter une couche › vecteur, puis choisissez le fichier .gpkg, .geojson ou .shp. Chaque export est enregistré dans le journal.</p>
      </div>
    </div>
  );
}
