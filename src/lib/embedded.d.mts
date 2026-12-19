import type { PGlite } from "@electric-sql/pglite";
export function migrate(db: PGlite): Promise<void>;
export function openEmbedded(dir?: string): Promise<PGlite>;
export function resetSuperAdmin(db: PGlite, password: string): Promise<string | undefined>;
