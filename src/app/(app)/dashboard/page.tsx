import { ArrowRight, BarChart3, BadgeCheck, Building2, Check, CircleAlert, ClipboardList, Clock, Download, FileText, Map as MapIcon, MapPinned, UserCheck, Users, UsersRound, XCircle } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CarteClient } from "@/components/carte-client";
import { Donut, Progress, Stat, Title } from "@/components/ui";
import { zoneAt, type ZoneShape } from "@/lib/geo";
import { ZONE_SQL } from "@/lib/zone-sql";
import { page } from "@/lib/auth";

export default async function Dashboard() {
  // les mêmes requêtes pour les deux rôles : la RLS détermine ce qui est compté
  const { me, data } = await page(null, async (db, me) => me.role === "agent" ? null : ({
    c: (await db.query(`SELECT
      (SELECT count(*)::int FROM communes) AS communes, (SELECT count(*)::int FROM tenants) AS groups,
      (SELECT count(*)::int FROM users WHERE role = 'agent' AND active) AS agents,
      (SELECT count(*)::int FROM forms WHERE status = 'deployed') AS deployed,
      count(*)::int AS total,
      count(*) FILTER (WHERE received_at::date = current_date)::int AS today,
      count(*) FILTER (WHERE status IN ('submitted','pending_review'))::int AS pending,
      count(*) FILTER (WHERE status = 'approved')::int AS approved,
      count(*) FILTER (WHERE status = 'rejected')::int AS rejected,
      count(*) FILTER (WHERE status = 'to_correct')::int AS fix FROM submissions WHERE deleted_at IS NULL`)).rows[0],
    days: (await db.query(`SELECT to_char(d, 'DD/MM') AS day, count(s.id)::int AS n FROM generate_series(current_date - 13, current_date, '1 day') d
      LEFT JOIN submissions s ON s.received_at::date = d::date AND s.deleted_at IS NULL GROUP BY d ORDER BY d`)).rows,
    agents: (await db.query(`SELECT u.full_name AS name, count(*)::int AS n FROM submissions s JOIN users u ON u.id = s.enumerator_id WHERE s.deleted_at IS NULL GROUP BY u.id, u.full_name ORDER BY n DESC LIMIT 8`)).rows,
    zones: (await db.query(`${ZONE_SQL} ORDER BY z.name`)).rows as ZoneShape[],
    points: (await db.query(`SELECT s.id, s.status, s.collected_at AS at, l.lat, l.lng, l.accuracy_m AS accuracy, u.full_name AS agent, f.title AS form
      FROM submissions s JOIN LATERAL (SELECT lat, lng, accuracy_m FROM submission_locations WHERE submission_id = s.id ORDER BY (method='gps') DESC LIMIT 1) l ON true
      JOIN users u ON u.id = s.enumerator_id JOIN forms f ON f.id = s.form_id WHERE s.deleted_at IS NULL ORDER BY s.collected_at DESC LIMIT 1500`)).rows,
    activity: (await db.query(`SELECT a.action, a.created_at, u.full_name AS who FROM submission_audit_logs a JOIN users u ON u.id = a.user_id ORDER BY a.created_at DESC LIMIT 8`)).rows,
    forms: (await db.query("SELECT count(*)::int AS n FROM forms WHERE tenant_id IS NOT NULL")).rows[0].n as number,
    groups: (await db.query(`SELECT t.name, count(s.id)::int AS n FROM tenants t LEFT JOIN submissions s ON s.tenant_id = t.id AND s.deleted_at IS NULL GROUP BY t.id ORDER BY n DESC, t.name`)).rows,
  }));
  if (!data) redirect("/collecte");
  const { c, days } = data;
  const max = Math.max(1, ...days.map((d) => d.n));
  const bars = me.role === "super_admin" ? data.groups : data.agents;
  const top = Math.max(1, ...bars.map((b) => b.n));
  const steps = [
    { done: data.forms > 0, label: "Créer ou importer un formulaire", href: "/formulaires", icon: FileText },
    { done: data.zones.length > 0, label: "Dessiner les zones d'intervention", href: "/zones", icon: MapPinned },
    { done: c.agents > 0, label: "Créer les comptes des enquêteurs", href: "/users", icon: Users },
    { done: c.total > 0, label: "Recevoir une première enquête", href: "/formulaires", icon: ClipboardList },
  ];
  const zoneCount = new Map<string, number>();
  for (const p of data.points as { lat: number; lng: number }[]) { const z = zoneAt(p.lat, p.lng, data.zones); if (z) zoneCount.set(z.id, (zoneCount.get(z.id) ?? 0) + 1); }
  const h = new Date().getHours(), hello = h < 5 || h >= 18 ? "Bonsoir" : "Bonjour";
  const doneCount = steps.filter((x) => x.done).length;
  return (
    <>
      <section className="sidebar relative mb-6 overflow-hidden rounded-3xl p-6 text-white shadow-[0_24px_48px_-24px_rgb(3_39_27/.7)] sm:p-8">
        <div className="relative z-10 grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <p className="eyebrow !text-brand-300">{hello}, {me.full_name?.split(" ")[0] ?? ""}</p>
            <h2 className="font-display mt-2 max-w-2xl text-2xl leading-tight font-extrabold tracking-tight sm:text-4xl">{c.pending > 0 ? `${c.pending} enquête(s) attendent votre vérification` : c.total > 0 ? "Tout est à jour, bon travail" : "Bienvenue dans SEN Collecte"}</h2>
            <p className="mt-2 max-w-xl text-sm text-white/70">{me.role === "super_admin" ? "Vue d'ensemble de toutes les communes et de tous les groupes." : "Suivez la collecte de votre groupe, vérifiez les enquêtes et analysez les résultats."}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/enquetes?statut=submitted" className="btn !from-white !to-white/90 !text-brand-900"><ClipboardList size={16} />Vérifier</Link>
              <Link href="/carte" className="btn-light !border-white/25 !bg-white/10 !text-white hover:!bg-white/20"><MapIcon size={16} />Carte</Link>
              <Link href="/analyses" className="btn-light !border-white/25 !bg-white/10 !text-white hover:!bg-white/20"><BarChart3 size={16} />Analyses</Link>
              <Link href="/exports" className="btn-light !border-white/25 !bg-white/10 !text-white hover:!bg-white/20"><Download size={16} />Exporter</Link>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[[c.total, "reçues"], [c.today, "aujourd'hui"], [c.approved, "validées"]].map(([n, l]) => <div key={l} className="min-w-24 rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 backdrop-blur"><p className="stat-n font-display text-3xl font-extrabold">{n}</p><p className="text-[11px] text-white/65">{l}</p></div>)}
          </div>
        </div>
      </section>
      {doneCount < steps.length && (
        <section className="card mb-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Premiers pas</h2><span className="text-xs text-gray-500">{doneCount}/{steps.length}</span></div>
          <div className="mb-3 h-2 rounded-full bg-brand-50"><div className="h-2 rounded-full bg-brand-500 transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} /></div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((x) => (
              <Link key={x.label} href={x.href} className={`flex items-center gap-3 rounded-xl border p-3 text-sm transition hover:border-brand-500 ${x.done ? "border-brand-100 bg-brand-50 text-gray-500" : "border-gray-200"}`}>
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${x.done ? "bg-brand-500 text-white" : "bg-gray-100 text-gray-500"}`}>{x.done ? <Check size={16} /> : <x.icon size={16} />}</span>
                <span className={x.done ? "line-through" : "font-medium"}>{x.label}</span>
              </Link>))}
          </div>
        </section>
      )}
      <Title sub={me.role === "super_admin" ? "Vue globale de la plateforme" : "Données de votre groupe uniquement"}
        action={c.pending > 0 && <Link className="btn" href="/enquetes?statut=submitted">Vérifier {c.pending} enquête(s)</Link>}>Indicateurs clés</Title>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={ClipboardList} label="Enquêtes reçues" value={c.total} />
        <Stat icon={Clock} label="À vérifier" value={c.pending} tone="bg-blue-100 text-blue-700" />
        <Stat icon={BadgeCheck} label="Validées" value={c.approved} />
        <Stat icon={XCircle} label="Non validées" value={c.rejected} tone="bg-red-100 text-red-700" />
        <Stat icon={CircleAlert} label="À corriger" value={c.fix} tone="bg-amber-100 text-amber-700" />
        <Stat icon={UserCheck} label="Enquêteurs actifs" value={c.agents} />
        <Stat icon={FileText} label="Formulaires déployés" value={c.deployed} />
        {me.role === "super_admin" ? <><Stat icon={UsersRound} label="Groupes" value={c.groups} /><Stat icon={Building2} label="Communes" value={c.communes} /></>
          : <Stat icon={ClipboardList} label="Reçues aujourd'hui" value={c.today} />}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-4 font-semibold">Enquêtes reçues, 14 derniers jours</h2>
          <div className="flex h-48 items-end gap-1.5 border-b border-gray-200">
            {days.map((d) => <div key={d.day} title={`${d.day} : ${d.n}`} className="flex h-full flex-1 flex-col justify-end">
              <div className="rounded-t-md bg-gradient-to-t from-brand-700 to-brand-500" style={{ height: `${(d.n / max) * 100}%`, minHeight: 3 }} /></div>)}
          </div>
          <div className="mt-1 flex justify-between text-xs text-gray-400"><span>{days[0].day}</span><span>maximum : {max}</span><span>{days.at(-1)!.day}</span></div>
        </section>
        <section className="card">
          <h2 className="mb-4 font-semibold">{me.role === "super_admin" ? "Activité par groupe" : "Activité par enquêteur"}</h2>
          {bars.length === 0 && <p className="text-sm text-gray-500">Aucune enquête pour le moment.</p>}
          {bars.map((b) => <div key={b.name} className="mb-2.5 text-sm">
            <div className="flex justify-between"><span>{b.name}</span><strong>{b.n}</strong></div>
            <div className="h-2 rounded-full bg-brand-50"><div className="h-2 rounded-full bg-brand-500" style={{ width: `${(b.n / top) * 100}%` }} /></div>
          </div>)}
        </section>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-4 font-semibold">Avancement de la vérification</h2>
          <Donut label="enquêtes" total={c.total} parts={[{ label: "À vérifier", n: c.pending, color: "#1d6fd0" }, { label: "Validées", n: c.approved, color: "#0c7a52" }, { label: "À corriger", n: c.fix, color: "#e6a017" }, { label: "Non validées", n: c.rejected, color: "#c0392b" }]} />
        </section>
        <section className="card">
          <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">Zones d'intervention</h2><Link href="/zones" className="flex items-center gap-1 text-sm text-brand-700">Gérer<ArrowRight size={14} /></Link></div>
          {data.zones.filter((z) => z.kind === "zone").length === 0
            ? <p className="text-sm text-gray-500">Aucune zone définie. <Link className="text-brand-700 underline" href="/zones">Dessinez ou importez les limites</Link> pour suivre l'avancement par zone et alerter les enquêteurs hors limite.</p>
            : <div className="space-y-3">{data.zones.filter((z) => z.kind === "zone").slice(0, 8).map((z) => { const n = zoneCount.get(z.id) ?? 0; return (
              <div key={z.id} className="text-sm"><div className="mb-1 flex items-center gap-2"><i className="h-3 w-3 rounded-full" style={{ background: z.color }} /><span className="mr-auto">{z.name}</span><strong>{n}</strong><span className="text-xs text-gray-400">enquête(s)</span></div>
                <Progress value={n} max={Math.max(1, ...[...zoneCount.values()])} tone="bg-brand-500" /></div>); })}</div>}
        </section>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_20rem]">
        <section className="card">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Carte des enquêtes</h2><Link href="/carte" className="flex items-center gap-1 text-sm text-brand-700">Plein écran<ArrowRight size={14} /></Link></div>
          {data.points.length === 0 && data.zones.length === 0
            ? <div className="grid h-60 place-items-center rounded-2xl border border-dashed text-center text-sm text-gray-500"><div><MapPinned className="mx-auto mb-2 text-brand-700" />Les zones et les points GPS apparaîtront ici.<br /><Link className="text-brand-700 underline" href="/zones">Définir les zones</Link></div></div>
            : <CarteClient zones={data.zones} points={data.points as any} />}
        </section>
        <section className="card">
          <h2 className="mb-3 font-semibold">Activité récente</h2>
          {data.activity.length === 0 && <p className="text-sm text-gray-500">Rien pour le moment.</p>}
          <ul className="space-y-3">{data.activity.map((a, i) => <li key={i} className="flex gap-3 text-sm"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" /><span><strong>{a.who}</strong> · {a.action}<br /><span className="text-xs text-gray-400">{new Date(a.created_at).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span></span></li>)}</ul>
        </section>
      </div>
    </>
  );
}
