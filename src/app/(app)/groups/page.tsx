import { MapPinned, UsersRound } from "lucide-react";
import { ApiButton, ApiForm } from "@/components/client";
import { RenameForm } from "@/components/rename";
import { Empty, State, Title } from "@/components/ui";
import { page } from "@/lib/auth";

export default async function Groups() {
  const { data } = await page(["super_admin"], async (db) => ({
    communes: (await db.query("SELECT id, name FROM communes WHERE status = 'active' ORDER BY name")).rows,
    groups: (await db.query(`SELECT t.id, t.name, t.status, c.name AS commune,
      (SELECT count(*)::int FROM users u WHERE u.tenant_id = t.id AND u.role = 'agent') AS agents,
      (SELECT count(*)::int FROM users u WHERE u.tenant_id = t.id AND u.role = 'group_admin') AS admins,
      (SELECT count(*)::int FROM zones z WHERE z.tenant_id = t.id) AS zones,
      (SELECT count(*)::int FROM submissions s WHERE s.deleted_at IS NULL AND s.tenant_id = t.id) AS n
      FROM tenants t JOIN communes c ON c.id = t.commune_id ORDER BY c.name, t.name`)).rows,
  }));
  return (
    <>
      <Title icon={UsersRound} sub="Chaque groupe dispose d'un espace isolé : ses formulaires, ses enquêteurs, ses zones et ses données."
        stats={[["groupe(s)", data.groups.length], ["actif(s)", data.groups.filter((g) => g.status === "active").length]]}>Groupes de travail</Title>
      <div className="grid gap-5 lg:grid-cols-[1fr_21rem]">
        <div className="grid gap-3 xl:grid-cols-2">
          {data.groups.length === 0 && <div className="xl:col-span-2"><Empty icon={UsersRound} title="Aucun groupe">Créez un groupe pour une commune : son administrateur pourra ensuite créer ses enquêteurs et ses zones.</Empty></div>}
          {data.groups.map((g) => (
            <div key={g.id} className="card space-y-3">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-800 text-white"><UsersRound size={22} /></span>
                <div className="mr-auto"><p className="font-semibold">{g.name}</p><p className="flex items-center gap-1 text-sm text-gray-500"><MapPinned size={13} />{g.commune}</p></div>
                <State on={g.status === "active"} />
              </div>
              <div className="grid grid-cols-4 gap-2 rounded-xl bg-brand-50 p-2 text-center">
                {[[g.admins, "admin"], [g.agents, "enquêteurs"], [g.zones, "zones"], [g.n, "enquêtes"]].map(([v, l]) => <div key={l}><p className="text-lg font-bold text-brand-900">{v}</p><p className="text-[11px] text-gray-500">{l}</p></div>)}
              </div>
              <div className="flex flex-wrap gap-2">
                <ApiButton url={`/api/v1/groups/${g.id}`} data={{ status: g.status === "active" ? "suspended" : "active" }} label={g.status === "active" ? "Suspendre" : "Réactiver"} />
                <ApiButton url={`/api/v1/groups/${g.id}`} method="DELETE" label="Supprimer" confirm={`Supprimer ${g.name} et ses comptes ?`} />
              </div>
              <details className="w-full"><summary className="cursor-pointer text-sm text-map">Renommer</summary><RenameForm id={g.id} name={g.name} base="/api/v1/groups" /></details>
            </div>
          ))}
        </div>
        <div className="card h-fit lg:sticky lg:top-4"><h2 className="mb-3 font-semibold">Nouveau groupe</h2>
          <ApiForm url="/api/v1/groups" submit="Créer le groupe et son administrateur" fields={[
            { name: "communeId", label: "Commune", options: data.communes.map((c) => ({ value: c.id, label: c.name })) },
            { name: "name", label: "Nom du groupe" }, { name: "adminName", label: "Nom de l'administrateur" },
            { name: "adminUsername", label: "Nom d'utilisateur" }]} /></div>
      </div>
    </>
  );
}
