import type { ActionContext } from "@flarebase/core";
import type { Env } from "./env";
import type { tables } from "./schema";
import type { jobSchemas } from "./jobs";
import type { workflowSchemas } from "./workflows";

/**
 * The one context type for your whole backend. Bind it once here —
 * every action, job handler, workflow and cron picks it up via the curried
 * `define*<Ctx>()` factories, so `ctx` is always perfectly typed:
 *
 *   ctx.db            Drizzle D1 client typed with `tables` (relational queries included)
 *   ctx.auth          session | null
 *   ctx.env           your Env bindings
 *   ctx.jobs.send     only declared job names, payload checked against jobSchemas
 *   ctx.workflows.start
 *   ctx.kv / ctx.bucket / ctx.ai / ctx.realtime
 */
export type Ctx = ActionContext<Env, typeof tables, typeof jobSchemas, typeof workflowSchemas>;
