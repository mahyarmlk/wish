import { eq } from "drizzle-orm";
import { z } from "zod";
import { defineJobHandlers, defineJobs } from "@flarebase/core";
import { user } from "./schema";
import type { Ctx } from "./context";

/**
 * Typed Cloudflare Queues jobs.
 * Declare schemas separately so `ctx.jobs.send("posts.digest", …)` is typed.
 */
export const jobSchemas = defineJobs({
  "email.welcome": z.object({
    userId: z.string(),
    email: z.email(),
  }),
  "posts.digest": z.object({
    userId: z.string(),
  }),
});

export const jobHandlers = defineJobHandlers<Ctx>()(jobSchemas, {
  "email.welcome": async (_ctx, { email }) => {
    console.log(`[jobs] welcome email -> ${email}`);
  },

  "posts.digest": async (ctx, { userId }) => {
    const rows = await ctx.db.query.posts.findMany({
      where: (p, { eq: e }) => e(p.ownerId, userId),
      orderBy: (p, { desc }) => desc(p.createdAt),
      limit: 5,
    });
    const owner = await ctx.db.query.user.findFirst({ where: eq(user.id, userId) });
    console.log(`[jobs] digest for ${owner?.email ?? userId}: ${rows.length} recent posts`);
  },
});
