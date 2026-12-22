import { FolderKanban, Plus } from "lucide-react";
import Link from "next/link";
import { Compliance, KindIcon, ProjectStatus, SensitiveBadge } from "@/components/project-ui";
import { Empty, SearchBar, Title } from "@/components/ui";
import { page } from "@/lib/auth";
import { KINDS } from "@/lib/templates";

export default async function Projets({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  const { q = "", f = "" } = await searchParams;
  const { me, data } = await page(["super_admin", "group_admin"], async (db) => ({
    projects: (await db.query(`SELECT p.id, p.name, p.kind, p.status, p.compliance, p.personal_data, p.sensitive_data, p.created_at, t.name AS group_name,
        (SELECT count(*)::int FROM project_forms pf WHERE pf.project_id = p.id) AS forms,
        (SELECT count(*)::int FROM submissions s JOIN project_forms pf ON pf.form_id = s.form_id WHERE s.deleted_at IS NULL AND pf.project_id = p.id) AS n
      FROM projects p JOIN tenants t ON t.id = p.tenant_id
      WHERE ($1 = '' OR p.name ILIKE '%' || $1 || '%' OR t.name ILIKE '%' || $1 || '%')
        AND ($2 = '' OR ($2 = 'sensible' AND p.sensitive_data) OR ($2 = 'examiner' AND p.compliance IN ('pending','reviewing')) OR ($2 = 'suspendus' AND p.status = 'suspended'))
      ORDER BY p.created_at DESC`, [q, f])).rows,
  }));
  const isSuper = me.role === "super_admin";
  const filters = [["", "Tous"], ["examiner", "À examiner"], ["sensible", "Données sensibles"], ["suspendus", "Suspendus"]];
  return (
    <>
      <Title icon={FolderKanban}
        sub={isSuper ? "Tous les projets créés sur la plateforme : examinez leur conformité et décidez des suites à donner." : "Chaque projet regroupe ses formulaires, ses données et ses analyses. Un modèle de formulaire vous est proposé à la création."}
        action={!isSuper && <Link href="/projets/nouveau" className="btn"><Plus size={16} />Nouveau projet</Link>}
        stats={[["projet(s)", data.projects.length], ["actif(s)", data.projects.filter((p) => p.status === "active").length], ["données sensibles", data.projects.filter((p) => p.sensitive_data).length]]}>
        {isSuper ? "Projets de la plateforme" : "Mes projets"}
      </Title>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-64 flex-1"><SearchBar q={q} keep={{ f }} placeholder="Rechercher un projet ou un espace" /></div>
        {isSuper && <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer">
          {filters.map(([v, l]) => <Link key={v} href={`/projets?f=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={`badge px-3 py-1.5 text-sm ${f === v ? "bg-brand-800 text-white" : "bg-white text-gray-700 ring-gray-200 hover:bg-brand-50"}`}>{l}</Link>)}
        </div>}
      </div>
      {data.projects.length === 0 && (
        <div className="mt-4"><Empty icon={FolderKanban} title={q || f ? "Aucun résultat" : isSuper ? "Aucun projet pour le moment" : "Créez votre premier projet"}
          action={!isSuper && !q ? { href: "/projets/nouveau", label: "Nouveau projet" } : undefined}>
          {isSuper ? "Les projets créés par les utilisateurs apparaîtront ici." : "Choisissez un type d'étude : un modèle de formulaire adapté vous sera proposé, ou créez le vôtre."}</Empty></div>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data.projects.map((p) => (
          <Link key={p.id} href={`/projets/${p.id}`} className="card group flex flex-col gap-3 transition hover:-translate-y-0.5 hover:border-brand-500">
            <div className="flex items-start justify-between gap-2">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-brand-100 to-brand-50 text-brand-800"><KindIcon kind={p.kind} /></span>
              <span className="flex flex-wrap justify-end gap-1.5"><ProjectStatus value={p.status} />{isSuper && <Compliance value={p.compliance} />}</span>
            </div>
            <div><p className="line-clamp-2 text-lg leading-snug font-semibold group-hover:text-brand-800">{p.name}</p>
              <p className="mt-0.5 text-xs text-gray-500">{KINDS[p.kind]?.label ?? p.kind}{isSuper ? ` · ${p.group_name}` : ""}</p></div>
            <SensitiveBadge personal={p.personal_data} sensitive={p.sensitive_data} />
            <div className="mt-auto grid grid-cols-2 gap-2 border-t pt-3 text-center">
              {[[p.forms, "formulaire(s)"], [p.n, "enquête(s)"]].map(([v, l]) => <div key={l}><p className="text-lg font-bold text-brand-900">{v}</p><p className="text-[11px] text-gray-500">{l}</p></div>)}
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
