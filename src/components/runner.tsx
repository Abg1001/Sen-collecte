"use client";
import { Camera, LocateFixed, Paperclip, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GEO_TYPES, MEDIA_TYPES, calculate, sectionKey, sectionLabel, visible, type Answers, type Definition, type Media, type Point, type Question } from "@/lib/form";
import { MapView } from "./map";

export type Files = { save: (blob: Blob, name: string) => Promise<Media>; url: (m: Media) => string | undefined };
type Props = { definition: Definition; answers: Answers; onChange: (a: Answers) => void; files?: Files; errors?: Record<string, string>; only?: number };

export function getPosition(): Promise<Point> {
  return new Promise((ok, ko) => {
    if (!navigator.geolocation) return ko(new Error("GPS indisponible sur cet appareil"));
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy * 10) / 10, altitude: p.coords.altitude, capturedAt: new Date().toISOString(), method: "gps" }),
      (e) => ko(new Error(e.code === 1 ? "Autorisez l'accès à la position" : "Position introuvable, réessayez à l'extérieur")),
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 });
  });
}

/** Photos réduites à 1600 px pour économiser la mémoire et le réseau. */
async function shrink(file: File): Promise<Blob> {
  try {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = img.width * scale; c.height = img.height * scale;
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob((b) => ok(b ?? file), "image/jpeg", 0.82));
  } catch { return file; }
}

