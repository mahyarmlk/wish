import type { z } from "zod";
import type { AnySQLiteTable } from "drizzle-orm/sqlite-core";
import type { WorkflowStep } from "cloudflare:workers";
import type { ActionTree } from "./action";
import type { SchemaDef } from "./schema";
import type { ZodMap } from "./context";

export type JobHandlers<Jobs extends ZodMap, Ctx> = {
  [K in keyof Jobs]: (ctx: Ctx, input: z.output<Jobs[K]>) => void | Promise<void>;
};

export type WorkflowHandlers<Workflows extends ZodMap, Ctx> = {
  [K in keyof Workflows]: (
    ctx: Ctx,
    input: z.output<Workflows[K]>,
    step: WorkflowStep,
  ) => Promise<unknown>;
};

export type CronEvent = { cron: string; scheduledTime: number };
export type CronHandler<Ctx> = (ctx: Ctx, event: CronEvent) => void | Promise<void>;

/** Declare the payload schemas of your background jobs (Cloudflare Queues). */
export function defineJobs<Jobs extends ZodMap>(schemas: Jobs): Jobs {
  return schemas;
}

/**
 * Bind typed handlers for declared job schemas. Schemas are passed first so
 * handler inputs infer from them:
 * `defineJobHandlers<Ctx>()(jobSchemas, { "email.welcome": async (ctx, input) => ... })`
 */
export function defineJobHandlers<Ctx>() {
  return <Jobs extends ZodMap>(
    schemas: Jobs,
    handlers: JobHandlers<Jobs, Ctx>,
  ): JobHandlers<Jobs, Ctx> => handlers;
}

/** Declare the param schemas of your long-running Workflows. */
export function defineWorkflows<Workflows extends ZodMap>(schemas: Workflows): Workflows {
  return schemas;
}

/** Bind typed handlers for the declared workflow schemas (schemas first, like jobs). */
export function defineWorkflowHandlers<Ctx>() {
  return <Workflows extends ZodMap>(
    schemas: Workflows,
    handlers: WorkflowHandlers<Workflows, Ctx>,
  ): WorkflowHandlers<Workflows, Ctx> => handlers;
}

/** Bind typed cron handlers. Keys are cron expressions matching `wrangler.toml` triggers. */
export function defineCrons<Ctx>() {
  return <Crons extends Record<string, CronHandler<Ctx>>>(crons: Crons): Crons => crons;
}

export interface AppAuthConfig {
  /** Email + password sign-in (Better-Auth). Default: true. */
  emailAndPassword?: boolean;
  /**
   * Extra browser origins allowed to call `/api/auth/*` (e.g. your TanStack
   * Start app on `http://localhost:3000`). The API's own `APP_URL` / request
   * origin is always trusted. You can also set `TRUSTED_ORIGINS` (comma-separated)
   * on the Worker env.
   */
  trustedOrigins?: string[];
  /**
   * Include Better Auth's `bearer()` plugin (default: true). Keep enabled for
   * Kotlin/Swift/native clients. Web apps that use cookie sessions can still
   * send the session token as `Authorization: Bearer` when calling the API.
   *
   * Attach additional Better Auth plugins via `createWorker(app, { auth: { plugins } })`
   * in `worker.ts` (not here — app definition modules stay free of server imports).
   */
  bearer?: boolean;
}

export interface AppStorageConfig {
  /** Reject larger uploads at the Worker. Default: 25. */
  maxUploadSizeMB?: number;
  /** Object keys with this prefix are served without auth. Default: "public/". */
  publicPrefix?: string;
}

export interface AppRealtimeConfig {
  enabled?: boolean;
}

export interface AppDef<
  Tables extends Record<string, AnySQLiteTable> = Record<string, AnySQLiteTable>,
  Actions extends ActionTree = ActionTree,
  Jobs extends ZodMap = ZodMap,
  Workflows extends ZodMap = ZodMap,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Crons extends Record<string, CronHandler<any>> = Record<string, CronHandler<any>>,
> {
  readonly schema: SchemaDef<Tables>;
  readonly actions: Actions;
  readonly jobs?: { readonly schemas: Jobs; readonly handlers: JobHandlers<Jobs, unknown> };
  readonly workflows?: {
    readonly schemas: Workflows;
    readonly handlers: WorkflowHandlers<Workflows, unknown>;
  };
  readonly crons?: Crons;
  readonly auth?: AppAuthConfig;
  readonly storage?: AppStorageConfig;
  readonly realtime?: AppRealtimeConfig;
}

export type AnyAppDef = AppDef<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  any,
  ActionTree,
  ZodMap,
  ZodMap,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Record<string, CronHandler<any>>
>;

/**
 * Assemble your whole backend into one definition. The returned object is:
 *  - executed by `createWorker(app)` on the server, and
 *  - the **type** your clients import: `createClient<typeof app>(...)`
 *  - the input to `flarebase codegen` for Kotlin/Swift SDK generation.
 */
export function defineApp<
  Tables extends Record<string, AnySQLiteTable>,
  Actions extends ActionTree,
  Jobs extends ZodMap = Record<string, never>,
  Workflows extends ZodMap = Record<string, never>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Crons extends Record<string, CronHandler<any>> = Record<string, never>,
>(def: {
  schema: SchemaDef<Tables>;
  actions: Actions;
  jobs?: { schemas: Jobs; handlers: JobHandlers<Jobs, never> };
  workflows?: { schemas: Workflows; handlers: WorkflowHandlers<Workflows, never> };
  crons?: Crons;
  auth?: AppAuthConfig;
  storage?: AppStorageConfig;
  realtime?: AppRealtimeConfig;
}): AppDef<Tables, Actions, Jobs, Workflows, Crons> {
  return def as AppDef<Tables, Actions, Jobs, Workflows, Crons>;
}
