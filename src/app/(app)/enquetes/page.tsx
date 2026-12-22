import { ClipboardCheck, Inbox, Trash2 } from "lucide-react";
import Link from "next/link";
import { MapView } from "@/components/map";
import { SubmissionTable } from "@/components/submission-table";
import { Empty, SearchBar, Title } from "@/components/ui";
import { page } from "@/lib/auth";

const FILTERS = [["", "Toutes"], ["submitted", "À vérifier"], ["pending_review", "En attente"], ["approved", "Validées"], ["rejected", "Non validées"], ["to_correct", "À corriger"]];
const COLOR: Record<string, string> = { submitted: "#1d6fd0", approved: "#0c7a52", rejected: "#dc2626", to_correct: "#d97706", pending_review: "#7c3aed" };

export default async function Submissions({ searchParams }: { searchParams: Promise<{ statut?: string; q?: string; corbeille?: string }> }) {
  const { statut = "", q = "", corbeille = "" } = await searchParams;
  const status = FILTERS.some(([v]) => v === statut) ? statut : "";
  const trash = corbeille === "1";
  const { me, data: all } = await page(["super_admin", "group_admin"], async (db) => ({
    counts: (await db.query("SELECT status, count(*)::int AS n FROM submissions WHERE deleted_at IS NULL GROUP BY status")).rows,
    trashed: (await db.query("SELECT count(*)::int AS n FROM submissions WHERE deleted_at IS NOT NULL")).rows[0].n as number,
    list: (await db.query(
    `SELECT s.id, s.status, s.collected_at, s.received_at, s.deleted_at, f.title, u.full_name AS agent, t.name AS group_name, l.lat, l.lng,
       g.kind, g.area_m2, g.length_m,
       (SELECT comment FROM submission_reviews r WHERE r.submission_id = s.id AND r.decision IN ('to_correct','rejected') ORDER BY created_at DESC LIMIT 1) AS comment
     FROM submissions s JOIN forms f ON f.id = s.form_id JOIN users u ON u.id = s.enumerator_id JOIN tenants t ON t.id = s.tenant_id
     LEFT JOIN submission_geometries g ON g.submission_id = s.id
     LEFT JOIN LATERAL (SELECT lat, lng FROM submission_locations WHERE submission_id = s.id ORDER BY (method = 'gps') DESC, accuracy_m LIMIT 1) l ON true
     WHERE (s.deleted_at IS NOT NULL) = $3 AND ($1 = '' OR s.status = $1)
       AND ($2 = '' OR u.full_name ILIKE '%' || $2 || '%' OR f.title ILIKE '%' || $2 || '%') ORDER BY s.received_at DESC LIMIT 500`, [status, q, trash])).rows }));
  const data = all.list;
  const count = (st: string) => all.counts.filter((c) => st === "" || c.status === st).reduce((a, c) => a + c.n, 0);
  const pins = trash ? [] : data.filter((s) => s.lat != null).map((s) => ({ lat: s.lat, lng: s.lng, color: COLOR[s.status] ?? "#7c3aed", href: `/enquetes/${s.id}`, label: `${s.agent} · ${s.title}` }));
  const rows = data.map((s) => ({ id: s.id, title: s.title, agent: s.agent, group_name: s.group_name, status: s.status, collected_at: new Date(s.collected_at).toISOString(), received_at: new Date(s.received_at).toISOString(),
    kind: s.kind, area_m2: s.area_m2, length_m: s.length_m, comment: s.comment, deleted_at: s.deleted_at ? new Date(s.deleted_at).toISOString() : null }));
  return (
    <>
      <Title icon={ClipboardCheck} sub="Tableau des enquêtes reçues : consultez-les en intégralité, modifiez-les, supprimez-les ou changez leur statut. L'enquêteur voit aussitôt votre décision et le motif.">Vérification des enquêtes</Title>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-6">
        {FILTERS.map(([v, l]) => (
          <Link key={v} href={v ? `/enquetes?statut=${v}` : "/enquetes"} className={`card transition hover:-translate-y-0.5 ${!trash && status === v ? "border-brand-500 ring-2 ring-brand-500/20" : ""}`}>
            <p className="text-2xl font-bold" style={{ color: COLOR[v] ?? "#064e35" }}>{count(v)}</p><p className="text-xs text-gray-500">{l}</p>
          </Link>))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="mr-auto min-w-60 flex-1"><SearchBar q={q} placeholder="Rechercher un enquêteur ou un formulaire" keep={{ statut: status || undefined, corbeille: trash ? "1" : undefined }} /></div>
        {me.role === "group_admin" && <Link href={trash ? "/enquetes" : "/enquetes?corbeille=1"} className={trash ? "btn" : "btn-light"}><Trash2 size={15} />Corbeille ({all.trashed})</Link>}
      </div>
      {data.length === 0 ? <Empty icon={Inbox} title={trash ? "La corbeille est vide" : "Aucune enquête ici"}>{q || status ? "Aucune enquête ne correspond à ces filtres." : trash ? "Les enquêtes supprimées apparaissent ici et peuvent être restaurées." : "Les enquêtes envoyées par les enquêteurs apparaîtront ici, prêtes à être vérifiées."}</Empty>
        : <SubmissionTable rows={rows} showGroup={me.role === "super_admin"} canWrite={me.role === "group_admin"} trash={trash} />}
      {pins.length > 0 && <div className="mt-5"><MapView pins={pins} /></div>}
    </>
  );
}
