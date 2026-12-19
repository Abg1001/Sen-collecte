"use client";
import { ArrowLeft, ArrowRight, Check, FilePlus2, Lock, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { KindIcon } from "./project-ui";

type Kind = { id: string; label: string; hint: string; tools: string[] };
type Tpl = { id: string; title: string; description: string; kinds: string[]; sensitive?: boolean; questions: number };

async function send(url: string, data: unknown, method = "POST") {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Erreur");
  return json;
}

export function NewProjectWizard({ kinds, templates }: { kinds: Kind[]; templates: Tpl[] }) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [name, setName] = useState(""); const [description, setDescription] = useState("");
  const [kind, setKind] = useState("collecte");
  const [tpl, setTpl] = useState<string | null>(null);
  const [personal, setPersonal] = useState(false); const [sensitive, setSensitive] = useState(false); const [commit, setCommit] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const recommended = templates.filter((t) => t.kinds.includes(kind));
  const others = templates.filter((t) => !t.kinds.includes(kind));
  const chosen = templates.find((t) => t.id === tpl);
  const needsData = personal || sensitive || chosen?.sensitive || kind === "sante";

  async function create() {
    setBusy(true); setError("");
    try {
      const r = await send("/api/v1/projects", { name, kind, description, personalData: personal || sensitive, sensitiveData: sensitive, commitment: true, templateId: tpl });
      router.push(`/projets/${r.id}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  const steps = ["Votre projet", "Modèle de formulaire", "Protection des données"];
  const next = () => { setError(""); if (step === 1 && name.trim().length < 2) { setError("Donnez un nom à votre projet"); return; } if (step === 1) setTpl(templates.find((t) => t.kinds.includes(kind))?.id ?? null); setStep(step + 1); };

  return (
    <div className="space-y-5">
      <ol className="flex flex-wrap gap-2 text-sm" aria-label="Étapes">
        {steps.map((s, i) => (
          <li key={s} className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 font-medium ring-1 ${step === i + 1 ? "bg-brand-800 text-white ring-brand-800" : step > i + 1 ? "bg-brand-100 text-brand-800 ring-brand-100" : "bg-white text-gray-500 ring-gray-200"}`}>
            <span className="grid h-5 w-5 place-items-center rounded-full bg-black/10 text-xs">{step > i + 1 ? <Check size={12} /> : i + 1}</span>{s}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <div className="card space-y-5">
          <label className="block text-sm font-medium">Nom du projet
            <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Ex. Accès à l'eau potable à Hann" autoFocus />
          </label>
          <label className="block text-sm font-medium">Description (facultatif)
            <textarea className="input mt-1" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} placeholder="Objectif de l'étude, population visée, période" />
          </label>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Type de projet</legend>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {kinds.map((k) => (
                <label key={k.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:ring-2 has-checked:ring-brand-500/20 ${kind === k.id ? "" : "hover:border-gray-300"}`}>
                  <input type="radio" name="kind" className="sr-only" checked={kind === k.id} onChange={() => { setKind(k.id); setTpl(null); if (k.id === "sante") { setPersonal(true); setSensitive(true); } }} />
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-100 text-brand-800"><KindIcon kind={k.id} /></span>
                  <span><span className="block font-semibold">{k.label}</span><span className="block text-xs leading-relaxed text-gray-500">{k.hint}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="text-sm text-gray-600"><strong>Outils proposés pour ce type :</strong> {kinds.find((k) => k.id === kind)?.tools.join(" · ")}.</p>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">Partez d'un modèle prêt à l'emploi, que vous pourrez modifier librement, ou créez votre formulaire vous-même.</p>
          {[["Recommandés pour ce type de projet", recommended], ["Autres modèles", others]].map(([title, list]) => (list as Tpl[]).length > 0 && (
            <section key={title as string}>
              <h2 className="mb-2 font-semibold">{title as string}</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {(list as Tpl[]).map((t) => (
                  <label key={t.id} className="card flex cursor-pointer flex-col gap-1 has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:ring-2 has-checked:ring-brand-500/20">
                    <input type="radio" name="tpl" className="sr-only" checked={tpl === t.id} onChange={() => setTpl(t.id)} />
                    <span className="flex items-start justify-between gap-2"><span className="font-semibold">{t.title}</span>{t.sensitive && <span className="badge bg-red-50 text-red-700">Sensible</span>}</span>
                    <span className="text-sm text-gray-600">{t.description}</span>
                    <span className="mt-1 text-xs text-gray-500">{t.questions} questions</span>
                  </label>
                ))}
              </div>
            </section>
          ))}
          <label className="card flex cursor-pointer items-center gap-3 has-checked:border-brand-600 has-checked:bg-brand-50">
            <input type="radio" name="tpl" className="sr-only" checked={tpl === null} onChange={() => setTpl(null)} />
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-gray-100 text-gray-700"><FilePlus2 size={20} /></span>
            <span><span className="block font-semibold">Je crée mon formulaire moi-même</span><span className="block text-sm text-gray-600">Le projet est créé sans formulaire ; vous le construirez ou l'importerez (Word, Excel, PDF).</span></span>
          </label>
        </div>
      )}

      {step === 3 && (
        <div className="card space-y-4">
          <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-800"><ShieldAlert size={20} /></span>
            <div><h2 className="font-semibold">Protection des données</h2><p className="text-sm text-gray-600">Répondez honnêtement : cela détermine les précautions à prendre. Le Super Administrateur de la plateforme peut examiner les projets et suspendre ceux qui ne respectent pas les <Link href="/conditions" className="text-map underline" target="_blank">conditions d'utilisation</Link>.</p></div></div>
          <label className="option"><input type="checkbox" checked={personal || sensitive} disabled={sensitive} onChange={(e) => setPersonal(e.target.checked)} /><span><strong>Mon projet collecte des données personnelles</strong><span className="block text-sm text-gray-600">Nom, téléphone, adresse, position GPS d'une personne, photo, voix…</span></span></label>
          <label className="option"><input type="checkbox" checked={sensitive} onChange={(e) => { setSensitive(e.target.checked); if (e.target.checked) setPersonal(true); }} /><span><strong>Il collecte des données sensibles</strong><span className="block text-sm text-gray-600">Santé, origine, religion, opinions politiques, vie sexuelle, situation d'un mineur, infractions…</span></span></label>
          {needsData && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900"><p className="font-semibold">Précautions à respecter</p>
            <ul className="mt-1 list-disc space-y-1 pl-5"><li>Recueillez le consentement clair et éclairé de chaque personne avant de collecter.</li><li>Ne collectez que ce qui est nécessaire ; utilisez un code plutôt que le nom quand c'est possible.</li><li>Pour un mineur, obtenez l'accord d'un parent ou tuteur.</li><li>Limitez l'accès à vos enquêteurs de confiance et protégez leurs téléphones.</li></ul>
            <p className="mt-2"><Link href="/confidentialite#donnees-sensibles" target="_blank" className="font-semibold underline">Lire la politique de confidentialité</Link></p></div>}
          <label className="option"><input type="checkbox" checked={commit} onChange={(e) => setCommit(e.target.checked)} /><span><strong>Je m'engage</strong> à informer les personnes enquêtées, à respecter la loi applicable sur la protection des données et les conditions d'utilisation de la plateforme.</span></label>
          <p className="flex items-center gap-2 text-xs text-gray-500"><Lock size={14} />Seuls vous, vos enquêteurs et le Super Administrateur (supervision) peuvent accéder à ce projet.</p>
        </div>
      )}

      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-3">
        {step > 1 && <button type="button" className="btn-light" onClick={() => setStep(step - 1)}><ArrowLeft size={16} />Retour</button>}
        {step < 3 ? <button type="button" className="btn" onClick={next}>Continuer<ArrowRight size={16} /></button>
          : <button type="button" className="btn" disabled={!commit || busy} onClick={create}>{busy ? "Création…" : "Créer le projet"}</button>}
      </div>
    </div>
  );
}

export function AddForm({ projectId, templates }: { projectId: string; templates: Pick<Tpl, "id" | "title" | "questions">[] }) {
  const router = useRouter();
  const [v, setV] = useState("blank"); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function add() {
    setBusy(true); setError("");
    try { const r = await send(`/api/v1/projects/${projectId}/forms`, { templateId: v }); router.push(`/formulaires/${r.formId}`); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-56 flex-1 text-sm font-medium">Ajouter un formulaire
        <select className="input mt-1" value={v} onChange={(e) => setV(e.target.value)}>
          <option value="blank">Formulaire vierge (je le crée)</option>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.title} ({t.questions} questions)</option>)}
        </select>
      </label>
      <button className="btn" disabled={busy} onClick={add}><FilePlus2 size={16} />{busy ? "Création…" : "Ajouter"}</button>
      {error && <p role="alert" className="w-full text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}

const DECISIONS: [string, string, string][] = [
  ["compliant", "Marquer conforme", "btn"], ["review", "Mettre en examen", "btn-light"], ["suspend", "Suspendre", "btn-light"], ["archive", "Archiver", "btn-light"], ["reactivate", "Réactiver", "btn-light"],
];
export function Moderation({ projectId, status }: { projectId: string; status: string }) {
  const router = useRouter();
  const [note, setNote] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function decide(decision: string) {
    if (["suspend", "archive"].includes(decision) && note.trim().length < 5) { setError("Indiquez d'abord le motif (visible du titulaire du projet)"); return; }
    if (decision === "suspend" && !window.confirm("Suspendre ce projet ? Ses formulaires cessent de recevoir des enquêtes.")) return;
    setBusy(true); setError("");
    try { await send(`/api/v1/projects/${projectId}/moderate`, { decision, note }); setNote(""); router.refresh(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const shown = DECISIONS.filter(([d]) => d === "reactivate" ? status !== "active" : status === "active" || d === "compliant" || d === "review");
  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium">Motif ou remarque (visible du titulaire)
        <textarea className="input mt-1" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Ex. Collecte de données de santé sans consentement explicite : à corriger avant reprise." />
      </label>
      <div className="flex flex-wrap gap-2">{shown.map(([d, l, c]) => <button key={d} type="button" className={c} disabled={busy} onClick={() => decide(d)}>{l}</button>)}</div>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
