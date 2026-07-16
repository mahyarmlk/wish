import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import type { AnyAppDef } from "@flarebase/core";
import { buildContext } from "./context-factory";

interface WorkflowParams {
  __name: string;
  input: unknown;
}

/** Constructor shape wrangler expects for the Workflow entrypoint export. */
export type WorkflowClassType = new (
  ctx: ExecutionContext,
  env: unknown,
) => WorkflowEntrypoint<unknown, WorkflowParams>;

/**
 * Builds the WorkflowEntrypoint class for your app. Export the returned class
 * from your worker under the name referenced in wrangler.toml:
 *
 * ```ts
 * const w = createWorker(app);
 * export const FlarebaseWorkflows = w.FlarebaseWorkflows;
 * ```
 *
 * Instances started via `ctx.workflows.start("user.onboarding", {...})` are
 * routed by name and their params re-validated before the handler runs.
 */
export function createWorkflowClass(app: AnyAppDef): WorkflowClassType {
  return class FlarebaseWorkflows extends WorkflowEntrypoint<unknown, WorkflowParams> {
    override async run(event: WorkflowEvent<WorkflowParams>, step: WorkflowStep): Promise<unknown> {
      const { __name, input } = event.payload;
      const schema = app.workflows?.schemas[__name];
      const handler = app.workflows?.handlers[__name];
      if (!schema || !handler) {
        throw new Error(`Unknown workflow "${__name}"`);
      }
      const parsed = schema.parse(input);
      const ctx = buildContext({ app, env: this.env, ectx: this.ctx, auth: null });
      return handler(ctx, parsed, step);
    }
  } as unknown as WorkflowClassType;
}
