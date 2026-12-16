import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * One row per ledger ("khata"). The ledger id is a random UUID generated on the
 * device and acts as a private sync key — there is no account system, so the
 * key must be treated like a password.
 */
export const ledgers = pgTable("ledgers", {
  id: text("id").primaryKey(),
  data: jsonb("data").notNull(),
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
