import { meanCI, pText, skewness, trend, uniformTest, wilson } from "./stats";
/** Statistiques descriptives et interprétations automatiques en français, à partir du tableau des soumissions. */
export type Col = { key: string; label: string; type?: string; group?: string };
export type Row = Record<string, string | number | null>;
export type Kind = "cat" | "multi" | "num" | "date" | "skip";

const CAT = ["select_one", "yes_no", "dropdown", "consent", "rating", "ranking"];
export function kindOf(c: Col): Kind {
  if (!c.type || ["meta"].includes(c.type)) return ["statut", "enqueteur", "zone"].includes(c.key) ? "cat" : "skip";
  if (CAT.includes(c.type)) return "cat";
  if (c.type === "select_multiple") return "multi";
  if (["integer", "decimal", "calculate", "range"].includes(c.type)) return ["latitude", "longitude", "precision_m", "version"].includes(c.key) ? "skip" : "num";
  if (["date", "datetime"].includes(c.type)) return c.key === "date_reception" ? "skip" : "date";
  return "skip";
}
export const NONE = "Sans réponse";
export type Count = { label: string; n: number };

export function countBy(rows: Row[], key: string, multi = false): { counts: Count[]; answered: number } {
  const m = new Map<string, number>();
  let answered = 0;
  for (const r of rows) {
    const v = r[key];
    if (v == null || v === "") continue;
    answered++;
    for (const part of multi ? String(v).split(/\s*,\s*/).filter(Boolean) : [String(v)]) m.set(part, (m.get(part) ?? 0) + 1);
  }
  return { counts: [...m].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)), answered };
}
export const numbers = (rows: Row[], key: string) => rows.map((r) => r[key]).filter((v) => v != null && v !== "" && !isNaN(Number(v))).map(Number);
const quant = (s: number[], q: number) => { const i = (s.length - 1) * q, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
export function numStats(v: number[]) {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b), n = s.length, sum = s.reduce((a, b) => a + b, 0), mean = sum / n;
  const sd = n > 1 ? Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  const q1 = quant(s, 0.25), q3 = quant(s, 0.75), iqr = q3 - q1;
  const outliers = s.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr).length;
  return { n, sum, mean, sd, min: s[0], max: s[n - 1], median: quant(s, 0.5), q1, q3, outliers };
}
export function histogram(v: number[], bins = 8): Count[] {
  if (!v.length) return [];
  const min = Math.min(...v), max = Math.max(...v);
  if (min === max) return [{ label: fmt(min), n: v.length }];
  const k = Math.min(bins, Math.max(3, Math.ceil(Math.sqrt(v.length)))), w = (max - min) / k;
  const out = Array.from({ length: k }, (_, i) => ({ label: `${fmt(min + i * w)}–${fmt(min + (i + 1) * w)}`, n: 0 }));
  for (const x of v) out[Math.min(k - 1, Math.floor((x - min) / w))].n++;
  return out;
}
export function timeSeries(rows: Row[], key: string, unit: "day" | "month"): Count[] {
  const m = new Map<string, number>();
  for (const r of rows) { const v = r[key]; if (!v) continue; const d = String(v).slice(0, unit === "day" ? 10 : 7); m.set(d, (m.get(d) ?? 0) + 1); }
  const keys = [...m.keys()].sort();
  if (!keys.length) return [];
  const out: Count[] = [], cur = new Date(keys[0] + (unit === "day" ? "T00:00:00Z" : "-01T00:00:00Z")), end = new Date(keys[keys.length - 1] + (unit === "day" ? "T00:00:00Z" : "-01T00:00:00Z"));
  for (let guard = 0; cur <= end && guard < 800; guard++) {
    const k = cur.toISOString().slice(0, unit === "day" ? 10 : 7);
    out.push({ label: k, n: m.get(k) ?? 0 });
    if (unit === "day") cur.setUTCDate(cur.getUTCDate() + 1); else cur.setUTCMonth(cur.getUTCMonth() + 1);
  }
  return out;
}
export function crossTab(rows: Row[], k1: string, m1: boolean, k2: string, m2: boolean, maxCats = 8) {
  const split = (v: unknown, multi: boolean) => v == null || v === "" ? null : multi ? String(v).split(/\s*,\s*/).filter(Boolean) : [String(v)];
  const top = (key: string, multi: boolean) => countBy(rows, key, multi).counts.slice(0, maxCats).map((c) => c.label);
  const a = top(k1, m1), b = top(k2, m2), cells = a.map(() => b.map(() => 0));
  let n = 0;
  for (const r of rows) for (const x of split(r[k1], m1) ?? []) for (const y of split(r[k2], m2) ?? []) {
    const i = a.indexOf(x), j = b.indexOf(y);
    if (i >= 0 && j >= 0) { cells[i][j]++; n++; }
  }
  return { a, b, cells, n };
}
/** V de Cramér : force du lien entre deux variables qualitatives (0 = aucun, 1 = total). */
export function cramerV(cells: number[][]) {
  const rows = cells.map((r) => r.reduce((x, y) => x + y, 0)), cols = cells[0]?.map((_, j) => cells.reduce((x, r) => x + r[j], 0)) ?? [], n = rows.reduce((x, y) => x + y, 0);
  const r = rows.filter((x) => x > 0).length, c = cols.filter((x) => x > 0).length;
  if (n === 0 || r < 2 || c < 2) return 0;
  let chi = 0;
  for (let i = 0; i < cells.length; i++) for (let j = 0; j < cells[i].length; j++) { const e = (rows[i] * cols[j]) / n; if (e > 0) chi += (cells[i][j] - e) ** 2 / e; }
  return Math.sqrt(chi / (n * (Math.min(r, c) - 1)));
}

