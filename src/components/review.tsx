"use client";
import { BadgeCheck, CornerUpLeft, Hourglass, XCircle } from "lucide-react";
import { useState } from "react";
import { api } from "./forms-admin";

export function Review({ id }: { id: string }) {
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function decide(decision: string) {
    setBusy(true); setError("");
    try { await api(`/api/v1/submissions/${id}/review`, "POST", { decision, comment }); window.location.reload(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">Votre décision</h2>
      <textarea className="input" rows={3} aria-label="Observation" placeholder="Observation pour l'agent (obligatoire pour « Renvoyer » et « Ne pas valider »)" value={comment} onChange={(e) => setComment(e.target.value)} />
      <button className="btn w-full" disabled={busy} onClick={() => decide("approved")}><BadgeCheck size={18} />Valider</button>
      <button className="btn-light w-full" disabled={busy} onClick={() => decide("pending_review")}><Hourglass size={18} />Mettre en attente</button>
      <button className="btn w-full bg-amber-600! hover:bg-amber-700!" disabled={busy} onClick={() => decide("to_correct")}><CornerUpLeft size={18} />Renvoyer pour correction</button>
      <button className="btn w-full bg-red-600! hover:bg-red-700!" disabled={busy} onClick={() => decide("rejected")}><XCircle size={18} />Ne pas valider</button>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
