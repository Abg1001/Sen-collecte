/** Modèle de formulaire partagé par l'éditeur, la collecte et le serveur. */
export const TYPES = {
  text: "Texte court", long_text: "Texte long", integer: "Nombre entier", decimal: "Nombre décimal",
  date: "Date", time: "Heure", datetime: "Date et heure", select_one: "Choix unique", select_multiple: "Choix multiple",
  dropdown: "Liste déroulante", yes_no: "Oui / Non", consent: "Consentement éclairé", matrix: "Tableau de réponses",
  signature: "Signature", photo: "Photo (appareil)", image: "Image (galerie)", audio: "Enregistrement audio",
  video: "Vidéo", file: "Fichier joint", gps: "Position GPS", map_point: "Point sur la carte",
  coordinates: "Coordonnées saisies", barcode: "Code QR / code-barres", calculate: "Calcul automatique",
  note: "Note d'information", auto_id: "Identifiant automatique",
} as const;
export type Type = keyof typeof TYPES;
export const CHOICE_TYPES: Type[] = ["select_one", "select_multiple", "dropdown", "matrix"];
export const MEDIA_TYPES: Type[] = ["signature", "photo", "image", "audio", "video", "file"];
export const GEO_TYPES: Type[] = ["gps", "map_point", "coordinates"];

export type Choice = { value: string; label: string };
export type Condition = { question: string; op: "=" | "!=" | ">" | "<" | "contains"; value: string };
export type Question = {
  name: string; label: string; type: Type; required: boolean; hint?: string; choices?: Choice[];
  rows?: string[]; min?: number; max?: number; calculation?: string; visibleIf?: Condition | null;
};
export type Section = { title: string; code?: string; repeatable?: boolean; questions: Question[] };
import type { GeometrySetting } from "./geometry";
export type Definition = { title: string; description?: string; instructions?: string; geometry?: GeometrySetting | null; sections: Section[] };
export type Answers = Record<string, any>;
export type Media = { media: string; name: string; mime: string };
export type Point = { lat: number; lng: number; accuracy?: number | null; altitude?: number | null; capturedAt: string; method: "gps" | "manual" };

export const sectionKey = (i: number) => `groupe_${i + 1}`;
export const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);

/** Noms techniques et valeurs de choix uniques et valides. */
export function normalize(def: Definition): Definition {
  const seen = new Set<string>();
  const unique = (base: string, set: Set<string>) => { let n = base, i = 2; while (set.has(n)) n = `${base}_${i++}`; set.add(n); return n; };
  return {
    ...def,
    sections: def.sections.map((s) => ({
      ...s,
      questions: s.questions.map((q) => {
        let base = slug(q.name || q.label) || "question";
        if (/^\d/.test(base)) base = `q_${base}`;
        if (/^groupe_\d+$/.test(base)) base = `champ_${base}`;
        const values = new Set<string>();
        return {
          ...q, name: unique(base, seen),
          choices: CHOICE_TYPES.includes(q.type)
            ? (q.choices ?? []).filter((c) => c.label.trim()).map((c) => ({ label: c.label.trim(), value: unique(c.value || slug(c.label) || "choix", values) }))
            : undefined,
        };
      }),
    })),
  };
}

export function problems(def: Definition): string[] {
  const out: string[] = [];
  if (!def.sections.some((s) => s.questions.length)) out.push("Le formulaire ne contient aucune question.");
  for (const q of def.sections.flatMap((s) => s.questions)) {
    if (!q.label.trim()) out.push("Une question n'a pas de libellé.");
    if (CHOICE_TYPES.includes(q.type) && !q.choices?.length) out.push(`« ${q.label} » : ajoutez au moins un choix.`);
    if (q.type === "matrix" && !q.rows?.length) out.push(`« ${q.label} » : ajoutez au moins une ligne au tableau.`);
  }
  return out;
}

export const isEmpty = (v: unknown) =>
  v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

export function visible(q: Question, scope: Answers): boolean {
  const c = q.visibleIf;
  if (!c?.question) return true;
  const v = scope[c.question];
  const list = (Array.isArray(v) ? v : [v]).map((x) => String(x ?? ""));
  if (c.op === "=") return list.includes(c.value);
  if (c.op === "!=") return !list.includes(c.value);
  if (c.op === "contains") return list.some((x) => x.toLowerCase().includes(c.value.toLowerCase()));
  if (isEmpty(v)) return false;
  return c.op === ">" ? Number(v) > Number(c.value) : Number(v) < Number(c.value);
}