export const fmt = (x: number) => (Number.isInteger(x) ? x.toLocaleString("fr-FR") : x.toLocaleString("fr-FR", { maximumFractionDigits: Math.abs(x) < 10 ? 2 : 1 }));
export const pct = (a: number, b: number) => (b ? `${(Math.round((a / b) * 1000) / 10).toLocaleString("fr-FR")} %` : "0 %");
const small = (n: number) => (n < 30 ? ` Avec seulement ${n} réponse(s), ces résultats sont indicatifs : confirmez-les avec davantage de données.` : "");

/** Phrases d'interprétation d'une question qualitative. */
export function readCategorical(label: string, counts: Count[], answered: number, total: number, multi = false): string[] {
  if (!counts.length) return [`Personne n'a encore répondu à « ${label} ».`];
  const sum = counts.reduce((a, c) => a + c.n, 0), base = multi ? answered : sum, [first, second] = counts;
  const out = [`Sur ${total} soumission(s), ${answered} ont répondu à cette question (${pct(answered, total)}).`];
  if (counts.length === 1) out.push(`Toutes les réponses sont identiques : « ${first.label} ».`);
  else {
    out.push(`« ${first.label} » est la réponse la plus citée : ${first.n} fois, soit ${pct(first.n, base)} des ${multi ? "répondants" : "réponses"}, devant « ${second.label} » (${pct(second.n, base)}).`);
    const share = first.n / base;
    if (base >= 10) { const w = wilson(first.n, base); out.push(`Compte tenu de la taille de l'échantillon (${base}), la vraie part de « ${first.label} » se situe entre ${Math.round(w.lo * 100)} % et ${Math.round(w.hi * 100)} % (intervalle de confiance à 95 %).`); }
    if (!multi && counts.length >= 2 && base >= 20) { const u = uniformTest(counts.map((c) => c.n)); if (u.reliable) out.push(u.p < 0.05 ? `Les modalités ne sont pas équilibrées : l'écart avec une répartition égale est statistiquement significatif (${pText(u.p)}).` : `Les écarts entre modalités restent compatibles avec une répartition égale (${pText(u.p)}) : on ne peut pas affirmer qu'une modalité domine.`); }
    if (!multi && share > 0.6) out.push("La distribution est très concentrée : une seule modalité domine nettement.");
    else if (!multi && share < 0.4 && counts.length > 3) out.push("Les réponses sont dispersées entre plusieurs modalités, sans majorité claire.");
    if (!multi && counts.length >= 3) { const t = counts.slice(0, 3).reduce((a, c) => a + c.n, 0); out.push(`Les trois premières modalités regroupent ${pct(t, base)} des réponses.`); }
    const last = counts[counts.length - 1];
    if (counts.length > 3) out.push(`À l'opposé, « ${last.label} » est la moins citée (${last.n}).`);
  }
  if (multi) out.push("Plusieurs choix étant possibles, les pourcentages se calculent sur les répondants et leur somme peut dépasser 100 %.");
  if (answered / Math.max(total, 1) < 0.7) out.push(`Attention : ${pct(total - answered, total)} des soumissions n'ont pas de réponse ; cela peut biaiser la lecture.`);
  const s = small(answered); if (s) out.push(s.trim());
  return out;
}
export function readNumeric(label: string, st: ReturnType<typeof numStats>, total: number, unit = "", values?: number[]): string[] {
  if (!st) return [`Aucune valeur numérique n'a encore été saisie pour « ${label} ».`];
  const out = [`${st.n} valeur(s) sur ${total} soumission(s). Moyenne : ${fmt(st.mean)}${unit}, médiane : ${fmt(st.median)}${unit}, de ${fmt(st.min)} à ${fmt(st.max)}${unit}.`];
  out.push(`La moitié des valeurs se situe entre ${fmt(st.q1)} et ${fmt(st.q3)}${unit}.`);
  if (st.median !== 0 && st.mean > st.median * 1.2) out.push("La moyenne dépasse nettement la médiane : quelques valeurs élevées tirent la moyenne vers le haut. La médiane représente mieux le cas habituel.");
  else if (st.median !== 0 && st.mean < st.median * 0.8) out.push("La moyenne est nettement sous la médiane : quelques valeurs très faibles la tirent vers le bas.");
  else if (st.n > 2) out.push("Moyenne et médiane sont proches : la distribution est plutôt équilibrée.");
  if (st.sd > 0 && st.mean !== 0 && st.sd / Math.abs(st.mean) > 1) out.push("La dispersion est forte (écart-type supérieur à la moyenne) : les situations sont très hétérogènes.");
  if (st.n >= 10) { const ci = meanCI(st.mean, st.sd, st.n); out.push(`La vraie moyenne de la population enquêtée se situe très probablement entre ${fmt(ci.lo)} et ${fmt(ci.hi)}${unit} (intervalle de confiance à 95 %).`); }
  if (values && values.length >= 15) { const sk = skewness(values); if (sk > 1) out.push("La distribution est étalée vers les grandes valeurs (asymétrie positive) : la majorité des cas se trouve dans les petites valeurs."); else if (sk < -1) out.push("La distribution est étalée vers les petites valeurs (asymétrie négative) : la majorité des cas se trouve dans les grandes valeurs."); }
  if (st.outliers) out.push(`${st.outliers} valeur(s) atypique(s) détectée(s) : vérifiez-les, il peut s'agir d'erreurs de saisie ou de cas particuliers.`);
  const s = small(st.n); if (s) out.push(s.trim());
  return out;
}
export function readSeries(label: string, s: Count[], unit: "day" | "month"): string[] {
  const total = s.reduce((a, c) => a + c.n, 0);
  if (!total) return ["Aucune donnée datée pour le moment."];
  const peak = s.reduce((a, c) => (c.n > a.n ? c : a)), per = unit === "day" ? "jour" : "mois";
  const out = [`${total} soumission(s) sur ${s.length} ${per}(s). Pic d'activité : ${peak.label} avec ${peak.n}.`, `Rythme moyen : ${fmt(total / s.length)} par ${per}.`];
  if (s.length >= 4) {
    const h = Math.floor(s.length / 2), a = s.slice(0, h).reduce((x, c) => x + c.n, 0) / h, b = s.slice(h).reduce((x, c) => x + c.n, 0) / (s.length - h);
    if (a === 0 && b > 0) out.push("L'activité démarre sur la seconde moitié de la période.");
    else if (b > a * 1.2) out.push(`Tendance à la hausse : +${Math.round((b / a - 1) * 100)} % entre la première et la seconde moitié de la période.`);
    else if (b < a * 0.8) out.push(`Tendance à la baisse : ${Math.round((b / a - 1) * 100)} % entre la première et la seconde moitié de la période.`);
    else out.push("L'activité est globalement stable sur la période.");
    if (s.length >= 6) { const t = trend(s.map((c) => c.n)); out.push(t.p < 0.05 ? `La tendance ${t.slope > 0 ? "à la hausse" : "à la baisse"} est statistiquement significative (${t.slope > 0 ? "+" : ""}${t.slope.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} par ${per}, ${pText(t.p)}).` : `Les variations d'un ${per} à l'autre ne dessinent pas de tendance statistiquement établie (${pText(t.p)}) : elles peuvent relever du hasard.`); }
    const idle = s.filter((c) => c.n === 0).length;
    if (idle) out.push(`${idle} ${per}(s) sans aucune collecte.`);
  }
  void label;
  return out;
}
export function readCross(l1: string, l2: string, x: ReturnType<typeof crossTab>): string[] {
  if (x.n === 0) return ["Aucune soumission ne contient une réponse aux deux questions."];
  const v = cramerV(x.cells), out = [`${x.n} réponse(s) croisées entre « ${l1} » et « ${l2} ».`];
  let best = { i: 0, j: 0, p: -1 };
  x.cells.forEach((row, i) => { const t = row.reduce((a, c) => a + c, 0); if (t >= 3) row.forEach((c, j) => { if (c / t > best.p) best = { i, j, p: c / t }; }); });
  if (best.p >= 0) out.push(`Pour « ${x.a[best.i]} », la réponse « ${x.b[best.j]} » domine : ${Math.round(best.p * 100)} % des cas.`);
  const force = v < 0.1 ? "très faible, voire inexistant" : v < 0.3 ? "faible à modéré" : v < 0.5 ? "net" : "fort";
  out.push(`Lien statistique entre les deux questions : ${force} (V de Cramér = ${v.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}).`);
  if (v >= 0.1) out.push("Un lien statistique n'est pas une preuve de cause à effet : il indique seulement que les deux réponses évoluent ensemble.");
  const s = small(x.n); if (s) out.push(s.trim());
  return out;
}

