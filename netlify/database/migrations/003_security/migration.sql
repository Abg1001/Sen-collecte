-- Le contexte (utilisateur, rôle, groupe) est déduit PAR LA BASE à partir du jeton de session.
-- L'application ne peut pas "déclarer" un groupe ou un rôle.
CREATE FUNCTION app.me() RETURNS TABLE (id uuid, username text, full_name text, role text, tenant_id uuid,
  tenant_name text, commune_name text, must_change_password boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.username, u.full_name, u.role, u.tenant_id, t.name, c.name, u.must_change_password
  FROM sessions s
  JOIN users u ON u.id = s.user_id
  LEFT JOIN tenants t ON t.id = u.tenant_id
  LEFT JOIN communes c ON c.id = t.commune_id
  WHERE s.token_hash = current_setting('app.session', true)
    AND s.expires_at > now() AND u.active
    AND (u.tenant_id IS NULL OR (t.status = 'active' AND c.status = 'active'))
$$;

-- NULL tant que le mot de passe provisoire n'est pas changé : aucune donnée accessible.
CREATE FUNCTION app.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM app.me() WHERE NOT must_change_password $$;
CREATE FUNCTION app.urole() RETURNS text LANGUAGE sql STABLE AS $$ SELECT role FROM app.me() WHERE NOT must_change_password $$;
CREATE FUNCTION app.tenant() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT tenant_id FROM app.me() WHERE NOT must_change_password $$;

-- ===== Authentification =====
-- Le hachage n'est lisible que via ces fonctions, pour la vérification Argon2 côté serveur.
CREATE FUNCTION app.auth_lookup(p_username text) RETURNS TABLE (id uuid, password_hash text, locked boolean, enabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.password_hash, coalesce(u.locked_until > now(), false),
         u.active AND (u.tenant_id IS NULL OR (t.status = 'active' AND c.status = 'active'))
  FROM users u LEFT JOIN tenants t ON t.id = u.tenant_id LEFT JOIN communes c ON c.id = t.commune_id
  WHERE u.username = lower(p_username)
$$;

CREATE FUNCTION app.login_failed(p_user uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE users SET
    failed_attempts = CASE WHEN failed_attempts >= 4 THEN 0 ELSE failed_attempts + 1 END,
    locked_until = CASE WHEN failed_attempts >= 4 THEN now() + interval '15 minutes' ELSE locked_until END
  WHERE id = p_user
$$;

CREATE FUNCTION app.create_session(p_user uuid, p_hash text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM sessions WHERE expires_at < now();
  INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (p_hash, p_user, now() + interval '12 hours');
  UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = now() WHERE id = p_user;
  INSERT INTO audit_logs (tenant_id, user_id, username, action)
    SELECT tenant_id, id, username, 'Connexion' FROM users WHERE id = p_user;
END $$;

CREATE FUNCTION app.logout() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DELETE FROM sessions WHERE token_hash = current_setting('app.session', true)
$$;

CREATE FUNCTION app.own_password_hash() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.password_hash FROM users u WHERE u.id = (SELECT id FROM app.me())
$$;

CREATE FUNCTION app.change_password(p_hash text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v uuid;
BEGIN
  SELECT id INTO v FROM app.me();
  IF v IS NULL THEN RAISE EXCEPTION 'session invalide' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('app.keep_session', current_setting('app.session', true), true);
  UPDATE users SET password_hash = p_hash, must_change_password = false WHERE id = v;
  INSERT INTO audit_logs (tenant_id, user_id, username, action)
    SELECT tenant_id, id, username, 'Changement de mot de passe' FROM users WHERE id = v;
END $$;

CREATE FUNCTION app.log_event(p_action text, p_target text, p_tenant uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO audit_logs (tenant_id, user_id, username, action, target)
  SELECT CASE WHEN m.role = 'super_admin' THEN p_tenant ELSE m.tenant_id END, m.id, m.username, p_action, p_target
  FROM app.me() m;
END $$;

-- Désactivation ou nouveau mot de passe : les sessions ouvertes sont fermées.
CREATE FUNCTION app.revoke_sessions() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.password_hash <> OLD.password_hash OR (OLD.active AND NOT NEW.active) THEN
    DELETE FROM sessions WHERE user_id = NEW.id
      AND token_hash IS DISTINCT FROM current_setting('app.keep_session', true);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER users_revoke AFTER UPDATE ON users FOR EACH ROW EXECUTE FUNCTION app.revoke_sessions();

CREATE FUNCTION app.freeze_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role <> OLD.role OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
    RAISE EXCEPTION 'le rôle et le groupe d''un compte ne sont pas modifiables' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER users_freeze BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION app.freeze_identity();

-- Une version publiée ne change plus (traçabilité).
CREATE FUNCTION app.freeze_published() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r jsonb; v uuid;
BEGIN
  r := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  IF TG_TABLE_NAME = 'form_choices' THEN
    SELECT form_version_id INTO v FROM form_questions WHERE id = (r->>'question_id')::uuid;
  ELSIF TG_TABLE_NAME = 'form_versions' THEN v := (r->>'id')::uuid;
  ELSE v := (r->>'form_version_id')::uuid;
  END IF;
  IF EXISTS (SELECT 1 FROM form_versions WHERE id = v AND published_at IS NOT NULL) THEN
    RAISE EXCEPTION 'version publiée : créez une nouvelle version';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER f1 BEFORE UPDATE OR DELETE ON form_versions FOR EACH ROW EXECUTE FUNCTION app.freeze_published();
CREATE TRIGGER f2 BEFORE INSERT OR UPDATE OR DELETE ON form_sections FOR EACH ROW EXECUTE FUNCTION app.freeze_published();
CREATE TRIGGER f3 BEFORE INSERT OR UPDATE OR DELETE ON form_questions FOR EACH ROW EXECUTE FUNCTION app.freeze_published();
CREATE TRIGGER f4 BEFORE INSERT OR UPDATE OR DELETE ON form_choices FOR EACH ROW EXECUTE FUNCTION app.freeze_published();

-- ===== Row Level Security : tout est refusé sauf ce qui est autorisé ci-dessous =====
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'spatial_ref_sys' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
  -- Super Administrateur : accès global
  FOR t IN SELECT unnest(ARRAY['communes','tenants','teams','users','forms','form_versions','form_sections',
    'form_questions','form_choices','form_deployments']) LOOP
    EXECUTE format($p$CREATE POLICY super_all ON %I USING ((SELECT app.urole()) = 'super_admin') WITH CHECK ((SELECT app.urole()) = 'super_admin')$p$, t);
  END LOOP;
  -- ... et lecture seule des données d'enquête
  FOR t IN SELECT unnest(ARRAY['submissions','submission_answers','submission_locations','submission_media',
    'submission_reviews','submission_audit_logs','gps_tracks','synchronization_logs','audit_logs']) LOOP
    EXECUTE format($p$CREATE POLICY super_read ON %I FOR SELECT USING ((SELECT app.urole()) = 'super_admin')$p$, t);
  END LOOP;
  -- Administrateur de groupe : uniquement son groupe
  FOR t IN SELECT unnest(ARRAY['teams','forms','form_versions','form_sections','form_questions','form_choices','form_deployments']) LOOP
    EXECUTE format($p$CREATE POLICY admin_own ON %I USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()))
      WITH CHECK ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()))$p$, t);
  END LOOP;
  FOR t IN SELECT unnest(ARRAY['submissions','submission_answers','submission_locations','submission_media',
    'submission_reviews','submission_audit_logs','gps_tracks','synchronization_logs','audit_logs']) LOOP
    EXECUTE format($p$CREATE POLICY admin_read ON %I FOR SELECT USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()))$p$, t);
  END LOOP;
