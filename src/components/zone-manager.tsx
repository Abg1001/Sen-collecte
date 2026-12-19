"use client";
import { Check, FileUp, MapPin, PenLine, Plus, Trash2, Undo2, Users, X } from "lucide-react";
import { useMemo, useState } from "react";
import { areaKm2, cleanGeometry, polygonsFrom, zoneColor, type ZoneShape } from "@/lib/geo";
import { api } from "./forms-admin";
import { MapView, type Pin } from "./map";
import { Empty } from "./ui";

type Agent = { id: string; name: string };
type Zone = ZoneShape & { n: number };
type Draft = { name: string; kind: "zone" | "commune"; color: string; geometry: any; agentIds: string[] };

const input = "input py-2";

export function ZoneManager({ zones, agents, pins, groupId, groupName }: { zones: Zone[]; agents: Agent[]; pins: Pin[]; groupId?: string; groupName?: string }) {
  const [selected, setSelected] = useState<string>();
  const [drawing, setDrawing] = useState<[number, number][] | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]); // zones prêtes à être enregistrées (dessin ou import)
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sel = zones.find((z) => z.id === selected);
  const agentName = (id: string) => agents.find((a) => a.id === id)?.name ?? "—";
  const preview = useMemo(() => drafts.map((d, i) => ({ id: `draft-${i}`, name: d.name, kind: d.kind, color: d.color, geometry: d.geometry }) as ZoneShape), [drafts]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const reload = () => window.location.reload();

  async function importFile(file?: File) {
    if (!file) return;
    setError("");
    try {
      const name = file.name.toLowerCase();
      let json: any;
      if (name.endsWith(".zip")) {
        const { default: shp } = await import("shpjs");
        json = await shp(await file.arrayBuffer());
        if (Array.isArray(json)) json = { type: "FeatureCollection", features: json.flatMap((c: any) => c.features) };
      } else json = JSON.parse(await file.text());
      const found = polygonsFrom(json);
      if (!found.length) throw new Error("Aucun polygone trouvé dans ce fichier.");
      const next: Draft[] = [];
      for (const [i, p] of found.entries()) {
        const geo = cleanGeometry(p.geometry);
        if (!geo.ok) throw new Error(`${p.name} : ${geo.error}`);
        next.push({ name: p.name, kind: "zone", color: zoneColor(zones.length + drafts.length + i), geometry: geo.geometry, agentIds: [] });
      }
      setDrafts([...drafts, ...next]);
    } catch (e) {
      setError(e instanceof SyntaxError ? "Fichier illisible : utilisez un GeoJSON ou un Shapefile compressé (.zip)." : (e as Error).message);
    }
  }
  const finishDrawing = () => {
    if (!drawing || drawing.length < 3) return setError("Placez au moins 3 points sur la carte.");
    const ring = [...drawing.map(([lat, lng]) => [lng, lat]), [drawing[0][1], drawing[0][0]]];
    setDrafts([...drafts, { name: `Zone ${zones.length + drafts.length + 1}`, kind: "zone", color: zoneColor(zones.length + drafts.length), geometry: { type: "Polygon", coordinates: [ring] }, agentIds: [] }]);
    setDrawing(null);
  };
  const save = () => run(async () => {
    await api("/api/v1/zones", "POST", { groupId, zones: drafts });
    reload();
  });
  const patch = (id: string, data: object) => run(async () => { await api(`/api/v1/zones/${id}`, "PATCH", data); reload(); });
  const setDraft = (i: number, d: Partial<Draft>) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, ...d } : x)));

  return (
    <div className="grid gap-4 xl:grid-cols-[22rem_1fr]">
      <div className="order-2 space-y-3 xl:order-1">
        <div className="card space-y-2">
          <div className="flex flex-wrap gap-2">
            <button className={drawing ? "btn" : "btn-light"} onClick={() => { setDrawing(drawing ? null : []); setSelected(undefined); }}><PenLine size={16} />{drawing ? "Annuler le dessin" : "Dessiner une zone"}</button>
            <label className="btn-light"><FileUp size={16} />Importer<input type="file" className="sr-only" aria-label="Importer des limites" accept=".geojson,.json,.zip" onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ""; }} /></label>
          </div>
          <p className="text-xs text-gray-500">Importez un GeoJSON ou un Shapefile compressé (.zip) exporté de QGIS. Plusieurs zones peuvent être importées d'un coup.</p>
          {drawing && (
            <div className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">
              <p className="font-medium">Touchez la carte pour placer les sommets ({drawing.length}).</p>
              <div className="mt-2 flex gap-2">
                <button className="btn-light" disabled={!drawing.length} onClick={() => setDrawing(drawing.slice(0, -1))}><Undo2 size={15} />Retirer le dernier</button>
                <button className="btn" onClick={finishDrawing}><Check size={15} />Terminer</button>
              </div>
            </div>
          )}
          {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
        </div>

        {drafts.length > 0 && (
          <div className="card space-y-3 border-blue-300">
            <h2 className="font-semibold">À enregistrer ({drafts.length})</h2>
            {drafts.map((d, i) => (
              <div key={i} className="space-y-2 rounded-xl bg-gray-50 p-3">
                <div className="flex gap-2">
                  <input type="color" aria-label="Couleur" className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border" value={d.color} onChange={(e) => setDraft(i, { color: e.target.value })} />
                  <input className={input} aria-label="Nom de la zone" value={d.name} onChange={(e) => setDraft(i, { name: e.target.value })} />
                  <button className="btn-light" aria-label="Retirer" onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}><X size={16} /></button>
                </div>
                <select className={input} aria-label="Type de limite" value={d.kind} onChange={(e) => setDraft(i, { kind: e.target.value as "zone" })}>
                  <option value="zone">Zone d'intervention</option><option value="commune">Limite de la commune</option>
                </select>
                {d.kind === "zone" && agents.length > 0 && (
                  <details><summary className="cursor-pointer text-sm text-map">Enquêteurs affectés ({d.agentIds.length})</summary>
                    <div className="mt-1 grid gap-1">{agents.map((a) => <label key={a.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.agentIds.includes(a.id)}
                      onChange={(e) => setDraft(i, { agentIds: e.target.checked ? [...d.agentIds, a.id] : d.agentIds.filter((x) => x !== a.id) })} />{a.name}</label>)}</div></details>
                )}
              </div>
            ))}
            <button className="btn w-full" disabled={busy || drafts.some((d) => !d.name.trim())} onClick={save}><Plus size={16} />Enregistrer {drafts.length > 1 ? `les ${drafts.length} zones` : "la zone"}</button>
          </div>
        )}

        {zones.length === 0 && drafts.length === 0 && !drawing && (
          <Empty><MapPin className="mx-auto mb-2 text-brand-700" />Aucune zone pour le moment. Dessinez la première, ou importez les limites de votre commune{groupName ? ` (${groupName})` : ""}.</Empty>
        )}
        {zones.map((z) => (
          <div key={z.id} className={`card cursor-pointer transition ${z.id === selected ? "border-brand-500 ring-2 ring-brand-500/20" : ""}`} onClick={() => setSelected(z.id === selected ? undefined : z.id)}>
            <div className="flex items-center gap-3">
              <span className="h-4 w-4 shrink-0 rounded-full" style={{ background: z.color }} />
              <div className="mr-auto min-w-0"><p className="truncate font-semibold">{z.name}</p>
                <p className="text-xs text-gray-500">{z.kind === "commune" ? "Limite de la commune" : "Zone d'intervention"} · {areaKm2(z.geometry).toFixed(2)} km² · {z.n} enquête(s)</p></div>
            </div>
            {z.kind === "zone" && <p className="mt-2 flex items-start gap-1.5 text-xs text-gray-600"><Users size={14} className="mt-0.5 shrink-0" />{z.agentIds?.length ? z.agentIds.map(agentName).join(", ") : "Aucun enquêteur affecté"}</p>}
            {z.id === selected && (
              <div className="mt-3 space-y-2 border-t pt-3" onClick={(e) => e.stopPropagation()}>
                <ZoneEdit zone={z} agents={agents} busy={busy} onSave={(d) => patch(z.id, d)} />
                <button className="btn-light w-full text-red-700" disabled={busy} onClick={() => confirm(`Supprimer la zone « ${z.name} » ?`) && run(async () => { await api(`/api/v1/zones/${z.id}`, "DELETE"); reload(); })}><Trash2 size={15} />Supprimer</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="order-1 xl:order-2 xl:sticky xl:top-4 xl:self-start">
        <MapView height="min(70vh, 640px)" zones={[...zones, ...preview]} pins={pins} selectedZone={selected} onZoneClick={(id) => !id.startsWith("draft") && setSelected(id)}
          draft={drawing ?? undefined} onPick={drawing ? (lat, lng) => setDrawing([...drawing, [lat, lng]]) : undefined} fitKey={`${zones.map((z) => z.id).join()}|${drafts.length}|${selected ?? ""}`} />
      </div>
    </div>
  );
}

function ZoneEdit({ zone, agents, busy, onSave }: { zone: Zone; agents: Agent[]; busy: boolean; onSave: (d: object) => void }) {
  const [name, setName] = useState(zone.name);
  const [color, setColor] = useState(zone.color);
  const [kind, setKind] = useState(zone.kind);
  const [ids, setIds] = useState<string[]>(zone.agentIds ?? []);
  return (
    <>
      <div className="flex gap-2">
        <input type="color" aria-label="Couleur" className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border" value={color} onChange={(e) => setColor(e.target.value)} />
        <input className={input} aria-label="Nom de la zone" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <select className={input} aria-label="Type de limite" value={kind} onChange={(e) => setKind(e.target.value as "zone")}>
        <option value="zone">Zone d'intervention</option><option value="commune">Limite de la commune</option>
      </select>
      {kind === "zone" && (
        <fieldset className="space-y-1"><legend className="mb-1 text-sm font-medium">Enquêteurs affectés</legend>
          {agents.length === 0 && <p className="text-xs text-gray-500">Créez d'abord des enquêteurs (page « Équipe et comptes »).</p>}
          {agents.map((a) => <label key={a.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ids.includes(a.id)} onChange={(e) => setIds(e.target.checked ? [...ids, a.id] : ids.filter((x) => x !== a.id))} />{a.name}</label>)}
        </fieldset>
      )}
      <button className="btn w-full" disabled={busy || !name.trim()} onClick={() => onSave({ name, color, kind, agentIds: kind === "zone" ? ids : [] })}><Check size={15} />Enregistrer les modifications</button>
    </>
  );
}
