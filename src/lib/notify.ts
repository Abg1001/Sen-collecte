import type { Db } from "./db";

/** Compare les affectations avant/après et prévient les enquêteurs concernés. */
export async function notifyAssignments(db: Db, tenant: string, zoneId: string, zoneName: string, before: string[], after: string[]) {
  const added = after.filter((x) => !before.includes(x)), removed = before.filter((x) => !after.includes(x));
  const send = (ids: string[], kind: string, title: string, body: string) => ids.length
    ? db.query(`INSERT INTO notifications (tenant_id, user_id, kind, title, body, zone_id) SELECT $1, u, $2, $3, $4, $5 FROM unnest($6::uuid[]) u`, [tenant, kind, title, body, zoneId, ids])
    : null;
  await send(added, "zone_assigned", `Nouvelle zone : ${zoneName}`, `Une zone d'intervention vient de vous être attribuée. Ouvrez l'onglet Carte pour la voir.`);
  await send(removed, "zone_removed", `Zone retirée : ${zoneName}`, `Cette zone ne fait plus partie de votre périmètre d'intervention.`);
}
