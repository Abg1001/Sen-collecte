"use client";
import { ArrowDown, ArrowUp, CheckSquare, Copy, Download, Eye, GripVertical, Pencil, Plus, Rocket, Save, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CHOICE_TYPES, TYPES, normalize, problems, type Answers, type Definition, type Question, type Type } from "@/lib/form";
import { api } from "./forms-admin";
import { Runner } from "./runner";
import { Status } from "./ui";

type Props = { id: string; initial: Definition; status: string; published: boolean; version: number; template: boolean; superAdmin: boolean; file?: string; groups: { id: string; name: string }[] };

export function Builder({ id, initial, status, published, version, template, superAdmin, file, groups }: Props) {
  const [def, setDef] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>();
  const [preview, setPreview] = useState(false);
  const [open, setOpen] = useState("");
  const [targets, setTargets] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<Answers>({});
  const drag = useRef<[number, number] | null>(null);
  const [picked, setPicked] = useState<string[]>([]); // questions cochées « s.i »
  const lastPick = useRef<string>("");
  const [target, setTarget] = useState("");
  const readOnly = template && !superAdmin;

  useEffect(() => {
    const info = sessionStorage.getItem("import");
    if (!info) return;
    const r = JSON.parse(info);
    if (r.id === id) setMessage({ text: `${r.method} : ${r.questions} questions détectées. Vérifiez les libellés, les types et les choix avant de déployer. ${r.warnings.join(" ")}` });
  }, [id]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = (mutate: (d: Definition) => void) => { setDef((d) => { const copy = structuredClone(d); mutate(copy); return copy; }); setDirty(true); };
  const setQ = (s: number, q: number, patch: Partial<Question>) => change((d) => { Object.assign(d.sections[s].questions[q], patch); });
  const move = (from: [number, number], to: [number, number]) => change((d) => {
    const [item] = d.sections[from[0]].questions.splice(from[1], 1);
    d.sections[to[0]].questions.splice(to[1], 0, item);
  });

  const pickedPairs = () => picked.map((k) => k.split(".").map(Number) as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  /** Déplace les questions cochées vers un groupe existant (index) ou un nouveau groupe ("new"), en gardant leur ordre. */
  const moveSelected = (to: string) => {
    if (!picked.length || !to) return;
    change((d) => {
      const pairs = pickedPairs();
      const items = pairs.map(([a, b]) => d.sections[a].questions[b]);
      for (const [a, b] of [...pairs].reverse()) d.sections[a].questions.splice(b, 1);
      if (to === "new") {
        const n = d.sections.length;
        d.sections.push({ code: String.fromCharCode(65 + (n % 26)), title: `Nouveau groupe ${n + 1}`, questions: items });
      } else d.sections[Number(to)].questions.push(...items);
    });
    setPicked([]); setTarget("");
  };
  const pickRange = (key: string, shift: boolean, on: boolean) => {
    setPicked((cur) => {
      let keys = [key];
      if (shift && lastPick.current) {
        const [s1, i1] = lastPick.current.split(".").map(Number), [s2, i2] = key.split(".").map(Number);
        if (s1 === s2) keys = Array.from({ length: Math.abs(i1 - i2) + 1 }, (_, n) => `${s1}.${Math.min(i1, i2) + n}`);
      }
      lastPick.current = key;
      return on ? [...new Set([...cur, ...keys])] : cur.filter((k) => !keys.includes(k));
    });
  };
  const moveSection = (s: number, by: number) => change((d) => { const [x] = d.sections.splice(s, 1); d.sections.splice(s + by, 0, x); setPicked([]); });

  async function run(action: () => Promise<void>) {
    setBusy(true); setMessage(undefined);
    try { await action(); }
    catch (e) { setMessage({ text: (e as Error).message, bad: true }); }
    finally { setBusy(false); }
  }
  const persist = async () => { if (!readOnly && dirty) { await api(`/api/v1/forms/${id}`, "PATCH", { definition: def }); setDirty(false); } };
  const reload = () => { sessionStorage.removeItem("import"); setTimeout(() => window.location.reload()); };
  const save = () => run(async () => { await persist(); reload(); });
  const deployIt = (groupIds?: string[]) => run(async () => {
    const errors = problems(normalize(def));
    if (errors.length) throw new Error(errors.join(" "));
    if (!confirm(template ? `Diffuser ce formulaire à ${groupIds ? groupIds.length + " groupe(s)" : "tous les groupes"} ?` : "Avez-vous vérifié les questions ? Les agents verront ce formulaire.")) return;
    await persist();
    const r = await api(`/api/v1/forms/${id}/deploy`, "POST", { groupIds });
    alert(`Formulaire déployé (${r.deployed} groupe(s)).`);
    reload();
  });
  const setStatus = (s: string) => run(async () => { await api(`/api/v1/forms/${id}/status`, "POST", { status: s }); reload(); });
  const named = normalize(def).sections.flatMap((s) => s.questions);
  const before = (s: number, i: number) => def.sections.slice(0, s).reduce((n, x) => n + x.questions.length, 0) + i;

  return (
    <div className="pb-10">
      <div className="card sticky top-[60px] z-10 mb-4 flex flex-wrap items-center gap-2 lg:top-2">
        <Status value={status} /><span className="mr-auto text-xs text-gray-500">version {version}{dirty && " · modifications non enregistrées"}</span>
        {file && <a className="btn-light" href={`/api/v1/forms/${id}/file`}><Download size={16} />Original</a>}
        <button className="btn-light" onClick={() => { setPreview(!preview); setAnswers({}); }}>{preview ? <><Pencil size={16} />Modifier</> : <><Eye size={16} />Aperçu</>}</button>
        {!readOnly && <button className="btn-light" disabled={!dirty || busy} onClick={save}><Save size={16} />Enregistrer</button>}
        {!template && <button className="btn" disabled={busy || (status === "deployed" && published && !dirty)} onClick={() => deployIt()}><Rocket size={16} />{published && !dirty && status === "deployed" ? "Déployé" : "Déployer"}</button>}
        {template && !superAdmin && <button className="btn" disabled={busy} onClick={() => run(async () => { const r = await api(`/api/v1/forms/${id}/deploy`, "POST", { copy: true }); window.location.assign(`/formulaires/${r.id}`); })}><Copy size={16} />Utiliser ce modèle</button>}
        {status === "deployed" && !template && <button className="btn-light" onClick={() => setStatus("suspended")}>Suspendre</button>}
        {status === "suspended" && <button className="btn-light" onClick={() => setStatus("deployed")}>Réactiver</button>}
        {published && !readOnly && status !== "archived" && <button className="btn-light" onClick={() => confirm("Archiver ce formulaire ?") && setStatus("archived")}>Archiver</button>}
        {!published && !readOnly && <button className="btn-light text-red-700" aria-label="Supprimer le formulaire" onClick={() => confirm("Supprimer ce brouillon ?") && run(async () => { await api(`/api/v1/forms/${id}`, "DELETE"); window.location.assign("/formulaires"); })}><Trash2 size={16} /></button>}
      </div>

      {message && <p role="status" className={`mb-4 rounded-xl border p-3 text-sm ${message.bad ? "border-red-200 bg-red-50 text-red-800" : "border-brand-500/30 bg-brand-50"}`}>{message.text}</p>}

      {template && superAdmin && (
        <div className="card mb-4">
          <h2 className="font-semibold">Diffuser aux groupes</h2>
          <div className="my-2 flex flex-wrap gap-2">{groups.map((g) => <label key={g.id} className="option"><input type="checkbox" checked={targets.includes(g.id)}
            onChange={(e) => setTargets(e.target.checked ? [...targets, g.id] : targets.filter((x) => x !== g.id))} />{g.name}</label>)}</div>
          <button className="btn" disabled={busy || !groups.length} onClick={() => deployIt(targets.length ? targets : undefined)}><Rocket size={16} />{targets.length ? `Déployer vers ${targets.length} groupe(s)` : "Déployer vers tous les groupes"}</button>
        </div>
      )}

      {preview ? (
        <div className="mx-auto max-w-lg"><Runner definition={normalize(def)} answers={answers} onChange={setAnswers} /></div>
      ) : (
        <fieldset disabled={readOnly} className="min-w-0 space-y-4">
          <div className="card space-y-2 border-t-4 border-t-brand-700">
            <input aria-label="Titre du formulaire" className="input text-xl font-bold" value={def.title} onChange={(e) => change((d) => { d.title = e.target.value; })} />
            <textarea aria-label="Instructions aux enquêteurs" className="input text-sm" rows={2} placeholder="Instructions destinées aux enquêteurs" value={def.instructions ?? ""} onChange={(e) => change((d) => { d.instructions = e.target.value; })} />
            <div className="rounded-xl border border-line bg-surface p-3 text-sm" data-testid="geometry-setting">
              <p className="font-semibold">Géométrie d'étude</p>
              <p className="mb-2 text-xs text-gray-500">Ce que l'enquêteur relève sur le terrain avec chaque enquête : un point (centroïde), une ligne ou un polygone (bâti, parcelle, bornes). Il peut le faire avant, pendant ou après le questionnaire.</p>
              <div className="flex flex-wrap items-center gap-2">
                <select aria-label="Type de géométrie" className="input w-auto" value={def.geometry?.kind ?? ""} onChange={(e) => change((d) => { d.geometry = e.target.value ? { kind: e.target.value as "point" | "line" | "polygon", required: d.geometry?.required ?? false, maxAccuracy: d.geometry?.maxAccuracy } : null; })}>
                  <option value="">Aucune géométrie</option><option value="point">Point (centroïde)</option><option value="line">Ligne (tracé)</option><option value="polygon">Polygone (bâti, parcelle, bornes)</option>
                </select>
                {def.geometry && <>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={def.geometry.required} onChange={(e) => change((d) => { d.geometry!.required = e.target.checked; })} />Obligatoire</label>
                  <label className="flex items-center gap-1.5">Précision max (m)<input type="number" min={0.1} step={0.1} className="input w-24" aria-label="Précision maximale en mètres" placeholder="ex. 2" value={def.geometry.maxAccuracy ?? ""} onChange={(e) => change((d) => { d.geometry!.maxAccuracy = e.target.value === "" ? undefined : Number(e.target.value); })} /></label>
                </>}
              </div>
              {def.geometry && <p className="mt-2 text-xs text-amber-800">Le GPS d'un téléphone est précis à quelques mètres. Pour 0 à 2 m, utilisez un récepteur GNSS externe ou placez les bornes sur l'image satellite.</p>}
            </div>
          </div>

          {picked.length > 0 && (
            <div role="region" aria-label="Questions sélectionnées" className="card sticky top-[130px] z-10 flex flex-wrap items-center gap-2 border-brand-500 bg-brand-50 p-3! lg:top-[70px]">
              <CheckSquare size={18} className="text-brand-700" /><strong className="text-sm">{picked.length} question(s) sélectionnée(s)</strong>
              <select aria-label="Groupe de destination" className="input ml-auto w-auto! py-2 text-sm" value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">Déplacer vers le groupe…</option>
                {def.sections.map((x, n) => <option key={n} value={n}>{x.code ? `${x.code}. ` : ""}{x.title}</option>)}
                <option value="new">+ Nouveau groupe</option>
              </select>
              <button className="btn" disabled={!target} onClick={() => moveSelected(target)}>Déplacer</button>
              <button className="btn-light" onClick={() => change((d) => { for (const [a, b] of [...pickedPairs()].reverse()) d.sections[a].questions.splice(b, 1); setPicked([]); })} ><Trash2 size={15} />Supprimer</button>
              <button className="btn-light" onClick={() => setPicked([])}>Annuler</button>
            </div>
          )}

          {def.sections.map((section, s) => (
            <section key={s} className="space-y-2" onDragOver={(e) => e.preventDefault()}
              onDrop={() => { if (drag.current) move(drag.current, [s, section.questions.length]); drag.current = null; }}>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <input aria-label="Code du groupe" className="input w-16! py-2 text-center font-bold" maxLength={12} placeholder={String(s + 1)} value={section.code ?? ""} onChange={(e) => change((d) => { d.sections[s].code = e.target.value; })} />
                <input aria-label="Titre de la section" className="input min-w-0 flex-1 py-2 font-semibold" value={section.title} onChange={(e) => change((d) => { d.sections[s].title = e.target.value; })} />
                <button className="btn-light" aria-label="Monter le groupe" disabled={s === 0} onClick={() => moveSection(s, -1)}><ArrowUp size={15} /></button>
                <button className="btn-light" aria-label="Descendre le groupe" disabled={s === def.sections.length - 1} onClick={() => moveSection(s, 1)}><ArrowDown size={15} /></button>
                {section.questions.length > 0 && <button className="btn-light text-xs" onClick={() => { const all = section.questions.map((_, i) => `${s}.${i}`); setPicked((c) => all.every((k) => c.includes(k)) ? c.filter((k) => !all.includes(k)) : [...new Set([...c, ...all])]); }}>Tout sélectionner</button>}
                <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={!!section.repeatable} onChange={(e) => change((d) => { d.sections[s].repeatable = e.target.checked; })} />Répétable</label>
                <button className="btn-light" aria-label="Supprimer la section" onClick={() => confirm("Supprimer la section et ses questions ?") && change((d) => { d.sections.splice(s, 1); })}><Trash2 size={15} /></button>
              </div>

              {section.questions.map((q, i) => {
                const key = `${s}.${i}`, expanded = open === key;
                return (
                  <div key={key} data-question className="card p-3! sm:p-3!" draggable={!expanded} onDragStart={() => (drag.current = [s, i])}
                    onDrop={(e) => { e.stopPropagation(); if (drag.current) move(drag.current, [s, i]); drag.current = null; }}>
                    <div className="flex flex-wrap items-center gap-2">
                      <input type="checkbox" aria-label={`Sélectionner la question ${i + 1} du groupe ${s + 1}`} className="h-5 w-5 shrink-0 cursor-pointer accent-brand-700" checked={picked.includes(key)}
                        onClick={(e) => pickRange(key, e.shiftKey, e.currentTarget.checked)} onChange={() => {}} />
                      <GripVertical size={16} className="hidden cursor-grab text-gray-300 sm:block" />
                      <input aria-label="Libellé de la question" className="input w-auto! min-w-40 flex-1 py-2" value={q.label} placeholder="Libellé de la question" onChange={(e) => setQ(s, i, { label: e.target.value })} />
                      <select aria-label="Type de question" className="input w-auto! py-2 text-sm" value={q.type} onChange={(e) => setQ(s, i, { type: e.target.value as Type })}>
                        {Object.entries(TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                      <button className="btn-light" onClick={() => setOpen(expanded ? "" : key)}>{expanded ? "Fermer" : "Réglages"}</button>
                    </div>
                    {CHOICE_TYPES.includes(q.type) && (
                      <textarea aria-label="Choix, un par ligne" className="input mt-2 text-sm" rows={Math.min(6, (q.choices?.length ?? 1) + 1)} placeholder="Un choix par ligne"
                        value={(q.choices ?? []).map((c) => c.label).join("\n")}
                        onChange={(e) => setQ(s, i, { choices: e.target.value.split("\n").map((label, n) => ({ label, value: q.choices?.[n]?.value ?? "" })) })} />
                    )}
                    {q.type === "matrix" && <textarea aria-label="Lignes du tableau" className="input mt-2 text-sm" rows={3} placeholder="Une ligne du tableau par ligne" value={(q.rows ?? []).join("\n")} onChange={(e) => setQ(s, i, { rows: e.target.value.split("\n") })} />}
                    {q.type === "calculate" && <input aria-label="Formule" className="input mt-2 text-sm" placeholder="Formule, par exemple ${longueur} * ${largeur}" value={q.calculation ?? ""} onChange={(e) => setQ(s, i, { calculation: e.target.value })} />}
                    {expanded && (
                      <div className="mt-3 space-y-2 border-t pt-3 text-sm">
                        <label className="flex items-center gap-2"><input type="checkbox" checked={q.required} onChange={(e) => setQ(s, i, { required: e.target.checked })} />Réponse obligatoire</label>
                        <input aria-label="Aide" className="input py-2" placeholder="Aide affichée sous la question" value={q.hint ?? ""} onChange={(e) => setQ(s, i, { hint: e.target.value })} />
                        {["integer", "decimal", "text", "long_text"].includes(q.type) && <div className="flex gap-2">
                          {(["min", "max"] as const).map((k) => <input key={k} type="number" className="input py-2" placeholder={k === "min" ? "Minimum" : "Maximum"} value={q[k] ?? ""} onChange={(e) => setQ(s, i, { [k]: e.target.value === "" ? undefined : Number(e.target.value) })} />)}
                        </div>}
                        <div className="flex flex-wrap items-center gap-2"><span>Afficher seulement si</span>
                          <select aria-label="Question liée" className="input w-auto! max-w-full py-2" value={q.visibleIf?.question ?? ""}
                            onChange={(e) => setQ(s, i, { visibleIf: e.target.value ? { question: e.target.value, op: q.visibleIf?.op ?? "=", value: q.visibleIf?.value ?? "oui" } : null })}>
                            <option value="">toujours affichée</option>
                            {named.slice(0, before(s, i)).map((o) => <option key={o.name} value={o.name}>{o.label.slice(0, 50)}</option>)}
                          </select>
                          {q.visibleIf && <>
                            <select aria-label="Opérateur" className="input w-auto! py-2" value={q.visibleIf.op} onChange={(e) => setQ(s, i, { visibleIf: { ...q.visibleIf!, op: e.target.value as "=" } })}>
                              <option value="=">égal à</option><option value="!=">différent de</option><option value=">">supérieur à</option><option value="<">inférieur à</option><option value="contains">contient</option>
                            </select>
                            <input aria-label="Valeur attendue" className="input w-32! py-2" value={q.visibleIf.value} onChange={(e) => setQ(s, i, { visibleIf: { ...q.visibleIf!, value: e.target.value } })} />
                          </>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button className="btn-light" aria-label="Monter" disabled={i === 0} onClick={() => { move([s, i], [s, i - 1]); setOpen(`${s}.${i - 1}`); }}><ArrowUp size={15} /></button>
                          <button className="btn-light" aria-label="Descendre" disabled={i === section.questions.length - 1} onClick={() => { move([s, i], [s, i + 1]); setOpen(`${s}.${i + 1}`); }}><ArrowDown size={15} /></button>
                          <button className="btn-light" onClick={() => change((d) => { d.sections[s].questions.splice(i + 1, 0, { ...structuredClone(q), name: "" }); })}><Copy size={15} />Dupliquer</button>
                          <button className="btn-light text-red-700" onClick={() => { change((d) => { d.sections[s].questions.splice(i, 1); }); setOpen(""); }}><Trash2 size={15} />Supprimer</button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              <button className="btn-light w-full border-dashed" onClick={() => change((d) => { d.sections[s].questions.push({ name: "", label: "", type: "text", required: false }); })}><Plus size={16} />Ajouter une question</button>
            </section>
          ))}
          <button className="btn-light w-full" onClick={() => change((d) => { d.sections.push({ code: String.fromCharCode(65 + (d.sections.length % 26)), title: `Groupe ${d.sections.length + 1}`, questions: [] }); })}><Plus size={16} />Ajouter un groupe</button>
        </fieldset>
      )}
    </div>
  );
}
