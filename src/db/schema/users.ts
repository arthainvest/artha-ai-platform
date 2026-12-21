import { sql } from "drizzle-orm";
import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { userStatusEnum } from "./enums";

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    externalAuthId: text("external_auth_id"),
    email: text("email").notNull(),
    fullName: text("full_name").notNull(),
    status: userStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_users_email_lower").on(sql`lower(${table.email})`),
    uniqueIndex("uq_users_external_auth_id")
      .on(table.externalAuthId)
      .where(sql`${table.externalAuthId} IS NOT NULL`),
    index("idx_users_status").on(table.status),
  ]
);

