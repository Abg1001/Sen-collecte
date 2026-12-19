-- Projets d'étude d'un groupe + supervision par le Super Administrateur. Ajout seul : aucune table existante n'est modifiée.
CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  kind text NOT NULL CHECK (length(kind) BETWEEN 2 AND 40),
  description text,
  personal_data boolean NOT NULL DEFAULT false,
  sensitive_data boolean NOT NULL DEFAULT false CHECK (NOT sensitive_data OR personal_data),
  commitment_at timestamptz NOT NULL DEFAULT now(),          -- engagement de conformité déclaré à la création
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','archived')),
  compliance text NOT NULL DEFAULT 'pending' CHECK (compliance IN ('pending','reviewing','compliant','non_compliant')),
  moderation_note text,
  moderated_by uuid,
  moderated_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX projects_name_uq ON projects (tenant_id, lower(name));
CREATE INDEX projects_tenant_idx ON projects (tenant_id, created_at DESC);

CREATE TABLE project_forms (
  project_id uuid NOT NULL,
  form_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  prev_status text,                                           -- statut du formulaire avant une suspension par le Super Administrateur
  PRIMARY KEY (project_id, form_id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projects(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, form_id) REFERENCES forms(tenant_id, id) ON DELETE CASCADE
);

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_forms ENABLE ROW LEVEL SECURITY;
CREATE POLICY super_read ON projects FOR SELECT USING ((SELECT app.urole()) = 'super_admin');
CREATE POLICY admin_own ON projects USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()))
  WITH CHECK ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()));
CREATE POLICY super_read ON project_forms FOR SELECT USING ((SELECT app.urole()) = 'super_admin');
CREATE POLICY admin_own ON project_forms USING ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()))
  WITH CHECK ((SELECT app.urole()) = 'group_admin' AND tenant_id = (SELECT app.tenant()));
GRANT SELECT, INSERT ON projects, project_forms TO sencollecte_app;
GRANT UPDATE (name, description, status) ON projects TO sencollecte_app;   -- les champs de modération ne passent que par la fonction ci-dessous

-- Un projet suspendu ne peut être remis en service que par le Super Administrateur.
CREATE FUNCTION app.projects_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'suspended' AND NEW.status <> 'suspended' AND (SELECT app.urole()) IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'projet suspendu' USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'suspended' AND OLD.status <> 'suspended' AND (SELECT app.urole()) IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'suspension réservée' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER projects_guard BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION app.projects_guard();

-- Décision du Super Administrateur : conforme, à examiner, suspendre, réactiver, archiver. Tout est journalisé.
CREATE FUNCTION app.moderate_project(p_project uuid, p_decision text, p_note text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_me record; v_p projects%ROWTYPE; v_label text;
BEGIN
  SELECT * INTO v_me FROM app.me();
  IF v_me.role IS DISTINCT FROM 'super_admin' OR v_me.id IS NULL THEN RAISE EXCEPTION 'réservé au Super Administrateur' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_p FROM projects WHERE id = p_project;
  IF NOT FOUND THEN RAISE EXCEPTION 'projet introuvable' USING ERRCODE = 'P0002'; END IF;
  IF p_decision IN ('suspend','archive') AND length(coalesce(trim(p_note),'')) < 5 THEN
    RAISE EXCEPTION 'motif obligatoire' USING ERRCODE = '23514';
  END IF;

  IF p_decision = 'compliant' THEN
    UPDATE projects SET compliance = 'compliant' WHERE id = p_project; v_label := 'Projet jugé conforme';
  ELSIF p_decision = 'review' THEN
    UPDATE projects SET compliance = 'reviewing' WHERE id = p_project; v_label := 'Projet mis en examen';
  ELSIF p_decision IN ('suspend','archive') THEN
    UPDATE project_forms pf SET prev_status = f.status FROM forms f
      WHERE pf.project_id = p_project AND f.id = pf.form_id AND f.status IN ('deployed','ready','designing','draft');
    UPDATE forms SET status = 'suspended' WHERE id IN (SELECT form_id FROM project_forms WHERE project_id = p_project AND prev_status IS NOT NULL) AND status <> 'suspended';
    UPDATE projects SET status = CASE WHEN p_decision = 'suspend' THEN 'suspended' ELSE 'archived' END,
      compliance = CASE WHEN p_decision = 'suspend' THEN 'non_compliant' ELSE compliance END WHERE id = p_project;
    v_label := CASE WHEN p_decision = 'suspend' THEN 'Projet suspendu' ELSE 'Projet archivé' END;
  ELSIF p_decision = 'reactivate' THEN
    UPDATE forms f SET status = pf.prev_status FROM project_forms pf
      WHERE pf.project_id = p_project AND f.id = pf.form_id AND pf.prev_status IS NOT NULL AND f.status = 'suspended';
    UPDATE project_forms SET prev_status = NULL WHERE project_id = p_project;
    UPDATE projects SET status = 'active', compliance = 'compliant' WHERE id = p_project; v_label := 'Projet réactivé';
  ELSE RAISE EXCEPTION 'décision inconnue' USING ERRCODE = '22023';
  END IF;
  UPDATE projects SET moderation_note = nullif(trim(p_note),''), moderated_by = v_me.id, moderated_at = now() WHERE id = p_project;
  INSERT INTO audit_logs (tenant_id, user_id, username, action, target) VALUES (v_p.tenant_id, v_me.id, v_me.username, v_label, v_p.name);
END $$;
REVOKE ALL ON FUNCTION app.moderate_project(uuid, text, text), app.projects_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.moderate_project(uuid, text, text) TO sencollecte_app;
