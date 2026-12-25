import { AppError } from "@/modules/authorization/authorization.errors";

export class UnsupportedDocumentError extends AppError {
  constructor(message = "Unsupported document format or content") {
    super("UNSUPPORTED_DOCUMENT", message, 422);
  }
}

export class DocumentParsingError extends AppError {
  constructor(message = "Failed to extract text from document") {
    super("DOCUMENT_PARSING_ERROR", message, 422);
  }
}

export class EmbeddingProviderError extends AppError {
  constructor(
    message = "Embedding provider request failed",
    statusCode = 502
  ) {
    super("EMBEDDING_PROVIDER_ERROR", message, statusCode);
  }
}

