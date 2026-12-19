import { z } from "zod";
import { body, HttpError, route } from "@/lib/api";
import { saveDefinition } from "@/lib/forms";
import { importFile, MIME } from "@/lib/import";

const MAX = 15 * 1024 * 1024;

/** Le formulaire importé reste un brouillon : il doit être relu avant tout déploiement. */
export const POST = route(["super_admin", "group_admin"], async ({ db, me, req }) => {
  const input = await body(req, z.object({ filename: z.string().min(3).max(200), content: z.string(), groupId: z.string().nullish() }));
  const data = Buffer.from(input.content, "base64");
  if (!data.length || data.length > MAX) throw new HttpError(413, "Fichier vide ou de plus de 15 Mo");
  const { definition, method, warnings } = await importFile(input.filename, data);
  const saved = await saveDefinition(db, me, definition, undefined, input.groupId || null);
  await db.query("INSERT INTO form_files (form_id, tenant_id, filename, mime_type, content) VALUES ($1,$2,$3,$4,$5)",
    [saved.id, saved.tenantId, input.filename, MIME[input.filename.toLowerCase().split(".").pop()!], data]);
  await db.query("SELECT app.log_event('Formulaire importé', $1, $2)", [definition.title, saved.tenantId]);
  return { id: saved.id, method, warnings, questions: definition.sections.reduce((n, s) => n + s.questions.length, 0) };
});
