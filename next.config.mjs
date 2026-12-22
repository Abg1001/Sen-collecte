import { readFileSync } from "node:fs";
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
export default {
  env: { NEXT_PUBLIC_APP_VERSION: pkg.version },
  serverExternalPackages: ["pg", "@node-rs/argon2", "@napi-rs/canvas", "tesseract.js", "unpdf", "mammoth", "word-extractor", "jszip", "@e965/xlsx", "@electric-sql/pglite", "sql.js"],
  poweredByHeader: false,
  // fichiers lus à l'exécution (migrations SQL, langue OCR) : à inclure dans les fonctions serverless
  outputFileTracingIncludes: { "/**": ["./db/migrations/**/*", "./node_modules/@tesseract.js-data/fra/4.0.0_best_int/**/*"] },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ] }];
  },
};
