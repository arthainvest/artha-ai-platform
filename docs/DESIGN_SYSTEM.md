# Design System (Phase F0)

## 1. Design Philosophy

- **Light-mode primary (V1):** Clean white (`#FFFFFF`) surfaces over a subtle off-white canvas (`#F8F9FB`), inspired by Linear, Stripe, Notion, and Attio without copying any product.
- **Restraint over clutter:** No decorative gradients, neon accents, glassmorphism, or nested card-in-card layouts.
- **Readability first:** Designed for Mutual Fund Distributors and financial professionals who value clarity over technical complexity.

## 2. Centralized Provisional Branding

Configured in `src/config/brand.ts`:
- Internal / provisional display name: **Artha AI**
- Parent company: **ArthaInvest Capital**
- Geometric provisional mark in `src/components/shared/brand-mark.tsx`.
- All layouts and metadata consume `BRAND_CONFIG` so final branding can be swapped in one place.

## 3. Color Tokens (`src/app/globals.css`)

| Token | Hex | Role |
|---|---|---|
| `--canvas` | `#F8F9FB` | Application background |
| `--surface` | `#FFFFFF` | Cards, header, sidebar |
| `--surface-subtle` | `#F1F4F7` | Subtle fills, table headers |
| `--primary` | `#244C3C` | Primary actions, active brand accent |
| `--primary-foreground` | `#FFFFFF` | Text on primary |
| `--primary-subtle` | `#EAF1EC` | Selected nav, subtle highlights |
| `--foreground` | `#17211C` | Primary text |
| `--muted-foreground` | `#64748B` | Secondary & caption text |
| `--border` | `#E5E7EB` | Hairline borders |
| `--success` | `#15803D` | Approved / active / GREEN preflight |
| `--warning` | `#B45309` | Pending / AMBER preflight |
| `--error` | `#B91C1C` | Rejected / RED policy block |
| `--info` | `#1D4ED8` | Submitted / under review |

## 4. Typography

- **Offline-safe font stack:** System UI sans-serif and monospace stacks in `src/app/globals.css` (no external Google Fonts network requests during builds).
- **Scale utilities:** `.text-display`, `.text-page-heading`, `.text-section-heading`, `.text-card-heading`, `.text-body`, `.text-secondary`, `.text-caption`, `.text-numeric` (`tabular-nums`), `.text-code`.

## 5. Status & Compliance Semantics (`src/components/shared/status-badge.tsx`)

- Every status badge pairs color with text and an icon (never color alone).
- **Compliance Preflight:** `GREEN` is labeled `GREEN — No automated flags` (never regulatory certification).
- **Credentials:** `internally_approved` is explicitly labeled `Internally approved (Not independently verified)` to distinguish it from `independently_verified`.

## 6. Accessibility & Motion

- Target: WCAG 2.2 AA design principles.
- Visible `:focus-visible` outlines (`--focus-ring`), skip-to-content link in shells, Radix Dialog/Sheet/Select/Dropdown focus trapping and Escape handling.
- `prefers-reduced-motion: reduce` disables transitions and animations.

