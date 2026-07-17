/**
 * Custom actions — your API surface.
 *
 * TypeScript clients infer types from these definitions (no codegen).
 * Kotlin/Swift clients are generated from the zod `input` / `output` schemas.
 *
 * Try them from the playground web app: Actions, AI, Jobs panels.
 */
import { desc, eq } from "drizzle-orm";
import { createSelectSchema } from "drizzle-zod";
import { z } from "zod";
import { defineAction, FlarebaseError } from "@flarebase/core";
import { posts } from "../schema";
import type { Ctx } from "../context";

const action = defineAction<Ctx>();
const postSchema = createSelectSchema(posts);

export const create = action({
  input: z.object({
    title: z.string().min(1).max(200),
    body: z.string().max(10_000).default(""),
    isPublic: z.boolean().default(false),
  }),
  output: postSchema,
  handler: async (ctx, input) => {
    const auth = ctx.requireAuth();
    const rows = await ctx.db
      .insert(posts)
      .values({ id: crypto.randomUUID(), ownerId: auth.user.id, ...input })
      .returning();
    const row = rows[0];
    if (!row) throw new FlarebaseError("INTERNAL", "Insert returned no row");
    // Realtime: any client subscribed to "posts" receives this event.
    await ctx.realtime.publish("posts", "created", row);
    return row;
  },
});

export const list = action({
  input: z.object({
    limit: z.number().int().min(1).max(100).default(50),
  }),
  output: z.array(postSchema),
  handler: async (ctx, input) => {
    const auth = ctx.requireAuth();
    return ctx.db
      .select()
      .from(posts)
      .where(eq(posts.ownerId, auth.user.id))
      .orderBy(desc(posts.createdAt))
      .limit(input.limit);
  },
});

export const remove = action({
  input: z.object({ id: z.string() }),
  output: z.object({ deleted: z.boolean() }),
  handler: async (ctx, { id }) => {
    const auth = ctx.requireAuth();
    const [row] = await ctx.db.delete(posts).where(eq(posts.id, id)).returning();
    if (!row || row.ownerId !== auth.user.id) {
      throw new FlarebaseError("NOT_FOUND", "Post not found");
    }
    await ctx.realtime.publish("posts", "deleted", { id });
    return { deleted: true };
  },
});

/** Workers AI — summarize a post on the edge. */
export const summarize = action({
  input: z.object({ postId: z.string() }),
  output: z.object({ summary: z.string() }),
  handler: async (ctx, { postId }) => {
    const auth = ctx.requireAuth();
    const post = await ctx.db.query.posts.findFirst({ where: eq(posts.id, postId) });
    if (!post || post.ownerId !== auth.user.id) {
      throw new FlarebaseError("NOT_FOUND", "Post not found");
    }
    const result = await ctx.ai.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        { role: "system", content: "Summarize the post in one short sentence." },
        { role: "user", content: `${post.title}\n\n${post.body}` },
      ],
    });
    return { summary: "response" in result ? String(result.response) : "" };
  },
});

/** Queues — enqueue a background job (see jobs.ts). */
export const enqueueDigest = action({
  input: z.object({}),
  output: z.object({ queued: z.boolean() }),
  handler: async (ctx) => {
    const auth = ctx.requireAuth();
    await ctx.jobs.send("posts.digest", { userId: auth.user.id });
    return { queued: true };
  },
});
