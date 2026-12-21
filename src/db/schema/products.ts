import { sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  financialProductStatusEnum,
  financialProductTypeEnum,
  productCategoryStatusEnum,
} from "./enums";
import { knowledgeDocuments } from "./knowledge-base";
import { organizations } from "./organizations";

export const productCategories = pgTable(
  "product_categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    status: productCategoryStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_product_categories_org_id").on(table.organizationId, table.id),
    uniqueIndex("uq_product_categories_org_slug").on(
      table.organizationId,
      table.slug
    ),
    index("idx_product_categories_org_status").on(
      table.organizationId,
      table.status
    ),
  ]
);

export const financialProducts = pgTable(
  "financial_products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").notNull(),
    name: text("name").notNull(),
    productType: financialProductTypeEnum("product_type").notNull(),
    description: text("description"),
    providerName: text("provider_name"),
    status: financialProductStatusEnum("status").notNull().default("draft"),
    approvedInformation: jsonb("approved_information")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    sourceDocumentId: uuid("source_document_id"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.categoryId],
      foreignColumns: [productCategories.organizationId, productCategories.id],
      name: "fk_financial_products_org_category",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.organizationId, table.sourceDocumentId],
      foreignColumns: [
        knowledgeDocuments.organizationId,
        knowledgeDocuments.id,
      ],
      name: "fk_financial_products_org_source_doc",
    }).onDelete("set null"),
    index("idx_financial_products_org_status_type").on(
      table.organizationId,
      table.status,
      table.productType
    ),
    index("idx_financial_products_org_source_doc")
      .on(table.organizationId, table.sourceDocumentId)
      .where(sql`${table.sourceDocumentId} IS NOT NULL`),
  ]
);

