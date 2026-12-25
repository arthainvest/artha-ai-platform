import { getEnv } from "@/config/env";
import type { DocumentStorage } from "./document-storage.interface";
import { LocalDocumentStorage } from "./local-document-storage";
import { S3CompatibleDocumentStorage } from "./s3-document-storage";

export function getDocumentStorage(): DocumentStorage {
  const env = getEnv();
  if (env.DOCUMENT_STORAGE_PROVIDER === "s3") {
    return new S3CompatibleDocumentStorage();
  }
  return new LocalDocumentStorage();
}

