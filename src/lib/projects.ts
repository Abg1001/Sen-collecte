import { definitionSchema } from "./schemas";
import { saveDefinition } from "./forms";
import { blankDefinition, templateById, toDefinition } from "./templates";
import { HttpError } from "./api";
import type { Db } from "./db";
import type { Me } from "./auth";
import type { Definition } from "./form";

/** Crée un formulaire (depuis un modèle ou vierge) et le rattache au projet. */
export async function addProjectForm(db: Db, me: Me, projectId: string, templateId: string | null | undefined, projectName: string) {
  const t = templateId && templateId !== "blank" ? templateById(templateId) : undefined;
  if (templateId && templateId !== "blank" && !t) throw new HttpError(400, "Modèle inconnu");
  const raw = t ? toDefinition(t, `${t.title} · ${projectName}`.slice(0, 190)) : blankDefinition(`Formulaire · ${projectName}`.slice(0, 190));
  const def = definitionSchema.parse(raw) as Definition;
  const saved = await saveDefinition(db, me, def);
  const formId = (saved as { id: string }).id;
  await db.query("INSERT INTO project_forms (project_id, form_id, tenant_id) VALUES ($1,$2,$3)", [projectId, formId, me.tenant_id]);
  return formId;
}
