# Brand Passport Security & Approval Integrity (Phase R1)

- **Authorization:** Organization membership + RBAC (`professionals:*`, `brand_passport:*`) + professional-level ownership check (`assertCanManageProfessional`: `agent` can edit only their own linked profile; `manager`/`admin`/`owner` can manage org professionals).
- **Separation of Duties:** In multi-member organizations (`activeMemberCount > 1`), a contributor cannot approve their own submission (`ForbiddenError`). In single-member practices, owner/admin review is permitted and recorded in audit metadata (`selfReviewedSingleMemberOrg: true`).
- **Concurrency:** Draft updates use `FOR UPDATE` + `expectedRevision` optimistic concurrency (`ConflictError` 409 on stale revision).
- **Public Projection:** `toPublicBrandProjection` exposes an explicit allowlist and excludes internal IDs, review notes, and unapproved drafts.

