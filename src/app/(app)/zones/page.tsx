import { ZoneManager } from "@/components/zone-manager";
import { Title } from "@/components/ui";
import { page } from "@/lib/auth";
import { zoneAt, type ZoneShape } from "@/lib/geo";
import { ZONE_SQL } from "@/lib/zone-sql";

export default async function Zones({ searchParams }: { searchParams: Promise<{ groupe?: string }> }) {
  const { groupe } = await searchParams;
  const { me, data } = await page(["super_admin", "group_admin"], async (db, me) => {
    const groups = (await db.query("SELECT id, name FROM tenants ORDER BY name")).rows;
    const tenant = me.role === "group_admin" ? me.tenant_id : groups.find((g) => g.id === groupe)?.id ?? groups[0]?.id;
    const zones = ((await db.query(`${ZONE_SQL} WHERE z.tenant_id = $1 ORDER BY z.kind DESC, z.name`, [tenant])).rows) as (ZoneShape & { n: number })[];
    const agents = (await db.query("SELECT id, full_name AS name FROM users WHERE role = 'agent' AND active AND tenant_id = $1 ORDER BY full_name", [tenant])).rows;
    const points = (await db.query(`SELECT l.lat, l.lng FROM submissions s JOIN LATERAL (SELECT lat, lng FROM submission_locations WHERE submission_id = s.id ORDER BY (method='gps') DESC, accuracy_m LIMIT 1) l ON true
      WHERE s.tenant_id = $1 AND s.deleted_at IS NULL LIMIT 3000`, [tenant])).rows;
    for (const z of zones) z.n = points.filter((p) => zoneAt(p.lat, p.lng, [z])?.id === z.id).length;
    return { groups, tenant: tenant as string | null, zones, agents, points };
  });
  const group = data.groups.find((g) => g.id === data.tenant);
  return (
    <>
      <Title sub="Dessinez ou importez les limites, puis affectez-les aux enquêteurs. Ils les voient sur leur téléphone, même hors connexion.">Zones d'intervention</Title>
      {me.role === "super_admin" && data.groups.length > 0 && (
        <form className="mb-4 flex flex-wrap items-center gap-2 text-sm"><label className="font-medium" htmlFor="g">Groupe</label>
          <select id="g" name="groupe" defaultValue={data.tenant ?? ""} className="input w-auto py-2">{data.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <button className="btn-light">Afficher</button></form>
      )}
      {!data.tenant ? <div className="card border-dashed text-center text-sm text-gray-600">Aucun groupe pour le moment. <a className="font-semibold text-brand-700 underline" href="/groups">Créez d'abord un groupe</a>, puis revenez dessiner ses zones.</div> :
        <ZoneManager key={data.tenant} zones={data.zones} agents={data.agents} groupId={data.tenant} groupName={group?.name}
          pins={data.points.map((p) => ({ lat: p.lat, lng: p.lng, color: "#0c7a52" }))} />}
    </>
  );
}
