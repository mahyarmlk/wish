import { desc, eq } from "drizzle-orm";
import { createSelectSchema } from "drizzle-zod";
import { z } from "zod";
import { defineAction, FlarebaseError } from "@flarebase/core";
import { files } from "../schema";
import type { Ctx } from "../context";

const action = defineAction<Ctx>();
const fileSchema = createSelectSchema(files);

/**
 * Register a completed upload in the files table.
 * Flow: client.storage.upload(...) -> { key } -> client.actions.files.register({ key, ... })
 */
export const register = action({
  input: z.object({
    key: z.string().min(1),
    contentType: z.string().min(1),
    size: z.number().int().min(0),
  }),
  output: fileSchema,
  handler: async (ctx, input) => {
    const auth = ctx.requireAuth();
    const head = await ctx.bucket.head(input.key);
    if (!head) throw new FlarebaseError("NOT_FOUND", "No uploaded object with that key");
    const rows = await ctx.db
      .insert(files)
      .values({ id: crypto.randomUUID(), ownerId: auth.user.id, ...input })
      .returning();
    const row = rows[0];
    if (!row) throw new FlarebaseError("INTERNAL", "Insert returned no row");
    return row;
  },
});

export const list = action({
  input: z.object({ limit: z.number().int().min(1).max(100).default(50) }),
  output: z.array(fileSchema),
  handler: async (ctx, input) => {
    const auth = ctx.requireAuth();
    return ctx.db
      .select()
      .from(files)
      .where(eq(files.ownerId, auth.user.id))
      .orderBy(desc(files.createdAt))
      .limit(input.limit);
  },
});
