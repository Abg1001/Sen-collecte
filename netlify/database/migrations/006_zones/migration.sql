-- 1. Bases créées avec PostGIS : conversion en latitude/longitude (aucune extension n'est plus nécessaire).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'submission_locations' AND column_name = 'geom') THEN
    ALTER TABLE submission_locations ADD COLUMN lat double precision, ADD COLUMN lng double precision;
    EXECUTE 'UPDATE submission_locations SET lat = ST_Y(centroid), lng = ST_X(centroid)';
    ALTER TABLE submission_locations ALTER COLUMN lat SET NOT NULL, ALTER COLUMN lng SET NOT NULL;
    ALTER TABLE submission_locations ADD CHECK (lat BETWEEN -90 AND 90), ADD CHECK (lng BETWEEN -180 AND 180);
    ALTER TABLE submission_locations DROP COLUMN centroid;
    ALTER TABLE submission_locations DROP COLUMN geom;
    CREATE INDEX IF NOT EXISTS submission_locations_idx ON submission_locations (tenant_id, submission_id);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'gps_tracks' AND column_name = 'geom') THEN
    ALTER TABLE gps_tracks ADD COLUMN points jsonb NOT NULL DEFAULT '[]';
    EXECUTE 'UPDATE gps_tracks SET points = coalesce((SELECT jsonb_agg(jsonb_build_array(ST_X(d.geom), ST_Y(d.geom))) FROM ST_DumpPoints(gps_tracks.geom) d), ''[]''::jsonb)';
    ALTER TABLE gps_tracks DROP COLUMN geom;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'communes' AND column_name = 'boundary') THEN
    ALTER TABLE communes DROP COLUMN boundary;
  END IF;
END $$;

-- 2. Zones d'intervention : limites dessinées ou importées (GeoJSON, WGS 84), affectées aux enquêteurs.
CREATE TABLE zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'zone' CHECK (kind IN ('commune','zone')),
  name text NOT NULL,
  color text NOT NULL DEFAULT '#16a870' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  geometry jsonb NOT NULL,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX zones_name_uq ON zones (tenant_id, lower(name));

CREATE TABLE zone_agents (
  tenant_id uuid NOT NULL,
  zone_id uuid NOT NULL,
  user_id uuid NOT NULL,
  PRIMARY KEY (zone_id, user_id),
  FOREIGN KEY (tenant_id, zone_id) REFERENCES zones(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE
);

ALTER TABLE zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE zone_agents ENABLE ROW LEVEL SECURITY;
CREATE POLICY super_all ON zones USING ((SELECT app.urole()) = 'super_admin') WITH CHECK ((SELECT app.urole()) = 'super_admin');
CREATE POLICY super_all ON zone_agents USING ((SELECT app.urole()) = 'super_admin') WITH CHECK ((SELECT app.urole()) = 'super_admin');
CREATE POLICY admin_own ON zones USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()))
  WITH CHECK ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()));
CREATE POLICY admin_own ON zone_agents USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()))
  WITH CHECK ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()));
-- l'agent voit les zones qui lui sont attribuées, et la limite de la commune de son groupe
CREATE POLICY agent_read ON zone_agents FOR SELECT USING ((SELECT app.urole()) = 'agent' AND user_id = (SELECT app.uid()));
CREATE POLICY agent_read ON zones FOR SELECT USING ((SELECT app.urole()) = 'agent' AND tenant_id = (SELECT app.tenant())
  AND (kind = 'commune' OR id IN (SELECT zone_id FROM zone_agents)));
GRANT SELECT, INSERT, UPDATE, DELETE ON zones, zone_agents TO sencollecte_app;

-- 3. Groupes de questions : code (A, B, 1…) et niveau (0 = groupe, 1 = sous-groupe).
ALTER TABLE form_sections ADD COLUMN code text, ADD COLUMN level int NOT NULL DEFAULT 0 CHECK (level IN (0, 1));

-- 4. Une enquête non validée peut être refaite par l'agent, comme une enquête à corriger.
DROP POLICY agent_fix ON submissions;
CREATE POLICY agent_fix ON submissions FOR UPDATE USING ((SELECT app.urole()) = 'agent' AND enumerator_id = (SELECT app.uid()) AND status IN ('to_correct','rejected'))
  WITH CHECK (tenant_id = (SELECT app.tenant()) AND enumerator_id = (SELECT app.uid()) AND status = 'submitted');
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT unnest(ARRAY['submission_answers','submission_locations','submission_media']) LOOP
    EXECUTE format('DROP POLICY agent_update ON %I', t);
    EXECUTE format('DROP POLICY agent_delete ON %I', t);
    EXECUTE format($p$CREATE POLICY agent_update ON %I FOR UPDATE USING ((SELECT app.urole()) = 'agent'
      AND submission_id IN (SELECT id FROM submissions WHERE status IN ('to_correct','rejected'))) WITH CHECK (tenant_id = (SELECT app.tenant()))$p$, t);
    EXECUTE format($p$CREATE POLICY agent_delete ON %I FOR DELETE USING ((SELECT app.urole()) = 'agent'
      AND submission_id IN (SELECT id FROM submissions WHERE status IN ('to_correct','rejected')))$p$, t);
    EXECUTE format('DROP POLICY agent_insert ON %I', t);
    EXECUTE format($p$CREATE POLICY agent_insert ON %I FOR INSERT WITH CHECK ((SELECT app.urole()) = 'agent' AND tenant_id = (SELECT app.tenant())
      AND submission_id IN (SELECT id FROM submissions WHERE status IN ('submitted','to_correct','rejected')))$p$, t);
  END LOOP;
END $$;
