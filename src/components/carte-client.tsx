"use client";
import { useMemo, useState } from "react";
import { MapView } from "./map";
import { zoneAt, type ZoneShape } from "@/lib/geo";

export type Point = { id: string; lat: number; lng: number; status: string; agent: string; form: string; at: string; accuracy: number | null };
const COLORS: Record<string, [string, string]> = {
  submitted: ["#1d6fd0", "À vérifier"], pending_review: ["#1d6fd0", "À vérifier"], approved: ["#0c7a52", "Validée"],
  rejected: ["#c0392b", "Rejetée"], to_correct: ["#e6a017", "À corriger"],
};

export function CarteClient({ zones, points }: { zones: ZoneShape[]; points: Point[] }) {
  const [status, setStatus] = useState("all");
  const [zoneId, setZoneId] = useState("all");
  const shown = useMemo(() => points.filter((p) => (status === "all" || COLORS[p.status]?.[1] === status) && (zoneId === "all" || zoneAt(p.lat, p.lng, zones)?.id === zoneId)), [points, status, zoneId, zones]);
  const outside = zones.length ? shown.filter((p) => !zoneAt(p.lat, p.lng, zones)).length : 0;
  const legend = [...new Set(Object.values(COLORS).map((c) => c[1]))];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Statut" className="input w-auto py-2" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">Tous les statuts</option>{legend.map((l) => <option key={l}>{l}</option>)}
        </select>
        <select aria-label="Zone" className="input w-auto py-2" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
          <option value="all">Toutes les zones</option>{zones.filter((z) => z.kind === "zone").map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </select>
        <p className="ml-auto text-sm text-gray-600">{shown.length} point(s){outside > 0 && <span className="ml-2 badge bg-amber-100 text-amber-800">{outside} hors zone</span>}</p>
      </div>
      <MapView height="min(72vh, 680px)" zones={zones}
        pins={shown.map((p) => ({ lat: p.lat, lng: p.lng, accuracy: p.accuracy, color: COLORS[p.status]?.[0], href: `/enquetes/${p.id}`, label: `${p.form} · ${p.agent} · ${COLORS[p.status]?.[1] ?? p.status}` }))}
        fitKey={`${status}|${zoneId}|${points.length}`} />
      <div className="flex flex-wrap gap-4 text-xs text-gray-600">
        {legend.map((l) => <span key={l} className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full" style={{ background: Object.values(COLORS).find((c) => c[1] === l)![0] }} />{l}</span>)}
      </div>
    </div>
  );
}
