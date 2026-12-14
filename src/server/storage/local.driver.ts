import "server-only";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import type { StorageDriver } from "./index";

export class LocalStorageDriver implements StorageDriver {
  private readonly rootDir: string;

  constructor(baseDir: string) {
    this.rootDir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), baseDir);
  }

  private resolveSafePath(key: string): string {
    const normalized = key.replace(/^\/+/, "");
    if (!normalized || normalized.includes("..")) {
      throw new Error("Invalid storage key.");
    }
    const resolved = path.resolve(this.rootDir, normalized);
    if (
      resolved !== this.rootDir &&
      !resolved.startsWith(`${this.rootDir}${path.sep}`)
    ) {
      throw new Error("Storage path escapes root directory.");
    }
    return resolved;
  }

  async saveStream(
    key: string,
    stream: ReadableStream<Uint8Array>,
    maxBytes?: number
  ): Promise<{ sizeBytes: number }> {
    const targetPath = this.resolveSafePath(key);
    await fsp.mkdir(path.dirname(targetPath), { recursive: true });

    const reader = stream.getReader();
    const handle = await fsp.open(targetPath, "w");
    let sizeBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        sizeBytes += value.byteLength;
        if (maxBytes !== undefined && sizeBytes > maxBytes) {
          throw new Error("File exceeds maximum allowed size.");
        }
        await handle.write(value);
      }
      return { sizeBytes };
    } catch (error) {
      await handle.close().catch(() => undefined);
      await fsp.unlink(targetPath).catch(() => undefined);
      throw error;
    } finally {
      await handle.close().catch(() => undefined);
      reader.releaseLock();
    }
  }

  async saveBytes(
    key: string,
    bytes: Uint8Array
  ): Promise<{ sizeBytes: number }> {
    const targetPath = this.resolveSafePath(key);
    await fsp.mkdir(path.dirname(targetPath), { recursive: true });
    await fsp.writeFile(targetPath, bytes);
    return { sizeBytes: bytes.byteLength };
  }

  async readHeadBytes(key: string, maxLength: number): Promise<Uint8Array> {
    const targetPath = this.resolveSafePath(key);
    const handle = await fsp.open(targetPath, "r");
    try {
      const buf = Buffer.alloc(maxLength);
      const { bytesRead } = await handle.read(buf, 0, maxLength, 0);
      return buf.subarray(0, bytesRead);
    } finally {
      await handle.close();
    }
  }

  async openReadStream(key: string): Promise<ReadableStream<Uint8Array>> {
    const targetPath = this.resolveSafePath(key);
    const nodeStream = fs.createReadStream(targetPath);
    return Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
  }

  async moveFile(fromKey: string, toKey: string): Promise<void> {
    const srcPath = this.resolveSafePath(fromKey);
    const destPath = this.resolveSafePath(toKey);
    await fsp.mkdir(path.dirname(destPath), { recursive: true });
    try {
      await fsp.rename(srcPath, destPath);
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === "EXDEV") {
        await fsp.copyFile(srcPath, destPath);
        await fsp.unlink(srcPath);
      } else {
        throw error;
      }
    }
  }

  async delete(key: string): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    await fsp.unlink(targetPath).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== "ENOENT") throw err;
    });
  }

  async exists(key: string): Promise<boolean> {
    const targetPath = this.resolveSafePath(key);
    try {
      await fsp.access(targetPath, fs.constants.F_OK);
      return true;
    } catch {
      return false;
    }
  }

  async cleanupTempPrefix(prefix: string, maxAgeMs: number): Promise<number> {
    const dir = this.resolveSafePath(prefix);
    const cutoffMs = Date.now() - maxAgeMs;
    let deleted = 0;

    async function walk(currentDir: string) {
      let entries: fs.Dirent[];
      try {
        entries = await fsp.readdir(currentDir, { withFileTypes: true });
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
        throw err;
      }

      for (const entry of entries) {
        const full = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
          const remaining = await fsp.readdir(full).catch(() => []);
          if (remaining.length === 0) {
            await fsp.rmdir(full).catch(() => undefined);
          }
        } else if (entry.isFile()) {
          const stat = await fsp.stat(full).catch(() => null);
          if (stat && stat.mtimeMs < cutoffMs) {
            await fsp.unlink(full).catch(() => undefined);
            deleted++;
          }
        }
      }
    }

    await walk(dir);
    return deleted;
  }
}
