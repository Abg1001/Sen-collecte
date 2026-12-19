import { route } from "@/lib/api";
import { loadDefinition } from "@/lib/forms";

/** Tout ce qu'il faut au téléphone pour collecter sans connexion. */
export const GET = route(["agent"], async ({ db }) => {
  const rows = (await db.query("SELECT form_id, form_version_id FROM form_deployments WHERE status='deployed' ORDER BY deployed_at DESC")).rows;
  const forms = [];
  for (const d of rows) {
    const { definition, version } = await loadDefinition(db, d.form_id, d.form_version_id);
    forms.push({ formId: d.form_id, versionId: version.id, version: version.version, definition });
  }
  return forms;
});
