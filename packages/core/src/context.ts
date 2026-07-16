import type { z } from "zod";
import type { AnySQLiteTable } from "drizzle-orm/sqlite-core";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { FlarebaseError } from "./errors";

/** The resolved identity attached to a request (mirrors the Better-Auth session). */
export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  emailVerified: boolean;
  image: string | null;
}

export interface AuthSession {
  user: AuthUser;
  session: {
    id: string;
    token: string;
    userId: string;
    expiresAt: Date;
  };
}

/** A named map of zod schemas — used for job payloads and workflow params. */
export type ZodMap = Record<string, z.ZodTypeAny>;

export interface SendJobOptions {
  /** Delay delivery by up to 12 hours (Cloudflare Queues). */
  delaySeconds?: number;
}

export interface StartedWorkflow {
  /** Workflow instance id, usable with `env.WORKFLOWS.get(id)` for status/cancel. */
  id: string;
}

/** Type-safe producer handle for your declared jobs. */
export interface JobSender<Jobs extends ZodMap> {
  send<K extends keyof Jobs & string>(
    name: K,
    input: z.input<Jobs[K]>,
    opts?: SendJobOptions,
  ): Promise<void>;
}

/** Type-safe starter handle for your declared workflows. */
export interface WorkflowStarter<Workflows extends ZodMap> {
  start<K extends keyof Workflows & string>(
    name: K,
    input: z.input<Workflows[K]>,
  ): Promise<StartedWorkflow>;
}

/** Publish realtime events to subscribers through the RealtimeGateway Durable Object. */
export interface RealtimePublisher {
  publish(
    channel: string,
    event: string,
    data: unknown,
    opts?: { /** shard key; defaults to the global gateway */ shard?: string },
  ): Promise<void>;
}

/**
 * The context every action/job/workflow/cron handler receives.
 *
 * Generic parameters (bound once in your app's `context.ts`):
 *  - `Env`       your Worker bindings interface
 *  - `Tables`    your drizzle tables (`typeof tables`) — types `ctx.db.query.*`
 *  - `Jobs`      your job schemas map — types `ctx.jobs.send(...)`
 *  - `Workflows` your workflow schemas map — types `ctx.workflows.start(...)`
 */
export interface ActionContext<
  Env = unknown,
  Tables extends Record<string, AnySQLiteTable> = Record<string, AnySQLiteTable>,
  Jobs extends ZodMap = ZodMap,
  Workflows extends ZodMap = ZodMap,
> {
  /** Raw Worker bindings (D1, KV, R2, AI, Queues, secrets...). */
  readonly env: Env;

  /** Drizzle client over D1, typed with your full table schema (relational queries included). */
  readonly db: DrizzleD1Database<Tables>;

  /** The resolved session, or null for anonymous calls. */
  readonly auth: AuthSession | null;

  /** Return the session or throw `UNAUTHORIZED`. */
  requireAuth(): AuthSession;

  /** Workers KV namespace binding. */
  readonly kv: KVNamespace;

  /** R2 bucket binding for raw object storage. */
  readonly bucket: R2Bucket;

  /** Workers AI binding (`ctx.ai.run("@cf/meta/llama-3.1-8b-instruct", ...)`) */
  readonly ai: Ai;

  /** Send a job to the Queue, validated against your job schemas. */
  readonly jobs: JobSender<Jobs>;

  /** Start a Workflow instance, validated against your workflow schemas. */
  readonly workflows: WorkflowStarter<Workflows>;

  /** Publish realtime events to subscribed clients. */
  readonly realtime: RealtimePublisher;

  /** Extend the request lifetime (fire-and-forget work). */
  waitUntil(promise: Promise<unknown>): void;
}

/** Shared `requireAuth` implementation used by the server runtime. */
export function makeRequireAuth(auth: AuthSession | null): () => AuthSession {
  return () => {
    if (!auth) throw new FlarebaseError("UNAUTHORIZED", "Authentication required");
    return auth;
  };
}
