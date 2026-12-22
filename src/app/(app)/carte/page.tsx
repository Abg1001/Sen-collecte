import { CarteClient } from "@/components/carte-client";
import { Empty, Title } from "@/components/ui";
import { page } from "@/lib/auth";
import { ZONE_SQL } from "@/lib/zone-sql";
import type { ZoneShape } from "@/lib/geo";
import { MapPin } from "lucide-react";

export default async function Carte() {
  const { data } = await page(["super_admin", "group_admin"], async (db) => ({
    zones: (await db.query(`${ZONE_SQL} ORDER BY z.name`)).rows as ZoneShape[],
    points: (await db.query(`SELECT s.id, s.status, s.collected_at AS at, l.lat, l.lng, l.accuracy_m AS accuracy, u.full_name AS agent, f.title AS form
      FROM submissions s JOIN LATERAL (SELECT lat, lng, accuracy_m FROM submission_locations WHERE submission_id = s.id ORDER BY (method='gps') DESC, accuracy_m NULLS LAST LIMIT 1) l ON true
      JOIN users u ON u.id = s.enumerator_id JOIN forms f ON f.id = s.form_id WHERE s.deleted_at IS NULL ORDER BY s.collected_at DESC LIMIT 5000`)).rows,
  }));
  return (
    <>
      <Title sub="Toutes les enquêtes géolocalisées, avec les limites des zones d'intervention.">Carte</Title>
      {data.points.length === 0 && data.zones.length === 0 ? <Empty><MapPin className="mx-auto mb-2 text-brand-700" />Rien à afficher : définissez vos zones d'intervention, les points apparaîtront dès les premières enquêtes.</Empty>
        : <CarteClient zones={data.zones} points={data.points as any} />}
    </>
  );
}
