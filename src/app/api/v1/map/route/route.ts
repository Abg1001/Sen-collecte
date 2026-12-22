import { z } from "zod";
import { HttpError, route } from "@/lib/api";
import { fetchItinerary } from "@/lib/routing";

const q = z.object({ from: z.string().regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/), to: z.string().regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/), mode: z.enum(["car", "foot", "bike"]).default("car") });

/** Itinéraire entre deux points (lat,lng) : GET /api/v1/map/route?from=14.7,-17.4&to=14.8,-17.3&mode=car */
export const GET = route(["super_admin", "group_admin", "agent"], async ({ req }) => {
  const u = new URL(req.url);
  const p = q.parse({ from: u.searchParams.get("from"), to: u.searchParams.get("to"), mode: u.searchParams.get("mode") ?? undefined });
  const [a, b] = [p.from, p.to].map((s) => { const [lat, lng] = s.split(",").map(Number); return { lat, lng }; });
  if ([a, b].some((x) => Math.abs(x.lat) > 90 || Math.abs(x.lng) > 180)) throw new HttpError(400, "Coordonnées invalides");
  try { return await fetchItinerary(p.mode, a, b); }
  catch (e) { throw new HttpError(502, (e as Error).message || "Itinéraire indisponible"); }
});
