import { z } from "zod";
import { defineWorkflowHandlers, defineWorkflows } from "@flarebase/core";
import type { Ctx } from "./context";

/** Durable multi-step Cloudflare Workflows. */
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
    await step.sleep("wait-a-day", "1 day");
    await step.do("first-digest", async () => {
      await ctx.jobs.send("posts.digest", { userId });
    });
    return { onboarded: userId };
  },
});
