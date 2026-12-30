# Artha AI Platform

Multi-tenant digital branding, trust, content, and business growth platform for financial professionals and firms (parent company: **ArthaInvest Capital**; internal working name: **Artha AI**).

## Overview

Artha AI is built as a **backend-first modular monolith** using Next.js App Router, TypeScript (strict mode), PostgreSQL, and Drizzle ORM. Following the **Phase R0 Realignment**, the central product entity is the **Brand Passport** (with **Mutual Fund Distributors (MFDs)** as the V1 target vertical), supported by the existing B0–B9 CRM, AI, RAG, automation, notification, and security infrastructure.

## Project Objectives

- Centralize customer conversations, lead capture, and follow-up automation for Artha Invest.
- Provide a clean, type-safe, testable backend foundation before building frontend dashboards.
- Maintain strict separation of domain modules within a single deployable Next.js application.
- Ensure seamless compatibility with both local PostgreSQL and serverless Neon PostgreSQL.

## Technology Stack

- **Framework:** Next.js 16 (App Router)
- **Language:** TypeScript (strict mode)
- **Runtime & Package Manager:** Node.js, pnpm
- **Database & ORM:** PostgreSQL, Neon PostgreSQL compatible, Drizzle ORM (`postgres` driver), Drizzle Kit
- **Validation:** Zod
- **Testing:** Vitest
- **Linting & Styling:** ESLint, Tailwind CSS

## Installation

1. Clone the repository and enter the project directory:
   ```bash
   git clone <repository-url>
   cd artha-ai-platform
   ```
2. Install dependencies:
   ```bash
   pnpm install
   ```

## Environment Setup

1. Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. Update `DATABASE_URL` in `.env.local` with your local PostgreSQL or Neon PostgreSQL connection string.
3. Never commit `.env` or `.env.local` to version control.

## Local Development Commands

```bash
# Start development server
pnpm dev

# Typecheck with TypeScript
pnpm typecheck

# Run ESLint
pnpm lint

# Run unit/API tests
pnpm test

# Build for production
pnpm build

# Start production server
pnpm start
```

### Database Commands

```bash
pnpm db:generate   # Generate Drizzle SQL migrations (offline)
pnpm db:check      # Validate Drizzle migration consistency
pnpm db:migrate    # Apply migrations (requires DATABASE_URL)
pnpm db:seed       # Seed synthetic dev data (requires NODE_ENV=development & DATABASE_URL)
pnpm db:studio     # Open Drizzle Studio
```

## Testing

Tests are written with Vitest and located under `tests/`.

```bash
pnpm test          # Single run (DB integration tests skip when TEST_DATABASE_URL is unset)
pnpm test:watch    # Watch mode
```

## Project Architecture

See:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Modular monolith structure and directory responsibilities.
- [docs/DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) — Domain models, constraints, indexes, and org isolation.
- [docs/ER_DIAGRAM.md](docs/ER_DIAGRAM.md) — Mermaid ER diagram of the 19 core tables.
- [docs/DATABASE_MIGRATIONS.md](docs/DATABASE_MIGRATIONS.md) — Migration generation and Neon setup.
- [docs/SEED_DATA.md](docs/SEED_DATA.md) — Synthetic seed policy and usage.
- [docs/AUTHENTICATION.md](docs/AUTHENTICATION.md) — Clerk integration, proxy, and local identity sync.
- [docs/AUTHORIZATION.md](docs/AUTHORIZATION.md) — RBAC role-permission matrix and org-scoped authorization.
- [docs/ORGANIZATIONS.md](docs/ORGANIZATIONS.md) — Organization creation, membership, and protected endpoints.
- [docs/CRM_CONTACTS.md](docs/CRM_CONTACTS.md) — Contact lifecycle, normalization, duplicate warnings, and archival.
- [docs/CRM_LEADS.md](docs/CRM_LEADS.md) — Lead qualification, status transition policy, and monetary provenance.
- [docs/CRM_ACTIVITIES.md](docs/CRM_ACTIVITIES.md) — Lead activity timeline and audit log hygiene.
- [docs/CRM_API.md](docs/CRM_API.md) — CRM REST API reference, pagination, and error codes.
- [docs/CONVERSATIONS.md](docs/CONVERSATIONS.md) — Conversation lifecycle, transitions, and isolation.
- [docs/MESSAGES.md](docs/MESSAGES.md) — Append-only messages, sender boundaries, and idempotency.
- [docs/HUMAN_HANDOFF.md](docs/HUMAN_HANDOFF.md) — Human handoff and AI pause/resume workflow.
- [docs/CHANNEL_ARCHITECTURE.md](docs/CHANNEL_ARCHITECTURE.md) — Channel adapter contract and website foundation.
- [docs/CONVERSATION_API.md](docs/CONVERSATION_API.md) — Conversation REST API reference.
- [docs/AI_ARCHITECTURE.md](docs/AI_ARCHITECTURE.md) — AI engine modular architecture.
- [docs/AI_PROVIDER_INTEGRATION.md](docs/AI_PROVIDER_INTEGRATION.md) — Anthropic Claude provider integration and retries.
- [docs/AI_AGENT_CONFIGURATION.md](docs/AI_AGENT_CONFIGURATION.md) — Agent resolution and tenant isolation.
- [docs/AI_ORCHESTRATION.md](docs/AI_ORCHESTRATION.md) — Orchestration flow, idempotency, and concurrency checks.
- [docs/AI_SAFETY.md](docs/AI_SAFETY.md) — Financial-services safety rules, redaction, and escalation.
- [docs/AI_TOOLS.md](docs/AI_TOOLS.md) — Whitelisted AI tool registry and RBAC enforcement.
- [docs/KNOWLEDGE_BASE.md](docs/KNOWLEDGE_BASE.md) — Knowledge document lifecycle, versioning, and archival.
- [docs/DOCUMENT_INGESTION.md](docs/DOCUMENT_INGESTION.md) — Supported formats, validation, storage, and limits.
- [docs/EMBEDDINGS.md](docs/EMBEDDINGS.md) — Embedding provider abstraction and OpenAI configuration.
- [docs/RAG_ARCHITECTURE.md](docs/RAG_ARCHITECTURE.md) — Hybrid vector + lexical retrieval and citation validation.
- [docs/KNOWLEDGE_APPROVAL.md](docs/KNOWLEDGE_APPROVAL.md) — Version-specific approval and revocation workflow.
- [docs/KNOWLEDGE_API.md](docs/KNOWLEDGE_API.md) — Knowledge REST API reference.
- [docs/AUTOMATION_ARCHITECTURE.md](docs/AUTOMATION_ARCHITECTURE.md) — Event-driven automation engine & outbox.
- [docs/DOMAIN_EVENTS.md](docs/DOMAIN_EVENTS.md) — Supported domain events and correlation tracking.
- [docs/AUTOMATION_RULES.md](docs/AUTOMATION_RULES.md) — Triggers, condition operators, and whitelisted actions.
- [docs/AUTOMATION_WORKER.md](docs/AUTOMATION_WORKER.md) — PostgreSQL worker, leases, and retry recovery.
- [docs/AUTOMATION_SECURITY.md](docs/AUTOMATION_SECURITY.md) — Authorization, loop prevention, and safety.
- [docs/AUTOMATION_API.md](docs/AUTOMATION_API.md) — Automation REST API reference.
- [docs/TASK_MANAGEMENT.md](docs/TASK_MANAGEMENT.md) — Follow-up task lifecycle, assignment, and automation sharing.
- [docs/TASK_REMINDERS.md](docs/TASK_REMINDERS.md) — Durable reminder scheduling, rescheduling, and cancellation.
- [docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md) — Internal notification inbox and preferences.
- [docs/NOTIFICATION_DELIVERY.md](docs/NOTIFICATION_DELIVERY.md) — Delivery lifecycle, idempotency, and ambiguous outcomes.
- [docs/CONSENT_MANAGEMENT.md](docs/CONSENT_MANAGEMENT.md) — Channel/purpose consent history and communication policy.
- [docs/COMMUNICATION_PROVIDERS.md](docs/COMMUNICATION_PROVIDERS.md) — Email provider abstraction and deferred WhatsApp foundation.
- [docs/NOTIFICATION_WORKER.md](docs/NOTIFICATION_WORKER.md) — Reminder & delivery worker commands and lease fencing.
- [docs/TASK_NOTIFICATION_API.md](docs/TASK_NOTIFICATION_API.md) — Tasks, notifications, consent, and delivery REST APIs.
- [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) — Evidence-based security findings & remediation register.
- [docs/PRODUCTION_DEPLOYMENT.md](docs/PRODUCTION_DEPLOYMENT.md) — Deployment architecture & worker operations.
- [docs/EXTERNAL_SERVICE_SETUP.md](docs/EXTERNAL_SERVICE_SETUP.md) — External service setup guide.
- [docs/API_REFERENCE.md](docs/API_REFERENCE.md) — Consolidated backend API reference.
- [docs/PRODUCT_VISION.md](docs/PRODUCT_VISION.md) — Phase R0 realigned product vision & Brand Passport center.
- [docs/PRODUCT_REQUIREMENTS_MATRIX.md](docs/PRODUCT_REQUIREMENTS_MATRIX.md) — Client requirements traceability matrix.
- [docs/BACKEND_REALIGNMENT_ROADMAP.md](docs/BACKEND_REALIGNMENT_ROADMAP.md) — Phase R0–R10 implementation roadmap.
- [docs/TECHNOLOGY_STACK_DECISION.md](docs/TECHNOLOGY_STACK_DECISION.md) — Stack reconciliation & PostgreSQL RLS design.
- [docs/CLIENT_DECISIONS_REQUIRED.md](docs/CLIENT_DECISIONS_REQUIRED.md) — Open client confirmation items.
- [docs/PROFESSIONAL_IDENTITY.md](docs/PROFESSIONAL_IDENTITY.md) — Professional identity & lifecycle.
- [docs/BRAND_PASSPORT.md](docs/BRAND_PASSPORT.md) — Brand Passport versioning & approved context.
- [docs/BRAND_PASSPORT_API.md](docs/BRAND_PASSPORT_API.md) — R1 Professionals & Brand Passport REST API.
- [docs/RLS_ARCHITECTURE.md](docs/RLS_ARCHITECTURE.md) — Transaction-local PostgreSQL RLS foundation.
- [docs/CREDENTIAL_VAULT.md](docs/CREDENTIAL_VAULT.md) — Credential Vault & non-self-verification rules.
- [docs/TRUSTED_PROFESSIONAL_CONTEXT.md](docs/TRUSTED_PROFESSIONAL_CONTEXT.md) — Trusted Professional Context & readiness.
- [docs/CREDENTIAL_AND_BRAND_API.md](docs/CREDENTIAL_AND_BRAND_API.md) — R2 Trust & Brand Asset REST API.

