import { defineApp } from "@flarebase/core";
import { schema } from "./schema";
import * as posts from "./actions/posts";
import * as files from "./actions/files";
import { jobHandlers, jobSchemas } from "./jobs";
import { workflowHandlers, workflowSchemas } from "./workflows";
import { crons } from "./crons";

/**
 * The single app artifact:
 *   1. executed by the Worker (`createWorker(app)` in worker.ts)
 *   2. imported as a TYPE by the web client (`createClient<App>`)
 *   3. walked by `flarebase codegen` for Kotlin/Swift SDKs
 */
export const app = defineApp({
  schema,
  actions: { posts, files },
  jobs: { schemas: jobSchemas, handlers: jobHandlers },
  workflows: { schemas: workflowSchemas, handlers: workflowHandlers },
  crons,
  auth: {
    emailAndPassword: true,
    // Allow the TanStack Start playground (apps/web) to call /api/auth/*
    trustedOrigins: ["http://localhost:3000"],
  },
  storage: { maxUploadSizeMB: 25, publicPrefix: "public/" },
  realtime: { enabled: true },
});

export type App = typeof app;
