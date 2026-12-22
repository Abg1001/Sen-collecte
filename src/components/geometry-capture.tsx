"use client";
import { Check, Crosshair, Layers, LocateFixed, Trash2, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { average, check, fmtArea, fmtLen, KIND_LABEL, measure, type GeometryKind, type Vertex } from "@/lib/geometry";
import type { ZoneShape } from "@/lib/geo";

type Fix = { lat: number; lng: number; accuracy: number };
const BASES: Record<string, { label: string; url: string; opts: object }> = {
  osm: { label: "Plan", url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", opts: { attribution: "© OpenStreetMap" } },
  esri: { label: "Satellite", url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", opts: { attribution: "Imagery © Esri" } },
  carto: { label: "Clair", url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", opts: { subdomains: "abcd", attribution: "© OpenStreetMap © CARTO" } },
};

/**
 * Relevé d'une géométrie plein écran : point, ligne ou polygone.
 * On peut ajouter sa position GPS (avec précision affichée, ou moyennée sur 8 s), toucher la carte, déplacer ou supprimer chaque borne.
 */
export function GeometryCapture({ kind, initial = [], maxAccuracy, zones = [], title, onSave, onCancel }: {
  kind: GeometryKind; initial?: Vertex[]; maxAccuracy?: number; zones?: ZoneShape[]; title?: string; onSave: (v: Vertex[]) => void; onCancel: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const st = useRef<{ L: any; map: any; layer: any; base: any; me: any } | null>(null);
  const [verts, setVerts] = useState<Vertex[]>(initial);
  const [sel, setSel] = useState<number | null>(null);
  const [fix, setFix] = useState<Fix | null>(null);
  const [gpsError, setGpsError] = useState("");
  const [base, setBase] = useState("esri");
  const [avg, setAvg] = useState<number | null>(null);
  const samples = useRef<Fix[]>([]);
  const vref = useRef(verts); vref.current = verts;
  const fixRef = useRef(fix); fixRef.current = fix;
  const max = kind === "point" ? 1 : Infinity;

  const put = useCallback((v: Vertex) => setVerts((list) => (kind === "point" ? [v] : [...list, v])), [kind]);

  // position GPS en continu
  useEffect(() => {
    if (!navigator.geolocation) { setGpsError("GPS indisponible : touchez la carte pour placer les points."); return; }
    const id = navigator.geolocation.watchPosition((p) => {
      const f = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy * 10) / 10 };
      setFix(f); setGpsError("");
      if (samples.current) samples.current.push(f);
    }, (e) => setGpsError(e.code === 1 ? "Autorisez la position, ou touchez la carte pour placer les points." : "Position introuvable : réessayez à l'extérieur."), { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  function redraw() {
    const s = st.current;
    if (!s) return;
    const { L } = s, v = vref.current;
    s.layer.clearLayers();
    const ll = v.map((p) => [p.lat, p.lng] as [number, number]);
    if (kind === "polygon" && v.length >= 3) L.polygon(ll, { color: "#e6a017", weight: 3, fillOpacity: 0.2 }).addTo(s.layer);
    else if (v.length >= 2) L.polyline(ll, { color: "#e6a017", weight: 3, dashArray: kind === "polygon" ? "6 4" : undefined }).addTo(s.layer);
    v.forEach((p, i) => {
      const bad = maxAccuracy && p.method === "gps" && typeof p.accuracy === "number" && p.accuracy > maxAccuracy;
      const icon = L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13],
        html: `<div style="width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font:700 11px sans-serif;color:#fff;border:3px solid ${i === sel ? "#fff" : "rgba(255,255,255,.85)"};background:${bad ? "#c0392b" : i === sel ? "#1d6fd0" : "#0c7a52"};box-shadow:0 2px 6px rgba(0,0,0,.45)">${kind === "point" ? "●" : i + 1}</div>` });
      const m = L.marker([p.lat, p.lng], { icon, draggable: true }).addTo(s.layer);
      m.on("click", () => setSel(i));
      m.on("dragend", () => { const q = m.getLatLng(); setVerts((list) => list.map((x, j) => (j === i ? { lat: q.lat, lng: q.lng, method: "manual", accuracy: null, at: new Date().toISOString() } : x))); });
    });
  }

  useEffect(() => {
    let dead = false;
    import("leaflet").then((mod) => {
      const L = (mod as any).default ?? mod;
      if (dead || !box.current) return;
      const map = L.map(box.current, { zoomControl: false, maxZoom: 21 }).setView([14.72, -17.42], 12);
      let key = "esri";
      try { const k = localStorage.getItem("fond-carte"); if (k && BASES[k]) key = k; } catch {}
      setBase(key);
      const baseLayer = L.tileLayer(BASES[key].url, { maxZoom: 21, maxNativeZoom: 19, ...BASES[key].opts }).addTo(map);
      for (const z of zones) L.geoJSON({ type: "Feature", properties: {}, geometry: z.geometry }, { style: { color: z.color, weight: 2, fillOpacity: 0.06, dashArray: z.kind === "commune" ? "8 6" : undefined }, interactive: false }).addTo(map);
      st.current = { L, map, layer: L.featureGroup().addTo(map), base: baseLayer, me: L.featureGroup().addTo(map) };
      map.on("click", (e: any) => put({ lat: e.latlng.lat, lng: e.latlng.lng, method: "manual", accuracy: null, at: new Date().toISOString() }));
      const first = vref.current;
      if (first.length) { redraw(); map.fitBounds(L.latLngBounds(first.map((p) => [p.lat, p.lng])).pad(0.3), { maxZoom: 20 }); }
      else if (fixRef.current) map.setView([fixRef.current.lat, fixRef.current.lng], 19);
      setTimeout(() => map.invalidateSize(), 150);
    });
    return () => { dead = true; st.current?.map.remove(); st.current = null; };
  }, []);

  useEffect(redraw, [verts, sel]);
  // ma position sur la carte ; centrage au premier signal si rien n'est encore placé
  const centered = useRef(false);
  useEffect(() => {
    const s = st.current;
    if (!s || !fix) return;
    s.me.clearLayers();
    s.L.circle([fix.lat, fix.lng], { radius: fix.accuracy, weight: 1, color: "#1d6fd0", fillOpacity: 0.12, interactive: false }).addTo(s.me);
    s.L.circleMarker([fix.lat, fix.lng], { radius: 7, color: "#fff", weight: 3, fillColor: "#1d6fd0", fillOpacity: 1, interactive: false }).addTo(s.me);
    if (!centered.current && !vref.current.length) { centered.current = true; s.map.setView([fix.lat, fix.lng], 19); }
  }, [fix]);
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    s.map.removeLayer(s.base);
    s.base = s.L.tileLayer(BASES[base].url, { maxZoom: 21, maxNativeZoom: 19, ...BASES[base].opts }).addTo(s.map).bringToBack();
    try { localStorage.setItem("fond-carte", base); } catch {}
  }, [base]);

  const tooRough = !!(fix && maxAccuracy && fix.accuracy > maxAccuracy);
  const addGps = () => { if (fix) put({ lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, method: "gps", at: new Date().toISOString() }); };
  function startAverage() {
    samples.current = []; setAvg(0);
    let n = 0;
    const t = setInterval(() => {
      n++; setAvg(n);
      if (n >= 8) {
        clearInterval(t);
        const good = samples.current.filter((s) => !maxAccuracy || s.accuracy <= maxAccuracy * 2);
        const use = good.length >= 3 ? good : samples.current;
        if (use.length) put(average(use)); else setGpsError("Aucun signal reçu pendant la mesure.");
        setAvg(null);
      }
    }, 1000);
  }
  const recenter = () => { if (fix && st.current) st.current.map.setView([fix.lat, fix.lng], Math.max(st.current.map.getZoom(), 19)); };
  const problem = verts.length ? check({ kind, vertices: verts }, { maxAccuracy }) : null;
  const m = measure({ kind, vertices: verts });
  const canSave = verts.length > 0 && !problem;

  return (
    <div role="dialog" aria-label="Relevé de géométrie" className="fixed inset-0 z-50 flex flex-col bg-white">
      <header className="contours flex items-center gap-3 px-4 py-3 text-white">
        <button aria-label="Fermer" onClick={onCancel} className="cursor-pointer"><X /></button>
        <div className="mr-auto min-w-0"><p className="truncate font-semibold">{title ?? "Relevé de géométrie"}</p><p className="truncate text-xs text-white/75">{KIND_LABEL[kind]}</p></div>
        <button className="btn-light py-1.5 text-ink!" disabled={!canSave} onClick={() => onSave(verts)}><Check size={16} />Enregistrer</button>
      </header>
      <div className="relative min-h-0 flex-1">
        <div ref={box} className="absolute inset-0" />
        <div className="absolute top-3 right-3 z-[1000] flex flex-col gap-1.5">
          <div className="flex overflow-hidden rounded-xl border border-white/70 bg-white/85 text-xs font-semibold shadow-lg backdrop-blur" role="group" aria-label="Fond de carte">
            <span className="grid place-items-center px-2 text-gray-500"><Layers size={14} /></span>
            {Object.entries(BASES).map(([k, b]) => <button key={k} onClick={() => setBase(k)} className={`cursor-pointer px-2.5 py-1.5 ${base === k ? "bg-brand-700 text-white" : ""}`}>{b.label}</button>)}
          </div>
          <button aria-label="Centrer sur ma position" onClick={recenter} className="grid h-10 w-10 cursor-pointer place-items-center self-end rounded-full border border-white/70 bg-white/90 shadow-lg"><Crosshair size={18} /></button>
        </div>
      </div>
      <div className="space-y-2 border-t border-line bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
          <span>{fix ? <>GPS <strong className={tooRough ? "text-red-700" : "text-brand-700"}>± {fix.accuracy} m</strong></> : gpsError || "Recherche du signal GPS…"}</span>
          <span>{kind === "point" ? (verts.length ? "Point placé" : "Aucun point") : `${verts.length} point(s)`}</span>
          {m.areaM2 != null && <span><strong>{fmtArea(m.areaM2)}</strong> · périmètre {fmtLen(m.perimeterM!)}</span>}
          {m.lengthM != null && <span>Longueur <strong>{fmtLen(m.lengthM)}</strong></span>}
          {m.accuracyMean != null && <span>précision moy. {m.accuracyMean} m</span>}
        </div>
        {tooRough && <p className="text-xs text-red-700">Précision insuffisante (exigée : {maxAccuracy} m). Attendez un meilleur signal ou touchez la carte pour placer le point sur l'image satellite.</p>}
        {problem && <p role="alert" className="text-sm font-medium text-red-700">{problem}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button className="btn" onClick={addGps} disabled={!fix || tooRough || avg !== null}><LocateFixed size={17} />{kind === "point" ? "Ma position" : kind === "polygon" ? "Ajouter une borne ici" : "Ajouter ce point"}</button>
          <button className="btn-light" onClick={startAverage} disabled={!fix || avg !== null}>{avg !== null ? `Mesure… ${avg}/8 s` : "Moyenner (8 s)"}</button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button className="btn-light" disabled={!verts.length} onClick={() => { setVerts((l) => l.slice(0, -1)); setSel(null); }}><Undo2 size={16} />Annuler</button>
          <button className="btn-light text-red-700" disabled={sel === null} onClick={() => { setVerts((l) => l.filter((_, i) => i !== sel)); setSel(null); }}><Trash2 size={16} />Retirer</button>
          <button className="btn-light" disabled={!verts.length} onClick={() => { if (confirm("Effacer tous les points ?")) { setVerts([]); setSel(null); } }}>Tout effacer</button>
        </div>
        <p className="text-[11px] text-gray-500">Touchez la carte pour placer un point, glissez un point pour le déplacer, touchez-le puis « Retirer » pour le supprimer. {max === 1 ? "" : "Au moins " + (kind === "line" ? "2 points" : "3 bornes") + "."}</p>
      </div>
    </div>
  );
}
