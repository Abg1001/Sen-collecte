export const ZONE_SQL = `SELECT z.id, z.tenant_id, z.kind, z.name, z.color, z.geometry,
  coalesce((SELECT jsonb_agg(za.user_id) FROM zone_agents za WHERE za.zone_id = z.id), '[]'::jsonb) AS "agentIds"
  FROM zones z`;
