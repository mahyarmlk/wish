/**
 * Codegen runner, executed by the Flarebase CLI via tsx:
 *
 *   npx tsx <this file> --app src/app.ts --lang kotlin --out <dir> --package dev.flarebase.generated
 *
 * It imports your app module, builds the manifest, writes
 * `flarebase.manifest.json` plus the generated sources for the target language.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import type { AnyAppDef } from "@flarebase/core";
import { buildManifest } from "./manifest";
import { emitKotlin } from "./kotlin";
import { emitSwift } from "./swift";

const { values } = parseArgs({
  options: {
    app: { type: "string" },
    lang: { type: "string", default: "manifest" },
    out: { type: "string" },
    package: { type: "string", default: "dev.flarebase.generated" },
  },
});

if (!values.app || !values.out) {
  console.error("usage: run.ts --app <path to app.ts> --lang <kotlin|swift|manifest> --out <dir> [--package <kotlin package>]");
  process.exit(1);
}

const appPath = isAbsolute(values.app) ? values.app : resolve(process.cwd(), values.app);
const outDir = isAbsolute(values.out) ? values.out : resolve(process.cwd(), values.out);

const module = (await import(pathToFileURL(appPath).href)) as Record<string, unknown>;
const app = (module.app ?? module.default) as AnyAppDef | undefined;
if (!app || typeof app !== "object" || !("actions" in app) || !("schema" in app)) {
  console.error(`Could not find an exported app definition in ${appPath}.`);
  console.error(`Expected: export const app = defineApp({ ... })`);
  process.exit(1);
}

const { manifest, warnings } = buildManifest(app);
for (const warning of warnings) console.warn(`[flarebase codegen] warning: ${warning}`);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "flarebase.manifest.json"), JSON.stringify(manifest, null, 2));

let written = ["flarebase.manifest.json"];
if (values.lang === "kotlin") {
  const result = emitKotlin(manifest, { packageName: values.package! });
  for (const warning of result.warnings) console.warn(`[flarebase codegen] warning: ${warning}`);
  for (const file of result.files) {
    writeFileSync(join(outDir, file.path), file.content);
    written.push(file.path);
  }
} else if (values.lang === "swift") {
  const result = emitSwift(manifest, {});
  for (const warning of result.warnings) console.warn(`[flarebase codegen] warning: ${warning}`);
  for (const file of result.files) {
    writeFileSync(join(outDir, file.path), file.content);
    written.push(file.path);
  }
} else if (values.lang !== "manifest") {
  console.error(`Unknown language "${values.lang}". Expected kotlin, swift or manifest.`);
  process.exit(1);
}

console.log(
  `[flarebase codegen] ${values.lang}: ${manifest.actions.length} actions, ${manifest.tables.length} tables, ` +
    `${manifest.jobs.length} jobs, ${manifest.workflows.length} workflows -> ${outDir}`,
);
console.log(`[flarebase codegen] wrote: ${written.join(", ")}`);
