/** Synthèse automatique d'une enquête : résultats marquants, qualité des données, liens statistiques, comparaison des enquêteurs, répartition spatiale. */
import { countBy, crossTab, fmt, kindOf, numbers, numStats, pct, type Col, type Row } from "./analyse";
import { anova, chiSquare, meanCI, nearestNeighbour, pearson, pText, uniformTest, wilson } from "./stats";

export type Assoc = { a: string; b: string; text: string; p: number; strength: number };
export type Synthesis = { headline: string[]; quality: { text: string; warn: boolean }[]; associations: Assoc[]; agents: string[]; space: string[] };
const META = ["statut", "enqueteur", "zone", "date_collecte"];
const pc = (x: number) => `${Math.round(x * 100)} %`;

export function synthesise(columns: Col[], rows: Row[]): Synthesis {
  const total = rows.length, out: Synthesis = { headline: [], quality: [], associations: [], agents: [], space: [] };
  const cols = columns.filter((c) => kindOf(c) !== "skip" && !META.includes(c.key));
  const cats = cols.filter((c) => kindOf(c) === "cat"), nums = cols.filter((c) => kindOf(c) === "num");

  // ---- résultats marquants
  const dates = rows.map((r) => String(r.date_collecte ?? "").slice(0, 10)).filter(Boolean).sort();
  out.headline.push(`${fmt(total)} soumission(s)${dates.length ? ` collectées du ${dates[0]} au ${dates[dates.length - 1]}` : ""}, par ${new Set(rows.map((r) => r.enqueteur)).size} enquêteur(s).`);
  const ok = rows.filter((r) => r.statut === "Validée").length, bad = rows.filter((r) => r.statut === "À corriger" || r.statut === "Non validée").length;
  out.headline.push(`${pct(ok, total)} des soumissions sont validées${bad ? ` et ${pct(bad, total)} sont à corriger ou non validées` : ""}.`);
  const found = cats.map((c) => { const { counts, answered } = countBy(rows, c.key); return { c, counts, answered }; })
    .filter((x) => x.answered >= 10 && x.counts.length >= 2 && x.counts.length <= 12)
    .map((x) => ({ ...x, top: x.counts[0], share: x.counts[0].n / x.answered, u: uniformTest(x.counts.map((k) => k.n)) }));
  for (const x of found.filter((y) => y.share >= 0.5).sort((a, b) => b.share - a.share).slice(0, 4)) {
    const w = wilson(x.top.n, x.answered);
    out.headline.push(`« ${x.c.label} » : « ${x.top.label} » l'emporte nettement avec ${pc(x.share)} des réponses (intervalle de confiance à 95 % : ${pc(w.lo)} à ${pc(w.hi)}).`);
  }
  for (const x of found.filter((y) => y.share < 0.5 && y.u.reliable && y.u.p < 0.05).slice(0, 2))
    out.headline.push(`« ${x.c.label} » : les réponses ne sont pas réparties au hasard (${pText(x.u.p)}) ; « ${x.top.label} » arrive en tête (${pc(x.share)}), sans majorité absolue.`);
  for (const c of nums.slice(0, 3)) {
    const v = numbers(rows, c.key), st = numStats(v);
    if (!st || st.n < 10) continue;
    const ci = meanCI(st.mean, st.sd, st.n);
    out.headline.push(`« ${c.label} » : moyenne ${fmt(st.mean)} (IC 95 % : ${fmt(ci.lo)} à ${fmt(ci.hi)}), médiane ${fmt(st.median)}, extrêmes ${fmt(st.min)} et ${fmt(st.max)}.`);
  }

  // ---- qualité des données
  const comp = cols.map((c) => ({ c, share: rows.filter((r) => r[c.key] != null && r[c.key] !== "").length / Math.max(1, total) })).sort((a, b) => a.share - b.share);
  const poor = comp.filter((x) => x.share < 0.7).slice(0, 3);
  if (poor.length) for (const x of poor) out.quality.push({ warn: true, text: `« ${x.c.label} » n'est renseignée que dans ${pc(x.share)} des soumissions : analysez-la avec prudence (ou rendez-la obligatoire).` });
  else if (cols.length) out.quality.push({ warn: false, text: `Complétude satisfaisante : chaque question est renseignée dans au moins ${pc(comp[0]?.share ?? 1)} des soumissions.` });
  const located = rows.filter((r) => r.latitude != null).length;
  out.quality.push({ warn: located / Math.max(1, total) < 0.8, text: `${pct(located, total)} des soumissions sont géolocalisées.` });
  const acc = numStats(numbers(rows, "precision_m"));
  if (acc && acc.n >= 5) { const rough = numbers(rows, "precision_m").filter((a) => a > 10).length; out.quality.push({ warn: rough / acc.n > 0.2, text: `Précision GPS : médiane ${fmt(acc.median)} m${rough ? `, ${pct(rough, acc.n)} des positions dépassent 10 m` : ""}.` }); }
  for (const c of nums) { const st = numStats(numbers(rows, c.key)); if (st && st.n >= 15 && st.outliers) out.quality.push({ warn: true, text: `« ${c.label} » contient ${st.outliers} valeur(s) atypique(s) à vérifier (erreur de saisie possible).` }); }
  const sig = (r: Row) => cols.map((c) => String(r[c.key] ?? "")).join("¦"), seen = new Map<string, number>();
  for (const r of rows) if (cols.some((c) => r[c.key] != null && r[c.key] !== "")) seen.set(sig(r), (seen.get(sig(r)) ?? 0) + 1);
  const dup = [...seen.values()].filter((n) => n > 1).reduce((a, n) => a + n - 1, 0);
  if (dup && cols.length >= 3) out.quality.push({ warn: true, text: `${dup} soumission(s) ont des réponses strictement identiques à une autre : possibles doublons à contrôler.` });
  const spots = new Map<string, number>();
  for (const r of rows) if (r.latitude != null) { const k = `${r.enqueteur}|${Number(r.latitude).toFixed(5)}|${Number(r.longitude).toFixed(5)}`; spots.set(k, (spots.get(k) ?? 0) + 1); }
  const stacked = [...spots.values()].filter((n) => n > 2).length;
  if (stacked) out.quality.push({ warn: true, text: `${stacked} endroit(s) où le même enquêteur a enregistré plus de 2 soumissions au même point GPS : à vérifier (fiche remplie sur place sans déplacement ?).` });

  // ---- liens statistiques
  const cand = cols.filter((c) => kindOf(c) === "cat" && countBy(rows, c.key).counts.length >= 2 && countBy(rows, c.key).counts.length <= 12).slice(0, 18);
  const assoc: Assoc[] = [];
  for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) {
    const x = crossTab(rows, cand[i].key, false, cand[j].key, false, 8);
    if (x.n < 20) continue;
    const t = chiSquare(x.cells);
    if (t.p >= 0.05 || t.v < 0.2 || !t.reliable) continue;
    let best = { i: 0, j: 0, p: -1, rest: 0 };
    x.cells.forEach((row, ii) => { const tt = row.reduce((a, b) => a + b, 0); if (tt >= 5) row.forEach((c, jj) => { const colTot = x.cells.reduce((a, r) => a + r[jj], 0), others = (colTot - c) / Math.max(1, x.n - tt); if (c / tt - others > best.p - best.rest) best = { i: ii, j: jj, p: c / tt, rest: others }; }); });
    const detail = best.p >= 0 ? ` Par exemple, pour « ${x.a[best.i]} », « ${x.b[best.j]} » représente ${pc(best.p)} des réponses contre ${pc(best.rest)} pour les autres.` : "";
    assoc.push({ a: cand[i].key, b: cand[j].key, p: t.p, strength: t.v, text: `« ${cand[i].label} » et « ${cand[j].label} » sont liées (V de Cramér = ${t.v.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}, ${pText(t.p)}).${detail}` });
  }
  for (const c of cand) for (const nn of nums) {
    const groups = new Map<string, number[]>();
    for (const r of rows) { const v = r[nn.key], k = r[c.key]; if (v == null || v === "" || isNaN(Number(v)) || k == null || k === "") continue; groups.set(String(k), [...(groups.get(String(k)) ?? []), Number(v)]); }
    const g = [...groups].filter(([, v]) => v.length >= 3);
    if (g.length < 2 || g.reduce((a, [, v]) => a + v.length, 0) < 20) continue;
    const t = anova(g.map(([, v]) => v));
    if (t.p >= 0.05 || t.eta2 < 0.06) continue;
    const means = g.map(([k, v]) => ({ k, m: v.reduce((a, b) => a + b, 0) / v.length })).sort((a, b) => b.m - a.m);
    assoc.push({ a: c.key, b: nn.key, p: t.p, strength: Math.sqrt(t.eta2), text: `« ${nn.label} » varie selon « ${c.label} » (analyse de variance : ${pText(t.p)}, ${pc(t.eta2)} de la variation expliquée) : moyenne la plus haute pour « ${means[0].k} » (${fmt(means[0].m)}), la plus basse pour « ${means[means.length - 1].k} » (${fmt(means[means.length - 1].m)}).` });
  }
  for (let i = 0; i < nums.length; i++) for (let j = i + 1; j < nums.length; j++) {
    const pairs = rows.filter((r) => r[nums[i].key] != null && r[nums[j].key] != null && r[nums[i].key] !== "" && r[nums[j].key] !== "" && !isNaN(Number(r[nums[i].key])) && !isNaN(Number(r[nums[j].key])));
    if (pairs.length < 15) continue;
    const t = pearson(pairs.map((r) => Number(r[nums[i].key])), pairs.map((r) => Number(r[nums[j].key])));
    if (t.p >= 0.05 || Math.abs(t.r) < 0.3) continue;
    assoc.push({ a: nums[i].key, b: nums[j].key, p: t.p, strength: Math.abs(t.r), text: `« ${nums[i].label} » et « ${nums[j].label} » évoluent ${t.r > 0 ? "dans le même sens" : "en sens inverse"} (corrélation r = ${t.r.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}, ${pText(t.p)}, ${t.n} couples).` });
  }
  out.associations = assoc.sort((a, b) => b.strength - a.strength).slice(0, 8);

  // ---- enquêteurs
  const by = new Map<string, { n: number; ok: number; bad: number }>();
  for (const r of rows) { const k = String(r.enqueteur ?? "?"), e = by.get(k) ?? { n: 0, ok: 0, bad: 0 }; e.n++; if (r.statut === "Validée") e.ok++; if (r.statut === "À corriger" || r.statut === "Non validée") e.bad++; by.set(k, e); }
  if (by.size >= 2) {
    const list = [...by].map(([name, e]) => ({ name, ...e })).sort((a, b) => b.n - a.n), avgBad = list.reduce((a, e) => a + e.bad, 0) / Math.max(1, total);
    out.agents.push(`${list[0].name} est le plus actif (${list[0].n} soumission(s), ${pct(list[0].n, total)} du total) ; ${list[list.length - 1].name} le moins actif (${list[list.length - 1].n}).`);
    for (const e of list.filter((e) => e.n >= 5 && avgBad > 0 && e.bad / e.n > Math.max(0.15, 2 * avgBad))) out.agents.push(`${e.name} : ${pct(e.bad, e.n)} de ses soumissions sont à corriger ou non validées, soit bien plus que la moyenne (${pct(Math.round(avgBad * total), total)}) : un accompagnement ou une reformation peut aider.`);
    const best = list.filter((e) => e.n >= 5).sort((a, b) => b.ok / b.n - a.ok / a.n)[0];
    if (best && best.ok > 0) out.agents.push(`${best.name} a le meilleur taux de validation (${pct(best.ok, best.n)}).`);
  }

  // ---- répartition spatiale
  const pts = rows.filter((r) => r.latitude != null && r.longitude != null).map((r) => ({ lat: Number(r.latitude), lng: Number(r.longitude) }));
  const nn = nearestNeighbour(pts);
  if (nn) {
    const d = nn.meanDistance >= 1000 ? `${(nn.meanDistance / 1000).toFixed(1)} km` : `${Math.round(nn.meanDistance)} m`;
    out.space.push(nn.p < 0.05 ? (nn.r < 1 ? `Les enquêtes sont regroupées en îlots (indice du plus proche voisin R = ${nn.r.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}, ${pText(nn.p)}) : distance moyenne au plus proche voisin ${d}. Des secteurs entiers peuvent rester non couverts.` : `Les enquêtes sont réparties de façon régulière sur le terrain (R = ${nn.r.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}, ${pText(nn.p)}) : bonne couverture, distance moyenne entre voisines ${d}.`) : `La répartition spatiale ne diffère pas significativement d'une répartition aléatoire (R = ${nn.r.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}, ${pText(nn.p)}).`);
  }
  const zones = countBy(rows, "zone").counts;
  if (zones.length >= 2) {
    const z = zones[0]; out.space.push(`La zone « ${z.label} » concentre ${pct(z.n, zones.reduce((a, c) => a + c.n, 0))} des soumissions ; « ${zones[zones.length - 1].label} » en compte le moins (${zones[zones.length - 1].n}).`);
    const hors = zones.find((x) => x.label === "Hors zone"); if (hors) out.space.push(`${hors.n} soumission(s) ont été faites hors de toute zone d'intervention : à vérifier.`);
  }
  return out;
}
