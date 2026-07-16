#!/usr/bin/env node
/**
 * flarebase — the Flarebase CLI.
 *
 *   flarebase init [dir]                 scaffold a new app from the starter template
 *   flarebase dev                        wrangler dev
 *   flarebase deploy                     wrangler deploy
 *   flarebase typegen                    wrangler types (regenerate binding types)
 *   flarebase db <args...>               drizzle-kit passthrough (generate / push / studio)
 *   flarebase codegen --lang kotlin \
 *       --app src/app.ts --out <dir> [--package dev.flarebase.generated]
 *
 * Everything is a thin, transparent wrapper around the underlying tools
 * (wrangler, drizzle-kit, tsx) so you always know what runs.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const [, , command, ...rest] = process.argv;

const HELP = `flarebase — the Flarebase CLI

  init [dir]            scaffold a new Flarebase app (dir defaults to ./my-flarebase-app)
  dev                   start the local dev server (wrangler dev)
  deploy                deploy to Cloudflare (wrangler deploy)
  typegen               regenerate Worker binding types (wrangler types)
  db <args...>          drizzle-kit passthrough, e.g. flarebase db generate
  codegen               generate client SDKs from your app definition:
                          --lang kotlin|swift|manifest   (required)
                          --app  <path to app.ts>        (default: src/app.ts)
                          --out  <output dir>            (required)
                          --package <kotlin package>     (default: dev.flarebase.generated)
  help                  show this message
`;

async function main(): Promise<void> {
  switch (command) {
    case "init":
      return init(rest[0]);
    case "dev":
      return run(bin("wrangler"), ["dev", ...rest]);
    case "deploy":
      return run(bin("wrangler"), ["deploy", ...rest]);
    case "typegen":
      return run(bin("wrangler"), ["types", ...rest]);
    case "db":
      return run(bin("drizzle-kit"), rest);
    case "codegen":
      return codegen(rest);
    case "help":
    case "--help":
    case "-h":
    case undefined:
      console.log(HELP);
      return;
    default:
      console.error(`Unknown command "${command}".\n`);
      console.log(HELP);
      process.exit(1);
  }
}

/** Scaffold a new app by copying the starter template. */
async function init(dirArg: string | undefined): Promise<void> {
  const target = resolve(process.cwd(), dirArg ?? "my-flarebase-app");
  if (existsSync(target)) {
    console.error(`Directory already exists: ${target}`);
    process.exit(1);
  }

  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    process.env.FLAREBASE_TEMPLATE_PATH,
    join(here, "../../../examples/starter"), // inside the flarebase repo
    join(here, "../templates/starter"), // bundled with the npm package
  ].filter((p): p is string => Boolean(p));

  const template = candidates.find((p) => existsSync(p));
  if (!template) {
    console.error("Could not locate the starter template.");
    console.error("Either run inside the flarebase repo, set FLAREBASE_TEMPLATE_PATH,");
    console.error("or clone https://github.com/flarebase/flarebase and copy examples/starter.");
    process.exit(1);
  }

  await mkdir(target, { recursive: true });
  await cp(template, target, {
    recursive: true,
    filter: (src) =>
      !/node_modules|\.wrangler|dist|\.dev\.vars$/.test(src),
  });

  console.log(`Created a new Flarebase app in ${target}\n`);
  console.log("Next steps:");
  console.log(`  cd ${dirArg ?? "my-flarebase-app"}`);
  console.log("  pnpm install");
  console.log("  npx wrangler d1 create <your-db>     # then paste the ids into wrangler.toml");
  console.log("  cp .dev.vars.example .dev.vars      # set BETTER_AUTH_SECRET");
  console.log("  pnpm db:generate && pnpm db:migrate");
  console.log("  pnpm dev");
}

/** Run the codegen runner (from @flarebase/codegen) under tsx against the user's app. */
async function codegen(args: string[]): Promise<void> {
  const flag = (name: string): string | undefined => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const lang = flag("lang");
  const app = flag("app") ?? "src/app.ts";
  const out = flag("out");
  const pkg = flag("package") ?? "dev.flarebase.generated";

  if (!lang || !out) {
    console.error("codegen requires --lang <kotlin|swift|manifest> and --out <dir>");
    process.exit(1);
  }
  if (!existsSync(resolve(process.cwd(), app))) {
    console.error(`App module not found: ${resolve(process.cwd(), app)}`);
    process.exit(1);
  }

  const runnerPath = require.resolve("@flarebase/codegen/run");
  return run(bin("tsx"), [
    runnerPath,
    "--app",
    app,
    "--lang",
    lang,
    "--out",
    out,
    "--package",
    pkg,
  ]);
}

/** Resolve a binary from the nearest node_modules/.bin, falling back to npx. */
function bin(name: string): { cmd: string; prefix: string[] } {
  let dir = process.cwd();
  for (let i = 0; i < 10; i++) {
    const candidate = join(dir, "node_modules", ".bin", name);
    if (existsSync(candidate)) return { cmd: candidate, prefix: [] };
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return { cmd: "npx", prefix: ["--yes", name] };
}

function run(tool: { cmd: string; prefix: string[] }, args: string[]): Promise<void> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(tool.cmd, [...tool.prefix, ...args], {
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    child.on("exit", (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`"${tool.cmd}" exited with code ${code}`));
    });
    child.on("error", rejectPromise);
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
