/**
 * Worker bindings. After changing wrangler.toml you can regenerate this file
 * with `pnpm cf-typegen` (wrangler types) and re-export `Env` from the
 * generated `worker-configuration.d.ts` — or just edit it by hand.
 */
export interface Env {
  // Cloudflare bindings
  DB: D1Database;
  KV: KVNamespace;
  BUCKET: R2Bucket;
  AI: Ai;
  JOBS: Queue;
  WORKFLOWS: Workflow;
  REALTIME: DurableObjectNamespace;

  // Secrets / vars
  BETTER_AUTH_SECRET: string;
  APP_URL?: string;
  ENVIRONMENT?: string;
}
