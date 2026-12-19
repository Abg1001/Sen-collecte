import { z } from "zod";
import { body, HttpError, notFound, route } from "@/lib/api";
import { loadDefinition, saveDefinition } from "@/lib/forms";
import { definitionSchema } from "@/lib/schemas";
import type { Definition } from "@/lib/form";

export const GET = route(["super_admin", "group_admin"], async ({ db, id }) => loadDefinition(db, id));

export const PATCH = route(["super_admin", "group_admin"], async ({ db, me, req, id }) => {
  const input = await body(req, z.object({ definition: definitionSchema }));
  const { form } = await loadDefinition(db, id);
  if (me.role === "group_admin" && form.tenant_id !== me.tenant_id) throw new HttpError(403, "Modèle général : faites d'abord une copie");
  return saveDefinition(db, me, input.definition as Definition, id);
});

export const DELETE = route(["super_admin", "group_admin"], async ({ db, id }) => {
  const used = await db.query("SELECT 1 FROM form_versions WHERE form_id=$1 AND published_at IS NOT NULL", [id]);
  if (used.rowCount) throw new HttpError(409, "Ce formulaire a déjà été déployé : archivez-le.");
  const row = (await db.query("DELETE FROM forms WHERE id=$1 RETURNING title, tenant_id", [id])).rows[0];
  if (!row) throw notFound();
  await db.query("SELECT app.log_event('Formulaire supprimé', $1, $2)", [row.title, row.tenant_id]);
  return { ok: true };
});
