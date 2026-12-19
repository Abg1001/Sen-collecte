import { z } from "zod";
import { body, HttpError, notFound, route } from "@/lib/api";
import { addProjectForm } from "@/lib/projects";

export const POST = route(["group_admin"], async ({ db, me, req, id }) => {
  const d = await body(req, z.object({ templateId: z.string().max(40).nullish() }));
  const p = (await db.query("SELECT name, status FROM projects WHERE id = $1", [id])).rows[0];
  if (!p) throw notFound();
  if (p.status !== "active") throw new HttpError(409, "Ce projet n'est pas actif : ajout impossible");
  return { formId: await addProjectForm(db, me, id, d.templateId ?? "blank", p.name) };
});
