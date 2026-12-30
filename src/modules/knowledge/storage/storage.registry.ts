import { randomUUID } from "node:crypto";
import { getEnv } from "@/config/env";
import type { DocumentStorage } from "./document-storage.interface";
import { LocalDocumentStorage } from "./local-document-storage";
import { S3CompatibleDocumentStorage } from "./s3-document-storage";

/**
 * In-memory mock storage for deterministic unit/API tests.
 */
export class MockDocumentStorage implements DocumentStorage {
  public readonly objects = new Map<string, Buffer>();

  public async save(params: {
    organizationId: string;
    documentId: string;
    version: number;
    extension: string;
    content: Buffer;
  }): Promise<string> {
    const key = `mock/${params.organizationId}/${params.documentId}/v${params.version}-${randomUUID()}.${params.extension}`;
    this.objects.set(key, Buffer.from(params.content));
    return key;
  }

  public async read(storageKey: string): Promise<Buffer> {
    const data = this.objects.get(storageKey);
    if (!data) {
      throw new Error("Mock object not found");
    }
    return data;
  }

  public async delete(storageKey: string): Promise<void> {
    this.objects.delete(storageKey);
  }
}

let testOverrideStorage: DocumentStorage | null = null;

export function setTestDocumentStorage(storage: DocumentStorage | null): void {
  testOverrideStorage = storage;
}

export function getDocumentStorage(): DocumentStorage {
  if (testOverrideStorage) {
    return testOverrideStorage;
  }
  const env = getEnv();
  if (env.DOCUMENT_STORAGE_PROVIDER === "s3") {
    return new S3CompatibleDocumentStorage();
  }
  return new LocalDocumentStorage();
}
