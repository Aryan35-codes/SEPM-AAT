import "server-only";
import { LocalStorageDriver } from "./local.driver";

export interface StorageDriver {
  saveStream(
    key: string,
    stream: ReadableStream<Uint8Array>,
    maxBytes?: number
  ): Promise<{ sizeBytes: number }>;
  saveBytes(key: string, bytes: Uint8Array): Promise<{ sizeBytes: number }>;
  readHeadBytes(key: string, maxLength: number): Promise<Uint8Array>;
  openReadStream(key: string): Promise<ReadableStream<Uint8Array>>;
  moveFile(fromKey: string, toKey: string): Promise<void>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  cleanupTempPrefix(prefix: string, maxAgeMs: number): Promise<number>;
}

let driverInstance: StorageDriver | null = null;

export function getStorageDriver(): StorageDriver {
  if (!driverInstance) {
    const baseDir = process.env.STORAGE_DIR?.trim() || "./storage/uploads";
    driverInstance = new LocalStorageDriver(baseDir);
  }
  return driverInstance;
}
