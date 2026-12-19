-- Espace personnel : une personne crée son propre espace (un groupe indépendant dont elle est l'administrateur).
-- Ajout seul : aucune table ni règle existante n'est modifiée. Le nouveau groupe est isolé comme tous les autres (RLS).
-- Preuve de l'acceptation des conditions d'utilisation et de la politique de confidentialité.
CREATE TABLE consents (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  terms_version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, terms_version)
);
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
CREATE POLICY super_read ON consents FOR SELECT USING ((SELECT app.urole()) = 'super_admin');
CREATE POLICY own_read ON consents FOR SELECT USING (user_id = (SELECT app.uid()));
GRANT SELECT ON consents TO sencollecte_app;

CREATE FUNCTION app.register_space(p_space text, p_username text, p_full_name text, p_hash text, p_terms text)
RETURNS TABLE (user_id uuid, error text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_commune uuid; v_tenant uuid; v_user uuid; v_name text := p_space; v_n int := 1;
BEGIN
  IF EXISTS (SELECT 1 FROM users WHERE username = lower(p_username)) THEN
    RETURN QUERY SELECT NULL::uuid, 'username_taken'::text; RETURN;
  END IF;
  INSERT INTO communes (name, region) VALUES ('Espaces indépendants', 'Tous')
    ON CONFLICT (lower(name)) DO UPDATE SET name = communes.name RETURNING id INTO v_commune;
  -- limite anti-abus : 30 créations par heure pour l'ensemble de la plateforme
  IF (SELECT count(*) FROM tenants WHERE commune_id = v_commune AND created_at > now() - interval '1 hour') >= 30 THEN
    RETURN QUERY SELECT NULL::uuid, 'busy'::text; RETURN;
  END IF;
  WHILE EXISTS (SELECT 1 FROM tenants WHERE commune_id = v_commune AND lower(name) = lower(v_name)) LOOP
    v_n := v_n + 1; v_name := p_space || ' (' || v_n || ')';
  END LOOP;
  INSERT INTO tenants (commune_id, name) VALUES (v_commune, v_name) RETURNING id INTO v_tenant;
  INSERT INTO users (tenant_id, role, username, full_name, password_hash, must_change_password)
    VALUES (v_tenant, 'group_admin', lower(p_username), p_full_name, p_hash, false) RETURNING id INTO v_user;
  INSERT INTO consents (user_id, terms_version) VALUES (v_user, p_terms);
  INSERT INTO audit_logs (tenant_id, user_id, username, action, target)
    VALUES (v_tenant, v_user, lower(p_username), 'Espace personnel créé', v_name);
  RETURN QUERY SELECT v_user, NULL::text;
END $$;
REVOKE ALL ON FUNCTION app.register_space(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.register_space(text, text, text, text, text) TO sencollecte_app;
