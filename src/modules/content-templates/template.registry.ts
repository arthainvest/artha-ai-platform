import { and, desc, eq, isNull, or } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import { contentTemplates } from "@/db/schema/content";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";

export type ContentTemplateRecord = typeof contentTemplates.$inferSelect;

export interface PlatformContentTemplate {
  templateKey: string;
  name: string;
  category: string;
  vertical: ContentTemplateRecord["vertical"];
  contentType: ContentTemplateRecord["contentType"];
  version: number;
  allowedVariables: string[];
  promptTemplate: string;
}

export const PLATFORM_CONTENT_TEMPLATES: readonly PlatformContentTemplate[] = [
  {
    templateKey: "mfd-sip-education-linkedin",
    name: "MFD SIP Discipline Explainer (LinkedIn)",
    category: "investor_education",
    vertical: "mfd",
    contentType: "linkedin_post",
    version: 1,
    allowedVariables: ["topic", "audience", "goalType"],
    promptTemplate:
      "Write an educational LinkedIn post about {{topic}} for {{audience}} focused on {{goalType}}. Explain concepts simply without promising returns, include a soft educational CTA, and append applicable mutual fund disclosures.",
  },
  {
    templateKey: "mfd-elss-tax-awareness",
    name: "ELSS Tax Awareness Educational Update",
    category: "tax_awareness",
    vertical: "mfd",
    contentType: "educational_article",
    version: 1,
    allowedVariables: ["topic", "audience", "taxYear"],
    promptTemplate:
      "Create an educational overview of {{topic}} for {{audience}} in {{taxYear}}. Explain 3-year lock-in and market-linked nature neutrally without giving personalized tax advice.",
  },
  {
    templateKey: "mfd-volatility-reassurance-whatsapp",
    name: "Market Volatility Calm Educational Note (WhatsApp)",
    category: "market_education",
    vertical: "mfd",
    contentType: "whatsapp_educational_draft",
    version: 1,
    allowedVariables: ["topic", "horizon"],
    promptTemplate:
      "Draft a short, calm educational WhatsApp message on {{topic}} emphasizing a {{horizon}} perspective. Avoid market timing predictions or return guarantees.",
  },
  {
    templateKey: "mfd-trust-intro-bio",
    name: "Professional Trust & Practice Introduction",
    category: "trust_building",
    vertical: "mfd",
    contentType: "professional_introduction",
    version: 1,
    allowedVariables: ["audience", "focusArea"],
    promptTemplate:
      "Introduce the professional practice for {{audience}} focusing on {{focusArea}} using only approved Brand Passport details and approved credentials.",
  },
  {
    templateKey: "mfd-festival-greeting",
    name: "Respectful Festival & Milestone Greeting",
    category: "client_engagement",
    vertical: "mfd",
    contentType: "festival_greeting",
    version: 1,
    allowedVariables: ["occasion", "audience"],
    promptTemplate:
      "Write a warm {{occasion}} greeting for {{audience}} with a brief note on thoughtful long-term goal planning. No promotional return claims.",
  },
  {
    templateKey: "mfd-goal-newsletter",
    name: "Goal-Based Investing Client Newsletter",
    category: "newsletter",
    vertical: "mfd",
    contentType: "email_newsletter_draft",
    version: 1,
    allowedVariables: ["topic", "audience", "monthLabel"],
    promptTemplate:
      "Write a client educational newsletter for {{monthLabel}} covering {{topic}} for {{audience}}. Include key takeaways and mandatory disclosures.",
  },
];

export function renderTemplatePrompt(
  promptTemplate: string,
  allowedVariables: string[],
  variables: Record<string, string>
): string {
  const allowedSet = new Set(allowedVariables);
  for (const key of Object.keys(variables)) {
    if (!allowedSet.has(key)) {
      throw new ValidationError(`Template variable "${key}" is not allowlisted.`);
    }
  }

  return promptTemplate.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (!allowedSet.has(key)) {
      throw new ValidationError(`Template contains unallowed variable "${key}".`);
    }
    const val = variables[key];
    return val !== undefined ? val.trim() : `[${key}]`;
  });
}

