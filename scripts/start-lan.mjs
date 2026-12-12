import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const port = process.env.PORT || "3000";
const interfaces = os.networkInterfaces();
const lanAddresses = [];

for (const entries of Object.values(interfaces)) {
  if (!entries) continue;
  for (const entry of entries) {
    if (entry.family === "IPv4" && !entry.internal) {
      lanAddresses.push(entry.address);
    }
  }
}

console.log(`Local: http://localhost:${port}`);
if (lanAddresses.length > 0) {
  for (const ip of lanAddresses) {
    console.log(`LAN:   http://${ip}:${port}`);
  }
} else {
  console.log("LAN:   No active IPv4 network interface detected.");
}

const nextBin = path.resolve(
  process.cwd(),
  "node_modules",
  ".bin",
  process.platform === "win32" ? "next.cmd" : "next"
);

const child = spawn(nextBin, ["start", "-H", "0.0.0.0", "-p", port], {
  stdio: "inherit",
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    child.kill(signal);
  });
}

child.on("exit", (code) => {
  process.exit(code ?? 0);
});

