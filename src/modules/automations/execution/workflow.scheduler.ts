import { and, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { automationRules } from "@/db/schema";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findDueScheduledRules } from "../automation.repository";
import { scheduledTriggerConfigSchema } from "../automation.schemas";

/**
 * Enqueues due scheduled automation rules without generating burst catch-up
 * runs after a long worker outage.
 */
export async function enqueueDueScheduledRules(
  db: Database,
  batchSize = 10,
  now: Date = new Date()
): Promise<number> {
  const dueRules = await findDueScheduledRules(db, now, batchSize);
  let enqueued = 0;

  for (const rule of dueRules) {
    const parsedSchedule = scheduledTriggerConfigSchema.safeParse(
      rule.triggerConfig
    );
    if (!parsedSchedule.success || !rule.nextRunAt) {
      continue;
    }

    const occurrenceIso = rule.nextRunAt.toISOString();
    const nextRunAt =
      parsedSchedule.data.scheduleKind === "once"
        ? null
        : new Date(
            now.getTime() +
              (parsedSchedule.data.intervalMinutes ?? 15) * 60 * 1000
          );

    const claimed = await db.transaction(async (tx) => {
      const updated = await tx
        .update(automationRules)
        .set({
          nextRunAt,
          lastScheduledAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(automationRules.id, rule.id),
            eq(automationRules.status, "active"),
            eq(automationRules.nextRunAt, rule.nextRunAt!)
          )
        )
        .returning({ id: automationRules.id });

      if (updated.length === 0) {
        return false;
      }

      await publishDomainEvent(tx, {
        organizationId: rule.organizationId,
        eventType: "automation.manual_triggered",
        aggregateType: "automation_rule",
        aggregateId: rule.id,
        payload: {
          targetRuleId: rule.id,
          scheduledOccurrence: occurrenceIso,
        },
        actorType: "system",
        actorUserId: null,
        correlationId: `sched:${rule.id}:${occurrenceIso}`,
        origin: "scheduler",
        chainDepth: 0,
      });

      return true;
    });

    if (claimed) {
      enqueued++;
    }
  }

  return enqueued;
}

