/** Au démarrage du serveur : met à jour automatiquement un PostgreSQL externe (la base intégrée se met à jour seule). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL) return;
  try {
    const { migratePg } = await import("./lib/migrate-pg.mjs");
    const n = await migratePg({ ownerUrl: process.env.DATABASE_OWNER_URL || process.env.DATABASE_URL!, appUrl: process.env.DATABASE_URL, log: (...a) => console.log("[SEN Collecte]", ...a) });
    if (!n) console.log("[SEN Collecte] Base de données à jour.");
  } catch (e) {
    console.error("[SEN Collecte] Mise à jour de la base impossible :", (e as Error).message);
  }
}