END $$;

CREATE POLICY ref_read ON roles FOR SELECT USING (true);
CREATE POLICY ref_read ON permissions FOR SELECT USING (true);
CREATE POLICY ref_read ON role_permissions FOR SELECT USING (true);

CREATE POLICY own_read ON tenants FOR SELECT USING (id = (SELECT app.tenant()));
CREATE POLICY own_read ON communes FOR SELECT USING (id IN (SELECT commune_id FROM tenants WHERE id = (SELECT app.tenant())));

CREATE POLICY self_read ON users FOR SELECT USING (id = (SELECT app.uid()));
CREATE POLICY admin_read ON users FOR SELECT USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()));
CREATE POLICY admin_insert ON users FOR INSERT WITH CHECK ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()) AND role = 'agent');
CREATE POLICY admin_update ON users FOR UPDATE USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()) AND role = 'agent')
  WITH CHECK (tenant_id = (SELECT app.tenant()) AND role = 'agent');

-- modèles généraux : lisibles par les administrateurs de groupe
CREATE POLICY template_read ON forms FOR SELECT USING (tenant_id IS NULL AND status IN ('ready','deployed') AND (SELECT app.urole()) = 'group_admin');
CREATE POLICY template_read ON form_versions FOR SELECT USING (tenant_id IS NULL AND published_at IS NOT NULL AND (SELECT app.urole()) = 'group_admin');
CREATE POLICY template_read ON form_sections FOR SELECT USING (tenant_id IS NULL AND form_version_id IN (SELECT id FROM form_versions));
CREATE POLICY template_read ON form_questions FOR SELECT USING (tenant_id IS NULL AND form_version_id IN (SELECT id FROM form_versions));
CREATE POLICY template_read ON form_choices FOR SELECT USING (tenant_id IS NULL AND question_id IN (SELECT id FROM form_questions));

