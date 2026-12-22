import { HttpError, notFound } from "./api";
import type { Me } from "./auth";
import type { Db } from "./db";
import { normalize, problems, sectionKey, type Definition, type Question } from "./form";

/** Reconstruit la définition d'une version. Les métadonnées des questions sont rendues telles quelles. */
export async function loadDefinition(db: Db, formId: string, versionId?: string) {
  const form = (await db.query("SELECT id, tenant_id, title, description, instructions, status FROM forms WHERE id = $1", [formId])).rows[0];
  if (!form) throw notFound();
  const version = (await db.query(
    "SELECT id, version, published_at, geometry FROM form_versions WHERE form_id = $1 AND ($2::uuid IS NULL OR id = $2) ORDER BY version DESC LIMIT 1", [formId, versionId ?? null])).rows[0];
  if (!version) throw notFound();
  const sections = (await db.query("SELECT id, title, code, repeatable FROM form_sections WHERE form_version_id = $1 ORDER BY position", [version.id])).rows;
  const questions = (await db.query("SELECT id, section_id, name, label, type, required, description, constraints, visibility, calculation FROM form_questions WHERE form_version_id = $1 ORDER BY position", [version.id])).rows;
  const choices = (await db.query("SELECT c.question_id, c.value, c.label FROM form_choices c JOIN form_questions q ON q.id = c.question_id WHERE q.form_version_id = $1 ORDER BY c.position", [version.id])).rows;
  const ids: Record<string, string> = {};
  const definition: Definition = {
    title: form.title, description: form.description ?? undefined, instructions: form.instructions ?? undefined, ...(version.geometry ? { geometry: version.geometry } : {}),
    sections: sections.map((s) => ({
      title: s.title, ...(s.code ? { code: s.code } : {}), repeatable: s.repeatable,
      questions: questions.filter((q) => q.section_id === s.id).map((q): Question => {
        ids[q.name] = q.id;
        const own = choices.filter((c) => c.question_id === q.id).map((c) => ({ value: c.value, label: c.label }));
        return { name: q.name, label: q.label, type: q.type, required: q.required, hint: q.description ?? undefined, choices: own.length ? own : undefined,
          rows: q.constraints.rows, min: q.constraints.min, max: q.constraints.max, calculation: q.calculation ?? undefined, visibleIf: q.visibility };
      }),
    })),
  };
  return { form, version, definition, ids };
}

/** Enregistre la définition : la version publiée reste intacte, une nouvelle version brouillon est créée. */
export async function saveDefinition(db: Db, me: Me, input: Definition, existingId?: string, tenantId?: string | null) {
  const def = normalize(input);
  let form: { id: string; tenant_id: string | null };
  if (existingId) {
    form = (await db.query("UPDATE forms SET title=$2, description=$3, instructions=$4 WHERE id=$1 RETURNING id, tenant_id",
      [existingId, def.title, def.description ?? null, def.instructions ?? null])).rows[0];
    if (!form) throw notFound();
  } else {
    const tenant = me.role === "group_admin" ? me.tenant_id : tenantId ?? null;
    form = (await db.query("INSERT INTO forms (tenant_id, title, description, instructions, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id, tenant_id",
      [tenant, def.title, def.description ?? null, def.instructions ?? null, me.id])).rows[0];
  }
  const tenant = form.tenant_id;
  const last = (await db.query("SELECT id, version, published_at FROM form_versions WHERE form_id=$1 ORDER BY version DESC LIMIT 1", [form.id])).rows[0];
  let versionId: string;
  if (last && !last.published_at) {
    versionId = last.id;
    await db.query("DELETE FROM form_questions WHERE form_version_id=$1", [versionId]);
    await db.query("DELETE FROM form_sections WHERE form_version_id=$1", [versionId]);
  } else {
    versionId = (await db.query("INSERT INTO form_versions (tenant_id, form_id, version) VALUES ($1,$2,$3) RETURNING id", [tenant, form.id, (last?.version ?? 0) + 1])).rows[0].id;
  }
  await db.query("UPDATE form_versions SET geometry = $2 WHERE id = $1", [versionId, def.geometry ? JSON.stringify(def.geometry) : null]);
  let position = 0;
  for (const [i, s] of def.sections.entries()) {
    const sectionId = (await db.query("INSERT INTO form_sections (tenant_id, form_version_id, title, position, repeatable, code) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
      [tenant, versionId, s.title || sectionKey(i), i, !!s.repeatable, s.code?.trim() || null])).rows[0].id;
    for (const q of s.questions) {
      const questionId = (await db.query(
        `INSERT INTO form_questions (tenant_id, form_version_id, section_id, name, label, type, required, description, constraints, visibility, calculation, position)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [tenant, versionId, sectionId, q.name, q.label, q.type, q.required, q.hint ?? null, JSON.stringify({ rows: q.rows, min: q.min, max: q.max }),
          q.visibleIf?.question ? JSON.stringify(q.visibleIf) : null, q.calculation ?? null, position++])).rows[0].id;
      if (q.choices?.length)
        await db.query(`INSERT INTO form_choices (tenant_id, question_id, value, label, position)
          SELECT $1, $2, c->>'value', c->>'label', n FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY AS t(c, n)`,
          [tenant, questionId, JSON.stringify(q.choices)]);
    }
  }
  return { id: form.id, tenantId: tenant };
}

/** Publie la dernière version et la met à disposition des agents du groupe. */
export async function deploy(db: Db, formId: string) {
  const { form, version, definition } = await loadDefinition(db, formId);
  if (!form.tenant_id) throw new HttpError(400, "Un modèle général se diffuse vers les groupes");
  const errors = problems(definition);
  if (errors.length) throw new HttpError(400, errors.slice(0, 3).join(" "));
  if (!version.published_at) await db.query("UPDATE form_versions SET published_at = now() WHERE id = $1", [version.id]);
  const updated = await db.query("UPDATE form_deployments SET form_version_id=$2, status='deployed', deployed_at=now() WHERE form_id=$1", [formId, version.id]);
  if (!updated.rowCount) await db.query("INSERT INTO form_deployments (tenant_id, form_id, form_version_id) VALUES ($1,$2,$3)", [form.tenant_id, formId, version.id]);
  await db.query("UPDATE forms SET status='deployed' WHERE id=$1", [formId]);
  await db.query("SELECT app.log_event('Formulaire déployé', $1, $2)", [form.title, form.tenant_id]);
}
