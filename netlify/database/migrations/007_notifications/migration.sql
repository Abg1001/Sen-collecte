-- Notifications adressées aux enquêteurs (affectation ou retrait d'une zone, etc.).
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('zone_assigned','zone_removed','zone_changed','info')),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  zone_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY super_all ON notifications USING ((SELECT app.urole()) = 'super_admin') WITH CHECK ((SELECT app.urole()) = 'super_admin');
CREATE POLICY admin_own ON notifications USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()))
  WITH CHECK ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()));
CREATE POLICY agent_read ON notifications FOR SELECT USING ((SELECT app.urole()) = 'agent' AND user_id = (SELECT app.uid()));
CREATE POLICY agent_mark ON notifications FOR UPDATE USING ((SELECT app.urole()) = 'agent' AND user_id = (SELECT app.uid()))
  WITH CHECK ((SELECT app.urole()) = 'agent' AND user_id = (SELECT app.uid()));
GRANT SELECT, INSERT, UPDATE ON notifications TO sencollecte_app;
-- l'agent ne peut modifier que la colonne read_at
REVOKE UPDATE ON notifications FROM sencollecte_app;
GRANT UPDATE (read_at) ON notifications TO sencollecte_app;