-- Agent : formulaires déployés de son groupe
CREATE POLICY agent_read ON form_deployments FOR SELECT USING ((SELECT app.urole()) = 'agent' AND tenant_id = (SELECT app.tenant()) AND status = 'deployed');
CREATE POLICY agent_read ON forms FOR SELECT USING ((SELECT app.urole()) = 'agent' AND id IN (SELECT form_id FROM form_deployments));
CREATE POLICY agent_read ON form_versions FOR SELECT USING ((SELECT app.urole()) = 'agent' AND id IN (SELECT form_version_id FROM form_deployments));
CREATE POLICY agent_read ON form_sections FOR SELECT USING ((SELECT app.urole()) = 'agent' AND form_version_id IN (SELECT id FROM form_versions));
CREATE POLICY agent_read ON form_questions FOR SELECT USING ((SELECT app.urole()) = 'agent' AND form_version_id IN (SELECT id FROM form_versions));
CREATE POLICY agent_read ON form_choices FOR SELECT USING ((SELECT app.urole()) = 'agent' AND question_id IN (SELECT id FROM form_questions));

-- Agent : ses propres enquêtes
CREATE POLICY agent_read ON submissions FOR SELECT USING ((SELECT app.urole()) = 'agent' AND tenant_id = (SELECT app.tenant()) AND enumerator_id = (SELECT app.uid()));
CREATE POLICY agent_insert ON submissions FOR INSERT WITH CHECK ((SELECT app.urole()) = 'agent' AND tenant_id = (SELECT app.tenant())
  AND enumerator_id = (SELECT app.uid()) AND status = 'submitted' AND form_version_id IN (SELECT id FROM form_versions));
CREATE POLICY agent_fix ON submissions FOR UPDATE USING ((SELECT app.urole()) = 'agent' AND enumerator_id = (SELECT app.uid()) AND status = 'to_correct')
  WITH CHECK (tenant_id = (SELECT app.tenant()) AND enumerator_id = (SELECT app.uid()) AND status = 'submitted');
CREATE POLICY admin_review ON submissions FOR UPDATE USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()))
  WITH CHECK (tenant_id = (SELECT app.tenant()));
CREATE POLICY admin_insert ON submission_reviews FOR INSERT WITH CHECK ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()) AND reviewer_id = (SELECT app.uid()));
CREATE POLICY agent_read ON submission_reviews FOR SELECT USING ((SELECT app.urole()) = 'agent' AND submission_id IN (SELECT id FROM submissions));
CREATE POLICY member_insert ON submission_audit_logs FOR INSERT WITH CHECK (tenant_id = (SELECT app.tenant()) AND user_id = (SELECT app.uid()) AND submission_id IN (SELECT id FROM submissions));

DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT unnest(ARRAY['submission_answers','submission_locations','submission_media']) LOOP
    EXECUTE format($p$CREATE POLICY agent_read ON %I FOR SELECT USING ((SELECT app.urole()) = 'agent' AND submission_id IN (SELECT id FROM submissions))$p$, t);
    -- écriture seulement tant que l'enquête est modifiable
    EXECUTE format($p$CREATE POLICY agent_insert ON %I FOR INSERT WITH CHECK ((SELECT app.urole()) = 'agent' AND tenant_id = (SELECT app.tenant())
      AND submission_id IN (SELECT id FROM submissions WHERE status IN ('submitted','to_correct')))$p$, t);
    EXECUTE format($p$CREATE POLICY agent_update ON %I FOR UPDATE USING ((SELECT app.urole()) = 'agent'
      AND submission_id IN (SELECT id FROM submissions WHERE status = 'to_correct')) WITH CHECK (tenant_id = (SELECT app.tenant()))$p$, t);
  END LOOP;
  FOR t IN SELECT unnest(ARRAY['gps_tracks','synchronization_logs']) LOOP
    EXECUTE format($p$CREATE POLICY agent_read ON %I FOR SELECT USING ((SELECT app.urole()) = 'agent' AND user_id = (SELECT app.uid()))$p$, t);
    EXECUTE format($p$CREATE POLICY agent_insert ON %I FOR INSERT WITH CHECK ((SELECT app.urole()) = 'agent' AND tenant_id = (SELECT app.tenant()) AND user_id = (SELECT app.uid()))$p$, t);
  END LOOP;
END $$;

-- ===== Privilèges du compte applicatif =====
GRANT USAGE ON SCHEMA public, app TO sencollecte_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON communes, tenants, teams, forms, form_versions, form_sections, form_questions, form_choices, form_deployments TO sencollecte_app;
GRANT SELECT, INSERT, UPDATE ON submissions, submission_answers, submission_locations, submission_media, gps_tracks TO sencollecte_app;
GRANT SELECT, INSERT ON submission_reviews, submission_audit_logs, synchronization_logs TO sencollecte_app;
GRANT SELECT ON roles, permissions, role_permissions, audit_logs TO sencollecte_app;
-- le hachage des mots de passe n'est jamais lisible directement
GRANT SELECT (id, tenant_id, team_id, role, username, full_name, must_change_password, active, last_login_at, created_at) ON users TO sencollecte_app;
GRANT INSERT, DELETE ON users TO sencollecte_app;
GRANT UPDATE (full_name, username, team_id, password_hash, must_change_password, active, failed_attempts, locked_until) ON users TO sencollecte_app;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO sencollecte_app;
