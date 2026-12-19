// Réinitialise le mot de passe du Super Administrateur (base intégrée). ARRÊTEZ le serveur avant.
import crypto from "node:crypto";
import "./env.mjs";
import { openEmbedded, resetSuperAdmin } from "../src/lib/embedded.mjs";

if (process.env.DATABASE_URL) { console.error("Une base PostgreSQL externe est configurée (.env) : utilisez scripts/seed.mjs."); process.exit(1); }
const password = process.argv[2] || crypto.randomBytes(9).toString("base64url");
const db = await openEmbedded(process.env.DATA_DIR || "data");
const user = await resetSuperAdmin(db, password);
await db.close();
if (!user) { console.error("Aucun Super Administrateur trouvé."); process.exit(1); }
console.log(`\nCompte « ${user} » réinitialisé.\n  Mot de passe provisoire : ${password}\n(il vous sera demandé de le changer à la connexion)\n`);
