import { createHash, createHmac, randomUUID } from "node:crypto";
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

export class ObjectStorageRequestError extends AppError {
  constructor(message = "Private object storage request failed") {
    super("OBJECT_STORAGE_ERROR", message, 502);
  }
}

function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

/**
 * Private S3-compatible object storage adapter using AWS SigV4 (AWS4-HMAC-SHA256)
 * over Node.js fetch with bounded timeouts.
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

  private signRequest(
    method: "PUT" | "GET" | "DELETE",
    objectKey: string,
    payload: Buffer | string
  ): { url: string; headers: Record<string, string> } {
    const env = getEnv();
    const endpoint = env.OBJECT_STORAGE_ENDPOINT!.replace(/\/+$/, "");
    const region = env.OBJECT_STORAGE_REGION!;
    const bucket = env.OBJECT_STORAGE_BUCKET!;
    const accessKey = env.OBJECT_STORAGE_ACCESS_KEY_ID!;
    const secretKey = env.OBJECT_STORAGE_SECRET_ACCESS_KEY!;

    const targetUrl = new URL(`${endpoint}/${bucket}/${objectKey}`);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex(payload);

    const canonicalHeaders =
      `host:${targetUrl.host}\n` +
      `x-amz-content-sha256:${payloadHash}\n` +
      `x-amz-date:${amzDate}\n`;
    const signedHeaders = "host;x-amz-content-sha256;x-amz-date";

    const canonicalRequest = [
      method,
      targetUrl.pathname,
      "",
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join("\n");

    const scope = `${dateStamp}/${region}/s3/aws4_request`;
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      scope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const kDate = hmacSha256(`AWS4${secretKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, region);
    const kService = hmacSha256(kRegion, "s3");
    const kSigning = hmacSha256(kService, "aws4_request");
    const signature = createHmac("sha256", kSigning)
      .update(stringToSign)
      .digest("hex");

    const authorization = `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    return {
      url: targetUrl.toString(),
      headers: {
        Host: targetUrl.host,
        "x-amz-date": amzDate,
        "x-amz-content-sha256": payloadHash,
        Authorization: authorization,
      },
    };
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

    const objectKey = this.buildObjectKey(params);
    const { url, headers } = this.signRequest("PUT", objectKey, params.content);
    const res = await fetch(url, {
      method: "PUT",
      headers: {
        ...headers,
        "Content-Type": "application/octet-stream",
      },
      body: new Uint8Array(params.content),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new ObjectStorageRequestError(
        `Object storage PUT failed with status ${res.status}`
      );
    }
    return objectKey;
  }

  public async read(storageKey: string): Promise<Buffer> {
    const config = this.validateConfiguration();
    if (!config.valid) {
      throw new ObjectStorageConfigError();
    }
    if (!storageKey || storageKey.includes("..") || storageKey.startsWith("/")) {
      throw new ValidationError("Invalid storage key");
    }

    const { url, headers } = this.signRequest("GET", storageKey, "");
    const res = await fetch(url, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new ObjectStorageRequestError(
        `Object storage GET failed with status ${res.status}`
      );
    }
    return Buffer.from(await res.arrayBuffer());
  }

  public async delete(storageKey: string): Promise<void> {
    const config = this.validateConfiguration();
    if (!config.valid) {
      throw new ObjectStorageConfigError();
    }
    if (!storageKey || storageKey.includes("..") || storageKey.startsWith("/")) {
      throw new ValidationError("Invalid storage key");
    }

    const { url, headers } = this.signRequest("DELETE", storageKey, "");
    const res = await fetch(url, {
      method: "DELETE",
      headers,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok && res.status !== 404) {
      throw new ObjectStorageRequestError(
        `Object storage DELETE failed with status ${res.status}`
      );
    }
  }
}
