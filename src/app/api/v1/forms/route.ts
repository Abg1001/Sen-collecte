import { z } from "zod";
import { body, route } from "@/lib/api";
import { saveDefinition } from "@/lib/forms";
import { definitionSchema } from "@/lib/schemas";
import type { Definition } from "@/lib/form";

export const GET = route(["super_admin", "group_admin"], async ({ db }) =>
  (await db.query("SELECT id, tenant_id, title, status FROM forms ORDER BY created_at DESC")).rows);

export const POST = route(["super_admin", "group_admin"], async ({ db, me, req }) => {
  const input = await body(req, z.object({ definition: definitionSchema, groupId: z.uuid().nullish() }));
  return saveDefinition(db, me, input.definition as Definition, undefined, input.groupId);
});
