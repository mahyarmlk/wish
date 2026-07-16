import { drizzle } from "drizzle-orm/d1";
import {
  FlarebaseError,
  makeRequireAuth,
  type ActionContext,
  type AnyAppDef,
  type AuthSession,
} from "@flarebase/core";

/** Bindings the runtime features touch, beyond user-defined ones. */
export interface RuntimeEnv {
  DB: D1Database;
  KV: KVNamespace;
  BUCKET: R2Bucket;
  AI: Ai;
  JOBS: Queue;
  WORKFLOWS: Workflow;
  REALTIME: DurableObjectNamespace;
}

export interface BuildContextArgs {
  app: AnyAppDef;
  env: unknown;
  ectx: ExecutionContext;
  auth: AuthSession | null;
}

/**
 * Build the `ctx` object action/job/workflow/cron handlers receive.
 * Everything here is lazy and allocation-light: no work happens until a
 * handler actually touches a binding.
 */
export function buildContext(args: BuildContextArgs): ActionContext {
  const { app, env, ectx, auth } = args;
  const e = env as RuntimeEnv;

  const db = drizzle(e.DB, { schema: app.schema.tables });

  return {
    env,
    db: db as ActionContext["db"],
    auth,
    requireAuth: makeRequireAuth(auth),
    kv: e.KV,
    bucket: e.BUCKET,
    ai: e.AI,

    jobs: {
      async send(name, input, opts) {
        const schema = app.jobs?.schemas[name];
        if (!schema) {
          throw new FlarebaseError(
            "BAD_REQUEST",
            `Unknown job "${name}". Declare it in defineJobs() and add it to defineApp({ jobs }).`,
          );
        }
        const payload = schema.parse(input);
        await e.JOBS.send({ __name: name, input: payload }, { delaySeconds: opts?.delaySeconds });
      },
    },

    workflows: {
      async start(name, input) {
        const schema = app.workflows?.schemas[name];
        if (!schema) {
          throw new FlarebaseError(
            "BAD_REQUEST",
            `Unknown workflow "${name}". Declare it in defineWorkflows() and add it to defineApp({ workflows }).`,
          );
        }
        const payload = schema.parse(input);
        const instance = await e.WORKFLOWS.create({ params: { __name: name, input: payload } });
        return { id: instance.id };
      },
    },

    realtime: {
      async publish(channel, event, data, opts) {
        const id = e.REALTIME.idFromName(opts?.shard ?? "global");
        const stub = e.REALTIME.get(id);
        await stub.fetch("https://realtime.internal/publish", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ channel, event, data }),
        });
      },
    },

    waitUntil(promise) {
      ectx.waitUntil(promise);
    },
  };
}
