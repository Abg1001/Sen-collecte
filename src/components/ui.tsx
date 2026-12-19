import type { LucideIcon } from "lucide-react";

export function Title({ children, sub, action, icon: Icon, stats }: { children: React.ReactNode; sub?: string; action?: React.ReactNode; icon?: LucideIcon; stats?: [string, string | number][] }) {
  return (
    <header className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {Icon && <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-800 text-white shadow-[0_10px_20px_-8px_rgb(6_90_60/.7)] ring-1 ring-white/30"><Icon size={24} /></span>}
          <div><h1 className="text-2xl font-extrabold tracking-tight text-brand-950 sm:text-[1.9rem]">{children}</h1>{sub && <p className="mt-0.5 max-w-2xl text-sm text-gray-500">{sub}</p>}</div>
        </div>
        {action}
      </div>
      {stats && stats.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">{stats.map(([l, v]) => <span key={l} className="rounded-full border border-line bg-white px-3 py-1 text-[13px] text-gray-600 shadow-xs"><strong className="mr-1 text-brand-800">{v}</strong>{l}</span>)}</div>
      )}
    </header>
  );
}
export function Avatar({ name, size = 40, tone = "bg-brand-100 text-brand-800" }: { name: string; size?: number; tone?: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  return <span style={{ width: size, height: size }} className={`grid shrink-0 place-items-center rounded-full font-bold ${tone}`}>{initials}</span>;
}
export function Progress({ value, max, tone = "bg-brand-500" }: { value: number; max: number; tone?: string }) {
  return <div className="h-2 overflow-hidden rounded-full bg-gray-100"><div className={`h-2 rounded-full ${tone}`} style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} /></div>;
}
/** Anneau de répartition en CSS pur (pas de bibliothèque). */
export function Donut({ parts, total, label }: { parts: { label: string; n: number; color: string }[]; total: number; label: string }) {
  let acc = 0;
  const stops = total ? parts.filter((p) => p.n > 0).map((p) => { const a = acc; acc += (p.n / total) * 100; return `${p.color} ${a}% ${acc}%`; }).join(", ") : "#e5e7eb 0 100%";
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative h-36 w-36 shrink-0 rounded-full" style={{ background: `conic-gradient(${stops})` }} role="img" aria-label={`${label} : ${total}`}>
        <div className="absolute inset-4 grid place-items-center rounded-full bg-white text-center"><div><p className="text-2xl font-bold leading-none">{total}</p><p className="text-xs text-gray-500">{label}</p></div></div>
      </div>
      <ul className="min-w-40 flex-1 space-y-1.5 text-sm">{parts.map((p) => <li key={p.label} className="flex items-center gap-2"><i className="h-3 w-3 rounded-full" style={{ background: p.color }} /><span className="mr-auto">{p.label}</span><strong>{p.n}</strong></li>)}</ul>
    </div>
  );
}
export function SearchBar({ q, placeholder = "Rechercher…", keep = {} }: { q?: string; placeholder?: string; keep?: Record<string, string | undefined> }) {
  return (
    <form className="relative mb-4 max-w-md" role="search">
      {Object.entries(keep).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
      <input name="q" defaultValue={q} placeholder={placeholder} aria-label={placeholder} className="input rounded-full pr-4 pl-11" />
      <svg className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-gray-400" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
    </form>
  );
}
export function Stat({ label, value, icon: Icon, tone = "bg-brand-100 text-brand-800" }: { label: string; value: number | string; icon: LucideIcon; tone?: string }) {
  return (
    <div className="card group flex items-center gap-4 overflow-hidden">
      <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${tone} transition group-hover:scale-105`}><Icon size={22} /></span>
      <div className="min-w-0"><p className="stat-n font-display text-[1.7rem] leading-none font-extrabold tracking-tight">{value}</p><p className="mt-1 text-xs font-medium text-gray-500">{label}</p></div>
    </div>
  );
}
export function State({ on, yes = "Actif", no = "Suspendu" }: { on: boolean; yes?: string; no?: string }) {
  return <span className={`badge ${on ? "bg-brand-100 text-brand-800" : "bg-red-100 text-red-700"}`}>{on ? yes : no}</span>;
}
const STATUS: Record<string, [string, string]> = {
  submitted: ["En vérification", "bg-blue-100 text-blue-800"], pending_review: ["En vérification", "bg-blue-100 text-blue-800"],
  approved: ["Validée", "bg-brand-100 text-brand-800"], rejected: ["Non validée", "bg-red-100 text-red-700"], to_correct: ["À corriger", "bg-amber-100 text-amber-800"],
  draft: ["Brouillon", "bg-gray-100 text-gray-700"], designing: ["En conception", "bg-gray-100 text-gray-700"], ready: ["Modèle diffusé", "bg-blue-100 text-blue-800"],
  deployed: ["Déployé", "bg-brand-100 text-brand-800"], suspended: ["Suspendu", "bg-amber-100 text-amber-800"], archived: ["Archivé", "bg-gray-200 text-gray-600"],
};
export function Status({ value }: { value: string }) {
  const [label, tone] = STATUS[value] ?? [value, "bg-gray-100"];
  return <span className={`badge ${tone}`}>{label}</span>;
}
export function Empty({ children, icon: Icon, title, action }: { children?: React.ReactNode; icon?: LucideIcon; title?: string; action?: { href: string; label: string } }) {
  return (
    <div className="card border-dashed bg-gradient-to-b from-white to-brand-50/50 py-10 text-center">
      {Icon && <span className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-brand-100 text-brand-700"><Icon size={28} /></span>}
      {title && <p className="text-lg font-semibold text-brand-900">{title}</p>}
      <div className="mx-auto mt-1 max-w-md text-sm text-gray-500">{children}</div>
      {action && <a href={action.href} className="btn mt-4">{action.label}</a>}
    </div>
  );
}
