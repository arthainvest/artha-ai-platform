# Artha AI — Architecture Guide

## Modular Monolith Approach

Artha AI is structured as a **backend-first modular monolith** inside a single Next.js App Router codebase. Domain logic is organized into isolated modules under `src/modules/` with clear boundaries, while `src/app/api/` exposes thin HTTP route handlers that delegate to module services.

This approach avoids premature distributed-system overhead while keeping domain boundaries clean enough for future extraction if needed.

## Directory Responsibilities

| Directory / File | Responsibility |
| --- | --- |
| `src/app/api/` | Next.js App Router HTTP route handlers (e.g., `GET /api/health`). Thin transport layer only. |
| `src/modules/` | Domain business modules (services, domain logic, module-level validators). |
| `src/lib/` | Shared cross-cutting utilities (logging, formatting, error helpers). |
| `src/db/` | Drizzle ORM client (`index.ts`) and schema definitions (`schema/`). |
| `src/config/` | Environment validation (`env.ts`) using Zod and application configuration. |
| `src/types/` | Shared TypeScript interfaces and types used across modules and routes. |
| `drizzle/` | Generated Drizzle SQL migration files and metadata. |
| `tests/` | Vitest test suites for API routes, configuration, and domain modules. |
| `docs/` | Architecture, database, and operational documentation. |

## Planned Domain Modules

The `src/modules/` directory is prepared for the following domain modules:

- **Authentication**
- **Organizations**
- **Users**
- **Contacts**
- **Leads**
- **Conversations**
- **Messages**
- **Knowledge Base**
- **AI Agents**
- **Automation Engine**
- **Follow-up Tasks**
- **Notifications**
- **Analytics**
- **Audit Logs**

