import { z } from "zod";
import { body, route } from "@/lib/api";
import { name } from "@/lib/schemas";

export const GET = route(["super_admin"], async ({ db }) => (await db.query("SELECT id, name, region, status FROM communes ORDER BY name")).rows);

export const POST = route(["super_admin"], async ({ db, req }) => {
  const c = await body(req, z.object({ name, region: name.default("Dakar") }));
  const row = (await db.query("INSERT INTO communes (name, region) VALUES ($1,$2) RETURNING id, name, region, status", [c.name, c.region])).rows[0];
  await db.query("SELECT app.log_event('Commune créée', $1, NULL)", [row.name]);
  return row;
});