/** Lecture propre au type de graphique affiché (le même jeu de données ne se lit pas de la même façon en secteurs, en barres ou en courbe). */
export function readChart(kind: string, labels: string[], values: number[]): string[] {
  const tot = values.reduce((a, b) => a + b, 0);
  if (!labels.length || !tot) return [];
  const i = values.indexOf(Math.max(...values)), j = values.indexOf(Math.min(...values));
  if (kind === "pie" || kind === "donut") {
    const share = values[i] / tot;
    return [share > 0.5 ? `Lecture du graphique : « ${labels[i]} » occupe plus de la moitié du cercle (${pct(values[i], tot)}).` : `Lecture du graphique : aucune part ne dépasse la moitié du cercle ; la plus grande, « ${labels[i]} », en occupe ${pct(values[i], tot)}.`,
      ...(labels.length > 6 ? ["Au-delà de 6 parts, un diagramme en barres se lit plus facilement."] : [])];
  }
  if (kind === "bar" || kind === "hbar") {
    const ratio = values[j] > 0 ? values[i] / values[j] : null;
    return [`Lecture du graphique : la barre la plus haute (« ${labels[i]} », ${fmt(values[i])}) ${ratio ? `est ${fmt(Math.round(ratio * 10) / 10)} fois plus grande que la plus basse (« ${labels[j]} », ${fmt(values[j])})` : `dépasse largement la plus basse, nulle (« ${labels[j]} »)`}.`];
  }
  if (kind === "line" || kind === "area") {
    const t = trend(values);
    return [`Lecture de la courbe : ${t.n >= 4 && t.p < 0.05 ? (t.slope > 0 ? "elle monte" : "elle descend") + " de façon régulière" : "elle fluctue sans tendance nette"} ; point haut le ${labels[i]} (${fmt(values[i])}), point bas le ${labels[j]} (${fmt(values[j])}).`];
  }
  return [];
}
