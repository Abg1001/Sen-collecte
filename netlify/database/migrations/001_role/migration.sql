DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sencollecte_app') THEN
    CREATE ROLE sencollecte_app NOLOGIN;
  END IF;
END $$;