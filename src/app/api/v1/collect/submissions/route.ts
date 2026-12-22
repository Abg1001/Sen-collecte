import { z } from "zod";
import { body, HttpError, route } from "@/lib/api";
import { receive, type Incoming } from "@/lib/submissions";

const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().nullish(),
  altitude: z.number().nullish(), capturedAt: z.iso.datetime(), method: z.enum(["gps", "manual"]) });
const vertex = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100000).nullish(), method: z.enum(["gps", "manual", "averaged"]), at: z.string().max(40).optional() });
const geometry = z.object({ kind: z.enum(["point", "line", "polygon"]), vertices: z.array(vertex).min(1).max(2000) });
const schema = z.object({
  clientUuid: z.uuid(), formId: z.uuid(), versionId: z.uuid(), collectedAt: z.iso.datetime(),
  answers: z.record(z.string(), z.any()), location: point.nullish(), geometry: geometry.nullish(),
  media: z.array(z.object({ id: z.string().max(100), name: z.string().max(200), mime: z.string().max(100), data: z.string() })).max(60).default([]),
});

export const POST = route(["agent"], async ({ db, me, req }) => {
  if (Number(req.headers.get("content-length")) > 40 * 1024 * 1024) throw new HttpError(413, "Enquête trop volumineuse (30 Mo de fichiers au maximum)");
  return receive(db, me, (await body(req, schema)) as Incoming);
});

/** État des enquêtes de l'agent, avec la dernière observation de l'administrateur. */
export const GET = route(["agent"], async ({ db }) => (await db.query(`SELECT s.id, s.client_uuid AS "clientUuid", s.status, s.collected_at AS "collectedAt",
    f.title, (SELECT lat FROM submission_locations x WHERE x.submission_id = s.id ORDER BY (method='gps') DESC LIMIT 1) AS lat,
    (SELECT lng FROM submission_locations x WHERE x.submission_id = s.id ORDER BY (method='gps') DESC LIMIT 1) AS lng, (SELECT comment FROM submission_reviews r WHERE r.submission_id = s.id ORDER BY created_at DESC LIMIT 1) AS comment
  FROM submissions s JOIN forms f ON f.id = s.form_id WHERE s.deleted_at IS NULL ORDER BY s.received_at DESC LIMIT 300`)).rows);
