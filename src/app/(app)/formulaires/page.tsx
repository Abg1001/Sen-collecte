import { FileText, FilePlus2, Users } from "lucide-react";
import Link from "next/link";
import { ImportForm } from "@/components/forms-admin";
import { Empty, SearchBar, Status, Title } from "@/components/ui";
import { page } from "@/lib/auth";

export default async function Forms({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const { me, data } = await page(["super_admin", "group_admin"], async (db) => ({
    forms: (await db.query(`SELECT f.id, f.title, f.status, f.tenant_id, t.name AS group_name, f.created_at,
        (SELECT count(*)::int FROM submissions s WHERE s.deleted_at IS NULL AND s.form_id = f.id) AS n,
        (SELECT count(*)::int FROM submissions s WHERE s.deleted_at IS NULL AND s.form_id = f.id AND s.status = 'approved') AS ok,
        (SELECT count(*)::int FROM form_questions fq JOIN form_versions v ON v.id = fq.form_version_id WHERE v.form_id = f.id AND v.version = (SELECT max(version) FROM form_versions WHERE form_id = f.id)) AS questions
      FROM forms f LEFT JOIN tenants t ON t.id = f.tenant_id
      WHERE $1 = '' OR f.title ILIKE '%' || $1 || '%' OR t.name ILIKE '%' || $1 || '%' ORDER BY f.created_at DESC`, [q])).rows,
    groups: (await db.query("SELECT id, name FROM tenants WHERE status = 'active' ORDER BY name")).rows,
  }));
  const total = data.forms.reduce((a, f) => a + f.n, 0);
  return (
    <>
      <Title icon={FileText} sub="Importez un document (Word, Excel, PDF, photo…) ou créez le vôtre, relisez, puis déployez-le aux enquêteurs."
        stats={[["formulaire(s)", data.forms.length], ["déployé(s)", data.forms.filter((f) => f.status === "deployed").length], ["enquête(s) reçue(s)", total]]}>Formulaires</Title>
      <ImportForm groups={me.role === "super_admin" ? data.groups : undefined} ai={!!process.env.ANTHROPIC_API_KEY} />
      <div className="mt-6"><SearchBar q={q} placeholder="Rechercher un formulaire ou un groupe" /></div>
      {data.forms.length === 0 && <Empty icon={FilePlus2} title={q ? "Aucun résultat" : "Aucun formulaire pour le moment"}>{q ? "Essayez un autre mot." : "Déposez un document ci-dessus : le formulaire se construit automatiquement, vous n'aurez qu'à le relire."}</Empty>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data.forms.map((f) => (
          <Link key={f.id} href={`/formulaires/${f.id}`} className="card group flex flex-col transition hover:-translate-y-0.5 hover:border-brand-500">
            <div className="flex items-start justify-between gap-2"><span className="rounded-xl bg-gradient-to-br from-brand-100 to-brand-50 p-2.5 text-brand-800"><FileText size={22} /></span><Status value={f.status} /></div>
            <p className="mt-3 line-clamp-2 text-lg leading-snug font-semibold group-hover:text-brand-800">{f.title}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-500"><Users size={13} />{f.group_name ?? "Modèle général"}</p>
            <div className="mt-4 grid grid-cols-3 gap-2 border-t pt-3 text-center">
              {[[f.questions, "questions"], [f.n, "enquêtes"], [f.ok, "validées"]].map(([v, l]) => <div key={l}><p className="text-lg font-bold text-brand-900">{v}</p><p className="text-[11px] text-gray-500">{l}</p></div>)}
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
