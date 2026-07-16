import type { AnyAppDef } from "@flarebase/core";
import { buildContext } from "./context-factory";

interface JobMessage {
  __name: string;
  input: unknown;
}

/**
 * Cloudflare Queues consumer. Messages produced by `ctx.jobs.send(...)` land
 * here; payloads are re-validated against the job schema before dispatch.
 *
 * Semantics: a handler that throws retries the message (up to the queue's
 * retry settings); a malformed message is acked + logged so poison messages
 * don't loop forever.
 */
export async function handleQueue(
  app: AnyAppDef,
  batch: MessageBatch,
  env: unknown,
  ectx: ExecutionContext,
): Promise<void> {
  for (const message of batch.messages) {
    const body = message.body as JobMessage;
    const name = body?.__name;
    const schema = name ? app.jobs?.schemas[name] : undefined;
    const handler = name ? app.jobs?.handlers[name] : undefined;

    if (!schema || !handler || !name) {
      console.error(`[flarebase] dropping unknown job message:`, body);
      message.ack();
      continue;
    }

    try {
      const input = schema.parse(body.input);
      const ctx = buildContext({ app, env, ectx, auth: null });
      await handler(ctx, input);
      message.ack();
    } catch (err) {
      if (err instanceof Error && err.name === "ZodError") {
        console.error(`[flarebase] job "${name}" payload failed validation, dropping:`, err);
        message.ack();
      } else {
        console.error(`[flarebase] job "${name}" failed, retrying:`, err);
        message.retry();
      }
    }
  }
}
