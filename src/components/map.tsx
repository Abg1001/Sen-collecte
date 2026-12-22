"use client";
import { useEffect, useRef } from "react";
import type { ZoneShape } from "@/lib/geo";

export type Pin = { lat: number; lng: number; label?: string; href?: string; color?: string; accuracy?: number | null; radius?: number };
export type Cell = { s: number; w: number; n: number; e: number; color: string; opacity: number; label?: string };
type Props = {
  pins?: Pin[]; cells?: Cell[]; zoneFills?: Record<string, { color: string; label: string }>; zones?: ZoneShape[]; selectedZone?: string; onZoneClick?: (id: string) => void;
  draft?: [number, number][]; // [lat, lng] en cours de dessin
  me?: { lat: number; lng: number; accuracy?: number | null } | null; track?: [number, number][];
  onPick?: (lat: number, lng: number) => void; focus?: { n: number; points: [number, number][] }; height?: number | string; fitKey?: string; className?: string;
};

let cfg: Promise<{ google: boolean }> | undefined;
const baseConfig = () => (cfg ??= fetch("/api/v1/map/config").then((r) => (r.ok ? r.json() : { google: false })).catch(() => ({ google: false })));

/** Carte OpenStreetMap avec zones, points, position de l'utilisateur et dessin d'un polygone. */
export function MapView({ pins = [], cells = [], zoneFills, zones = [], selectedZone, onZoneClick, draft, me, track, onPick, focus, height = 280, fitKey, className = "" }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const st = useRef<{ L: any; map: any; zones: any; pins: any; draft: any; me: any } | null>(null);
  const latest = useRef({ cells, zoneFills, pins, zones, selectedZone, onZoneClick, draft, me, track, onPick, fitKey });
  latest.current = { cells, zoneFills, pins, zones, selectedZone, onZoneClick, draft, me, track, onPick, fitKey };
  const fitted = useRef("");

  function draw() {
    const s = st.current;
    if (!s) return;
    const { L } = s, c = latest.current;
    s.zones.clearLayers(); s.pins.clearLayers(); s.draft.clearLayers(); s.me.clearLayers();
    for (const k of c.cells) L.rectangle([[k.s, k.w], [k.n, k.e]], { stroke: false, fillColor: k.color, fillOpacity: k.opacity }).bindTooltip(k.label ?? "").addTo(s.zones);
    for (const z of c.zones) {
      const selected = z.id === c.selectedZone;
      const fill = c.zoneFills?.[z.id];
      const layer = L.geoJSON({ type: "Feature", properties: {}, geometry: z.geometry }, {
        style: { color: z.color, weight: selected ? 4 : z.kind === "commune" ? 3 : 2, fillColor: fill?.color ?? z.color, fillOpacity: fill ? 0.7 : z.kind === "commune" ? 0 : selected ? 0.3 : 0.14, dashArray: z.kind === "commune" ? "8 6" : undefined },
      }).addTo(s.zones);
      layer.bindTooltip(fill ? `${z.name} : ${fill.label}` : z.name, { sticky: true });
      if (c.onZoneClick) layer.on("click", (e: any) => { L.DomEvent.stopPropagation(e); c.onZoneClick!(z.id); });
    }
    for (const p of c.pins) {
      const m = L.circleMarker([p.lat, p.lng], { radius: p.radius ?? 8, color: "#fff", weight: 2, fillColor: p.color ?? "#1d6fd0", fillOpacity: 1 }).addTo(s.pins);
      if (p.accuracy) L.circle([p.lat, p.lng], { radius: p.accuracy, weight: 1, color: p.color ?? "#1d6fd0", fillOpacity: 0.08 }).addTo(s.pins);
      if (p.label) {
        const a = document.createElement(p.href ? "a" : "span");
        a.textContent = p.label;
        if (p.href) { (a as HTMLAnchorElement).href = p.href; a.style.fontWeight = "600"; }
        m.bindPopup(a);
      }
    }
    if (c.draft?.length) {
      if (c.draft.length > 2) L.polygon(c.draft, { color: "#1d6fd0", weight: 3, fillOpacity: 0.15, dashArray: "6 4" }).addTo(s.draft);
      else L.polyline(c.draft, { color: "#1d6fd0", weight: 3 }).addTo(s.draft);
      c.draft.forEach((pt, i) => L.circleMarker(pt, { radius: i === 0 ? 7 : 5, color: "#fff", weight: 2, fillColor: i === 0 ? "#e6a017" : "#1d6fd0", fillOpacity: 1 }).addTo(s.draft));
    }
    if (c.track && c.track.length > 1) L.polyline(c.track, { color: "#1d6fd0", weight: 3, opacity: 0.7 }).addTo(s.draft);
    if (c.me) {
      if (c.me.accuracy) L.circle([c.me.lat, c.me.lng], { radius: c.me.accuracy, weight: 1, color: "#1d6fd0", fillOpacity: 0.1 }).addTo(s.me);
      L.circleMarker([c.me.lat, c.me.lng], { radius: 9, color: "#fff", weight: 3, fillColor: "#1d6fd0", fillOpacity: 1 }).addTo(s.me).bindTooltip("Vous êtes ici");
    }
    const key = c.fitKey ?? JSON.stringify([c.zones.map((z) => z.id), c.pins.length]);
    if (fitted.current !== key) {
      fitted.current = key;
      const group = L.featureGroup([s.zones, s.pins]);
      const b = group.getBounds();
      if (b.isValid()) s.map.fitBounds(b.pad(0.15), { maxZoom: 17 });
      else if (c.me) s.map.setView([c.me.lat, c.me.lng], 16);
    }
  }

  useEffect(() => {
    let dead = false;
    import("leaflet").then((mod) => {
      const L = (mod as any).default ?? mod;
      if (dead || !box.current) return;
      const map = L.map(box.current, { zoomControl: true }).setView([14.72, -17.42], 12); // Dakar
      const mk = (url: string, o: object) => L.tileLayer(url, { maxZoom: 19, ...o });
      const bases: Record<string, { label: string; hint: string; layer: any; swatch: string }> = {
        osm: { label: "Plan", hint: "OpenStreetMap", swatch: "linear-gradient(135deg,#e8e0c8,#c9dcb3 55%,#a9cfe5)", layer: mk("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap" }) },
        carto: { label: "Clair", hint: "Carto", swatch: "linear-gradient(135deg,#f4f4f4,#dfe3e6 60%,#cfd8dc)", layer: mk("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", { subdomains: "abcd", attribution: "© OpenStreetMap © CARTO" }) },
        esri: { label: "Satellite", hint: "Esri", swatch: "linear-gradient(135deg,#3b5a2c,#6b7d4a 50%,#2a4a3a)", layer: mk("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { attribution: "Imagery © Esri, Maxar, Earthstar Geographics" }) },
      };
      const names = L.layerGroup([mk("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { attribution: "© Esri" })]);
      let current = "osm";
      try { current = localStorage.getItem("fond-carte") || "osm"; } catch {}
      if (!bases[current]) current = "osm";
      bases[current].layer.addTo(map);
      const panel = L.control({ position: "topright" });
      panel.onAdd = () => {
        const el = L.DomUtil.create("div", "fonds");
        L.DomEvent.disableClickPropagation(el);
        const render = () => {
          el.innerHTML = `<p class="fonds-t">Fond de carte</p><div class="fonds-g">${Object.entries(bases).map(([k, b]) => `<button type="button" data-k="${k}" class="${k === current ? "on" : ""}"><i style="background:${b.swatch}"></i><span>${b.label}</span></button>`).join("")}</div>
            <label class="fonds-o"><input type="checkbox" ${map.hasLayer(names) ? "checked" : ""} data-names>Noms de lieux</label>`;
          el.querySelectorAll("button").forEach((btn: Element) => btn.addEventListener("click", () => {
            const k = (btn as HTMLElement).dataset.k!;
            for (const b of Object.values(bases)) map.removeLayer(b.layer);
            if (googleLayer) map.removeLayer(googleLayer);
            current = k; (k === "google" ? googleLayer : bases[k].layer).addTo(map);
            try { localStorage.setItem("fond-carte", k); } catch {}
            render();
          }));
          el.querySelector("[data-names]")!.addEventListener("change", (e: Event) => { (e.target as HTMLInputElement).checked ? names.addTo(map) : map.removeLayer(names); });
        };
        render(); (el as any)._render = render;
        return el;
      };
      let googleLayer: any;
      panel.addTo(map);
      if (current === "esri") names.addTo(map);
      baseConfig().then((c) => {
        if (dead || !c.google) return;
        googleLayer = L.tileLayer("/api/v1/map/tiles/{z}/{x}/{y}", { maxZoom: 21, attribution: "© Google" });
        bases.google = { label: "Google", hint: "Satellite Google", swatch: "linear-gradient(135deg,#1f3b57,#4a6a8a 55%,#2d4d3a)", layer: googleLayer };
        const el = panel.getContainer(); (el as any)._render?.();
        try { if (localStorage.getItem("fond-carte") === "google") { for (const b of Object.values(bases)) if (b.layer !== googleLayer) map.removeLayer(b.layer); googleLayer.addTo(map); current = "google"; (el as any)._render?.(); } } catch {}
      });
      map.on("click", (e: any) => latest.current.onPick?.(e.latlng.lat, e.latlng.lng));
      st.current = { L, map, zones: L.featureGroup().addTo(map), pins: L.featureGroup().addTo(map), draft: L.featureGroup().addTo(map), me: L.featureGroup().addTo(map) };
      draw();
      setTimeout(() => map.invalidateSize(), 200);
    });
    return () => { dead = true; st.current?.map.remove(); st.current = null; fitted.current = ""; };
  }, []);
  const focused = useRef(0);
  useEffect(() => {
    const s = st.current;
    if (!s || !focus || focus.n === focused.current || !focus.points.length) return;
    focused.current = focus.n;
    if (focus.points.length === 1) s.map.setView(focus.points[0], Math.max(s.map.getZoom(), 17));
    else s.map.fitBounds(focus.points, { padding: [30, 30], maxZoom: 18 });
  }, [focus?.n, focus?.points.length]);
  useEffect(draw, [JSON.stringify([pins, cells, zoneFills, zones.map((z) => [z.id, z.color, z.name]), selectedZone, draft, me, track, fitKey])]);
  return <div ref={box} style={{ height }} className={`w-full overflow-hidden rounded-2xl border border-gray-200 bg-[#e6ede8] ${className}`} />;
}
