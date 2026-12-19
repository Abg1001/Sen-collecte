// Serveur de production SANS PostgreSQL (base intégrée dans un dossier temporaire), port 3100.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export default async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sen-test-"));
  const env = { ...process.env, DATA_DIR: dir, DATABASE_URL: "", DATABASE_OWNER_URL: "", SUPERADMIN_PASSWORD: "provisoire-test-1", SEED_DEMO: "true", NODE_ENV: "production" };
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3100"], { env, stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; ; i++) {
    try { if ((await fetch("http://localhost:3100/login")).ok) break; } catch {}
    if (i > 150) throw new Error("serveur non démarré (lancez d'abord npm run build)");
    await new Promise((r) => setTimeout(r, 200));
  }
  return () => { server.kill(); fs.rmSync(dir, { recursive: true, force: true }); };
}
