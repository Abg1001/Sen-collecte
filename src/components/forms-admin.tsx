"use client";
import { FileUp, Loader2, Plus, ShieldCheck } from "lucide-react";
import { useState } from "react";

export async function api(url: string, method = "GET", data?: unknown) {
  const res = await fetch(url, { method, headers: method === "GET" ? undefined : { "Content-Type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(data ?? {}) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error ?? "Erreur"), { status: res.status });
  return json;
}
export const toBase64 = (blob: Blob) => new Promise<string>((ok, ko) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1] ?? "");
  r.onerror = ko;
  r.readAsDataURL(blob);
});

export function ImportForm({ groups, ai }: { groups?: { id: string; name: string }[]; ai: boolean }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [group, setGroup] = useState("");

  async function send(file?: File) {
    if (!file) return;
    setError("");
    if (file.size > 15 * 1024 * 1024) return setError("Le fichier dépasse 15 Mo.");
    setBusy(file.name);
    try {
      const r = await api("/api/v1/forms/import", "POST", { filename: file.name, content: await toBase64(file), groupId: group || null });
      sessionStorage.setItem("import", JSON.stringify(r));
      window.location.assign(`/formulaires/${r.id}`);
    } catch (e) { setError((e as Error).message); setBusy(""); }
  }
  async function blank() {
    try {
      const r = await api("/api/v1/forms", "POST", { groupId: group || null, definition: { title: "Nouveau formulaire", sections: [{ title: "Section 1", questions: [] }] } });
      window.location.assign(`/formulaires/${r.id}`);
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <div className="card mb-5">
      {groups && (
        <label className="mb-3 block text-sm font-medium">Destination
          <select className="input mt-1" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">Modèle général (diffusable à tous les groupes)</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
      )}
      <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); send(e.dataTransfer.files[0]); }}
        className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-brand-500/40 bg-brand-50 p-6 text-center transition hover:border-brand-500">
        {busy ? <Loader2 className="animate-spin text-brand-700" size={34} /> : <FileUp className="text-brand-700" size={34} />}
        <span className="font-semibold">{busy ? `Lecture de ${busy}…` : "Déposez votre questionnaire ici, ou cliquez"}</span>
        <span className="text-xs text-gray-500">Word, Excel, PDF (même scanné), photo, CSV, ODT, RTF, texte. 15 Mo maximum.</span>
        <input type="file" aria-label="Document à importer" className="sr-only" disabled={!!busy} accept=".docx,.doc,.odt,.rtf,.xlsx,.xls,.ods,.csv,.pdf,.txt,.md,.html,.json,.png,.jpg,.jpeg,.webp"
          onChange={(e) => { send(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-red-700">{error}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-gray-500">
        <button className="btn-light" onClick={blank}><Plus size={16} />Créer un formulaire vide</button>
        <span className="flex items-center gap-1"><ShieldCheck size={14} />Vous relisez toujours le résultat avant de le déployer.{ai && " Analyse par IA active : le document est envoyé à Anthropic."}</span>
      </div>
    </div>
  );
}
