# Private Object Storage Security (Phase R2)

- **Adapters (`src/modules/knowledge/storage/`):**
  - `S3CompatibleDocumentStorage`: AWS SigV4 (`AWS4-HMAC-SHA256`) signed `PUT`/`GET`/`DELETE` over `fetch` (`AbortSignal.timeout(15000)`), organization-scoped keys (`org/<orgId>/knowledge/<docId>/...`).
  - `LocalDocumentStorage`: Development-only filesystem storage with path-traversal protection.
  - `MockDocumentStorage`: In-memory test double.
- **Orphan Cleanup:** Failed DB transactions after object upload trigger best-effort `storage.delete(storageKey)`.
- **Malware Scanning:** Not yet integrated; production deployments should enforce AV scanning before making uploaded assets publicly accessible.

