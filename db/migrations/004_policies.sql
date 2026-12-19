-- Les politiques « historique de l'agent » se référaient les unes aux autres (récursion) :
-- les identifiants sont lus par des fonctions qui s'exécutent hors RLS mais restreintes à l'agent connecté.
CREATE FUNCTION app.my_form_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
  $$ SELECT DISTINCT form_id FROM submissions WHERE enumerator_id = (SELECT app.uid()) $$;
CREATE FUNCTION app.my_version_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
  $$ SELECT DISTINCT form_version_id FROM submissions WHERE enumerator_id = (SELECT app.uid()) $$;
REVOKE ALL ON FUNCTION app.my_form_ids(), app.my_version_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.my_form_ids(), app.my_version_ids() TO sencollecte_app;

DROP POLICY agent_read_own ON forms;
DROP POLICY agent_read_own ON form_versions;
CREATE POLICY agent_read_own ON forms FOR SELECT USING ((SELECT app.urole()) = 'agent' AND tenant_id = (SELECT app.tenant()) AND id IN (SELECT app.my_form_ids()));
CREATE POLICY agent_read_own ON form_versions FOR SELECT USING ((SELECT app.urole()) = 'agent' AND id IN (SELECT app.my_version_ids()));
-- sections, questions et choix d'une version consultable
DROP POLICY agent_read ON form_sections; DROP POLICY agent_read ON form_questions; DROP POLICY agent_read ON form_choices;
CREATE POLICY agent_read ON form_sections FOR SELECT USING ((SELECT app.urole()) = 'agent' AND form_version_id IN (SELECT id FROM form_versions));
CREATE POLICY agent_read ON form_questions FOR SELECT USING ((SELECT app.urole()) = 'agent' AND form_version_id IN (SELECT id FROM form_versions));
CREATE POLICY agent_read ON form_choices FOR SELECT USING ((SELECT app.urole()) = 'agent' AND question_id IN (SELECT id FROM form_questions));
