-- Aucune extension requise : les positions sont stockées en latitude/longitude (WGS 84).
CREATE SCHEMA app;

-- ===== Organisation =====
CREATE TABLE communes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  region text NOT NULL DEFAULT 'Dakar',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX communes_name_uq ON communes (lower(name));

-- tenant = groupe de travail = unité d'isolation
CREATE TABLE tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commune_id uuid NOT NULL REFERENCES communes(id),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX tenants_name_uq ON tenants (commune_id, lower(name));

-- subdivisions facultatives à l'intérieur d'un groupe
CREATE TABLE teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  UNIQUE (tenant_id, id)
);

CREATE TABLE roles (code text PRIMARY KEY, label text NOT NULL);
CREATE TABLE permissions (code text PRIMARY KEY, label text NOT NULL);
CREATE TABLE role_permissions (
  role_code text REFERENCES roles(code),
  permission_code text REFERENCES permissions(code),
  PRIMARY KEY (role_code, permission_code)
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  team_id uuid,
  role text NOT NULL REFERENCES roles(code),
  username text NOT NULL CHECK (username ~ '^[a-z0-9_.-]{3,50}$'),
  full_name text NOT NULL,
  password_hash text NOT NULL,
  must_change_password boolean NOT NULL DEFAULT true,
  active boolean NOT NULL DEFAULT true,
  failed_attempts int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'super_admin') = (tenant_id IS NULL)),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, team_id) REFERENCES teams(tenant_id, id)
);
CREATE UNIQUE INDEX users_username_uq ON users (username);
CREATE INDEX users_tenant_idx ON users (tenant_id);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- ===== Formulaires (tenant_id NULL = modèle général géré par le Super Administrateur) =====
CREATE TABLE forms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id),
  source_form_id uuid REFERENCES forms(id),
  title text NOT NULL,
  description text,
  instructions text,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','designing','ready','deployed','suspended','archived')),
  original_file_key text,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE INDEX forms_tenant_idx ON forms (tenant_id);

CREATE TABLE form_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id),
  form_id uuid NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  version int NOT NULL,
  published_at timestamptz,
  UNIQUE (form_id, version),
  UNIQUE (tenant_id, id),
  UNIQUE (form_id, id),
  FOREIGN KEY (tenant_id, form_id) REFERENCES forms(tenant_id, id)
);

CREATE TABLE form_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id),
  form_version_id uuid NOT NULL REFERENCES form_versions(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES form_sections(id) ON DELETE CASCADE,
  title text NOT NULL,
  position int NOT NULL,
  repeatable boolean NOT NULL DEFAULT false,
  visibility jsonb,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, form_version_id) REFERENCES form_versions(tenant_id, id)
);

CREATE TABLE form_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id),
  form_version_id uuid NOT NULL REFERENCES form_versions(id) ON DELETE CASCADE,
  section_id uuid REFERENCES form_sections(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (name ~ '^[a-zA-Z_][a-zA-Z0-9_]*$'),
  label text NOT NULL,
  description text,
  type text NOT NULL,
  required boolean NOT NULL DEFAULT false,
  default_value jsonb,
  position int NOT NULL,
  constraints jsonb NOT NULL DEFAULT '{}',
  visibility jsonb,
  calculation text,
  error_message text,
  UNIQUE (form_version_id, name),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, form_version_id) REFERENCES form_versions(tenant_id, id)
);

CREATE TABLE form_choices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id),
  question_id uuid NOT NULL REFERENCES form_questions(id) ON DELETE CASCADE,
  value text NOT NULL,
  label text NOT NULL,
  position int NOT NULL,
  FOREIGN KEY (tenant_id, question_id) REFERENCES form_questions(tenant_id, id)
);

CREATE TABLE form_deployments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  form_id uuid NOT NULL,
  form_version_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'deployed' CHECK (status IN ('deployed','suspended','archived')),
  deployed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, form_id) REFERENCES forms(tenant_id, id),
  FOREIGN KEY (tenant_id, form_version_id) REFERENCES form_versions(tenant_id, id),
  FOREIGN KEY (form_id, form_version_id) REFERENCES form_versions(form_id, id)
);

