import { eq } from "drizzle-orm";
import { z } from "zod";
import { defineJobHandlers, defineJobs } from "@flarebase/core";
import { user } from "./schema";
import type { Ctx } from "./context";

/**
 * Background jobs (Cloudflare Queues).
 * Schemas are declared separately from handlers so `Ctx` can type
 * `ctx.jobs.send(...)` without a circular type reference.
 */
export const jobSchemas = defineJobs({
  "email.welcome": z.object({
    userId: z.string(),
    email: z.email(),
  }),
  "email.noteShared": z.object({
    noteId: z.string(),
    toEmail: z.email(),
    fromUserId: z.string(),
  }),
  "notes.dailyDigest": z.object({
    userId: z.string(),
  }),
});

export const jobHandlers = defineJobHandlers<Ctx>()(jobSchemas, {
  "email.welcome": async (ctx, { email }) => {
    // Plug in your email provider here (Resend, MailChannels, SES, ...).
    // Workers AI can even draft the copy:
    const draft = await ctx.ai.run("@cf/meta/llama-3.1-8b-instruct", {
      messages: [
        { role: "system", content: "Write a one-sentence friendly welcome line for a notes app." },
        { role: "user", content: `Recipient: ${email}` },
      ],
    });
    const line = "response" in draft ? draft.response : "Welcome aboard!";
    console.log(`[jobs] welcome email -> ${email}: ${line}`);
  },

  "email.noteShared": async (ctx, { noteId, toEmail }) => {
    console.log(`[jobs] share note ${noteId} -> ${toEmail} (plug in your email provider)`);
  },

  "notes.dailyDigest": async (ctx, { userId }) => {
    const rows = await ctx.db.query.notes.findMany({
      where: (n, { eq }) => eq(n.ownerId, userId),
      orderBy: (n, { desc }) => desc(n.createdAt),
      limit: 5,
    });
    const owner = await ctx.db.query.user.findFirst({ where: eq(user.id, userId) });
    console.log(`[jobs] daily digest for ${owner?.email ?? userId}: ${rows.length} recent notes`);
  },
});