## Development Roadmap

- **Phase 0 (Complete):** Project initialization, strict TypeScript/ESLint/Vitest setup, `GET /api/health`, and documentation.
- **Phase B1 (Complete — Local):** Modular PostgreSQL/Drizzle schema (19 tables), composite org-scoped foreign keys, offline migration generation, idempotent dev seed script, and schema/env tests.
- **Phase B2 (Complete — Local):** Clerk authentication foundation (`src/proxy.ts`), local identity synchronization, transactional organization creation & ownership, centralized RBAC, protected API routes, webhook verification foundation, and security unit tests.
- **Phase B3 (Complete — Local):** CRM Core (Contacts, Leads, Lead Qualification & Status Transitions, Lead Activity Timeline, Audit Logging, Search/Filter/Pagination, REST API routes, and CRM unit/API tests).
- **Phase B4 (Complete — Local):** Conversation Engine, Append-Only Message Persistence, Human Handoff, AI Pause/Resume, Website Channel Adapter Foundation, REST API routes, and unit/API tests.
- **Phase B5 (Complete — Local):** AI Engine, Anthropic Claude provider abstraction, bounded context builder, financial-safety prompt templates, intent classification, lead extraction proposals, safe tool registry, orchestration with concurrency/idempotency guards, and unit/API tests.
- **Phase B6 (Complete — Local):** Knowledge Base, Document Ingestion (PDF/TXT/Markdown), Deterministic Chunking, OpenAI Embedding Provider, PostgreSQL `pgvector` + Full-Text Hybrid Retrieval (RRF), Version-Specific Approval/Revocation, Citation Validation, Prompt-Injection Defense, and RAG Integration with B5.
- **Phase B7 (Complete — Local):** Event-Driven Automation Engine, Transactional Outbox (`domain_events`), Condition Evaluator, Whitelisted Action Registry, Follow-up Task Foundation, Notification Request Boundary, PostgreSQL Worker (`FOR UPDATE SKIP LOCKED` + Leases), Loop Prevention, Dry-Run Simulation, and REST API routes.
- **Phase B8 (Complete — Local):** Follow-up Task Management & Lifecycle, Durable Task Reminders, Recipient-Isolated Internal Notifications & Preferences, Consent Management & Communication Policy, Durable Notification Delivery (`notification_deliveries`), Disabled/Resend/Mock Email Providers, Deferred WhatsApp Foundation, B7 `enqueue_internal_notification` Integration, and REST API routes.
- **Phase B9 (Complete — Local):** Security Review, Clerk Webhook Deduplication, PostgreSQL Durable Rate Limiting, Bounded JSON Parsing, Viewer Self-Notification RBAC Fix, Public Website Chat Widget Backend (`widget_configs`, `widget_sessions`), Organization/Member/AI Agent Admin APIs, AI Execution Lease Reservation (`ai_execution_runs`), S3-Compatible Storage Boundary, Structured Logging, Read-Only Audit Log API, Readiness Probe (`/api/health/ready`), Security Headers, `config:check`, CI Workflow, Docker Containerization, and Operational Runbooks.
- **Phase R0 (Complete):** Product Architecture, Requirements Audit, Brand Passport & Vertical Design, Stack Reconciliation, RLS Strategy, and R1–R10 Roadmap.
- **Phase R1 (Complete — Local):** Professional Identity, Typed Vertical Registry (MFD enabled), Brand Passport & Versioning, Onboarding, Approved Brand Context, RLS Foundation (`0007_good_misty_knight.sql`), Offline Font Build Fix, and 13 REST API route files.
- **Phase R2 (Complete — Local):** Credential Vault & Evidence, Disclosures & Resolution, Approved Brand Facts & Claim Controls, Testimonials, Brand Assets & File Signature Validation, S3 SigV4 Adapter, Trusted Professional Context & Public Trust Projection, RLS (`0008_smart_adam_warlock.sql`), and 13 REST API route files.
- **Phase R3–R10 (Planned):** Digital Trust Page, AI Brand Twin, Compliance Preflight, Public Lead/Appointments, Attribution & Analytics, Platform Admin, RLS Hardening, and V1 Acceptance.
