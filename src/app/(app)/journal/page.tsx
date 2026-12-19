import { History } from "lucide-react";
import { Avatar, Empty, SearchBar, Title } from "@/components/ui";
import { page } from "@/lib/auth";

export default async function Journal({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const { data } = await page(["super_admin", "group_admin"], async (db) =>
    (await db.query(`SELECT id, created_at, username, action, target FROM audit_logs
      WHERE $1 = '' OR username ILIKE '%' || $1 || '%' OR action ILIKE '%' || $1 || '%' OR target ILIKE '%' || $1 || '%' ORDER BY id DESC LIMIT 200`, [q])).rows);
  const day = (d: string) => new Date(d).toLocaleDateString("fr-FR", { timeZone: "Africa/Dakar", weekday: "long", day: "numeric", month: "long" });
  const days = [...new Set(data.map((l) => day(l.created_at)))];
  return (
    <>
      <Title icon={History} sub="Qui a fait quoi et quand : créations, exports, validations, changements de zones." stats={[["action(s) affichée(s)", data.length]]}>Journal d'activité</Title>
      <SearchBar q={q} placeholder="Rechercher une personne ou une action" />
      {data.length === 0 ? <Empty icon={History} title="Aucune activité">{q ? "Aucun résultat pour cette recherche." : "Les actions importantes apparaîtront ici."}</Empty> : days.map((d) => (
        <section key={d} className="mb-5">
          <h2 className="mb-2 text-sm font-semibold text-gray-500 capitalize">{d}</h2>
          <ul className="card divide-y p-0 sm:p-0">
            {data.filter((l) => day(l.created_at) === d).map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <Avatar name={l.username ?? "?"} size={34} />
                <span className="mr-auto min-w-0"><strong>{l.username}</strong> · {l.action}{l.target ? <span className="text-gray-500"> : {l.target}</span> : null}</span>
                <time className="shrink-0 text-xs text-gray-400">{new Date(l.created_at).toLocaleTimeString("fr-FR", { timeZone: "Africa/Dakar", hour: "2-digit", minute: "2-digit" })}</time>
              </li>))}
          </ul>
        </section>))}
    </>
  );
}
