import { defineCrons } from "@flarebase/core";
import { user } from "./schema";
import type { Ctx } from "./context";

/** Cron keys must match `[triggers] crons` in wrangler.toml. */
export const crons = defineCrons<Ctx>()({
  "0 9 * * *": async (ctx) => {
    const users = await ctx.db.select({ id: user.id }).from(user);
    for (const u of users) {
      await ctx.jobs.send("posts.digest", { userId: u.id });
    }
    console.log(`[cron] queued ${users.length} digests`);
  },
});
