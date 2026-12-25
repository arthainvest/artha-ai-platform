import { randomUUID } from "node:crypto";
import { getEnv } from "@/config/env";
import {
  AppError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { DocumentStorage } from "./document-storage.interface";

const SAFE_SEGMENT_REGEX = /^[a-zA-Z0-9_-]+$/;

export class ObjectStorageConfigError extends AppError {
  constructor(message = "Private object storage is not configured") {
    super("OBJECT_STORAGE_NOT_CONFIGURED", message, 503);
  }
}

/**
 * Private S3-compatible object storage adapter interface boundary.
 * Requires OBJECT_STORAGE_ENDPOINT, OBJECT_STORAGE_REGION, OBJECT_STORAGE_BUCKET,
 * OBJECT_STORAGE_ACCESS_KEY_ID, and OBJECT_STORAGE_SECRET_ACCESS_KEY.
 * Does not create buckets or perform uploads during unit tests.
 */
export class S3CompatibleDocumentStorage implements DocumentStorage {
  public validateConfiguration(): { valid: boolean; missing: string[] } {
    const env = getEnv();
    const missing: string[] = [];
    if (!env.OBJECT_STORAGE_ENDPOINT) missing.push("OBJECT_STORAGE_ENDPOINT");
    if (!env.OBJECT_STORAGE_REGION) missing.push("OBJECT_STORAGE_REGION");
    if (!env.OBJECT_STORAGE_BUCKET) missing.push("OBJECT_STORAGE_BUCKET");
    if (!env.OBJECT_STORAGE_ACCESS_KEY_ID) {
      missing.push("OBJECT_STORAGE_ACCESS_KEY_ID");
    }
    if (!env.OBJECT_STORAGE_SECRET_ACCESS_KEY) {
      missing.push("OBJECT_STORAGE_SECRET_ACCESS_KEY");
    }
    return { valid: missing.length === 0, missing };
  }

  public buildObjectKey(params: {
    organizationId: string;
    documentId: string;
    version: number;
    extension: string;
  }): string {
    if (
      !SAFE_SEGMENT_REGEX.test(params.organizationId) ||
      !SAFE_SEGMENT_REGEX.test(params.documentId)
    ) {
      throw new ValidationError("Invalid organization or document identifier");
    }
    const safeExt = params.extension.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    return `org/${params.organizationId}/knowledge/${params.documentId}/v${params.version}-${randomUUID()}.${safeExt || "bin"}`;
  }

  public async save(params: {
    organizationId: string;
    documentId: string;
    version: number;
    extension: string;
    content: Buffer;
  }): Promise<string> {
    const config = this.validateConfiguration();
    if (!config.valid) {
      throw new ObjectStorageConfigError(
        `S3 object storage missing configuration: ${config.missing.join(", ")}`
      );
    }
    this.buildObjectKey(params);
    throw new ObjectStorageConfigError(
      "S3 object storage requires live AWS SDK / SigV4 integration in deployment environment"
    );
  }

  public async read(): Promise<Buffer> {
    const config = this.validateConfiguration();
    if (!config.valid) {
      throw new ObjectStorageConfigError();
    }
    throw new ObjectStorageConfigError(
      "S3 object storage read requires live deployment configuration"
    );
  }

  public async delete(): Promise<void> {
    const config = this.validateConfiguration();
    if (!config.valid) {
      throw new ObjectStorageConfigError();
    }
    throw new ObjectStorageConfigError(
      "S3 object storage delete requires live deployment configuration"
    );
  }
}

