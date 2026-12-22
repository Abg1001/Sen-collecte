import { HttpError, notFound } from "./api";
import type { Me } from "./auth";
import type { Db } from "./db";
import { GEO_TYPES, MEDIA_TYPES, calculate, sectionKey, validate, visible, type Answers, type Definition, type Point } from "./form";
import { loadDefinition } from "./forms";
import { centroid, check, geojson, measure, type Captured } from "./geometry";

export type Incoming = {
  clientUuid: string; formId: string; versionId: string; collectedAt: string; answers: Answers;
  media: { id: string; name: string; mime: string; data: string }[]; location?: Point | null; geometry?: Captured | null;
};

export const STATUS_LABEL: Record<string, string> = {
  submitted: "En vérification", pending_review: "En attente", approved: "Validée", rejected: "Non validée", to_correct: "À corriger",
};

/** Réception d'une enquête. Idempotente : le même identifiant local ne crée jamais de doublon. */
export async function receive(db: Db, me: Me, s: Incoming) {
  const existing = (await db.query("SELECT id, status, form_version_id FROM submissions WHERE client_uuid=$1", [s.clientUuid])).rows[0];
  if (existing && !["to_correct", "rejected"].includes(existing.status)) return { id: existing.id as string, duplicate: true };

  const versionId = existing?.form_version_id ?? s.versionId;
  const open = await db.query("SELECT 1 FROM form_deployments WHERE form_id=$1", [s.formId]);
  if (!open.rowCount) throw new HttpError(409, "Ce formulaire n'est plus ouvert à la collecte. Contactez votre administrateur.");
  const { definition, ids, version } = await loadDefinition(db, s.formId, versionId);
  if (!version.published_at) throw new HttpError(409, "Version de formulaire non publiée");

  const answers = completed(definition, s.answers);
  const errors = validate(definition, answers);
  if (Object.keys(errors).length) {
    const [key, message] = Object.entries(errors)[0];
    const label = definition.sections.flatMap((x) => x.questions).find((q) => q.name === key.split(".").pop())?.label;
    throw new HttpError(422, `${label} : ${message}`);
  }

  const setting = definition.geometry;
  if (setting && s.geometry && s.geometry.kind !== setting.kind) throw new HttpError(422, "La géométrie ne correspond pas au type demandé par le formulaire.");
  if (setting?.required && !s.geometry) throw new HttpError(422, "La géométrie d'étude est obligatoire pour ce formulaire.");
  if (s.geometry) { const bad = check(s.geometry, setting ?? undefined); if (bad) throw new HttpError(422, bad); }

  let id: string = existing?.id;
  if (existing) for (const t of ["submission_answers", "submission_locations", "submission_geometries"]) await db.query(`DELETE FROM ${t} WHERE submission_id=$1`, [id]);
  else id = (await db.query(`INSERT INTO submissions (tenant_id, client_uuid, form_id, form_version_id, enumerator_id, collected_at)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [me.tenant_id, s.clientUuid, s.formId, versionId, me.id, s.collectedAt])).rows[0].id;

  const kept: string[] = [];
  const locate = (p: Point) => db.query(`INSERT INTO submission_locations (tenant_id, submission_id, lat, lng, accuracy_m, altitude_m, method, original_coordinates, captured_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [me.tenant_id, id, p.lat, p.lng, p.accuracy ?? null, p.altitude ?? null, p.method === "gps" && p.accuracy != null ? "gps" : "manual", JSON.stringify(p), p.capturedAt]);

  const save = async (name: string, value: any, index: number) => {
    const q = definition.sections.flatMap((x) => x.questions).find((x) => x.name === name)!;
    if (MEDIA_TYPES.includes(q.type) && value) {
      const file = s.media.find((m) => m.id === value.media);
      let mediaId = value.media;
      if (file) {
        const data = Buffer.from(file.data, "base64");
        const kind = q.type === "image" || q.type === "photo" || q.type === "signature" || q.type === "audio" || q.type === "video" ? q.type : "file";
        mediaId = (await db.query(`INSERT INTO submission_media (tenant_id, submission_id, question_id, kind, content, filename, mime_type, size_bytes, sha256)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,encode(sha256($5),'hex')) RETURNING id`,
          [me.tenant_id, id, ids[name], kind, data, file.name, file.mime, data.length])).rows[0].id;
      } else if (!(await db.query("SELECT 1 FROM submission_media WHERE submission_id=$1 AND id::text=$2", [id, mediaId])).rowCount) {
        throw new HttpError(422, `${q.label} : fichier manquant`);
      }
      kept.push(mediaId);
      value = { media: mediaId, name: value.name, mime: value.mime };
    }
    if (GEO_TYPES.includes(q.type) && value) await locate(value);
    await db.query("INSERT INTO submission_answers (tenant_id, submission_id, question_id, repeat_index, value) VALUES ($1,$2,$3,$4,$5)",
      [me.tenant_id, id, ids[name], index, JSON.stringify(value)]);
  };

  for (const [i, section] of definition.sections.entries()) {
    const rows: Answers[] = section.repeatable ? answers[sectionKey(i)] ?? [] : [answers];
    for (const [n, row] of rows.entries())
      for (const q of section.questions) if (row[q.name] !== undefined && row[q.name] !== "") await save(q.name, row[q.name], n);
  }
  if (s.location) await locate(s.location);
  if (s.geometry) {
    const g = s.geometry, m = measure(g), c = centroid(g.vertices);
    await db.query(`INSERT INTO submission_geometries (tenant_id, submission_id, kind, geometry, vertices, area_m2, perimeter_m, length_m, accuracy_mean_m, accuracy_max_m)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [me.tenant_id, id, g.kind, JSON.stringify(geojson(g)), JSON.stringify(g.vertices), m.areaM2, m.perimeterM, m.lengthM, m.accuracyMean, m.accuracyMax]);
    // le centroïde sert de position de l'enquête (carte, exports, zone) si aucune autre position n'a été relevée
    if (!s.location && !(await db.query("SELECT 1 FROM submission_locations WHERE submission_id=$1", [id])).rowCount)
      await locate({ lat: c.lat, lng: c.lng, accuracy: m.accuracyMean, capturedAt: g.vertices[0]?.at ?? s.collectedAt, method: m.accuracyMean != null && g.vertices.every((v) => v.method === "gps") ? "gps" : "manual" } as Point);
  }
  await db.query("DELETE FROM submission_media WHERE submission_id=$1 AND NOT (id::text = ANY($2))", [id, kept]);
  await db.query("INSERT INTO submission_audit_logs (tenant_id, submission_id, user_id, action) VALUES ($1,$2,$3,$4)",
    [me.tenant_id, id, me.id, existing ? "Corrigée et renvoyée" : "Envoyée"]);
  // en dernier : tant que le statut est « à corriger », la base autorise le remplacement des réponses
  if (existing) await db.query("UPDATE submissions SET status='submitted', received_at=now() WHERE id=$1", [id]);
  return { id, duplicate: false };
}

/** Retire les réponses masquées et recalcule les champs automatiques : le serveur ne fait pas confiance au téléphone. */
function completed(def: Definition, input: Answers): Answers {
  const clean = (questions: Definition["sections"][number]["questions"], row: Answers, parent: Answers) => {
    const out: Answers = {};
    for (const q of questions) {
      const scope = { ...parent, ...row, ...out };
      if (!visible(q, scope)) continue;
      const v = q.type === "calculate" ? calculate(q.calculation ?? "", scope) : row[q.name];
      if (v !== undefined) out[q.name] = v;
    }
    return out;
  };
  const out: Answers = {};
  def.sections.forEach((s, i) => {
    if (s.repeatable) out[sectionKey(i)] = (Array.isArray(input[sectionKey(i)]) ? input[sectionKey(i)] : [{}]).slice(0, 200).map((r: Answers) => clean(s.questions, r, { ...input, ...out }));
    else Object.assign(out, clean(s.questions, input, { ...input, ...out }));
  });
  return out;
}

export async function loadSubmission(db: Db, id: string) {
  const sub = (await db.query(`SELECT s.id, s.client_uuid, s.status, s.form_id, s.form_version_id, s.collected_at, s.received_at, s.tenant_id, s.deleted_at,
      u.full_name AS agent, t.name AS group_name, v.version
    FROM submissions s JOIN users u ON u.id = s.enumerator_id JOIN tenants t ON t.id = s.tenant_id JOIN form_versions v ON v.id = s.form_version_id WHERE s.id=$1`, [id])).rows[0];
  if (!sub) throw notFound();
  const { definition } = await loadDefinition(db, sub.form_id, sub.form_version_id);
  const rows = (await db.query(`SELECT q.name, a.repeat_index, a.value FROM submission_answers a JOIN form_questions q ON q.id = a.question_id WHERE a.submission_id=$1`, [id])).rows;
  const answers: Answers = {};
  definition.sections.forEach((s, i) => {
    for (const r of rows.filter((r) => s.questions.some((q) => q.name === r.name))) {
      if (s.repeatable) ((answers[sectionKey(i)] ??= [])[r.repeat_index] ??= {})[r.name] = r.value;
      else answers[r.name] = r.value;
    }
  });
  const locations = (await db.query("SELECT lat, lng, accuracy_m AS accuracy, method FROM submission_locations WHERE submission_id=$1", [id])).rows;
  const reviews = (await db.query("SELECT decision, comment, created_at FROM submission_reviews WHERE submission_id=$1 ORDER BY created_at DESC", [id])).rows;
  const g = (await db.query("SELECT kind, vertices, area_m2, perimeter_m, length_m, accuracy_mean_m, accuracy_max_m FROM submission_geometries WHERE submission_id=$1", [id])).rows[0];
  const geometry = g ? { kind: g.kind, vertices: g.vertices, areaM2: g.area_m2, perimeterM: g.perimeter_m, lengthM: g.length_m, accuracyMean: g.accuracy_mean_m, accuracyMax: g.accuracy_max_m } : null;
  return { ...sub, definition, answers, locations, reviews, geometry };
}

/** Correction des réponses par l'administrateur du groupe : les médias et positions déjà relevés sont conservés tels quels. */
export async function replaceAnswers(db: Db, me: Me, id: string, edited: Answers) {
  const cur = await loadSubmission(db, id);
  if (cur.deleted_at) throw new HttpError(409, "Cette enquête est dans la corbeille : restaurez-la d'abord.");
  const { definition, ids } = await loadDefinition(db, cur.form_id, cur.form_version_id);
  const keep = new Set(definition.sections.flatMap((s) => s.questions).filter((q) => MEDIA_TYPES.includes(q.type) || GEO_TYPES.includes(q.type)).map((q) => q.name));
  const merged: Answers = {};
  definition.sections.forEach((s, i) => {
    if (s.repeatable) {
      const old: Answers[] = cur.answers[sectionKey(i)] ?? [], neu: Answers[] = Array.isArray(edited[sectionKey(i)]) ? edited[sectionKey(i)] : old;
      merged[sectionKey(i)] = neu.map((row, n) => ({ ...row, ...Object.fromEntries(s.questions.filter((q) => keep.has(q.name) && old[n]?.[q.name] !== undefined).map((q) => [q.name, old[n][q.name]])) }));
    } else for (const q of s.questions) {
      const v = keep.has(q.name) ? cur.answers[q.name] : edited[q.name];
      if (v !== undefined) merged[q.name] = v;
    }
  });
  const answers = completed(definition, merged);
  const errors = validate(definition, answers);
  if (Object.keys(errors).length) {
    const [key, message] = Object.entries(errors)[0];
    const label = definition.sections.flatMap((x) => x.questions).find((q) => q.name === key.split(".").pop())?.label;
    throw new HttpError(422, `${label} : ${message}`);
  }
  await db.query("DELETE FROM submission_answers WHERE submission_id=$1", [id]);
  for (const [i, section] of definition.sections.entries()) {
    const rows: Answers[] = section.repeatable ? answers[sectionKey(i)] ?? [] : [answers];
    for (const [n, row] of rows.entries()) for (const q of section.questions)
      if (row[q.name] !== undefined && row[q.name] !== "") await db.query("INSERT INTO submission_answers (tenant_id, submission_id, question_id, repeat_index, value) VALUES ($1,$2,$3,$4,$5)",
        [cur.tenant_id, id, ids[q.name], n, JSON.stringify(row[q.name])]);
  }
  await db.query("INSERT INTO submission_audit_logs (tenant_id, submission_id, user_id, action) VALUES ($1,$2,$3,$4)", [cur.tenant_id, id, me.id, "Réponses modifiées par l'administrateur"]);
  return { ok: true };
}
