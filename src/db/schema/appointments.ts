import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { professionals } from "./brand-passport";
import { contacts } from "./contacts";
import { enquirySubmissions } from "./enquiries";
import {
  appointmentModeEnum,
  appointmentStatusEnum,
  availabilityExceptionTypeEnum,
} from "./enums";
import { leads } from "./leads";
import { notifications } from "./notifications";
import { organizations } from "./organizations";
import { users } from "./users";

export const appointmentTypes = pgTable(
  "appointment_types",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    durationMinutes: integer("duration_minutes").notNull().default(30),
    bufferBeforeMinutes: integer("buffer_before_minutes").notNull().default(0),
    bufferAfterMinutes: integer("buffer_after_minutes").notNull().default(10),
    mode: appointmentModeEnum("mode").notNull().default("phone_call"),
    meetingInstructions: text("meeting_instructions"),
    minNoticeMinutes: integer("min_notice_minutes").notNull().default(120),
    maxHorizonDays: integer("max_horizon_days").notNull().default(30),
    autoConfirm: boolean("auto_confirm").notNull().default(true),
    isPublicBookable: boolean("is_public_bookable").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_appointment_types_org_id").on(table.organizationId, table.id),
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_appointment_types_org_prof",
    }).onDelete("cascade"),
    uniqueIndex("uq_appointment_types_org_prof_slug").on(
      table.organizationId,
      table.professionalId,
      table.slug
    ),
  ]
);

export const availabilityRules = pgTable(
  "availability_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    timezone: text("timezone").notNull().default("Asia/Kolkata"),
    dayOfWeek: integer("day_of_week").notNull(),
    startMinute: integer("start_minute").notNull(),
    endMinute: integer("end_minute").notNull(),
    effectiveFrom: timestamp("effective_from", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    effectiveTo: timestamp("effective_to", {
      withTimezone: true,
      mode: "date",
    }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_availability_rules_org_prof",
    }).onDelete("cascade"),
    check(
      "chk_availability_day_of_week",
      sql`${table.dayOfWeek} >= 0 AND ${table.dayOfWeek} <= 6`
    ),
    check(
      "chk_availability_minutes_range",
      sql`${table.startMinute} >= 0 AND ${table.startMinute} < ${table.endMinute} AND ${table.endMinute} <= 1440`
    ),
    index("idx_availability_rules_org_prof_day").on(
      table.organizationId,
      table.professionalId,
      table.dayOfWeek,
      table.isActive
    ),
  ]
);

export const availabilityExceptions = pgTable(
  "availability_exceptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    exceptionDate: text("exception_date").notNull(),
    exceptionType: availabilityExceptionTypeEnum("exception_type").notNull(),
    customStartMinute: integer("custom_start_minute"),
    customEndMinute: integer("custom_end_minute"),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_availability_exceptions_org_prof",
    }).onDelete("cascade"),
    index("idx_availability_exceptions_org_prof_date").on(
      table.organizationId,
      table.professionalId,
      table.exceptionDate
    ),
  ]
);

export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    appointmentTypeId: uuid("appointment_type_id").notNull(),
    contactId: uuid("contact_id").notNull(),
    leadId: uuid("lead_id"),
    enquiryId: uuid("enquiry_id"),
    timezone: text("timezone").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true, mode: "date" })
      .notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true, mode: "date" }).notNull(),
    bufferedStartsAt: timestamp("buffered_starts_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    bufferedEndsAt: timestamp("buffered_ends_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    status: appointmentStatusEnum("status").notNull().default("confirmed"),
    bookingSource: text("booking_source").notNull().default("trust_page"),
    idempotencyKey: text("idempotency_key"),
    cancellationReason: text("cancellation_reason"),
    cancelledByActorType: text("cancelled_by_actor_type"),
    attribution: jsonb("attribution")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_appointments_org_id").on(table.organizationId, table.id),
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_appointments_org_prof",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.appointmentTypeId],
      foreignColumns: [appointmentTypes.organizationId, appointmentTypes.id],
      name: "fk_appointments_org_type",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.organizationId, table.contactId],
      foreignColumns: [contacts.organizationId, contacts.id],
      name: "fk_appointments_org_contact",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.leadId],
      foreignColumns: [leads.organizationId, leads.id],
      name: "fk_appointments_org_lead",
    }).onDelete("set null"),
    foreignKey({
      columns: [table.organizationId, table.enquiryId],
      foreignColumns: [
        enquirySubmissions.organizationId,
        enquirySubmissions.id,
      ],
      name: "fk_appointments_org_enquiry",
    }).onDelete("set null"),
    check(
      "chk_appointments_valid_range",
      sql`${table.bufferedStartsAt} <= ${table.startsAt} AND ${table.startsAt} < ${table.endsAt} AND ${table.endsAt} <= ${table.bufferedEndsAt}`
    ),
    uniqueIndex("uq_appointments_org_prof_idem")
      .on(table.organizationId, table.professionalId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    index("idx_appointments_org_prof_range").on(
      table.organizationId,
      table.professionalId,
      table.status,
      table.bufferedStartsAt,
      table.bufferedEndsAt
    ),
  ]
);

export const appointmentStatusHistory = pgTable(
  "appointment_status_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    appointmentId: uuid("appointment_id").notNull(),
    fromStatus: appointmentStatusEnum("from_status"),
    toStatus: appointmentStatusEnum("to_status").notNull(),
    changedByUserId: uuid("changed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorType: text("actor_type").notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.appointmentId],
      foreignColumns: [appointments.organizationId, appointments.id],
      name: "fk_appointment_history_org_appt",
    }).onDelete("cascade"),
    index("idx_appointment_history_org_appt").on(
      table.organizationId,
      table.appointmentId,
      table.createdAt
    ),
  ]
);

export const appointmentReminders = pgTable(
  "appointment_reminders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    appointmentId: uuid("appointment_id").notNull(),
    appointmentVersionStartsAt: timestamp("appointment_version_starts_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    offsetMinutes: integer("offset_minutes").notNull(),
    remindAt: timestamp("remind_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    status: text("status").notNull().default("pending"),
    notificationId: uuid("notification_id").references(() => notifications.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.appointmentId],
      foreignColumns: [appointments.organizationId, appointments.id],
      name: "fk_appointment_reminders_org_appt",
    }).onDelete("cascade"),
    uniqueIndex("uq_appointment_reminders_version_offset").on(
      table.organizationId,
      table.appointmentId,
      table.appointmentVersionStartsAt,
      table.offsetMinutes
    ),
    index("idx_appointment_reminders_status_remind").on(
      table.organizationId,
      table.status,
      table.remindAt
    ),
  ]
);

export const appointmentManagementTokens = pgTable(
  "appointment_management_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    appointmentId: uuid("appointment_id").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.appointmentId],
      foreignColumns: [appointments.organizationId, appointments.id],
      name: "fk_appointment_tokens_org_appt",
    }).onDelete("cascade"),
    uniqueIndex("uq_appointment_tokens_hash").on(table.tokenHash),
    index("idx_appointment_tokens_org_appt").on(
      table.organizationId,
      table.appointmentId
    ),
  ]
);

