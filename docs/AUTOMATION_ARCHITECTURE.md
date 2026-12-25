# Artha AI — Automation Architecture (`src/modules/automations/`)

## Overview

Artha AI's automation engine is a PostgreSQL-backed, event-driven workflow engine built inside the existing modular monolith—requiring no Redis, Kafka, or external queue infrastructure.

## Event-to-Workflow Flow

1. **Transactional Outbox:** B3–B6 domain mutations persist a `domain_events` row inside the **same `db.transaction()`** as the business mutation.
2. **Claim & Lease:** `workflow.worker.ts` claims due or expired-lease events atomically via `SELECT ... FOR UPDATE SKIP LOCKED` with a unique `leaseToken`.
3. **Rule Matching & Run Creation:** `workflow.executor.ts` matches active rules for `(organizationId, eventType)` (or targeted manual/scheduled runs), creates an idempotent `automation_runs` record with `ruleVersion` and immutable `ruleSnapshot`, and evaluates conditions.
4. **Action Execution:** Permitted actions execute in deterministic order, each tracked in `automation_action_runs` with `(organizationId, actionIdempotencyKey)` uniqueness so retries skip previously succeeded actions.
5. **Execution Guarantees:** Provides **at-least-once** event delivery with idempotent run/action markers; does not claim exactly-once external delivery.

