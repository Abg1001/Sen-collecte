import { AnalysesClient } from "@/components/analyses-client";
import { Title } from "@/components/ui";
import { page } from "@/lib/auth";

export default async function Analyses() {
  const { data } = await page(["super_admin", "group_admin"], async (db) => ({
    forms: (await db.query("SELECT id, title FROM forms WHERE tenant_id IS NOT NULL AND EXISTS (SELECT 1 FROM submissions s WHERE s.form_id = forms.id) ORDER BY title")).rows,
    agents: (await db.query("SELECT id, full_name AS name FROM users WHERE role = 'agent' ORDER BY full_name")).rows,
  }));
  return (
    <>
      <Title sub="Graphiques de tous types, interprétations claires en français, croisements, cartes thématiques et rapport à imprimer.">Analyses</Title>
      {data.forms.length === 0 ? <div className="card border-dashed text-center text-sm text-gray-600">Les analyses apparaissent dès que des enquêtes ont été reçues.</div> : <AnalysesClient forms={data.forms} agents={data.agents} />}
    </>
  );
}
