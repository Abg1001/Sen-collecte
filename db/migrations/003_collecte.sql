-- Un seul Super Administrateur
CREATE UNIQUE INDEX users_one_super_admin ON users (role) WHERE role = 'super_admin';

-- Médias et documents d'origine conservés dans la base (protégés par la RLS, inclus dans les sauvegardes)
ALTER TABLE submission_media ADD COLUMN content bytea, ADD COLUMN filename text;
ALTER TABLE submission_media ALTER COLUMN storage_key DROP NOT NULL;

CREATE TABLE form_files (
  form_id uuid PRIMARY KEY REFERENCES forms(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id),
  filename text NOT NULL,
  mime_type text NOT NULL,
  content bytea NOT NULL,
  FOREIGN KEY (tenant_id, form_id) REFERENCES forms(tenant_id, id) ON DELETE CASCADE
);
ALTER TABLE form_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY super_all ON form_files USING ((SELECT app.urole()) = 'super_admin') WITH CHECK ((SELECT app.urole()) = 'super_admin');
CREATE POLICY admin_own ON form_files USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()))
  WITH CHECK ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()));
GRANT SELECT, INSERT, DELETE ON form_files TO sencollecte_app;

-- Le Super Administrateur contrôle aussi les enquêtes
CREATE POLICY super_review ON submissions FOR UPDATE USING ((SELECT app.urole()) = 'super_admin') WITH CHECK ((SELECT app.urole()) = 'super_admin');
CREATE POLICY super_insert ON submission_reviews FOR INSERT WITH CHECK ((SELECT app.urole()) = 'super_admin' AND reviewer_id = (SELECT app.uid()));
CREATE POLICY super_insert ON submission_audit_logs FOR INSERT WITH CHECK ((SELECT app.urole()) = 'super_admin' AND user_id = (SELECT app.uid()));

-- Les enquêtes saisies hors ligne avec une version antérieure du formulaire restent recevables
DROP POLICY agent_read ON form_versions;
CREATE POLICY agent_read ON form_versions FOR SELECT USING ((SELECT app.urole()) = 'agent' AND published_at IS NOT NULL
  AND form_id IN (SELECT form_id FROM form_deployments));

-- Correction d'une enquête renvoyée : l'agent remplace ses réponses
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT unnest(ARRAY['submission_answers','submission_locations','submission_media']) LOOP
    EXECUTE format($p$CREATE POLICY agent_delete ON %I FOR DELETE USING ((SELECT app.urole()) = 'agent'
      AND submission_id IN (SELECT id FROM submissions WHERE status = 'to_correct'))$p$, t);
    EXECUTE format('GRANT DELETE ON %I TO sencollecte_app', t);
  END LOOP;
END $$;

-- Les agents restent connectés 7 jours (travail hors ligne), les administrateurs 12 heures
CREATE OR REPLACE FUNCTION app.create_session(p_user uuid, p_hash text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM sessions WHERE expires_at < now();
  INSERT INTO sessions (token_hash, user_id, expires_at)
    SELECT p_hash, id, now() + CASE WHEN role = 'agent' THEN interval '7 days' ELSE interval '12 hours' END FROM users WHERE id = p_user;
  UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = now() WHERE id = p_user;
  INSERT INTO audit_logs (tenant_id, user_id, username, action)
    SELECT tenant_id, id, username, 'Connexion' FROM users WHERE id = p_user;
END $$;

CREATE POLICY agent_read_own ON forms FOR SELECT USING ((SELECT app.urole()) = 'agent' AND tenant_id = (SELECT app.tenant())
  AND EXISTS (SELECT 1 FROM submissions s WHERE s.form_id = forms.id));
CREATE POLICY agent_read_own ON form_versions FOR SELECT USING ((SELECT app.urole()) = 'agent'
  AND EXISTS (SELECT 1 FROM submissions s WHERE s.form_version_id = form_versions.id));
