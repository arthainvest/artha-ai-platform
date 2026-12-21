import { pathToFileURL } from "node:url";
import { getDatabaseUrl, getEnv } from "../config/env";
import { createDbClient, type Database } from "./index";
import {
  aiAgentAssignments,
  aiAgents,
  contacts,
  conversations,
  followUpTasks,
  leadActivities,
  leads,
  messages,
  organizationMemberships,
  organizations,
  users,
} from "./schema/index";

const SEED_IDS = {
  org: "00000000-0000-4000-8000-000000000001",
  ownerUser: "00000000-0000-4000-8000-000000000101",
  advisorUser: "00000000-0000-4000-8000-000000000102",
  ownerMembership: "00000000-0000-4000-8000-000000000201",
  advisorMembership: "00000000-0000-4000-8000-000000000202",
  contactOne: "00000000-0000-4000-8000-000000000301",
  contactTwo: "00000000-0000-4000-8000-000000000302",
  leadOne: "00000000-0000-4000-8000-000000000401",
  leadActivityOne: "00000000-0000-4000-8000-000000000501",
  conversationOne: "00000000-0000-4000-8000-000000000601",
  messageOne: "00000000-0000-4000-8000-000000000701",
  messageTwo: "00000000-0000-4000-8000-000000000702",
  taskOne: "00000000-0000-4000-8000-000000000801",
  agentOne: "00000000-0000-4000-8000-000000000901",
  agentAssignmentOne: "00000000-0000-4000-8000-000000000951",
} as const;

export function assertSeedEnvironmentAllowed(): void {
  const nodeEnv = process.env.NODE_ENV;
  if (nodeEnv !== "development" && nodeEnv !== "test") {
    throw new Error(
      `Refusing to run seed script when NODE_ENV="${nodeEnv ?? "undefined"}". Explicit NODE_ENV=development or NODE_ENV=test is required.`
    );
  }
}

/**
 * Idempotently seeds synthetic development/test records.
 * Uses deterministic UUIDs and onConflictDoNothing so repeated runs are safe.
 */
