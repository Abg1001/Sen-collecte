"use client";
import { Pencil, RotateCcw, Save, Trash2, X } from "lucide-react";
import { useState } from "react";
import { GEO_TYPES, MEDIA_TYPES, type Answers, type Definition } from "@/lib/form";
import { api } from "./forms-admin";
import { Runner } from "./runner";

/** Modification des réponses d'une enquête par l'administrateur (médias et positions relevés restent inchangés). */
export function SubmissionTools({ id, definition, answers, deleted, startEditing }: { id: string; definition: Definition; answers: Answers; deleted: boolean; startEditing: boolean }) {
  const [editing, setEditing] = useState(startEditing && !deleted);
  const [data, setData] = useState<Answers>(answers);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const editable: Definition = { ...definition, sections: definition.sections.map((s) => ({ ...s, questions: s.questions.filter((q) => !MEDIA_TYPES.includes(q.type) && !GEO_TYPES.includes(q.type)) })).filter((s) => s.questions.length) };
  async function run(fn: () => Promise<unknown>, then: () => void) { setBusy(true); setError(""); try { await fn(); then(); } catch (e) { setError((e as Error).message); setBusy(false); } }
  return (
    <div className="card space-y-3" data-testid="submission-tools">
      <h2 className="font-semibold">Gestion de l'enquête</h2>
      {deleted ? <>
        <p className="rounded-xl bg-red-50 p-2.5 text-sm text-red-800">Cette enquête est dans la corbeille : elle n'apparaît plus dans les listes, cartes, analyses et exports.</p>
        <button className="btn w-full" disabled={busy} onClick={() => run(() => api(`/api/v1/submissions/${id}/restore`, "POST", {}), () => window.location.assign(`/enquetes/${id}`))}><RotateCcw size={16} />Restaurer</button>
      </> : <>
        <button className="btn-light w-full" onClick={() => setEditing(!editing)}>{editing ? <><X size={16} />Fermer l'édition</> : <><Pencil size={16} />Modifier les réponses</>}</button>
        <button className="btn-light w-full text-red-700" disabled={busy} onClick={() => confirm("Mettre cette enquête dans la corbeille ? Elle pourra être restaurée.") && run(() => api(`/api/v1/submissions/${id}`, "DELETE"), () => window.location.assign("/enquetes"))}><Trash2 size={16} />Supprimer (corbeille)</button>
      </>}
      {editing && !deleted && (
        <div className="space-y-3 border-t border-line pt-3">
          <Runner definition={editable} answers={data} onChange={setData} />
          <button className="btn w-full" disabled={busy} onClick={() => run(() => api(`/api/v1/submissions/${id}`, "PATCH", { answers: data }), () => window.location.assign(`/enquetes/${id}`))}><Save size={16} />Enregistrer les modifications</button>
        </div>)}
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
