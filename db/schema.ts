import { pgTable, text, uuid, timestamp } from "drizzle-orm/pg-core";

export const zones = pgTable("zones", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  // ... autres champs
});