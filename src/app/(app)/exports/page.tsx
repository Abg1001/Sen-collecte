import { ExportPanel } from "@/components/export-panel";
import { Empty, Title } from "@/components/ui";
import { page } from "@/lib/auth";
import { Download } from "lucide-react";

export default async function Exports() {
  const { data } = await page(["super_admin", "group_admin"], async (db) => ({
    forms: (await db.query(`SELECT f.id, f.title, t.name AS "group", (SELECT count(*)::int FROM submissions s WHERE s.deleted_at IS NULL AND s.form_id = f.id) AS n
      FROM forms f LEFT JOIN tenants t ON t.id = f.tenant_id WHERE f.tenant_id IS NOT NULL ORDER BY f.title`)).rows,
    agents: (await db.query("SELECT id, full_name AS name, tenant_id FROM users WHERE role='agent' ORDER BY full_name")).rows,
  }));
  return (
    <>
      <Title sub="Téléchargez les soumissions reçues, avec les points d'enquête pour QGIS ou tout autre SIG.">Exports</Title>
      {data.forms.length === 0 ? <Empty><Download className="mx-auto mb-2 text-brand-700" />Aucun formulaire pour le moment : l'export sera disponible dès la première collecte.</Empty>
        : <ExportPanel forms={data.forms} agents={data.agents} />}
    </>
  );
}
