import type { Hono } from "hono";
import { z } from "zod";
import {
  FlarebaseError,
  flattenActions,
  type AnyAppDef,
  type AuthSession,
} from "@flarebase/core";
import { buildContext } from "../context-factory";
import { jsonError, jsonOk, readJsonBody } from "../http";

export interface ActionRouteDeps {
  getSession: (headers: Headers, env: unknown) => Promise<AuthSession | null>;
}

/**
 * POST /actions/<dotted.name>
 * Body: the raw action input (JSON). Response: the Flarebase envelope.
 */
export function registerActionRoutes(hono: Hono, app: AnyAppDef, deps: ActionRouteDeps): void {
  const flat = flattenActions(app.actions);

  hono.post("/actions/*", async (c) => {
    try {
      const name = c.req.path.slice("/actions/".length);
      const def = flat.get(name);
      if (!def) throw new FlarebaseError("NOT_FOUND", `Unknown action "${name}"`);

      const auth = await deps.getSession(c.req.raw.headers, c.env);
      if (def.auth === "required" && !auth) {
        throw new FlarebaseError("UNAUTHORIZED", `Action "${name}" requires authentication`);
      }

      const body = await readJsonBody(c.req.raw).catch((err) => {
        throw new FlarebaseError("BAD_REQUEST", (err as Error).message);
      });

      const parsed = def.input.safeParse(body ?? {});
      if (!parsed.success) {
        throw new FlarebaseError("VALIDATION", `Invalid input for action "${name}"`, {
          issues: flattenIssues(parsed.error),
        });
      }

      const ctx = buildContext({
        app,
        env: c.env,
        ectx: c.executionCtx as unknown as ExecutionContext,
        auth,
      });
      let result: unknown = await def.handler(ctx, parsed.data);

      // Output validation: catches server-side bugs early. Skipped in
      // production unless FLAREBASE_VALIDATE_OUTPUTS is set.
      const validateOutputs =
        (c.env as Record<string, unknown>).FLAREBASE_VALIDATE_OUTPUTS === "true" ||
        (c.env as Record<string, unknown>).ENVIRONMENT !== "production";
      if (def.output && validateOutputs) {
        const out = def.output.safeParse(result);
        if (!out.success) {
          console.error(`[flarebase] action "${name}" returned invalid output`, out.error);
          throw new FlarebaseError(
            "INTERNAL",
            `Action "${name}" produced an output that does not match its schema`,
          );
        }
        result = out.data;
      }

      return jsonOk(result);
    } catch (err) {
      return jsonError(err);
    }
  });
}

function flattenIssues(error: z.ZodError): { path: string; message: string }[] {
  return error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
}
