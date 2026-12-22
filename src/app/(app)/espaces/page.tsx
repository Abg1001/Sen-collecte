import { ShieldCheck, UserSquare2 } from "lucide-react";
import Link from "next/link";
import { ApiButton } from "@/components/client";
import { Avatar, Empty, SearchBar, State, Title } from "@/components/ui";
import { page } from "@/lib/auth";

export default async function Espaces({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const { data } = await page(["super_admin"], async (db) => ({
    spaces: (await db.query(`SELECT t.id, t.name, t.status, t.created_at,
        u.full_name AS owner, u.username, u.active, u.last_login_at,
        (SELECT c.terms_version FROM consents c WHERE c.user_id = u.id ORDER BY c.accepted_at DESC LIMIT 1) AS terms,
        (SELECT c.accepted_at FROM consents c WHERE c.user_id = u.id ORDER BY c.accepted_at DESC LIMIT 1) AS terms_at,
        (SELECT count(*)::int FROM projects p WHERE p.tenant_id = t.id) AS projects,
        (SELECT count(*)::int FROM projects p WHERE p.tenant_id = t.id AND (p.sensitive_data) ) AS sensitive,
        (SELECT count(*)::int FROM users a WHERE a.tenant_id = t.id AND a.role = 'agent') AS agents,
        (SELECT count(*)::int FROM submissions s WHERE s.deleted_at IS NULL AND s.tenant_id = t.id) AS n
      FROM tenants t JOIN communes c ON c.id = t.commune_id
      LEFT JOIN LATERAL (SELECT x.id, x.full_name, x.username, x.active, x.last_login_at FROM users x WHERE x.tenant_id = t.id AND x.role = 'group_admin' ORDER BY x.created_at LIMIT 1) u ON true
      WHERE lower(c.name) = lower('Espaces indépendants')
        AND ($1 = '' OR t.name ILIKE '%' || $1 || '%' OR u.full_name ILIKE '%' || $1 || '%' OR u.username ILIKE '%' || $1 || '%')
      ORDER BY t.created_at DESC`, [q])).rows,
    review: (await db.query("SELECT count(*)::int AS n FROM projects WHERE compliance IN ('pending','reviewing')")).rows[0].n,
  }));
  return (
    <>
      <Title icon={UserSquare2} sub="Les personnes qui ont créé leur propre espace depuis l'accueil public. Vous voyez leur compte, l'acceptation des conditions et leurs projets."
        stats={[["espace(s)", data.spaces.length], ["actif(s)", data.spaces.filter((s) => s.status === "active").length], ["projet(s) à examiner", data.review]]}>Espaces personnels</Title>
      <SearchBar q={q} placeholder="Rechercher un espace ou un titulaire" />
      {data.spaces.length === 0 && <div className="mt-4"><Empty icon={UserSquare2} title={q ? "Aucun résultat" : "Aucun espace personnel"}>Les espaces créés depuis la page d'accueil apparaîtront ici.</Empty></div>}
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {data.spaces.map((s) => (
          <div key={s.id} className="card space-y-3">
            <div className="flex items-center gap-3">
              <Avatar name={s.owner ?? s.name} size={46} />
              <div className="mr-auto min-w-0"><p className="truncate font-semibold">{s.name}</p><p className="truncate text-sm text-gray-500">{s.owner} · @{s.username}</p></div>
              <State on={s.status === "active"} />
            </div>
            <div className="grid grid-cols-4 gap-2 rounded-xl bg-brand-50 p-2 text-center">
              {[[s.projects, "projets"], [s.sensitive, "sensibles"], [s.agents, "enquêteurs"], [s.n, "enquêtes"]].map(([v, l]) => <div key={l}><p className="text-lg font-bold text-brand-900">{v}</p><p className="text-[11px] text-gray-500">{l}</p></div>)}
            </div>
            <p className="flex items-center gap-2 text-xs text-gray-500"><ShieldCheck size={14} className="text-brand-600" />
              {s.terms ? `Conditions acceptées (version ${s.terms}) le ${new Date(s.terms_at).toLocaleDateString("fr-FR")}` : "Aucune acceptation enregistrée"} · créé le {new Date(s.created_at).toLocaleDateString("fr-FR")}</p>
            <div className="flex flex-wrap gap-2 border-t pt-3">
              <Link href={`/projets?q=${encodeURIComponent(s.name)}`} className="btn-light">Voir les projets</Link>
              <ApiButton url={`/api/v1/groups/${s.id}`} data={{ status: s.status === "active" ? "suspended" : "active" }} label={s.status === "active" ? "Suspendre l'espace" : "Réactiver l'espace"}
                confirm={s.status === "active" ? `Suspendre l'espace « ${s.name} » ? Ses utilisateurs ne pourront plus se connecter.` : undefined} />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
