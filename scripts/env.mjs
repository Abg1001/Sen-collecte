import fs from "node:fs";
if (fs.existsSync(".env")) process.loadEnvFile(".env");
export function need(name) {
  const v = process.env[name];
  if (!v) { console.error(`Variable manquante : ${name} (voir .env.example)`); process.exit(1); }
  return v;
}
