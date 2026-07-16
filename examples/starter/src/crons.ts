import { defineCrons } from "@flarebase/core";
import { user } from "./schema";
import type { Ctx } from "./context";

/**
 * Scheduled handlers. Keys are cron expressions and must match
 * `[triggers] crons` in wrangler.toml.
 */
export const crons = defineCrons<Ctx>()({
  // Every day at 09:00 UTC: fan out a digest job per user.
  "0 9 * * *": async (ctx) => {
    const users = await ctx.db
      .select({ id: user.id, email: user.email })
      .from(user);
    for (const u of users) {
      await ctx.jobs.send("notes.dailyDigest", { userId: u.id });
    }
    console.log(`[cron] queued ${users.length} daily digests`);
  },
});
