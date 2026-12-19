import { z } from "zod";
import { body, HttpError, route } from "@/lib/api";

/** Décision du Super Administrateur sur un projet (conformité, suspension…). */
export const POST = route(["super_admin"], async ({ db, req, id }) => {
  const d = await body(req, z.object({ decision: z.enum(["compliant", "review", "suspend", "reactivate", "archive"]), note: z.string().trim().max(1000).optional() }));
  if (["suspend", "archive"].includes(d.decision) && (d.note ?? "").length < 5) throw new HttpError(400, "Indiquez le motif (5 caractères minimum)");
  await db.query("SELECT app.moderate_project($1,$2,$3)", [id, d.decision, d.note ?? null]);
  return { ok: true };
});
