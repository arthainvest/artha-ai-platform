import type { taskStatusEnum } from "@/db/schema/enums";
import { UnprocessableEntityError } from "@/modules/authorization/authorization.errors";

export type TaskStatus = (typeof taskStatusEnum.enumValues)[number];

export const ALLOWED_TASK_TRANSITIONS: Readonly<
  Record<TaskStatus, readonly TaskStatus[]>
> = {
  pending: ["in_progress", "completed", "cancelled"],
  in_progress: ["pending", "completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export function canTransitionTaskStatus(
  from: TaskStatus,
  to: TaskStatus
): boolean {
  return ALLOWED_TASK_TRANSITIONS[from].includes(to);
}

export function assertValidTaskTransition(
  from: TaskStatus,
  to: TaskStatus
): void {
  if (from === to) {
    throw new UnprocessableEntityError(
      `Task is already in "${from}" status`
    );
  }
  if (!canTransitionTaskStatus(from, to)) {
    throw new UnprocessableEntityError(
      `Invalid task status transition from "${from}" to "${to}"`
    );
  }
}

export function isTaskOverdue(
  task: { status: TaskStatus; dueAt: Date },
  now: Date = new Date()
): boolean {
  if (task.status === "completed" || task.status === "cancelled") {
    return false;
  }
  return task.dueAt.getTime() < now.getTime();
}

