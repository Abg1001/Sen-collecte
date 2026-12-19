import { Building2, MapPin } from "lucide-react";
import { ApiButton, ApiForm } from "@/components/client";
import { RenameForm } from "@/components/rename";
import { Empty, State, Title } from "@/components/ui";
import { page } from "@/lib/auth";

export default async function Communes() {
  const { data } = await page(["super_admin"], async (db) => (await db.query(
    `SELECT c.*, (SELECT count(*)::int FROM tenants t WHERE t.commune_id = c.id) AS groups,
      (SELECT count(*)::int FROM submissions s JOIN tenants t ON t.id = s.tenant_id WHERE t.commune_id = c.id) AS n FROM communes c ORDER BY name`)).rows);
  return (
    <>
      <Title icon={Building2} sub="Les communes d'intervention. Chacune peut accueillir un ou plusieurs groupes de travail." stats={[["commune(s)", data.length], ["active(s)", data.filter((c) => c.status === "active").length]]}>Communes</Title>
      <div className="grid gap-5 lg:grid-cols-[1fr_21rem]">
        <div className="grid gap-3 xl:grid-cols-2">
          {data.length === 0 && <div className="xl:col-span-2"><Empty icon={Building2} title="Aucune commune">Créez la première commune avec le formulaire, puis ses groupes de travail.</Empty></div>}
          {data.map((c) => (
            <div key={c.id} className="card space-y-3">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-800 text-white"><Building2 size={22} /></span>
                <div className="mr-auto"><p className="font-semibold">{c.name}</p><p className="flex items-center gap-1 text-sm text-gray-500"><MapPin size={13} />{c.region}</p></div>
                <State on={c.status === "active"} yes="Active" no="Suspendue" />
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-brand-50 p-2 text-center">
                {[[c.groups, "groupe(s)"], [c.n, "enquête(s)"]].map(([v, l]) => <div key={l}><p className="text-lg font-bold text-brand-900">{v}</p><p className="text-[11px] text-gray-500">{l}</p></div>)}
              </div>
              <div className="flex flex-wrap gap-2">
                <ApiButton url={`/api/v1/communes/${c.id}`} data={{ status: c.status === "active" ? "suspended" : "active" }} label={c.status === "active" ? "Suspendre" : "Réactiver"} />
                <ApiButton url={`/api/v1/communes/${c.id}`} method="DELETE" label="Supprimer" confirm={`Supprimer la commune ${c.name} ?`} />
              </div>
              <details><summary className="cursor-pointer text-sm text-map">Renommer</summary><RenameForm id={c.id} name={c.name} /></details>
            </div>
          ))}
        </div>
        <div className="card h-fit lg:sticky lg:top-4"><h2 className="mb-3 font-semibold">Nouvelle commune</h2>
          <ApiForm url="/api/v1/communes" submit="Créer" fields={[{ name: "name", label: "Nom" }, { name: "region", label: "Région", value: "Dakar" }]} /></div>
      </div>
    </>
  );
}
