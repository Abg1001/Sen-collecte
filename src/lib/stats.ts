/** Tests statistiques de base (sans dépendance) pour interpréter les enquêtes : khi-deux, t, F, régression, intervalles de confiance, voisin le plus proche. */

function lgamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t);
  let s = 1.000000000190015; for (const k of c) s += k / ++y;
  return -t + Math.log((2.5066282746310005 * s) / x);
}
/** Fonction gamma incomplète régularisée P(a, x). */
function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) { let ap = a, sum = 1 / a, del = sum; for (let n = 0; n < 300; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-14) break; } return sum * Math.exp(-x + a * Math.log(x) - lgamma(a)); }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 300; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break; }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}
/** Fonction bêta incomplète régularisée I_x(a, b). */
function betaI(a: number, b: number, x: number): number {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (a: number, b: number, x: number) => {
    let c = 1, d = 1 - ((a + b) * x) / (a + 1); if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; let h = d;
    for (let m = 1; m < 300; m++) {
      const m2 = 2 * m; let aa = (m * (b - m) * x) / ((a - 1 + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c;
      aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + 1 + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (bt * cf(a, b, x)) / a : 1 - (bt * cf(b, a, 1 - x)) / b;
}
export const chi2P = (chi: number, df: number) => (df > 0 && chi >= 0 ? Math.min(1, Math.max(0, 1 - gammaP(df / 2, chi / 2))) : 1);
export const tP = (t: number, df: number) => (df > 0 ? betaI(df / 2, 0.5, df / (df + t * t)) : 1);
export const fP = (f: number, d1: number, d2: number) => (f > 0 && d1 > 0 && d2 > 0 ? betaI(d2 / 2, d1 / 2, d2 / (d2 + d1 * f)) : 1);
const erf = (x: number) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
export const normP2 = (z: number) => 1 - erf(Math.abs(z) / Math.SQRT2);

/** Format français d'une probabilité. */
export const pText = (p: number) => (p < 0.001 ? "p < 0,001" : `p = ${p.toLocaleString("fr-FR", { maximumFractionDigits: 3 })}`);
export const significant = (p: number) => p < 0.05;

/** Intervalle de confiance de Wilson à 95 % d'une proportion. */
export function wilson(k: number, n: number, z = 1.96) {
  if (!n) return { lo: 0, hi: 0 };
  const p = k / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { lo: Math.max(0, (c - m) / d), hi: Math.min(1, (c + m) / d) };
}
/** Intervalle de confiance à 95 % d'une moyenne (loi normale ; approximation correcte dès ~30 valeurs). */
export const meanCI = (mean: number, sd: number, n: number) => { const h = n > 1 ? (1.96 * sd) / Math.sqrt(n) : 0; return { lo: mean - h, hi: mean + h }; };

/** Test du khi-deux d'indépendance sur un tableau croisé. */
export function chiSquare(cells: number[][]) {
  const rs = cells.map((r) => r.reduce((a, b) => a + b, 0)), cs = cells[0]?.map((_, j) => cells.reduce((a, r) => a + r[j], 0)) ?? [], n = rs.reduce((a, b) => a + b, 0);
  const R = rs.filter((x) => x > 0).length, C = cs.filter((x) => x > 0).length;
  if (n === 0 || R < 2 || C < 2) return { chi: 0, df: 0, p: 1, v: 0, n, reliable: false };
  let chi = 0, low = 0, tot = 0;
  for (let i = 0; i < cells.length; i++) for (let j = 0; j < cells[i].length; j++) { if (!rs[i] || !cs[j]) continue; const e = (rs[i] * cs[j]) / n; chi += (cells[i][j] - e) ** 2 / e; tot++; if (e < 5) low++; }
  const df = (R - 1) * (C - 1);
  return { chi, df, p: chi2P(chi, df), v: Math.sqrt(chi / (n * (Math.min(R, C) - 1))), n, reliable: low / tot <= 0.2 && n >= 20 };
}
/** Khi-deux d'adéquation à une répartition égale entre les modalités. */
export function uniformTest(counts: number[]) {
  const n = counts.reduce((a, b) => a + b, 0), k = counts.length;
  if (k < 2 || n === 0) return { p: 1, chi: 0, reliable: false };
  const e = n / k, chi = counts.reduce((a, c) => a + (c - e) ** 2 / e, 0);
  return { chi, p: chi2P(chi, k - 1), reliable: e >= 5 };
}
export function pearson(xs: number[], ys: number[]) {
  const n = xs.length; if (n < 4) return { r: 0, p: 1, n };
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  if (!sxx || !syy) return { r: 0, p: 1, n };
  const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy))), t = (r * Math.sqrt(n - 2)) / Math.sqrt(Math.max(1e-12, 1 - r * r));
  return { r, p: tP(t, n - 2), n };
}
/** Tendance linéaire d'une série (x = 0, 1, 2…). */
export function trend(ys: number[]) {
  const n = ys.length, xs = ys.map((_, i) => i), { r, p } = pearson(xs, ys);
  const mx = (n - 1) / 2, my = ys.reduce((a, b) => a + b, 0) / (n || 1), sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0) || 1;
  return { slope: xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx, r, p, n };
}
/** Analyse de variance à un facteur : une valeur numérique selon des groupes. */
export function anova(groups: number[][]) {
  const g = groups.filter((x) => x.length > 0), k = g.length, n = g.reduce((a, x) => a + x.length, 0);
  if (k < 2 || n - k < 1) return { f: 0, p: 1, eta2: 0, df1: 0, df2: 0 };
  const all = g.flat(), gm = all.reduce((a, b) => a + b, 0) / n;
  const ssb = g.reduce((a, x) => a + x.length * ((x.reduce((s, v) => s + v, 0) / x.length) - gm) ** 2, 0), ssw = g.reduce((a, x) => { const m = x.reduce((s, v) => s + v, 0) / x.length; return a + x.reduce((s, v) => s + (v - m) ** 2, 0); }, 0);
  if (!ssw) return { f: ssb > 0 ? Infinity : 0, p: ssb > 0 ? 0 : 1, eta2: ssb > 0 ? 1 : 0, df1: k - 1, df2: n - k };
  const f = ssb / (k - 1) / (ssw / (n - k));
  return { f, p: fP(f, k - 1, n - k), eta2: ssb / (ssb + ssw), df1: k - 1, df2: n - k };
}
export const skewness = (v: number[]) => { const n = v.length; if (n < 3) return 0; const m = v.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / n); return sd ? v.reduce((a, b) => a + ((b - m) / sd) ** 3, 0) / n : 0; };

/** Indice du plus proche voisin de Clark-Evans : R < 1 = regroupé, R ≈ 1 = aléatoire, R > 1 = régulier. */
export function nearestNeighbour(pts: { lat: number; lng: number }[]) {
  const P = pts.slice(0, 3000), n = P.length; if (n < 8) return null;
  const lat0 = P.reduce((a, p) => a + p.lat, 0) / n, kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
  const xy = P.map((p) => [p.lng * kx, p.lat * ky]);
  let sum = 0; for (let i = 0; i < n; i++) { let m = Infinity; for (let j = 0; j < n; j++) if (i !== j) { const d = Math.hypot(xy[i][0] - xy[j][0], xy[i][1] - xy[j][1]); if (d < m) m = d; } sum += m; }
  const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]), area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  if (!(area > 0)) return null;
  const dens = n / area, obs = sum / n, exp = 0.5 / Math.sqrt(dens), z = (obs - exp) / (0.26136 / Math.sqrt(n * dens));
  return { r: obs / exp, z, p: normP2(z), n, meanDistance: obs };
}
