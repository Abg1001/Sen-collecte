// URL PostgreSQL : DATABASE_URL, ou les noms créés par les intégrations Vercel / Neon / Supabase.
export function dbUrl() {
  const e = process.env;
  return e.DATABASE_URL || e.POSTGRES_URL || e.POSTGRES_PRISMA_URL || e.DATABASE_URL_UNPOOLED || e.POSTGRES_URL_NON_POOLING || "";
}
