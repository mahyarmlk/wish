import type { AnyAppDef } from "@flarebase/core";
import { buildContext } from "./context-factory";

/**
 * Cron dispatcher. Cloudflare invokes `scheduled()` with the cron expression
 * that fired; we route it to the matching `defineCrons()` handler.
 * Handlers run in `waitUntil` so a slow cron doesn't block the event.
 */
export function handleScheduled(
  app: AnyAppDef,
  event: ScheduledEvent,
  env: unknown,
  ectx: ExecutionContext,
): void {
  const handler = app.crons?.[event.cron];
  if (!handler) {
    console.warn(`[flarebase] no cron handler registered for "${event.cron}"`);
    return;
  }
  const ctx = buildContext({ app, env, ectx, auth: null });
  ectx.waitUntil(
    Promise.resolve(handler(ctx, { cron: event.cron, scheduledTime: event.scheduledTime })).catch(
      (err) => console.error(`[flarebase] cron "${event.cron}" failed:`, err),
    ),
  );
}