export async function seedDatabase(db: Database): Promise<void> {
  assertSeedEnvironmentAllowed();

  const now = new Date("2026-01-15T10:00:00.000Z");
  const followUpDue = new Date("2026-01-20T10:00:00.000Z");

  await db
    .insert(organizations)
    .values({
      id: SEED_IDS.org,
      name: "Artha Demo Advisory",
      slug: "artha-demo-advisory",
      status: "active",
      settings: {
        timezone: "Asia/Kolkata",
        defaultCurrency: "INR",
        syntheticDemo: true,
      },
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  await db
    .insert(users)
    .values([
      {
        id: SEED_IDS.ownerUser,
        email: "demo.owner@artha-demo.example",
        fullName: "Demo Principal Advisor",
        status: "active",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: SEED_IDS.advisorUser,
        email: "demo.advisor@artha-demo.example",
        fullName: "Demo Relationship Manager",
        status: "active",
        createdAt: now,
        updatedAt: now,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(organizationMemberships)
    .values([
      {
        id: SEED_IDS.ownerMembership,
        organizationId: SEED_IDS.org,
        userId: SEED_IDS.ownerUser,
        role: "owner",
        status: "active",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: SEED_IDS.advisorMembership,
        organizationId: SEED_IDS.org,
        userId: SEED_IDS.advisorUser,
        role: "agent",
        status: "active",
        createdAt: now,
        updatedAt: now,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(contacts)
    .values([
      {
        id: SEED_IDS.contactOne,
        organizationId: SEED_IDS.org,
        firstName: "Aarav",
        lastName: "Synthetic",
        email: "aarav.synthetic@example.invalid",
        phone: "+910000000001",
        source: "website_chat",
        lifecycleStatus: "lead",
        assignedUserId: SEED_IDS.advisorUser,
        metadata: { synthetic: true },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: SEED_IDS.contactTwo,
        organizationId: SEED_IDS.org,
        firstName: "Meera",
        lastName: "Synthetic",
        email: "meera.synthetic@example.invalid",
        phone: "+910000000002",
        source: "referral",
        lifecycleStatus: "prospect",
        assignedUserId: SEED_IDS.advisorUser,
        metadata: { synthetic: true },
        createdAt: now,
        updatedAt: now,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(leads)
    .values({
      id: SEED_IDS.leadOne,
      organizationId: SEED_IDS.org,
      contactId: SEED_IDS.contactOne,
      title: "General Financial Planning Inquiry (Synthetic)",
      description:
        "Synthetic demo lead requesting an introductory advisor call.",
      status: "qualified",
      priority: "medium",
      source: "website_chat",
      assignedUserId: SEED_IDS.advisorUser,
      productInterest: "mutual_funds",
      budgetCurrency: "INR",
      budgetProvenance: "unverified",
      investmentHorizon: "long_term",
      nextFollowUpAt: followUpDue,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  await db
    .insert(leadActivities)
    .values({
      id: SEED_IDS.leadActivityOne,
      organizationId: SEED_IDS.org,
      leadId: SEED_IDS.leadOne,
      actorUserId: SEED_IDS.advisorUser,
      activityType: "lead_created",
      description: "Synthetic demo lead initialized for Phase B1 verification.",
      metadata: { synthetic: true },
      createdAt: now,
    })
    .onConflictDoNothing();

  await db
    .insert(aiAgents)
    .values({
      id: SEED_IDS.agentOne,
      organizationId: SEED_IDS.org,
      name: "Artha Demo Concierge",
      description: "Synthetic demo AI concierge configuration (no API keys).",
      status: "active",
      modelProvider: "anthropic",
      modelName: "claude-sonnet-placeholder",
      systemPrompt:
        "You are a helpful financial-services assistant. Only cite approved product documentation and escalate personalized advice to a licensed advisor.",
      configuration: {
        temperature: 0.2,
        handoffEnabled: true,
      },
      createdBy: SEED_IDS.ownerUser,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  await db
    .insert(aiAgentAssignments)
    .values({
      id: SEED_IDS.agentAssignmentOne,
      organizationId: SEED_IDS.org,
      agentId: SEED_IDS.agentOne,
      channel: "website",
      isDefault: true,
      createdAt: now,
    })
    .onConflictDoNothing();

  await db
    .insert(conversations)
    .values({
      id: SEED_IDS.conversationOne,
      organizationId: SEED_IDS.org,
      contactId: SEED_IDS.contactOne,
      leadId: SEED_IDS.leadOne,
      channel: "website",
      status: "open",
      assignedUserId: SEED_IDS.advisorUser,
      aiEnabled: true,
      startedAt: now,
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  await db
    .insert(messages)
    .values([
      {
        id: SEED_IDS.messageOne,
        organizationId: SEED_IDS.org,
        conversationId: SEED_IDS.conversationOne,
        senderType: "contact",
        senderId: SEED_IDS.contactOne,
        content:
          "Hello, I would like to schedule an introductory conversation with an advisor.",
        contentType: "text",
        metadata: { synthetic: true },
        externalMessageId: "seed-msg-001",
        createdAt: now,
      },
      {
        id: SEED_IDS.messageTwo,
        organizationId: SEED_IDS.org,
        conversationId: SEED_IDS.conversationOne,
        senderType: "ai_agent",
        senderId: SEED_IDS.agentOne,
        content:
          "Thank you for reaching out. An advisor from our team will follow up with you shortly.",
        contentType: "text",
        metadata: { synthetic: true },
        externalMessageId: "seed-msg-002",
        createdAt: new Date(now.getTime() + 1000),
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(followUpTasks)
    .values({
      id: SEED_IDS.taskOne,
      organizationId: SEED_IDS.org,
      contactId: SEED_IDS.contactOne,
      leadId: SEED_IDS.leadOne,
      assignedUserId: SEED_IDS.advisorUser,
      title: "Introductory advisor call (Synthetic)",
      description: "Follow up on website chat inquiry.",
      dueAt: followUpDue,
      status: "pending",
      priority: "medium",
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();
}

async function runCli(): Promise<void> {
  assertSeedEnvironmentAllowed();
  const env = getEnv();
  const databaseUrl = getDatabaseUrl();
  const { db, close } = createDbClient(databaseUrl);

  try {
    await seedDatabase(db);
    console.log(
      `Seeded synthetic development data for environment "${env.NODE_ENV}".`
    );
  } finally {
    await close();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  runCli().catch((error: unknown) => {
    console.error("Seed failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}