/** Calcul arithmétique sûr : nombres, ${champ}, + - * / et parenthèses. */
export function calculate(expr: string, scope: Answers): number | "" {
  const tokens = expr.replace(/\$\{(\w+)\}/g, (_, n) => `(${Number(scope[n]) || 0})`).match(/\d+(\.\d+)?|[()+\-*/]|\S/g) ?? [];
  let i = 0;
  const factor = (): number => {
    const t = tokens[i++];
    if (t === "-") return -factor();
    if (t === "(") { const v = sum(); i++; return v; }
    return Number(t);
  };
  const product = (): number => { let v = factor(); while (tokens[i] === "*" || tokens[i] === "/") v = tokens[i++] === "*" ? v * factor() : v / factor(); return v; };
  const sum = (): number => { let v = product(); while (tokens[i] === "+" || tokens[i] === "-") v = tokens[i++] === "+" ? v + product() : v - product(); return v; };
  const r = sum();
  return Number.isFinite(r) && i >= tokens.length ? Math.round(r * 1000) / 1000 : "";
}

export function checkAnswer(q: Question, v: unknown): string | null {
  if (q.type === "note" || q.type === "calculate" || q.type === "auto_id") return null;
  if (q.type === "matrix") {
    const done = Object.keys((v as object) ?? {}).length;
    return q.required && done < (q.rows?.length ?? 0) ? "Répondez à chaque ligne du tableau" : null;
  }
  if (isEmpty(v)) return q.required ? "Réponse obligatoire" : null;
  if (q.type === "consent" && q.required && v !== "oui") return "Le consentement est nécessaire pour continuer";
  if (q.type === "integer" && !Number.isInteger(Number(v))) return "Nombre entier attendu";
  if (q.type === "integer" || q.type === "decimal") {
    if (!Number.isFinite(Number(v))) return "Nombre attendu";
    if (q.min != null && Number(v) < q.min) return `Minimum : ${q.min}`;
    if (q.max != null && Number(v) > q.max) return `Maximum : ${q.max}`;
  }
  if (q.type === "text" || q.type === "long_text") {
    if (q.min != null && String(v).length < q.min) return `Au moins ${q.min} caractères`;
    if (q.max != null && String(v).length > q.max) return `Au plus ${q.max} caractères`;
  }
  if (GEO_TYPES.includes(q.type)) {
    const p = v as Point;
    if (!(Math.abs(p?.lat) <= 90 && Math.abs(p?.lng) <= 180)) return "Coordonnées invalides";
  }
  return null;
}

/** Erreurs d'une enquête, indexées par « nom » ou « groupe.indice.nom ». Les réponses masquées sont ignorées. */
export function validate(def: Definition, answers: Answers, only?: number): Record<string, string> {
  const errors: Record<string, string> = {};
  def.sections.forEach((s, i) => {
    if (only !== undefined && only !== i) return;
    const rows: [string, Answers][] = s.repeatable
      ? ((answers[sectionKey(i)] as Answers[]) ?? [{}]).map((r, n) => [`${sectionKey(i)}.${n}.`, r])
      : [["", answers]];
    for (const [prefix, row] of rows)
      for (const q of s.questions) {
        const scope = { ...answers, ...row };
        if (!visible(q, scope)) continue;
        const e = checkAnswer(q, row[q.name]);
        if (e) errors[prefix + q.name] = e;
      }
  });
  return errors;
}

/** Texte lisible d'une réponse (les médias et positions sont affichés à part). */
export function display(q: Question, v: any): string {
  if (isEmpty(v)) return "—";
  const label = (x: string) => q.choices?.find((c) => c.value === x)?.label ?? x;
  if (q.type === "yes_no" || q.type === "consent") return v === "oui" ? "Oui" : "Non";
  if (q.type === "matrix") return Object.entries(v).map(([row, c]) => `${q.rows?.[Number(row)] ?? row} : ${label(c as string)}`).join(" ; ");
  if (Array.isArray(v)) return v.map(label).join(", ");
  if (GEO_TYPES.includes(q.type)) return `${v.lat.toFixed(6)}, ${v.lng.toFixed(6)}`;
  if (typeof v === "object") return v.name ?? "fichier";
  return q.choices ? label(v) : String(v);
}

/** Titre affiché d'un groupe : « A. Identification ». */
export const sectionLabel = (s: { code?: string; title: string }) => (s.code ? `${s.code}. ${s.title}` : s.title);