export function Runner({ definition, answers, onChange, files, errors = {}, only }: Props) {
  // recalcule les champs automatiques
  useEffect(() => {
    let next = answers, changed = false;
    for (const s of definition.sections) if (!s.repeatable) for (const q of s.questions) if (q.type === "calculate") {
      const v = calculate(q.calculation ?? "", next);
      if ((next[q.name] ?? "") !== v) { next = { ...next, [q.name]: v }; changed = true; }
    }
    if (changed) onChange(next);
  }, [answers, definition, onChange]);

  return (
    <div className="space-y-6">
      {definition.sections.map((s, i) => {
        if (only !== undefined && only !== i) return null;
        const key = sectionKey(i);
        const rows: Answers[] = s.repeatable ? answers[key] ?? [{}] : [answers];
        const update = (n: number, name: string, value: unknown) =>
          onChange(s.repeatable ? { ...answers, [key]: rows.map((r, j) => (j === n ? { ...r, [name]: value } : r)) } : { ...answers, [name]: value });
        return (
          <section key={i}>
            <h2 className="mb-3 text-lg font-bold text-brand-900">{sectionLabel(s)}</h2>
            {rows.map((row, n) => (
              <div key={n} className={s.repeatable ? "mb-4 rounded-2xl border-2 border-brand-100 p-2" : ""}>
                {s.repeatable && <div className="mb-2 flex items-center justify-between px-1 text-sm font-semibold"><span>Élément {n + 1}</span>
                  {rows.length > 1 && <button type="button" aria-label="Retirer" onClick={() => onChange({ ...answers, [key]: rows.filter((_, j) => j !== n) })}><Trash2 size={16} /></button>}</div>}
                <div className="space-y-3">
                  {s.questions.map((q) => {
                    const scope = { ...answers, ...row };
                    if (!visible(q, scope)) return null;
                    const error = errors[(s.repeatable ? `${key}.${n}.` : "") + q.name];
                    return (
                      <div key={q.name} data-error={error ? "true" : undefined} className={`card ${error ? "border-red-400!" : ""}`}>
                        <p className="font-medium">{q.label}{q.required && <span className="text-red-600"> *</span>}</p>
                        {q.hint && <p className="text-xs text-gray-500">{q.hint}</p>}
                        {q.type !== "note" && <div className="mt-2"><Field q={q} id={`${i}-${n}-${q.name}`} value={q.type === "calculate" && s.repeatable ? calculate(q.calculation ?? "", scope) : row[q.name]} set={(v) => update(n, q.name, v)} files={files} /></div>}
                        {error && <p role="alert" className="mt-1.5 text-sm font-medium text-red-700">{error}</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            {s.repeatable && <button type="button" className="btn-light w-full" onClick={() => onChange({ ...answers, [key]: [...rows, {}] })}><Plus size={16} />Ajouter un élément</button>}
          </section>
        );
      })}
    </div>
  );
}

function Field({ q, id, value, set, files }: { q: Question; id: string; value: any; set: (v: any) => void; files?: Files }) {
  const label = q.label;
  switch (q.type) {
    case "long_text": return <textarea aria-label={label} className="input" rows={3} value={value ?? ""} onChange={(e) => set(e.target.value)} />;
    case "integer": case "decimal": return <input aria-label={label} className="input" type="number" inputMode={q.type === "integer" ? "numeric" : "decimal"} step={q.type === "integer" ? 1 : "any"} value={value ?? ""} onChange={(e) => set(e.target.value === "" ? "" : Number(e.target.value))} />;
    case "date": return <input aria-label={label} className="input" type="date" value={value ?? ""} onChange={(e) => set(e.target.value)} />;
    case "time": return <input aria-label={label} className="input" type="time" value={value ?? ""} onChange={(e) => set(e.target.value)} />;
    case "datetime": return <input aria-label={label} className="input" type="datetime-local" value={value ?? ""} onChange={(e) => set(e.target.value)} />;
    case "dropdown": return (
      <select aria-label={label} className="input" value={value ?? ""} onChange={(e) => set(e.target.value)}>
        <option value="">Choisir…</option>{q.choices?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>);
    case "select_one": case "yes_no": case "consent": {
      const choices = q.type === "select_one" ? q.choices ?? [] : [{ value: "oui", label: "Oui" }, { value: "non", label: "Non" }];
      return <div className="grid gap-2">{choices.map((c) => <label key={c.value} className="option"><input type="radio" name={id} checked={value === c.value} onChange={() => set(c.value)} />{c.label}</label>)}</div>;
    }
    case "select_multiple": {
      const list: string[] = value ?? [];
      return <div className="grid gap-2">{q.choices?.map((c) => <label key={c.value} className="option"><input type="checkbox" checked={list.includes(c.value)} onChange={(e) => set(e.target.checked ? [...list, c.value] : list.filter((x) => x !== c.value))} />{c.label}</label>)}</div>;
    }
    case "matrix": return (
      <div className="space-y-2">{q.rows?.map((row, i) => (
        <div key={i}><p className="text-sm font-medium">{row}</p><div className="mt-1 flex flex-wrap gap-2">{q.choices?.map((c) => (
          <label key={c.value} className="option text-sm"><input type="radio" name={`${id}-${i}`} checked={value?.[i] === c.value} onChange={() => set({ ...value, [i]: c.value })} />{c.label}</label>))}</div></div>))}</div>);
    case "calculate": return <output className="block rounded-xl bg-brand-50 px-3 py-2 text-lg font-bold">{value === "" || value === undefined ? "—" : value}</output>;
    case "auto_id": return <output className="block rounded-xl bg-gray-100 px-3 py-2 font-mono text-sm">{value || "Attribué à l'enregistrement"}</output>;
    case "barcode": return <input aria-label={label} className="input" value={value ?? ""} onChange={(e) => set(e.target.value)} placeholder="Saisissez le code" />;
  }
  if (GEO_TYPES.includes(q.type)) return <Geo q={q} value={value} set={set} />;
  if (q.type === "signature") return <Signature value={value} set={set} files={files} />;
  if (MEDIA_TYPES.includes(q.type)) return <Upload q={q} value={value} set={set} files={files} />;
  return <input aria-label={label} className="input" value={value ?? ""} onChange={(e) => set(e.target.value)} />;
}

function Geo({ q, value, set }: { q: Question; value?: Point; set: (v: any) => void }) {
  const [state, setState] = useState("");
  const manual = (lat?: number, lng?: number) => set({ lat, lng, accuracy: null, capturedAt: new Date().toISOString(), method: "manual" });
  const complete = value?.lat !== undefined && value?.lng !== undefined;
  return (
    <div className="space-y-2">
      {q.type !== "coordinates" && <button type="button" className="btn w-full bg-map! hover:bg-blue-800!" disabled={state === "…"} onClick={async () => {
        setState("…");
        try { set(await getPosition()); setState(""); } catch (e) { setState((e as Error).message); }
      }}><LocateFixed size={18} />{state === "…" ? "Recherche du signal…" : "Relever ma position GPS"}</button>}
      {state && state !== "…" && <p className="text-sm text-red-700">{state}</p>}
      {q.type === "coordinates" && <div className="flex gap-2">{(["lat", "lng"] as const).map((k) => <input key={k} type="number" step="any" className="input" placeholder={k === "lat" ? "Latitude" : "Longitude"} aria-label={k === "lat" ? "Latitude" : "Longitude"}
        value={value?.[k] ?? ""} onChange={(e) => { const p = { lat: value?.lat, lng: value?.lng, [k]: e.target.value === "" ? undefined : Number(e.target.value) }; manual(p.lat, p.lng); }} />)}</div>}
      {q.type === "map_point" && <MapView pins={complete ? [value!] : []} onPick={manual} />}
      {complete && (
        <p className="text-sm">{value!.lat.toFixed(6)}, {value!.lng.toFixed(6)} {value!.method === "gps"
          ? <span className={`badge ${value!.accuracy! <= 10 ? "bg-brand-100 text-brand-800" : "bg-amber-100 text-amber-800"}`}>GPS ± {value!.accuracy} m{value!.accuracy! > 10 && " (peu précis)"}</span>
          : <span className="badge bg-gray-100">point placé à la main</span>}</p>)}
    </div>
  );
}

function Upload({ q, value, set, files }: { q: Question; value?: Media; set: (v: any) => void; files?: Files }) {
  const [error, setError] = useState("");
  const accept = q.type === "photo" || q.type === "image" ? "image/*" : q.type === "audio" ? "audio/*" : q.type === "video" ? "video/*" : undefined;
  const capture = q.type === "photo" || q.type === "video" ? "environment" : q.type === "audio" ? true : undefined;
  const url = value && files?.url(value);
  return (
    <div className="space-y-2">
      {url && value!.mime.startsWith("image/") && <img src={url} alt="" className="max-h-56 rounded-xl" />}
      {url && value!.mime.startsWith("audio/") && <audio controls src={url} className="w-full" />}
      {url && value!.mime.startsWith("video/") && <video controls src={url} className="max-h-56 rounded-xl" />}
      {value && <p className="text-xs text-gray-500">{value.name} <button type="button" className="ml-2 cursor-pointer font-semibold text-red-700" onClick={() => set(undefined)}>Retirer</button></p>}
      <label className="btn-light w-full">{q.type === "photo" ? <Camera size={18} /> : <Paperclip size={18} />}
        {value ? "Remplacer" : q.type === "photo" ? "Prendre une photo" : q.type === "audio" ? "Enregistrer un audio" : q.type === "video" ? "Filmer" : "Choisir un fichier"}
        <input type="file" aria-label={q.label} className="sr-only" accept={accept} capture={capture as any} onChange={async (e) => {
          const file = e.target.files?.[0]; e.target.value = "";
          if (!file) return;
          if (!files) return setError("Disponible pendant la collecte");
          const blob = file.type.startsWith("image/") ? await shrink(file) : file;
          if (blob.size > 12 * 1024 * 1024) return setError("Fichier trop lourd (12 Mo maximum)");
          setError(""); set(await files.save(blob, file.name));
        }} />
      </label>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

function Signature({ value, set, files }: { value?: Media; set: (v: any) => void; files?: Files }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const point = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return [(e.clientX - r.left) * (canvas.current!.width / r.width), (e.clientY - r.top) * (canvas.current!.height / r.height)] as const; };
  const url = value && files?.url(value);
  if (value) return <div>{url && <img src={url} alt="Signature" className="h-28 rounded-xl border bg-white" />}<button type="button" className="btn-light mt-2" onClick={() => set(undefined)}>Signer à nouveau</button></div>;
  return (
    <canvas ref={canvas} width={600} height={220} className="w-full touch-none rounded-xl border-2 border-dashed border-gray-300 bg-white" aria-label="Zone de signature"
      onPointerDown={(e) => { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); const g = canvas.current!.getContext("2d")!; g.lineWidth = 3; g.lineCap = "round"; g.beginPath(); g.moveTo(...point(e)); }}
      onPointerMove={(e) => { if (!drawing.current) return; const g = canvas.current!.getContext("2d")!; g.lineTo(...point(e)); g.stroke(); }}
      onPointerUp={() => { drawing.current = false; if (files) canvas.current!.toBlob(async (b) => b && set(await files.save(b, "signature.png")), "image/png"); }} />
  );
}
