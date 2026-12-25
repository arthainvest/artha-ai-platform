import { describe, expect, it, vi } from "vitest";
import { UnprocessableEntityError } from "@/modules/authorization/authorization.errors";
import { computeReminderSchedule } from "@/modules/tasks/task.reminders";
import {
  assertValidTaskTransition,
  canTransitionTaskStatus,
  isTaskOverdue,
} from "@/modules/tasks/task.transitions";

describe("B8 Follow-Up Task Lifecycle & Reminder Scheduling", () => {
  it("enforces allowed task lifecycle transitions and prevents reopening completed/cancelled tasks", () => {
    expect(canTransitionTaskStatus("pending", "in_progress")).toBe(true);
    expect(canTransitionTaskStatus("pending", "completed")).toBe(true);
    expect(canTransitionTaskStatus("in_progress", "completed")).toBe(true);
    expect(canTransitionTaskStatus("completed", "pending")).toBe(false);
    expect(canTransitionTaskStatus("cancelled", "in_progress")).toBe(false);

    expect(() => assertValidTaskTransition("completed", "pending")).toThrow(
      UnprocessableEntityError
    );
    expect(() => assertValidTaskTransition("pending", "pending")).toThrow(
      UnprocessableEntityError
    );
  });

  it("computes overdue status only for active tasks past dueAt", () => {
    const now = new Date("2026-12-25T12:00:00.000Z");
    const past = new Date("2026-12-25T11:00:00.000Z");
    const future = new Date("2026-12-25T13:00:00.000Z");

    expect(isTaskOverdue({ status: "pending", dueAt: past }, now)).toBe(true);
    expect(isTaskOverdue({ status: "in_progress", dueAt: past }, now)).toBe(
      true
    );
    expect(isTaskOverdue({ status: "completed", dueAt: past }, now)).toBe(
      false
    );
    expect(isTaskOverdue({ status: "cancelled", dueAt: past }, now)).toBe(
      false
    );
    expect(isTaskOverdue({ status: "pending", dueAt: future }, now)).toBe(
      false
    );
  });

  it("computes UTC reminder offsets, deduplicates, and avoids historical bursts", () => {
    const now = new Date("2026-12-25T12:00:00.000Z");
    const dueFuture = new Date("2026-12-27T12:00:00.000Z");
    const taskId = "11111111-1111-4111-8111-111111111111";

    const schedule = computeReminderSchedule(
      taskId,
      dueFuture,
      ["24h_before", "1h_before", "at_due", "1h_before"],
      now,
      "v1"
    );
    expect(schedule).toHaveLength(3);
    expect(schedule[0]?.scheduledAt.toISOString()).toBe(
      "2026-12-26T12:00:00.000Z"
    );
    expect(schedule[1]?.scheduledAt.toISOString()).toBe(
      "2026-12-27T11:00:00.000Z"
    );
    expect(schedule[2]?.scheduledAt.toISOString()).toBe(
      "2026-12-27T12:00:00.000Z"
    );

    const veryOldDue = new Date("2026-12-20T12:00:00.000Z");
    expect(
      computeReminderSchedule(
        taskId,
        veryOldDue,
        ["24h_before", "1h_before", "at_due"],
        now
      )
    ).toHaveLength(0);
  });

  it("cancels reminder processing if task is completed or assignee is inactive", async () => {
    const { processClaimedTaskReminder } = await import(
      "@/modules/tasks/task.reminders"
    );
    const mockDb = {
      select: vi
        .fn()
        .mockReturnValueOnce({
          from: () => ({
            where: () => ({
              limit: async () => [{ id: "org-1", status: "active" }],
            }),
          }),
        })
        .mockReturnValueOnce({
          from: () => ({
            where: () => ({
              limit: async () => [
                {
                  id: "task-1",
                  status: "completed",
                  assignedUserId: "user-1",
                  dueAt: new Date(),
                  title: "Call",
                  priority: "medium",
                },
              ],
            }),
          }),
        }),
      update: vi.fn().mockReturnValue({
        set: () => ({
          where: () => ({
            returning: async () => [{ id: "rem-1" }],
          }),
        }),
      }),
    };

    const createNotif = vi.fn();
    const outcome = await processClaimedTaskReminder(
      mockDb as never,
      {
        id: "rem-1",
        organizationId: "org-1",
        taskId: "task-1",
        reminderType: "at_due",
        scheduledAt: new Date(),
        status: "processing",
        idempotencyKey: "k1",
        attemptCount: 1,
        nextRetryAt: null,
        leaseToken: "lease-1",
        leaseExpiresAt: new Date(Date.now() + 60000),
        processedAt: null,
        cancelledAt: null,
        safeErrorCode: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      "lease-1",
      createNotif
    );

    expect(outcome).toBe("cancelled");
    expect(createNotif).not.toHaveBeenCalled();
  });
});

