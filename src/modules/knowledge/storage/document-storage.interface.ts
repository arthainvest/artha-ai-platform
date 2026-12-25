export interface DocumentStorage {
  save(params: {
    organizationId: string;
    documentId: string;
    version: number;
    extension: string;
    content: Buffer;
  }): Promise<string>;
  read(storageKey: string): Promise<Buffer>;
  delete(storageKey: string): Promise<void>;
}

