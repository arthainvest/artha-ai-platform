import { sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { conversations } from "./conversations";
import { messageContentTypeEnum, messageSenderTypeEnum } from "./enums";
import { organizations } from "./organizations";

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").notNull(),
    senderType: messageSenderTypeEnum("sender_type").notNull(),
    senderId: uuid("sender_id"),
    content: text("content").notNull(),
    contentType: messageContentTypeEnum("content_type")
      .notNull()
      .default("text"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    externalMessageId: text("external_message_id"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.conversationId],
      foreignColumns: [conversations.organizationId, conversations.id],
      name: "fk_messages_org_conversation",
    }).onDelete("cascade"),
    index("idx_messages_org_conv_created").on(
      table.organizationId,
      table.conversationId,
      table.createdAt
    ),
    uniqueIndex("uq_messages_org_external_id")
      .on(table.organizationId, table.externalMessageId)
      .where(sql`${table.externalMessageId} IS NOT NULL`),
  ]
);