export async function listContentTemplates(
  ctx: AuthorizedRequestContext,
  options: { vertical?: string; contentType?: string } = {},
  db: Database = getDb()
) {
  const orgTemplates = await withTenantContext(db, ctx.organization.id, (tx) =>
    tx
      .select()
      .from(contentTemplates)
      .where(
        and(
          or(
            isNull(contentTemplates.organizationId),
            eq(contentTemplates.organizationId, ctx.organization.id)
          ),
          eq(contentTemplates.isActive, true)
        )
      )
      .orderBy(desc(contentTemplates.createdAt))
  );

  const platformFiltered = PLATFORM_CONTENT_TEMPLATES.filter((t) => {
    if (options.vertical && t.vertical !== options.vertical) return false;
    if (options.contentType && t.contentType !== options.contentType) return false;
    return true;
  });

  const orgFiltered = orgTemplates.filter((t) => {
    if (options.vertical && t.vertical !== options.vertical) return false;
    if (options.contentType && t.contentType !== options.contentType) return false;
    return true;
  });

  return {
    platformTemplates: platformFiltered,
    organizationTemplates: orgFiltered,
  };
}

export async function getContentTemplateForOrg(
  organizationId: string,
  templateIdOrKey: string,
  db: Database = getDb()
): Promise<{
  id: string;
  version: number;
  name: string;
  contentType: ContentTemplateRecord["contentType"];
  allowedVariables: string[];
  promptTemplate: string;
}> {
  const platform = PLATFORM_CONTENT_TEMPLATES.find(
    (t) => t.templateKey === templateIdOrKey
  );
  if (platform) {
    return {
      id: platform.templateKey,
      version: platform.version,
      name: platform.name,
      contentType: platform.contentType,
      allowedVariables: platform.allowedVariables,
      promptTemplate: platform.promptTemplate,
    };
  }

  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      templateIdOrKey
    );
  if (!isUuid) {
    throw new NotFoundError("Content template not found");
  }

  const [row] = await withTenantContext(db, organizationId, (tx) =>
    tx
      .select()
      .from(contentTemplates)
      .where(
        and(
          or(
            isNull(contentTemplates.organizationId),
            eq(contentTemplates.organizationId, organizationId)
          ),
          eq(contentTemplates.isActive, true),
          eq(contentTemplates.id, templateIdOrKey)
        )
      )
      .limit(1)
  );

  if (!row) {
    throw new NotFoundError("Content template not found");
  }

  return {
    id: row.id,
    version: row.version,
    name: row.name,
    contentType: row.contentType,
    allowedVariables: Array.isArray(row.allowedVariables)
      ? row.allowedVariables
      : [],
    promptTemplate: row.promptTemplate,
  };
}

export async function createOrganizationContentTemplate(
  ctx: AuthorizedRequestContext,
  input: {
    name: string;
    category: string;
    vertical?: ContentTemplateRecord["vertical"];
    contentType: ContentTemplateRecord["contentType"];
    allowedVariables: string[];
    promptTemplate: string;
  },
  db: Database = getDb()
): Promise<ContentTemplateRecord> {
  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const existing = await tx
      .select({ id: contentTemplates.id })
      .from(contentTemplates)
      .where(
        and(
          eq(contentTemplates.organizationId, ctx.organization.id),
          eq(contentTemplates.name, input.name)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictError("Template name already exists in this organization");
    }

    const now = new Date();
    const [created] = await tx
      .insert(contentTemplates)
      .values({
        organizationId: ctx.organization.id,
        scope: "organization",
        vertical: input.vertical ?? "mfd",
        category: input.category,
        contentType: input.contentType,
        version: 1,
        name: input.name,
        promptTemplate: input.promptTemplate,
        allowedVariables: input.allowedVariables,
        isActive: true,
        createdBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "content_template_created",
      resourceType: "content_template",
      resourceId: created!.id,
      metadata: { name: created!.name, contentType: created!.contentType },
    });

    return created!;
  });
}
