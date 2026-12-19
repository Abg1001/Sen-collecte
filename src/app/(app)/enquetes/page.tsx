import { ChevronRight, ClipboardCheck, Inbox, MapPin } from "lucide-react";
import Link from "next/link";
import { MapView } from "@/components/map";
import { Avatar, Empty, SearchBar, Status, Title } from "@/components/ui";
import { page } from "@/lib/auth";

const FILTERS = [["", "Toutes"], ["submitted", "À vérifier"], ["approved", "Validées"], ["rejected", "Non validées"], ["to_correct", "À corriger"]];
const COLOR: Record<string, string> = { submitted: "#1d6fd0", approved: "#0c7a52", rejected: "#dc2626", to_correct: "#d97706" };

export default async function Submissions({ searchParams }: { searchParams: Promise<{ statut?: string; q?: string }> }) {
  const { statut = "", q = "" } = await searchParams;
  const status = FILTERS.some(([v]) => v === statut) ? statut : "";
  const { me, data: all } = await page(["super_admin", "group_admin"], async (db) => ({ counts: (await db.query("SELECT status, count(*)::int AS n FROM submissions GROUP BY status")).rows, list: (await db.query(
    `SELECT s.id, s.status, s.collected_at, f.title, u.full_name AS agent, t.name AS group_name, l.lat, l.lng
     FROM submissions s JOIN forms f ON f.id = s.form_id JOIN users u ON u.id = s.enumerator_id JOIN tenants t ON t.id = s.tenant_id
     LEFT JOIN LATERAL (SELECT lat, lng FROM submission_locations WHERE submission_id = s.id ORDER BY (method = 'gps') DESC, accuracy_m LIMIT 1) l ON true
     WHERE ($1 = '' OR s.status = $1) AND ($2 = '' OR u.full_name ILIKE '%' || $2 || '%' OR f.title ILIKE '%' || $2 || '%') ORDER BY s.received_at DESC LIMIT 500`, [status, q])).rows }));
  const data = all.list;
  const count = (st: string) => all.counts.filter((c) => st === "" || c.status === st || (st === "submitted" && c.status === "pending_review")).reduce((a, c) => a + c.n, 0);
  const pins = data.filter((s) => s.lat != null).map((s) => ({ lat: s.lat, lng: s.lng, color: COLOR[s.status], href: `/enquetes/${s.id}`, label: `${s.agent} · ${s.title}` }));
  return (
    <>
      <Title icon={ClipboardCheck} sub="Ouvrez une enquête pour la valider ou non. L'enquêteur voit aussitôt votre décision et peut la refaire si besoin.">Vérification des enquêtes</Title>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
        {FILTERS.map(([v, l]) => (
          <Link key={v} href={v ? `/enquetes?statut=${v}` : "/enquetes"} className={`card transition hover:-translate-y-0.5 ${status === v ? "border-brand-500 ring-2 ring-brand-500/20" : ""}`}>
            <p className="text-2xl font-bold" style={{ color: COLOR[v] ?? "#064e35" }}>{count(v)}</p><p className="text-xs text-gray-500">{l}</p>
          </Link>))}
      </div>
      <SearchBar q={q} placeholder="Rechercher un enquêteur ou un formulaire" keep={{ statut: status || undefined }} />
      {pins.length > 0 && <div className="mb-4"><MapView pins={pins} /></div>}
      {data.length === 0 ? <Empty icon={Inbox} title="Aucune enquête ici">{q || status ? "Aucune enquête ne correspond à ces filtres." : "Les enquêtes envoyées par les enquêteurs apparaîtront ici, prêtes à être vérifiées."}</Empty> : (
        <div className="space-y-2">{data.map((s) => (
          <Link key={s.id} href={`/enquetes/${s.id}`} className="card flex items-center gap-3 transition hover:border-brand-500">
            <Avatar name={s.agent} />
            <span className="mr-auto min-w-0"><span className="block truncate font-semibold">{s.title}</span>
              <span className="text-xs text-gray-500">{s.agent}{me.role === "super_admin" ? ` · ${s.group_name}` : ""} · {new Date(s.collected_at).toLocaleString("fr-FR", { timeZone: "Africa/Dakar", dateStyle: "short", timeStyle: "short" })}</span></span>
            {s.lat == null && <span title="Sans position GPS" className="hidden text-gray-300 sm:block"><MapPin size={16} /></span>}<Status value={s.status} /><ChevronRight size={18} className="text-gray-300" />
          </Link>))}</div>)}
    </>
  );
}
