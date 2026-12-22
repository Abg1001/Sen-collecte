"use client";
import { Bike, Car, Footprints, LocateFixed, MapPinned, Navigation, PenLine, Route as RouteIcon, X } from "lucide-react";
import { useState } from "react";
import type { ZoneShape } from "@/lib/geo";
import { centroid, distance, fmtArea, fmtLen, KIND_LABEL, measure, type GeometryKind, type Vertex } from "@/lib/geometry";
import type { Downloaded, Draft } from "@/lib/local";
import type { Itinerary, Mode } from "@/lib/routing";
import { api } from "./forms-admin";
import { GeometryCapture } from "./geometry-capture";
import { MapView, type Pin } from "./map";
import { Empty } from "./ui";

type Pos = { lat: number; lng: number; accuracy?: number | null } | null;
type Place = { lat: number; lng: number; label: string };
const MODES: [Mode, string, typeof Car][] = [["car", "Voiture", Car], ["bike", "Vélo / moto", Bike], ["foot", "À pied", Footprints]];
const minutes = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`);

/** Onglet Carte de l'agent : position, fond de carte, géométrie (ajout / modification puis enquête), itinéraire routier. */
export function AgentMap({ zones, pos, pins, forms, drafts, onLocate, onNewWithGeometry, onEditGeometry }: {
  zones: ZoneShape[]; pos: Pos; pins: Pin[]; forms: Downloaded[]; drafts: Draft[]; onLocate: () => void;
  onNewWithGeometry: (form: Downloaded, kind: GeometryKind, vertices: Vertex[]) => void; onEditGeometry: (draft: Draft, vertices: Vertex[]) => void;
}) {
  const [panel, setPanel] = useState<"" | "geo" | "route">("");
  const [focus, setFocus] = useState<{ n: number; points: [number, number][] }>({ n: 0, points: [] });
  const [capture, setCapture] = useState<{ kind: GeometryKind; initial: Vertex[]; max?: number; title: string; done: (v: Vertex[]) => void }>();
  const [formId, setFormId] = useState("");
  const [kindFree, setKindFree] = useState<GeometryKind>("polygon");
  // itinéraire
  const [mode, setMode] = useState<Mode>("car");
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [picking, setPicking] = useState<"" | "from" | "to">("");
  const [trip, setTrip] = useState<Itinerary | null>(null);
  const [tripNote, setTripNote] = useState("");
  const [busy, setBusy] = useState(false);

  const locate = () => { onLocate(); if (pos) setFocus((f) => ({ n: f.n + 1, points: [[pos.lat, pos.lng]] })); };
  const here: Place | null = pos ? { lat: pos.lat, lng: pos.lng, label: "Ma position" } : null;
  const withGeo = drafts.filter((d) => d.geometry?.vertices.length);
  const chosen = forms.find((f) => f.formId === formId) ?? forms[0];
  const setting = chosen?.definition.geometry ?? undefined;

  function pick(lat: number, lng: number) {
    if (picking === "from") setFrom({ lat, lng, label: "Départ choisi" });
    else if (picking === "to") setTo({ lat, lng, label: "Arrivée choisie" });
    else return;
    setPicking("");
    setTrip(null);
  }
  async function go() {
    const a = from ?? here, b = to;
    if (!a || !b) { setTripNote("Choisissez un départ (ou activez votre position) et une arrivée."); return; }
    setBusy(true); setTripNote(""); setTrip(null);
    try {
      const r: Itinerary = await api(`/api/v1/map/route?from=${a.lat},${a.lng}&to=${b.lat},${b.lng}&mode=${mode}`);
      setTrip(r); setFocus((f) => ({ n: f.n + 1, points: r.line.length > 1 ? r.line : [[a.lat, a.lng], [b.lat, b.lng]] }));
    } catch (e) {
      // sans réseau ou service indisponible : ligne droite et distance à vol d'oiseau
      const d = Math.round(distance(a, b));
      setTrip({ distance: d, duration: Math.round(d / (mode === "foot" ? 1.3 : mode === "bike" ? 4 : 8)), line: [[a.lat, a.lng], [b.lat, b.lng]], steps: [], source: "ligne droite" });
      setTripNote(`${(e as Error).message || "Itinéraire indisponible"} — ligne droite affichée (à vol d'oiseau).`);
      setFocus((f) => ({ n: f.n + 1, points: [[a.lat, a.lng], [b.lat, b.lng]] }));
    }
    setBusy(false);
  }
  const routePins: Pin[] = [...pins,
    ...(from ? [{ lat: from.lat, lng: from.lng, label: "Départ", color: "#0c7a52", radius: 10 }] : []),
    ...(to ? [{ lat: to.lat, lng: to.lng, label: "Arrivée", color: "#c0392b", radius: 10 }] : []),
    ...withGeo.map((d) => { const c = centroid(d.geometry!.vertices); return { lat: c.lat, lng: c.lng, label: `${d.definition.title} (brouillon)`, color: "#e6a017" }; })];

  return (
    <div className="space-y-3">
      <div className="relative">
        <MapView height="52vh" zones={zones} me={pos} pins={routePins} track={trip?.line} onPick={picking ? pick : undefined} focus={focus} fitKey={`${zones.length}-${pins.length}`} />
        <button aria-label="Ma position" onClick={locate} className="absolute bottom-3 left-3 z-[500] grid h-11 w-11 cursor-pointer place-items-center rounded-full border border-white/70 bg-white/90 text-brand-700 shadow-lg"><LocateFixed size={20} /></button>
        {picking && <p className="absolute top-3 left-3 z-[500] rounded-xl bg-ink/85 px-3 py-1.5 text-xs font-semibold text-white">Touchez la carte pour choisir {picking === "from" ? "le départ" : "l'arrivée"}</p>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <button className="btn-light" onClick={locate}><LocateFixed size={16} />Position</button>
        <button className={panel === "geo" ? "btn" : "btn-light"} onClick={() => setPanel(panel === "geo" ? "" : "geo")}><PenLine size={16} />Géométrie</button>
        <button className={panel === "route" ? "btn" : "btn-light"} onClick={() => setPanel(panel === "route" ? "" : "route")}><RouteIcon size={16} />Itinéraire</button>
      </div>

      {panel === "geo" && (
        <div className="card space-y-3" data-testid="geo-panel">
          <p className="font-display font-bold">Relever une géométrie puis lancer l'enquête</p>
          {forms.length === 0 ? <Empty icon={MapPinned} title="Aucun formulaire">Téléchargez vos formulaires depuis l'onglet Collecter.</Empty> : <>
            <select aria-label="Formulaire" className="input" value={chosen?.formId} onChange={(e) => setFormId(e.target.value)}>{forms.map((f) => <option key={f.formId} value={f.formId}>{f.definition.title}{f.definition.geometry ? ` — ${KIND_LABEL[f.definition.geometry.kind]}` : ""}</option>)}</select>
            {!setting && <select aria-label="Type de géométrie" className="input" value={kindFree} onChange={(e) => setKindFree(e.target.value as GeometryKind)}>{(Object.keys(KIND_LABEL) as GeometryKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>}
            <button className="btn w-full" onClick={() => { const kind = setting?.kind ?? kindFree; setCapture({ kind, initial: [], max: setting?.maxAccuracy, title: chosen.definition.title, done: (v) => { setCapture(undefined); onNewWithGeometry(chosen, kind, v); } }); }}>
              <PenLine size={17} />Relever la géométrie et commencer l'enquête</button>
          </>}
          {withGeo.length > 0 && <div className="space-y-2 border-t border-line pt-3">
            <p className="text-sm font-semibold">Modifier une géométrie existante</p>
            {withGeo.map((d) => { const m = measure(d.geometry!); return (
              <button key={d.clientUuid} className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-line p-2.5 text-left text-sm" onClick={() => setCapture({ kind: d.geometry!.kind, initial: d.geometry!.vertices, max: d.definition.geometry?.maxAccuracy, title: d.definition.title,
                done: (v) => { setCapture(undefined); onEditGeometry(d, v); } })}>
                <span className="mr-auto min-w-0"><strong className="block truncate">{d.definition.title}</strong><span className="text-xs text-gray-500">{KIND_LABEL[d.geometry!.kind]}{m.areaM2 != null ? ` · ${fmtArea(m.areaM2)}` : ""}{m.lengthM != null ? ` · ${fmtLen(m.lengthM)}` : ""}</span></span>
                <span className="badge bg-brand-50 text-brand-800">Modifier</span>
              </button>); })}
          </div>}
        </div>)}

      {panel === "route" && (
        <div className="card space-y-3" data-testid="route-panel">
          <p className="font-display font-bold">Itinéraire</p>
          <div className="flex gap-1.5">{MODES.map(([k, l, Icon]) => <button key={k} onClick={() => { setMode(k); setTrip(null); }} className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-sm font-semibold ${mode === k ? "border-brand-700 bg-brand-700 text-white" : "border-line bg-white"}`}><Icon size={16} />{l}</button>)}</div>
          <div className="grid gap-2 text-sm">
            <div className="flex items-center gap-2"><i className="h-3 w-3 rounded-full bg-brand-600" /><span className="mr-auto truncate">{from ? from.label : here ? "Ma position (départ)" : "Départ : activez la position"}</span>
              <button className="btn-light py-1" onClick={() => { setFrom(null); setTrip(null); }} disabled={!from}>Ma position</button><button className="btn-light py-1" onClick={() => setPicking("from")}>Sur la carte</button></div>
            <div className="flex items-center gap-2"><i className="h-3 w-3 rounded-full bg-red-600" /><span className="mr-auto truncate">{to ? to.label : "Arrivée : choisissez un point"}</span>
              <button className="btn-light py-1" onClick={() => setPicking("to")}>Sur la carte</button></div>
            {pins.length > 0 && <select aria-label="Aller vers une enquête" className="input" value="" onChange={(e) => { const p = pins[Number(e.target.value)]; if (p) { setTo({ lat: p.lat, lng: p.lng, label: p.label ?? "Enquête" }); setTrip(null); } }}>
              <option value="">Aller vers une de mes enquêtes…</option>{pins.map((p, i) => <option key={i} value={i}>{p.label}</option>)}</select>}
          </div>
          <button className="btn w-full" onClick={go} disabled={busy || !to}><Navigation size={17} />{busy ? "Calcul…" : "Tracer l'itinéraire"}</button>
          {tripNote && <p role="status" className="text-sm text-amber-800">{tripNote}</p>}
          {trip && <div data-testid="trip">
            <p className="font-display text-lg font-extrabold">{fmtLen(trip.distance)} · {minutes(trip.duration)}</p>
            {trip.steps.length > 0 && <ol className="mt-2 max-h-56 space-y-1.5 overflow-y-auto text-sm">{trip.steps.map((s, i) => <li key={i} className="flex gap-2 rounded-lg bg-gray-50 p-2"><span className="mr-auto">{s.text}</span><span className="shrink-0 text-xs text-gray-500">{s.distance ? fmtLen(s.distance) : ""}</span></li>)}</ol>}
            <button className="btn-light mt-2" onClick={() => { setTrip(null); setTo(null); setFrom(null); }}><X size={15} />Effacer l'itinéraire</button>
          </div>}
        </div>)}

      {capture && <GeometryCapture kind={capture.kind} initial={capture.initial} maxAccuracy={capture.max} zones={zones} title={capture.title} onCancel={() => setCapture(undefined)} onSave={capture.done} />}
    </div>
  );
}
