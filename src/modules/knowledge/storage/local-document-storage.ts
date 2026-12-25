import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { getEnv } from "@/config/env";
import { ValidationError } from "@/modules/authorization/authorization.errors";
import type { DocumentStorage } from "./document-storage.interface";

const SAFE_SEGMENT_REGEX = /^[a-zA-Z0-9_-]+$/;

/**
 * Development-only local filesystem document storage.
 * Enforces UUID-generated storage keys and strict path-traversal checks.
 * Not intended for multi-instance serverless production deployments.
 */
export class LocalDocumentStorage implements DocumentStorage {
  private readonly baseDirProvider: () => string;

  constructor(baseDirProvider?: () => string) {
    this.baseDirProvider =
      baseDirProvider ?? (() => getEnv().KNOWLEDGE_STORAGE_DIR);
  }

  private resolveSafePath(storageKey: string): string {
    if (!storageKey || storageKey.includes("\0")) {
      throw new ValidationError("Invalid storage key");
    }
    if (path.isAbsolute(storageKey)) {
      throw new ValidationError("Absolute storage keys are not allowed");
    }

    const baseDir = path.resolve(this.baseDirProvider());
    const resolved = path.resolve(baseDir, storageKey);
    if (resolved !== baseDir && !resolved.startsWith(`${baseDir}${path.sep}`)) {
      throw new ValidationError("Path traversal detected in storage key");
    }

    return resolved;
  }

  public async save(params: {
    organizationId: string;
    documentId: string;
    version: number;
    extension: string;
    content: Buffer;
  }): Promise<string> {
    if (
      !SAFE_SEGMENT_REGEX.test(params.organizationId) ||
      !SAFE_SEGMENT_REGEX.test(params.documentId)
    ) {
      throw new ValidationError("Invalid organization or document identifier");
    }

    const safeExt = params.extension.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    const storageKey = path.posix.join(
      params.organizationId,
      params.documentId,
      `v${params.version}-${randomUUID()}.${safeExt || "bin"}`
    );

    const targetPath = this.resolveSafePath(storageKey);
    const parentDir = path.dirname(targetPath);
    await mkdir(parentDir, { recursive: true });

    const tempPath = `${targetPath}.${randomUUID()}.tmp`;
    try {
      await writeFile(tempPath, params.content);
      await rename(tempPath, targetPath);
      return storageKey;
    } catch (error) {
      await unlink(tempPath).catch(() => undefined);
      throw error;
    }
  }

  public async read(storageKey: string): Promise<Buffer> {
    const resolved = this.resolveSafePath(storageKey);
    return readFile(resolved);
  }

  public async delete(storageKey: string): Promise<void> {
    const resolved = this.resolveSafePath(storageKey);
    await unlink(resolved).catch(() => undefined);
  }
}

export const localDocumentStorage = new LocalDocumentStorage();

