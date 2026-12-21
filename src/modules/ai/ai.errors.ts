import { AppError } from "@/modules/authorization/authorization.errors";

export class AiConfigurationError extends AppError {
  constructor(message = "AI configuration is invalid or incomplete") {
    super("AI_CONFIGURATION_ERROR", message, 500);
  }
}

export class AiProviderError extends AppError {
  public readonly retryable: boolean;

  constructor(
    message = "AI provider request failed",
    statusCode = 502,
    retryable = false
  ) {
    super("AI_PROVIDER_ERROR", message, statusCode);
    this.retryable = retryable;
  }
}

export class AiOutputValidationError extends AppError {
  constructor(message = "AI model returned an invalid or unsafe response") {
    super("AI_OUTPUT_VALIDATION_ERROR", message, 502);
  }
}

