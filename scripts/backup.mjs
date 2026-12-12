import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

function formatTimestamp(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    "-",
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join("");
}

const backupsDir = path.resolve(process.cwd(), "backups");
const storageDir = path.resolve(
  process.cwd(),
  process.env.STORAGE_DIR || "./storage/uploads"
);

fs.mkdirSync(backupsDir, { recursive: true });
fs.mkdirSync(storageDir, { recursive: true });

const stamp = formatTimestamp(new Date());
const dbDumpPath = path.join(backupsDir, `db-${stamp}.sql`);
const uploadsZipPath = path.join(backupsDir, `uploads-${stamp}.zip`);

console.log("Running PostgreSQL backup via Docker...");
const dumpResult = spawnSync(
  "docker",
  ["compose", "exec", "-T", "postgres", "pg_dump", "-U", "postgres", "classbook"],
  { encoding: "utf8", maxBuffer: 1024 * 1024 * 256 }
);

if (dumpResult.status !== 0) {
  console.error("Database backup failed:", dumpResult.stderr || dumpResult.error?.message);
  process.exit(dumpResult.status ?? 1);
}

fs.writeFileSync(dbDumpPath, dumpResult.stdout, "utf8");
console.log(`Saved database dump: ${path.relative(process.cwd(), dbDumpPath)}`);

console.log("Archiving uploaded files...");
const relativeStorage = path.relative(process.cwd(), storageDir) || "storage/uploads";
const zipResult = spawnSync(
  "zip",
  ["-rq", path.relative(process.cwd(), uploadsZipPath), relativeStorage],
  { stdio: "inherit" }
);

if (zipResult.status !== 0) {
  console.error("Uploads archive failed.");
  process.exit(zipResult.status ?? 1);
}

console.log(`Saved uploads archive: ${path.relative(process.cwd(), uploadsZipPath)}`);

