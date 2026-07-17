#!/usr/bin/env node
import { access, copyFile, readFile, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = join(root, "apps/api");
const webDir = join(root, "apps/web");
const apiDevVars = join(apiDir, ".dev.vars");
const webDevVars = join(webDir, ".dev.vars");
const webEnv = join(webDir, ".env");
const webEnvExample = join(webDir, ".env.example");

async function exists(path) {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function run(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}

function parseSecret(contents) {
  const line = contents.split("\n").find((l) => l.startsWith("BETTER_AUTH_SECRET="));
  return line?.slice("BETTER_AUTH_SECRET=".length).trim() || null;
}

let secret = randomBytes(32).toString("base64");

if (!(await exists(apiDevVars))) {
  await writeFile(
    apiDevVars,
    `BETTER_AUTH_SECRET=${secret}\nAPP_URL=http://localhost:8787\nTRUSTED_ORIGINS=http://localhost:3000\n`,
    "utf8",
  );
  console.log("Created apps/api/.dev.vars");
} else {
  secret = parseSecret(await readFile(apiDevVars, "utf8")) ?? secret;
  console.log("apps/api/.dev.vars already exists — leaving it alone");
}

if (!(await exists(webDevVars))) {
  await writeFile(
    webDevVars,
    `BETTER_AUTH_SECRET=${secret}\nBETTER_AUTH_URL=http://localhost:3000\nFLAREBASE_URL=http://localhost:8787\n`,
    "utf8",
  );
  console.log("Created apps/web/.dev.vars (same BETTER_AUTH_SECRET as API)");
} else {
  console.log("apps/web/.dev.vars already exists — leaving it alone");
}

if (!(await exists(webEnv)) && (await exists(webEnvExample))) {
  await copyFile(webEnvExample, webEnv);
  console.log("Created apps/web/.env from .env.example");
}

console.log("Applying local D1 migrations…");
await run("pnpm", ["db:migrate"], apiDir);
console.log("\nSetup complete. From the repo root run:\n  pnpm dev:web\n");
