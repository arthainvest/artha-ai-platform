# Artha AI — CRM Leads & Qualification (`src/modules/leads/`)

## Lead Lifecycle & Status Transition Matrix

Leads always start in `new` status. Status changes are enforced exclusively through `POST /leads/[leadId]/status` (`evaluateLeadTransition()` in `src/modules/leads/lead.transitions.ts`), never via generic `PATCH`:

| From | Allowed Targets |
| --- | --- |
| `new` | `contacted`, `qualified`, `follow_up`, `lost` |
| `contacted` | `qualified`, `follow_up`, `lost` |
| `qualified` | `follow_up`, `converted`, `lost` |
| `follow_up` | `contacted`, `qualified`, `converted`, `lost` |
| `converted` | *(terminal — no arbitrary transitions)* |
| `lost` | `contacted`, `qualified`, `follow_up` *(explicit reopen)* |

- Transitioning to `converted` sets `convertedAt` and rejects duplicate conversions (`409 Conflict`).
- Transitioning to `lost` requires `lostReason` (at least 3 characters).
- Invalid transitions return `422 Unprocessable Entity`.

## Qualification & Monetary Provenance

- `budgetMin` and `budgetMax` are validated as exact 2-decimal strings (`NUMERIC(18, 2)`) and compared via `BigInt` minor units (`toMinorUnits`) to prevent floating-point precision loss.
- `budgetProvenance` tracks `unverified` (default), `ai_extracted`, `customer_stated`, or `advisor_verified`.
- Silent upgrades from `ai_extracted` to `advisor_verified` without updating budget amounts are rejected (`422`).
- The CRM does not perform suitability decisions or financial product recommendations.

## Assignment & Archival

- `POST /leads/[leadId]/assign` validates that `assignedUserId` (if non-null) holds an `active` membership in the same organization, records `assigned` or `reassigned` in `lead_activities`, and writes `lead_assigned` to `audit_logs`.
- `DELETE /leads/[leadId]` sets `archivedAt` instead of deleting rows, preserving historical status and `lead_activities`.

