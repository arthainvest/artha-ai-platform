# Privacy & Data Retention (Phase B9)

- **Consent:** `consent_records` is append-only; withdrawals take deterministic precedence and suppress queued communications.
- **Audit Logs:** Application-level append-only (`audit_logs`) with no update/delete APIs; note that database-level cryptographic immutability (WORM/WORM-table triggers) is not enforced by PostgreSQL by default.
- **Retention & Legal Compliance:** Automated destructive deletion jobs are intentionally omitted until Artha Invest finalizes legal retention schedules. Technical controls alone do **not** establish DPDP, SEBI, IRDAI, or TRAI compliance.

