# Artha AI — Document Ingestion & Storage

## Supported Formats

- **PDF (`application/pdf`):** Pure-Node parser (`src/modules/knowledge/parsers/pdf.parser.ts`) supporting uncompressed and `/FlateDecode` text streams. Rejects encrypted PDFs, malformed PDFs, and scanned/image-only PDFs without extractable text. Complex table layouts are linearized as text.
- **Plain Text (`text/plain`):** UTF-8 text (`text.parser.ts`), rejecting binary null bytes.
- **Markdown (`text/markdown`):** UTF-8 Markdown (`markdown.parser.ts`) preserving section headings (`# ...`).
- **Manual Text Ingestion:** JSON `{ content, mimeType }` via `POST .../upload`.

OCR, web scraping, URL crawling, and spreadsheets are explicitly out of scope for B6.

## Storage & Limits

- **Storage:** `LocalDocumentStorage` (`src/modules/knowledge/storage/local-document-storage.ts`) writes to `KNOWLEDGE_STORAGE_DIR` (default `.data/knowledge`, gitignored) using UUID keys and strict path-traversal validation. Local filesystem storage is **development-only** and not suitable for multi-instance serverless production.
- **Configurable Limits:** `KNOWLEDGE_MAX_UPLOAD_BYTES` (10 MB), `KNOWLEDGE_MAX_PDF_PAGES` (200), `KNOWLEDGE_MAX_EXTRACTED_CHARS` (500,000), `KNOWLEDGE_MAX_CHUNKS` (1,000), `KNOWLEDGE_CHUNK_SIZE` (2,800 chars, conservative ~700-token estimate), `KNOWLEDGE_CHUNK_OVERLAP` (400 chars).

