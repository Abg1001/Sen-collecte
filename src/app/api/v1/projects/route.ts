import { z } from "zod";
import { body, HttpError, route } from "@/lib/api";
import { addProjectForm } from "@/lib/projects";
import { KINDS } from "@/lib/templates";

const LIST = `SELECT p.id, p.name, p.kind, p.description, p.status, p.compliance, p.personal_data, p.sensitive_data, p.created_at,
  p.moderation_note, p.moderated_at, t.name AS group_name,
  (SELECT count(*)::int FROM project_forms pf WHERE pf.project_id = p.id) AS forms,
  (SELECT count(*)::int FROM submissions s JOIN project_forms pf ON pf.form_id = s.form_id WHERE s.deleted_at IS NULL AND pf.project_id = p.id) AS submissions
  FROM projects p JOIN tenants t ON t.id = p.tenant_id ORDER BY p.created_at DESC`;

export const GET = route(["super_admin", "group_admin"], async ({ db }) => (await db.query(LIST)).rows);

/** Un administrateur crée un projet d'étude ; un modèle de formulaire peut être appliqué tout de suite. */
export const POST = route(["group_admin"], async ({ db, me, req }) => {
  const d = await body(req, z.object({
    name: z.string().trim().min(2, "Nom trop court").max(120),
    kind: z.enum(Object.keys(KINDS) as [string, ...string[]]),
    description: z.string().trim().max(1000).optional(),
    personalData: z.boolean(), sensitiveData: z.boolean(),
    commitment: z.literal(true, "Vous devez confirmer votre engagement de conformité"),
    templateId: z.string().max(40).nullish(),
  }));
  if (d.sensitiveData && !d.personalData) throw new HttpError(400, "Des données sensibles sont des données personnelles");
  const p = (await db.query(`INSERT INTO projects (tenant_id, name, kind, description, personal_data, sensitive_data, created_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, name`, [me.tenant_id, d.name, d.kind, d.description || null, d.personalData, d.sensitiveData, me.id])).rows[0];
  const formId = d.templateId ? await addProjectForm(db, me, p.id, d.templateId, p.name) : null;
  await db.query("SELECT app.log_event('Projet créé', $1, $2)", [p.name, me.tenant_id]);
  return { id: p.id, formId };
});
