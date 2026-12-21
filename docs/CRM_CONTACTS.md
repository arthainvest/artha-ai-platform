# Artha AI — CRM Contacts (`src/modules/contacts/`)

## Contact Lifecycle

`contacts.lifecycle_status` uses `contactLifecycleStatusEnum`:

- `prospect` (default on creation)
- `lead`
- `customer`
- `inactive`
- `archived` (set only via `archiveContact()` / `DELETE`)

## Normalization & Duplicate Detection

- **Email:** Trimmed and lowercased (`normalizeEmail`).
- **Phone:** Conservatively strips whitespace, dashes, dots, and parentheses while preserving an optional leading `+` (`normalizePhone`), without assuming a country code.
- **Duplicates:** Global or org-wide unique constraints on email/phone are intentionally avoided so household/shared contacts remain supported. On creation, `findPotentialDuplicateContacts()` checks non-archived contacts in the same organization and returns `duplicateWarnings` (`email`, `phone`, or `email_and_phone`) without blocking creation or silently merging.

## Assignment & Archival

- `assignedUserId` is validated against `organization_memberships` (`status = 'active'`) in the same organization.
- `DELETE /api/organizations/[organizationId]/contacts/[contactId]` sets `lifecycleStatus = "archived"` inside a transaction and records a `contact_archived` audit log, preserving all linked leads and future conversations.
- Archived contacts are excluded from `listContacts` unless `includeArchived=true` or `lifecycleStatus=archived`.

