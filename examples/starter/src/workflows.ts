import { z } from "zod";
import { defineWorkflowHandlers, defineWorkflows } from "@flarebase/core";
import type { Ctx } from "./context";

/**
 * Long-running, multi-step Workflows (Cloudflare Workflows).
 * Started from actions via `ctx.workflows.start("user.onboarding", {...})`.
 * Steps are durable: each `step.do` is retried independently and `step.sleep`
 * survives restarts — no in-flight state lives in memory.
 */
export const workflowSchemas = defineWorkflows({
  "user.onboarding": z.object({
    userId: z.string(),
    email: z.email(),
  }),
});

export const workflowHandlers = defineWorkflowHandlers<Ctx>()(workflowSchemas, {
  "user.onboarding": async (ctx, { userId, email }, step) => {
    await step.do("send-welcome-email", async () => {
      await ctx.jobs.send("email.welcome", { userId, email });
    });

    await step.sleep("give-them-a-day", "1 day");

    await step.do("send-first-digest", async () => {
      await ctx.jobs.send("notes.dailyDigest", { userId });
    });

    return { onboarded: userId };
  },
});
