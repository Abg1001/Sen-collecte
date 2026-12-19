"use client";
import { forwardRef } from "react";

export type ChartKind = "bar" | "hbar" | "pie" | "donut" | "line" | "area" | "stacked" | "grouped" | "stacked100" | "scatter";
export type ChartSpec = { kind: ChartKind; title: string; labels: string[]; series: { name: string; values: number[] }[]; points?: { x: number; y: number }[]; xLabel?: string; yLabel?: string };
export const PALETTE = ["#0c7a52", "#1d6fd0", "#e6a017", "#c2410c", "#7c3aed", "#0891b2", "#be185d", "#4d7c0f", "#64748b", "#a16207"];
const W = 640, H = 360, FONT = "Inter, Arial, sans-serif", INK = "#1f2937", GRID = "#e5e7eb";
const nice = (max: number) => { if (max <= 0) return 1; const p = 10 ** Math.floor(Math.log10(max)), f = max / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
const short = (s: string, n = 16) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const num = (x: number) => x.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

export const CHART_CHOICES: Record<string, ChartKind[]> = {
  cat: ["bar", "hbar", "pie", "donut"], multi: ["hbar", "bar"], num: ["bar", "line", "area"], series: ["line", "area", "bar"],
  cross: ["stacked", "grouped", "stacked100", "hbar"],
};
export const KIND_LABEL: Record<ChartKind, string> = { bar: "Colonnes", hbar: "Barres", pie: "Secteurs", donut: "Anneau", line: "Courbe", area: "Aire", stacked: "Empilé", grouped: "Groupé", stacked100: "Empilé 100 %", scatter: "Nuage de points" };

export const Chart = forwardRef<SVGSVGElement, { spec: ChartSpec }>(function Chart({ spec }, ref) {
  const { kind, labels, series } = spec;
  const total = series[0]?.values.reduce((a, b) => a + b, 0) ?? 0;
  const aria = `${spec.title}. ${labels.slice(0, 6).map((l, i) => `${l} : ${series[0]?.values[i] ?? 0}`).join(", ")}`;
  const frame = (children: React.ReactNode, legend = series.length > 1 || kind === "pie" || kind === "donut") => (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H + (legend && series.length > 1 ? 28 : 0)}`} role="img" aria-label={aria} style={{ width: "100%", height: "auto", fontFamily: FONT, background: "#fff" }}>
      <rect width="100%" height="100%" fill="#fff" />{children}
      {legend && series.length > 1 && series.map((s, i) => <g key={s.name} transform={`translate(${12 + i * 130},${H + 6})`}><rect width="11" height="11" rx="2" fill={PALETTE[i % PALETTE.length]} /><text x="16" y="10" fontSize="14" fill={INK}>{short(s.name, 15)}</text></g>)}
    </svg>);
  if (!labels.length && kind !== "scatter") return frame(<text x={W / 2} y={H / 2} textAnchor="middle" fill="#6b7280" fontSize="14">Pas encore de données</text>, false);

  if (kind === "pie" || kind === "donut") {
    const vals = series[0].values, cx = 190, cy = 180, r = 140, ir = kind === "donut" ? 78 : 0;
    let a = -Math.PI / 2;
    const arcs = vals.map((v, i) => {
      const sweep = total ? (v / total) * Math.PI * 2 : 0, a0 = a, a1 = (a += sweep), big = sweep > Math.PI ? 1 : 0;
      const p = (ang: number, rad: number) => `${cx + rad * Math.cos(ang)},${cy + rad * Math.sin(ang)}`;
      const d = sweep >= Math.PI * 2 - 1e-6 ? `M${cx - r},${cy} a${r},${r} 0 1,0 ${2 * r},0 a${r},${r} 0 1,0 ${-2 * r},0${ir ? ` M${cx - ir},${cy} a${ir},${ir} 0 1,1 ${2 * ir},0 a${ir},${ir} 0 1,1 ${-2 * ir},0` : ""}`
        : `M${p(a0, r)} A${r},${r} 0 ${big} 1 ${p(a1, r)} ${ir ? `L${p(a1, ir)} A${ir},${ir} 0 ${big} 0 ${p(a0, ir)}` : `L${cx},${cy}`} Z`;
      return <path key={i} d={d} fill={PALETTE[i % PALETTE.length]} fillRule="evenodd" stroke="#fff" strokeWidth="2" />;
    });
    return frame(<>{arcs}
      {ir > 0 && <><text x={cx} y={cy - 2} textAnchor="middle" fontSize="26" fontWeight="700" fill={INK}>{num(total)}</text><text x={cx} y={cy + 18} textAnchor="middle" fontSize="14" fill="#6b7280">réponses</text></>}
      {labels.slice(0, 10).map((l, i) => <g key={l} transform={`translate(360,${40 + i * 28})`}><rect width="13" height="13" rx="3" fill={PALETTE[i % PALETTE.length]} />
        <text x="20" y="11" fontSize="14" fill={INK}>{short(l, 24)}</text><text x="20" y="11" dx="190" textAnchor="end" fontSize="14" fontWeight="600" fill={INK}>{vals[i]} ({total ? Math.round((vals[i] / total) * 100) : 0} %)</text></g>)}</>, false);
  }

  if (kind === "scatter") {
    const pts = spec.points ?? [];
    if (!pts.length) return frame(<text x={W / 2} y={H / 2} textAnchor="middle" fill="#6b7280">Pas encore de données</text>, false);
    const [x0, x1, y0, y1] = [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y))];
    const sx = (v: number) => 60 + ((v - x0) / (x1 - x0 || 1)) * (W - 90), sy = (v: number) => H - 50 - ((v - y0) / (y1 - y0 || 1)) * (H - 90);
    return frame(<>
      <line x1="60" y1={H - 50} x2={W - 30} y2={H - 50} stroke={INK} /><line x1="60" y1="40" x2="60" y2={H - 50} stroke={INK} />
      {[0, 0.5, 1].map((t) => <g key={t}><text x={sx(x0 + (x1 - x0) * t)} y={H - 32} textAnchor="middle" fontSize="14" fill="#6b7280">{num(x0 + (x1 - x0) * t)}</text><text x="54" y={sy(y0 + (y1 - y0) * t) + 4} textAnchor="end" fontSize="14" fill="#6b7280">{num(y0 + (y1 - y0) * t)}</text></g>)}
      {pts.slice(0, 2000).map((p, i) => <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r="4" fill={PALETTE[0]} fillOpacity="0.6" />)}
      <text x={W / 2} y={H - 8} textAnchor="middle" fontSize="14" fill={INK}>{short(spec.xLabel ?? "", 60)}</text>
      <text transform={`translate(14,${H / 2}) rotate(-90)`} textAnchor="middle" fontSize="14" fill={INK}>{short(spec.yLabel ?? "", 40)}</text></>, false);
  }

  const horizontal = kind === "hbar";
  const stacked = kind === "stacked" || kind === "stacked100";
  const pctMode = kind === "stacked100";
  const colTotals = labels.map((_, i) => series.reduce((a, s) => a + (s.values[i] ?? 0), 0));
  const value = (si: number, i: number) => pctMode ? (colTotals[i] ? (series[si].values[i] / colTotals[i]) * 100 : 0) : series[si].values[i] ?? 0;
  const maxV = nice(pctMode ? 100 : stacked ? Math.max(...colTotals) : Math.max(...series.flatMap((s) => s.values), 0));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * maxV);
  const left = horizontal ? 130 : 56, right = 24, top = 24, bottom = horizontal ? 36 : 70;
  const pw = W - left - right, ph = H - top - bottom, n = labels.length;

  if (horizontal) {
    const bh = ph / n, thick = Math.min(26, bh * 0.7);
    return frame(<>
      {ticks.map((t) => <g key={t}><line x1={left + (t / maxV) * pw} x2={left + (t / maxV) * pw} y1={top} y2={top + ph} stroke={GRID} /><text x={left + (t / maxV) * pw} y={top + ph + 16} textAnchor="middle" fontSize="14" fill="#6b7280">{num(t)}{pctMode ? " %" : ""}</text></g>)}
      {labels.map((l, i) => { let acc = 0; return <g key={i}><text x={left - 8} y={top + bh * i + bh / 2 + 4} textAnchor="end" fontSize="14" fill={INK}>{short(l, 20)}</text>
        {series.map((s, si) => { const v = value(si, i), x = stacked ? left + (acc / maxV) * pw : left; const w = (v / maxV) * pw; acc += v; return <g key={si}><rect x={x} y={top + bh * i + (bh - thick) / 2} width={Math.max(w, 0)} height={thick} rx="3" fill={PALETTE[(series.length > 1 ? si : 0) % PALETTE.length]} />
          {series.length === 1 && <text x={x + w + 6} y={top + bh * i + bh / 2 + 4} fontSize="14" fontWeight="600" fill={INK}>{num(v)}</text>}</g>; })}</g>; })}</>);
  }

  const slot = pw / n, x = (i: number) => left + slot * i + slot / 2, y = (v: number) => top + ph - (v / maxV) * ph;
  const axes = <>
    {ticks.map((t) => <g key={t}><line x1={left} x2={left + pw} y1={y(t)} y2={y(t)} stroke={GRID} /><text x={left - 6} y={y(t) + 4} textAnchor="end" fontSize="14" fill="#6b7280">{num(t)}{pctMode ? " %" : ""}</text></g>)}
    {labels.map((l, i) => (n <= 12 || i % Math.ceil(n / 12) === 0) && <text key={i} transform={`translate(${x(i)},${top + ph + 14}) rotate(${n > 6 ? 35 : 0})`} textAnchor={n > 6 ? "start" : "middle"} fontSize="14" fill={INK}>{short(l, 14)}</text>)}</>;
  if (kind === "line" || kind === "area") {
    return frame(<>{axes}{series.map((s, si) => {
      const pts = s.values.map((v, i) => `${x(i)},${y(v)}`), c = PALETTE[si % PALETTE.length];
      return <g key={si}>{kind === "area" && <polygon points={`${x(0)},${y(0)} ${pts.join(" ")} ${x(n - 1)},${y(0)}`} fill={c} fillOpacity="0.18" />}
        <polyline points={pts.join(" ")} fill="none" stroke={c} strokeWidth="2.5" strokeLinejoin="round" />{n <= 40 && s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill={c} />)}</g>; })}</>);
  }
  const k = stacked ? 1 : series.length, bw = Math.min(54, (slot * 0.78) / k);
  return frame(<>{axes}{labels.map((_, i) => { let acc = 0; return <g key={i}>{series.map((s, si) => {
    const v = value(si, i), bx = stacked ? x(i) - bw / 2 : x(i) - (bw * k) / 2 + bw * si, top0 = stacked ? y(acc + v) : y(v), h = stacked ? y(acc) - y(acc + v) : y(0) - y(v);
    acc += v;
    return <g key={si}><rect x={bx} y={top0} width={bw - 1} height={Math.max(h, 0)} rx="2" fill={PALETTE[(series.length > 1 ? si : 0) % PALETTE.length]} />
      {series.length === 1 && n <= 14 && <text x={bx + bw / 2} y={top0 - 5} textAnchor="middle" fontSize="14" fontWeight="600" fill={INK}>{num(v)}</text>}</g>; })}</g>; })}</>);
});

/** Chaîne SVG autonome (sans dépendre de la page) pour l'export et le rapport. */
export const svgString = (svg: SVGSVGElement) => new XMLSerializer().serializeToString(svg);
export function download(name: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function savePng(svg: SVGSVGElement, name: string) {
  const vb = svg.viewBox.baseVal, scale = 2, img = new Image();
  const url = URL.createObjectURL(new Blob([svgString(svg)], { type: "image/svg+xml;charset=utf-8" }));
  img.onload = () => {
    const c = document.createElement("canvas"); c.width = vb.width * scale; c.height = vb.height * scale;
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((b) => b && download(name, b), "image/png"); URL.revokeObjectURL(url);
  };
  img.src = url;
}
