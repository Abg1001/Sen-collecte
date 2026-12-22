-- v1.2 : géométrie d'étude (point / ligne / polygone), modification et corbeille des enquêtes par l'administrateur.
-- Ajouts seuls : aucune table ni colonne existante n'est supprimée ou modifiée.

-- Réglage de géométrie rattaché à la version du formulaire : {"kind":"point|line|polygon","required":bool,"maxAccuracy":number}
ALTER TABLE form_versions ADD COLUMN geometry jsonb;

-- Géométrie relevée sur le terrain (une par enquête)
CREATE TABLE submission_geometries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  submission_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('point','line','polygon')),
  geometry jsonb NOT NULL,                       -- GeoJSON (Point, LineString, Polygon)
  vertices jsonb NOT NULL DEFAULT '[]'::jsonb,   -- sommets : lat, lng, accuracy, method, time
  area_m2 double precision,
  perimeter_m double precision,
  length_m double precision,
  accuracy_mean_m double precision,
  accuracy_max_m double precision,
  captured_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (submission_id),
  FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions(tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX submission_geometries_idx ON submission_geometries (tenant_id, submission_id);
ALTER TABLE submission_geometries ENABLE ROW LEVEL SECURITY;
CREATE POLICY super_read ON submission_geometries FOR SELECT USING ((SELECT app.urole()) = 'super_admin');
CREATE POLICY admin_read ON submission_geometries FOR SELECT USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()));
CREATE POLICY admin_write ON submission_geometries FOR ALL USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()))
  WITH CHECK ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()));
CREATE POLICY agent_read ON submission_geometries FOR SELECT USING ((SELECT app.urole()) = 'agent' AND submission_id IN (SELECT id FROM submissions));
CREATE POLICY agent_insert ON submission_geometries FOR INSERT WITH CHECK ((SELECT app.urole()) = 'agent' AND tenant_id = (SELECT app.tenant())
  AND submission_id IN (SELECT id FROM submissions WHERE status IN ('submitted','to_correct','rejected')));
CREATE POLICY agent_update ON submission_geometries FOR UPDATE USING ((SELECT app.urole()) = 'agent'
  AND submission_id IN (SELECT id FROM submissions WHERE status IN ('to_correct','rejected'))) WITH CHECK (tenant_id = (SELECT app.tenant()));
CREATE POLICY agent_delete ON submission_geometries FOR DELETE USING ((SELECT app.urole()) = 'agent'
  AND submission_id IN (SELECT id FROM submissions WHERE status IN ('to_correct','rejected')));
GRANT SELECT, INSERT, UPDATE, DELETE ON submission_geometries TO sencollecte_app;

-- Corbeille : suppression réversible (les données ne sont jamais perdues par un clic)
ALTER TABLE submissions ADD COLUMN deleted_at timestamptz, ADD COLUMN deleted_by uuid;
CREATE INDEX submissions_deleted_idx ON submissions (tenant_id, deleted_at);

-- L'administrateur de groupe peut corriger les réponses d'une enquête de son groupe
CREATE POLICY admin_insert ON submission_answers FOR INSERT WITH CHECK ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()));
CREATE POLICY admin_update ON submission_answers FOR UPDATE USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()))
  WITH CHECK ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()));
CREATE POLICY admin_delete ON submission_answers FOR DELETE USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()));
GRANT DELETE ON submission_answers TO sencollecte_app;
