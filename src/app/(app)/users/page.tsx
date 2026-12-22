import { ShieldCheck, UserPlus, Users as UsersIcon } from "lucide-react";
import { ApiButton, ApiForm, type Field } from "@/components/client";
import { Avatar, Empty, SearchBar, State, Title } from "@/components/ui";
import { page } from "@/lib/auth";

const ROLE: Record<string, [string, string]> = { agent: ["Enquêteur", "bg-blue-100 text-blue-800"], group_admin: ["Administrateur", "bg-brand-100 text-brand-800"], super_admin: ["Super Administrateur", "bg-amber-100 text-amber-800"] };

export default async function Users({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const { me, data } = await page(["super_admin", "group_admin"], async (db) => ({
    users: (await db.query(`SELECT u.id, u.username, u.full_name, u.role, u.active, u.must_change_password, t.name AS group_name,
        (SELECT count(*)::int FROM submissions s WHERE s.deleted_at IS NULL AND s.enumerator_id = u.id) AS n,
        (SELECT count(*)::int FROM zone_agents za WHERE za.user_id = u.id) AS zones
      FROM users u LEFT JOIN tenants t ON t.id = u.tenant_id
      WHERE $1 = '' OR u.full_name ILIKE '%' || $1 || '%' OR u.username ILIKE '%' || $1 || '%' OR t.name ILIKE '%' || $1 || '%'
      ORDER BY t.name NULLS FIRST, u.role, u.full_name`, [q])).rows,
    groups: (await db.query("SELECT id, name FROM tenants ORDER BY name")).rows,
  }));
  const isSuper = me.role === "super_admin";
  const fields: Field[] = [{ name: "fullName", label: "Nom complet" }, { name: "username", label: "Nom d'utilisateur" }];
  if (isSuper) fields.push(
    { name: "groupId", label: "Groupe", options: data.groups.map((g) => ({ value: g.id, label: g.name })) },
    { name: "role", label: "Rôle", options: [{ value: "agent", label: "Agent enquêteur" }, { value: "group_admin", label: "Administrateur de groupe" }] });
  const editable = data.users.filter((u) => u.id !== me.id);
  return (
    <>
      <Title icon={UsersIcon} sub={isSuper ? "Tous les comptes de la plateforme" : "Les enquêteurs de votre groupe"}
        stats={[["compte(s)", editable.length], ["actif(s)", editable.filter((u) => u.active).length], ["mot(s) de passe provisoire(s)", editable.filter((u) => u.must_change_password).length]]}>Équipe et comptes</Title>
      <div className="grid gap-5 lg:grid-cols-[1fr_21rem]">
        <div>
          <SearchBar q={q} placeholder="Rechercher un nom ou un identifiant" />
          {editable.length === 0 && <Empty icon={UserPlus} title="Aucun compte">Créez le premier compte avec le formulaire. Un mot de passe provisoire unique est généré ; il sera à changer à la première connexion.</Empty>}
          <div className="grid gap-3 xl:grid-cols-2">
            {editable.map((u) => {
              const [role, tone] = ROLE[u.role] ?? [u.role, "bg-gray-100"];
              return (
                <div key={u.id} className={`card space-y-3 ${u.active ? "" : "opacity-70"}`}>
                  <div className="flex items-center gap-3">
                    <Avatar name={u.full_name} size={46} tone={u.role === "agent" ? "bg-blue-100 text-blue-800" : "bg-brand-100 text-brand-800"} />
                    <div className="mr-auto min-w-0"><p className="truncate font-semibold">{u.full_name}</p><p className="truncate text-sm text-gray-500">@{u.username}{u.group_name ? ` · ${u.group_name}` : ""}</p></div>
                    <State on={u.active} no="Désactivé" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`badge ${tone}`}>{role}</span>
                    {u.must_change_password && <span className="badge bg-amber-100 text-amber-800"><ShieldCheck size={12} className="mr-1" />Mot de passe provisoire</span>}
                    {u.role === "agent" && <span className="text-gray-500">{u.n} enquête(s) · {u.zones} zone(s)</span>}
                  </div>
                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    <ApiButton url={`/api/v1/users/${u.id}/reset-password`} method="POST" label="Nouveau mot de passe" confirm={`Réinitialiser le mot de passe de ${u.username} ?`} />
                    <ApiButton url={`/api/v1/users/${u.id}`} data={{ active: !u.active }} label={u.active ? "Désactiver" : "Réactiver"} />
                  </div>
                </div>);
            })}
          </div>
        </div>
        <div className="card h-fit lg:sticky lg:top-4"><h2 className="mb-3 flex items-center gap-2 font-semibold"><UserPlus size={18} className="text-brand-700" />{isSuper ? "Nouveau compte" : "Nouvel enquêteur"}</h2>
          <ApiForm url="/api/v1/users" submit="Créer le compte" fields={fields} /></div>
      </div>
    </>
  );
}
