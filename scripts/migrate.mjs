import "./env.mjs";
import { need } from "./env.mjs";
import { migratePg } from "../src/lib/migrate-pg.mjs";

await migratePg({ ownerUrl: process.env.DATABASE_OWNER_URL || need("DATABASE_URL"), appUrl: need("DATABASE_URL") });
console.log("Base de données à jour.");