-- ===== Enquêtes =====
CREATE TABLE submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  client_uuid uuid NOT NULL,           -- généré sur le téléphone, évite les doublons
  form_id uuid NOT NULL,
  form_version_id uuid NOT NULL,
  enumerator_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','pending_review','approved','rejected','to_correct')),
  collected_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, client_uuid),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, form_id) REFERENCES forms(tenant_id, id),
  FOREIGN KEY (tenant_id, form_version_id) REFERENCES form_versions(tenant_id, id),
  FOREIGN KEY (form_id, form_version_id) REFERENCES form_versions(form_id, id),
  FOREIGN KEY (tenant_id, enumerator_id) REFERENCES users(tenant_id, id)
);
CREATE INDEX submissions_search_idx ON submissions (tenant_id, status, collected_at DESC);
CREATE INDEX submissions_enum_idx ON submissions (tenant_id, enumerator_id);

CREATE TABLE submission_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  submission_id uuid NOT NULL,
  question_id uuid NOT NULL,
  repeat_index int NOT NULL DEFAULT 0,
  value jsonb,
  UNIQUE (submission_id, question_id, repeat_index),
  FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, question_id) REFERENCES form_questions(tenant_id, id)
);

CREATE TABLE submission_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  submission_id uuid NOT NULL,
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  accuracy_m double precision,
  altitude_m double precision,
  method text NOT NULL CHECK (method IN ('gps','manual','drawn','imported')),
  original_coordinates jsonb,
  captured_at timestamptz NOT NULL,
  CHECK (method <> 'gps' OR accuracy_m IS NOT NULL),
  FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions(tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX submission_locations_idx ON submission_locations (tenant_id, submission_id);

CREATE TABLE submission_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  submission_id uuid NOT NULL,
  question_id uuid,
  kind text NOT NULL CHECK (kind IN ('photo','image','audio','video','file','signature')),
  storage_key text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  sha256 text,
  FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, question_id) REFERENCES form_questions(tenant_id, id)
);

CREATE TABLE submission_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  submission_id uuid NOT NULL,
  reviewer_id uuid NOT NULL REFERENCES users(id),
  decision text NOT NULL CHECK (decision IN ('approved','rejected','to_correct','comment')),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions(tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE submission_audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL,
  submission_id uuid NOT NULL,
  user_id uuid NOT NULL,
  action text NOT NULL,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions(tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE gps_tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  submission_id uuid,
  points jsonb NOT NULL DEFAULT '[]',  -- [[lng, lat, horodatage], ...]
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, submission_id) REFERENCES submissions(tenant_id, id)
);

CREATE TABLE synchronization_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  client_uuid uuid,
  status text NOT NULL CHECK (status IN ('success','error','duplicate')),
  message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE
);

-- journal d'activité général (conservé même si le compte ou le groupe disparaît)
CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid,
  user_id uuid,
  username text,
  action text NOT NULL,
  target text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_idx ON audit_logs (tenant_id, created_at DESC);

INSERT INTO roles VALUES ('super_admin','Super Administrateur'),('group_admin','Administrateur de groupe'),('agent','Agent enquêteur');
INSERT INTO permissions VALUES
 ('communes.manage','Gérer les communes'),('groups.manage','Gérer les groupes'),('admins.manage','Gérer les administrateurs'),
 ('agents.manage','Gérer les enquêteurs'),('forms.manage','Concevoir et déployer les formulaires'),
 ('submissions.collect','Collecter des enquêtes'),('submissions.review','Contrôler les enquêtes'),('audit.read','Consulter le journal');
INSERT INTO role_permissions SELECT 'super_admin', code FROM permissions WHERE code <> 'submissions.collect';
INSERT INTO role_permissions SELECT 'group_admin', code FROM permissions WHERE code IN ('agents.manage','forms.manage','submissions.review','audit.read');
INSERT INTO role_permissions VALUES ('agent','submissions.collect');
