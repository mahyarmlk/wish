/**
 * Worker bindings. After changing wrangler.toml you can regenerate this file
 * with `pnpm cf-typegen` (wrangler types) and re-export `Env` from the
 * generated `worker-configuration.d.ts` — or just edit it by hand.
 *
 * Types are imported (not ambient) so `import type { App }` from the web app
 * can resolve without needing Cloudflare globals in the browser tsconfig.
 */
import type {
  Ai,
  D1Database,
  DurableObjectNamespace,
  KVNamespace,
  Queue,
  R2Bucket,
  Workflow,
} from "@cloudflare/workers-types";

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
  /** Comma-separated browser origins allowed to call `/api/auth/*`. */
  TRUSTED_ORIGINS?: string;
  ENVIRONMENT?: string;
}
