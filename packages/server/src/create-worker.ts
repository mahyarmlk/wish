import { Hono } from "hono";
import { cors } from "hono/cors";
import type { AnyAppDef, AuthSession } from "@flarebase/core";
import { getAuthInstance, resolveSession, type AuthEnv } from "./auth";
import { jsonOk } from "./http";
import { registerActionRoutes } from "./routes/actions";
import { registerCrudRoutes } from "./routes/crud";
import { registerStorageRoutes } from "./routes/storage";
import { registerRealtimeRoutes, RealtimeGateway } from "./realtime";
import { handleQueue } from "./queue";
import { handleScheduled } from "./scheduled";
import { createWorkflowClass } from "./workflows";

export interface FlarebaseWorker<Env> {
  fetch: (request: Request, env: Env, ctx: ExecutionContext) => Promise<Response>;
  queue: (batch: MessageBatch, env: Env, ctx: ExecutionContext) => Promise<void>;
  scheduled: (event: ScheduledEvent, env: Env, ctx: ExecutionContext) => void;
  /** Export from your worker entry (matches wrangler.toml `new_sqlite_classes`). */
  RealtimeGateway: typeof RealtimeGateway;
  /** Export from your worker entry (matches wrangler.toml `class_name`). */
  FlarebaseWorkflows: ReturnType<typeof createWorkflowClass>;
}

/**
 * Turn an app definition into a Cloudflare Worker with all entrypoints wired:
 *
 * ```ts
 * // worker.ts
 * import { createWorker } from "@flarebase/server";
 * import { app } from "./app";
 * import type { Env } from "./env";
 *
 * const w = createWorker<Env>(app);
 * export default { fetch: w.fetch, queue: w.queue, scheduled: w.scheduled };
 * export const RealtimeGateway = w.RealtimeGateway;
 * export const FlarebaseWorkflows = w.FlarebaseWorkflows;
 * ```
 */
export function createWorker<Env = Record<string, unknown>>(app: AnyAppDef): FlarebaseWorker<Env> {
  const hono = new Hono();

  hono.use(
    "*",
    cors({
      origin: (origin) => origin ?? "*",
      allowHeaders: ["Content-Type", "Authorization"],
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      credentials: true,
      maxAge: 86400,
    }),
  );

  const getSession = async (headers: Headers, env: unknown): Promise<AuthSession | null> => {
    const proto = headers.get("x-forwarded-proto") ?? "https";
    const host = headers.get("host") ?? "localhost";
    const auth = getAuthInstance(app, env as AuthEnv, `${proto}://${host}`);
    return resolveSession(auth, headers);
  };

  hono.get("/health", () => jsonOk({ status: "ok", service: "flarebase" }));

  // Better-Auth handles everything under /api/auth/* (sign-up, sign-in,
  // session, sign-out, OAuth callbacks, ...). The bearer plugin makes these
  // endpoints work for non-cookie clients (Kotlin/Swift) too.
  hono.on(["GET", "POST"], "/api/auth/*", async (c) => {
    const origin = new URL(c.req.url).origin;
    const auth = getAuthInstance(app, c.env as AuthEnv, origin);
    return auth.handler(c.req.raw);
  });

  registerActionRoutes(hono, app, { getSession });
  registerCrudRoutes(hono, app, { getSession });
  registerStorageRoutes(hono, app, { getSession });
  registerRealtimeRoutes(hono, app, { getSession });

  hono.notFound(() =>
    Response.json(
      { ok: false, error: { code: "NOT_FOUND", message: "Route not found" } },
      { status: 404 },
    ),
  );

  return {
    fetch: async (request, env, ctx) => hono.fetch(request, env as Record<string, unknown>, ctx),
    queue: (batch, env, ctx) => handleQueue(app, batch, env, ctx),
    scheduled: (event, env, ctx) => handleScheduled(app, event, env, ctx),
    RealtimeGateway,
    FlarebaseWorkflows: createWorkflowClass(app),
  };
}
