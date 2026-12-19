import { route } from "@/lib/api";

/** Zones attribuées à l'agent (et limite de la commune) : mises en cache sur le téléphone pour le hors ligne. */
export const GET = route(["agent"], async ({ db }) =>
  (await db.query("SELECT id, kind, name, color, geometry FROM zones ORDER BY kind DESC, name")).rows);
