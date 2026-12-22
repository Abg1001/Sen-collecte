"use client";
import { BadgeCheck, CornerUpLeft, Eye, Hourglass, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "./forms-admin";
import { Avatar, Status } from "./ui";

export type Row = { id: string; title: string; agent: string; group_name: string; status: string; collected_at: string; received_at: string; kind: string | null; area_m2: number | null; length_m: number | null; comment: string | null; deleted_at: string | null };
const KIND: Record<string, string> = { point: "Point", line: "Ligne", polygon: "Polygone" };
const fmt = (d: string) => new Date(d).toLocaleString("fr-FR", { timeZone: "Africa/Dakar", dateStyle: "short", timeStyle: "short" });

/** Tableau des enquêtes reçues : voir, modifier, supprimer (corbeille) et changer le statut, à l'unité ou en lot. */
export function SubmissionTable({ rows, showGroup, canWrite, trash }: { rows: Row[]; showGroup: boolean; canWrite: boolean; trash: boolean }) {
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [back, setBack] = useState<{ ids: string[]; kind: "to_correct" | "rejected" } | null>(null);
  const [motif, setMotif] = useState("");
  const done = () => window.location.reload();
  async function run(fn: () => Promise<unknown>) { setBusy(true); setError(""); try { await fn(); done(); } catch (e) { setError((e as Error).message); setBusy(false); } }
  const decide = (ids: string[], decision: string, comment?: string) => run(async () => { for (const id of ids) await api(`/api/v1/submissions/${id}/review`, "POST", { decision, comment }); });
  const remove = (r: Row) => confirm(`Mettre « ${r.title} » de ${r.agent} dans la corbeille ? Vous pourrez la restaurer.`) && run(() => api(`/api/v1/submissions/${r.id}`, "DELETE"));
  const all = rows.length > 0 && sel.length === rows.length;

  return (
    <div>
      {error && <p role="alert" className="mb-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">{error}</p>}
      {sel.length > 0 && canWrite && !trash && (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-brand-500/30 bg-brand-50 p-2.5 text-sm" role="toolbar" aria-label="Actions groupées">
          <strong className="mr-auto">{sel.length} sélectionnée(s)</strong>
          <button className="btn py-1.5" disabled={busy} onClick={() => decide(sel, "approved")}><BadgeCheck size={15} />Valider</button>
          <button className="btn-light py-1.5" disabled={busy} onClick={() => decide(sel, "pending_review")}><Hourglass size={15} />En attente</button>
          <button className="btn-light py-1.5" disabled={busy} onClick={() => setBack({ ids: sel, kind: "to_correct" })}><CornerUpLeft size={15} />Retourner</button>
        </div>)}
      <div className="overflow-x-auto rounded-2xl border border-line bg-white shadow-xs">
        <table className="w-full min-w-[56rem] text-left text-sm" data-testid="submission-table">
          <thead className="bg-gray-50 text-xs tracking-wide text-gray-500 uppercase">
            <tr>
              {canWrite && !trash && <th className="w-10 px-3 py-2.5"><input type="checkbox" aria-label="Tout sélectionner" checked={all} onChange={() => setSel(all ? [] : rows.map((r) => r.id))} /></th>}
              <th className="px-3 py-2.5">N°</th><th className="px-3 py-2.5">Formulaire</th><th className="px-3 py-2.5">Enquêteur</th>{showGroup && <th className="px-3 py-2.5">Groupe</th>}
              <th className="px-3 py-2.5">Collectée</th><th className="px-3 py-2.5">Géométrie</th><th className="px-3 py-2.5">Statut</th><th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className="align-top hover:bg-brand-50/40">
                {canWrite && !trash && <td className="px-3 py-2.5"><input type="checkbox" aria-label={`Sélectionner ${r.title}`} checked={sel.includes(r.id)} onChange={(e) => setSel(e.target.checked ? [...sel, r.id] : sel.filter((x) => x !== r.id))} /></td>}
                <td className="px-3 py-2.5 font-mono text-xs text-gray-500">{r.id.slice(0, 8)}</td>
                <td className="px-3 py-2.5"><Link href={`/enquetes/${r.id}`} className="font-semibold hover:underline">{r.title}</Link>
                  {r.comment && <p className="mt-0.5 max-w-xs truncate text-xs text-gray-500" title={r.comment}>Motif : {r.comment}</p>}</td>
                <td className="px-3 py-2.5"><span className="flex items-center gap-2"><Avatar name={r.agent} size={26} />{r.agent}</span></td>
                {showGroup && <td className="px-3 py-2.5 text-gray-600">{r.group_name}</td>}
                <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{fmt(r.collected_at)}</td>
                <td className="px-3 py-2.5 text-gray-600">{r.kind ? <>{KIND[r.kind]}{r.area_m2 != null ? ` · ${r.area_m2 >= 10000 ? (r.area_m2 / 10000).toFixed(2) + " ha" : r.area_m2.toFixed(1) + " m²"}` : ""}{r.length_m != null ? ` · ${r.length_m.toFixed(1)} m` : ""}</> : "—"}</td>
                <td className="px-3 py-2.5"><Status value={r.status} /></td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap justify-end gap-1">
                    {trash ? (canWrite && <button className="btn-light py-1" disabled={busy} onClick={() => run(() => api(`/api/v1/submissions/${r.id}/restore`, "POST", {}))}><RotateCcw size={14} />Restaurer</button>) : <>
                      <Link className="btn-light px-2 py-1" href={`/enquetes/${r.id}`} aria-label="Voir l'enquête" title="Voir en intégralité"><Eye size={15} /></Link>
                      {canWrite && <>
                        <Link className="btn-light px-2 py-1" href={`/enquetes/${r.id}?modifier=1`} aria-label="Modifier" title="Modifier"><Pencil size={15} /></Link>
                        <button className="btn-light px-2 py-1 text-brand-800" aria-label="Valider" title="Valider" disabled={busy || r.status === "approved"} onClick={() => decide([r.id], "approved")}><BadgeCheck size={15} /></button>
                        <button className="btn-light px-2 py-1 text-violet-800" aria-label="Mettre en attente" title="En attente" disabled={busy || r.status === "pending_review"} onClick={() => decide([r.id], "pending_review")}><Hourglass size={15} /></button>
                        <button className="btn-light px-2 py-1 text-amber-800" aria-label="Retourner l'enquête" title="Retourner à l'enquêteur" disabled={busy} onClick={() => setBack({ ids: [r.id], kind: "to_correct" })}><CornerUpLeft size={15} /></button>
                        <button className="btn-light px-2 py-1 text-red-700" aria-label="Supprimer" title="Supprimer" disabled={busy} onClick={() => remove(r)}><Trash2 size={15} /></button>
                      </>}
                    </>}
                  </div>
                </td>
              </tr>))}
          </tbody>
        </table>
      </div>
      {back && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
          <div role="dialog" aria-label="Retourner l'enquête" className="card w-full max-w-md space-y-3">
            <div className="flex items-center"><p className="mr-auto font-display text-lg font-extrabold">Retourner {back.ids.length > 1 ? `${back.ids.length} enquêtes` : "l'enquête"} à l'enquêteur</p><button aria-label="Fermer" className="cursor-pointer" onClick={() => setBack(null)}><X /></button></div>
            <textarea className="input" rows={3} autoFocus aria-label="Motif" placeholder="Motif visible par l'enquêteur (obligatoire)" value={motif} onChange={(e) => setMotif(e.target.value)} />
            <div className="flex gap-2">
              <button className="btn flex-1 bg-amber-600! hover:bg-amber-700!" disabled={busy || !motif.trim()} onClick={() => decide(back.ids, "to_correct", motif.trim())}><CornerUpLeft size={16} />À refaire</button>
              <button className="btn flex-1 bg-red-600! hover:bg-red-700!" disabled={busy || !motif.trim()} onClick={() => decide(back.ids, "rejected", motif.trim())}>Non validée</button>
            </div>
            <p className="text-xs text-gray-500">« À refaire » : l'enquêteur corrige et renvoie. « Non validée » : il peut aussi la refaire, avec votre motif.</p>
          </div>
        </div>)}
    </div>
  );
}
