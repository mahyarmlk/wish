import { defineApp } from "@flarebase/core";
import { schema } from "./schema";
import * as notes from "./actions/notes";
import * as files from "./actions/files";
import { jobHandlers, jobSchemas } from "./jobs";
import { workflowHandlers, workflowSchemas } from "./workflows";
import { crons } from "./crons";

/**
 * The app definition — the single artifact that is:
 *   1. executed by the worker (createWorker(app) in worker.ts)
 *   2. imported as a TYPE by TypeScript clients (createClient<App>)
 *   3. read by `flarebase codegen` to generate Kotlin/Swift SDKs
 */
export const app = defineApp({
  schema,
  actions: { notes, files },
  jobs: { schemas: jobSchemas, handlers: jobHandlers },
  workflows: { schemas: workflowSchemas, handlers: workflowHandlers },
  crons,
  auth: { emailAndPassword: true },
  storage: { maxUploadSizeMB: 25, publicPrefix: "public/" },
  realtime: { enabled: true },
});

/** The type your clients import. */
export type App = typeof app;
