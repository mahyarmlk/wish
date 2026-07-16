import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import type { AnySQLiteTable } from "drizzle-orm/sqlite-core";
import type { z } from "zod";
import {
  flattenActions,
  type AnyAppDef,
  type AppManifest,
  type TypeNode,
} from "@flarebase/core";
import { zodToIR } from "./ir";

export interface BuildManifestResult {
  manifest: AppManifest;
  warnings: string[];
}

// drizzle-zod's generics are built for concrete table types; at the manifest
// boundary we only need the runtime zod object, so we go through a narrow cast.
const selectSchema = createSelectSchema as unknown as (table: unknown) => z.ZodTypeAny;
const insertSchema = createInsertSchema as unknown as (table: unknown) => z.ZodTypeAny;

/**
 * Turn an app definition into the language-neutral manifest.
 *
 * Tables go through drizzle-zod (`createSelectSchema` / `createInsertSchema`),
 * actions and jobs read their zod schemas directly. Actions without an
 * explicit `output` schema are still exported — with `output: null`, which
 * generated SDKs surface as untyped JSON (and we warn about it here).
 */
export function buildManifest(app: AnyAppDef): BuildManifestResult {
  const warnings: string[] = [];

  const actions = [...flattenActions(app.actions).entries()].map(([name, def]) => {
    let output: TypeNode | null = null;
    if (def.output) {
      output = zodToIR(def.output, warnings, `${name} (output)`);
    } else {
      warnings.push(
        `action "${name}" has no output schema — generated SDKs will type its result as untyped JSON. ` +
          `Add \`output:\` for precise Kotlin/Swift models.`,
      );
    }
    return {
      name,
      auth: def.auth,
      input: zodToIR(def.input, warnings, `${name} (input)`),
      output,
    };
  });

  const tables = Object.entries(app.schema.tables as Record<string, AnySQLiteTable>).map(
    ([name, table]) => ({
      name,
      row: zodToIR(selectSchema(table), warnings, `table ${name}`),
      insert: zodToIR(insertSchema(table), warnings, `table ${name} (insert)`),
    }),
  );

  const jobs = Object.entries(app.jobs?.schemas ?? {}).map(([name, schema]) => ({
    name,
    input: zodToIR(schema, warnings, `job ${name}`),
  }));

  const workflows = Object.entries(app.workflows?.schemas ?? {}).map(([name, schema]) => ({
    name,
    input: zodToIR(schema, warnings, `workflow ${name}`),
  }));

  return {
    manifest: {
      version: 1,
      generatedAt: new Date().toISOString(),
      actions,
      tables,
      jobs,
      workflows,
    },
    warnings,
  };
}
