/**
 * Note actions — custom backend logic written in plain TypeScript.
 *
 * TypeScript clients get their types straight from these definitions
 * (no codegen). Kotlin/Swift clients are generated from the zod schemas:
 * actions with an explicit `output` schema produce precise native models.
 */
import { desc, eq } from "drizzle-orm";
import { createSelectSchema } from "drizzle-zod";
import { z } from "zod";
import { defineAction, FlarebaseError } from "@flarebase/core";
import { notes } from "../schema";
import type { Ctx } from "../context";

const action = defineAction<Ctx>();

/** drizzle-zod derives the zod model of a note row straight from the table. */
const noteSchema = createSelectSchema(notes);

export const create = action({
  input: z.object({
    title: z.string().min(1).max(200),
    body: z.string().max(10_000).default(""),
    isPublic: z.boolean().default(false),
  }),
  output: noteSchema,
  handler: async (ctx, input) => {
    const auth = ctx.requireAuth();
    const rows = await ctx.db
      .insert(notes)
      .values({ id: crypto.randomUUID(), ownerId: auth.user.id, ...input })
      .returning();
    const row = rows[0];
    if (!row) throw new FlarebaseError("INTERNAL", "Insert returned no row");
    // Fan out to realtime subscribers (fire-and-forget within the request).
    await ctx.realtime.publish("notes", "created", row);
    return row;
  },
});

export const list = action({
  input: z.object({
    limit: z.number().int().min(1).max(100).default(50),
    offset: z.number().int().min(0).default(0),
  }),
  output: z.array(noteSchema),
  handler: async (ctx, input) => {
    const auth = ctx.requireAuth();
    return ctx.db
      .select()
      .from(notes)
      .where(eq(notes.ownerId, auth.user.id))
      .orderBy(desc(notes.createdAt))
      .limit(input.limit)
      .offset(input.offset);
  },
});

export const get = action({
  input: z.object({ id: z.string() }),
  output: noteSchema,
  handler: async (ctx, { id }) => {
    const auth = ctx.requireAuth();
    const row = await ctx.db.query.notes.findFirst({ where: eq(notes.id, id) });
    if (!row || (row.ownerId !== auth.user.id && !row.isPublic)) {
      throw new FlarebaseError("NOT_FOUND", "Note not found");
    }
    return row;
  },
});

export const update = action({
  input: z.object({
    id: z.string(),
    title: z.string().min(1).max(200).optional(),
    body: z.string().max(10_000).optional(),
    isPublic: z.boolean().optional(),
  }),
  output: noteSchema,
  handler: async (ctx, { id, ...patch }) => {
    const auth = ctx.requireAuth();
    const [row] = await ctx.db
      .update(notes)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(notes.id, id))
      .returning();
    if (!row || row.ownerId !== auth.user.id) {
      throw new FlarebaseError("NOT_FOUND", "Note not found");
    }
    await ctx.realtime.publish("notes", "updated", row);
    return row;
  },
});

export const remove = action({
  input: z.object({ id: z.string() }),
  output: z.object({ deleted: z.boolean() }),
  handler: async (ctx, { id }) => {
    const auth = ctx.requireAuth();
    const [row] = await ctx.db.delete(notes).where(eq(notes.id, id)).returning();
    if (!row || row.ownerId !== auth.user.id) {
      throw new FlarebaseError("NOT_FOUND", "Note not found");
    }
    await ctx.realtime.publish("notes", "deleted", { id });
    return { deleted: true };
  },
});

/** Workers AI in an action: summarize a note with an on-edge LLM. */
export const summarize = action({
  input: z.object({ noteId: z.string() }),
  // NOTE: no `output` schema on purpose — this demonstrates the graceful
  // fallback: the TS client still infers the return type, while generated
  // Kotlin/Swift SDKs type the result as untyped JSON and codegen warns.
  // Add `output: z.object({ summary: z.string() })` for precise models.
  handler: async (ctx, { noteId }) => {
    const auth = ctx.requireAuth();
    const note = await ctx.db.query.notes.findFirst({ where: eq(notes.id, noteId) });
    if (!note || note.ownerId !== auth.user.id) {
      throw new FlarebaseError("NOT_FOUND", "Note not found");
    }
    const result = await ctx.ai.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        { role: "system", content: "Summarize the note in one short sentence." },
        { role: "user", content: `${note.title}\n\n${note.body}` },
      ],
    });
    return { summary: "response" in result ? result.response : "" };
  },
});

/** Queues in an action: share a note by email in the background. */
export const shareByEmail = action({
  input: z.object({
    noteId: z.string(),
    toEmail: z.email(),
  }),
  output: z.object({ queued: z.boolean() }),
  handler: async (ctx, { noteId, toEmail }) => {
    const auth = ctx.requireAuth();
    const note = await ctx.db.query.notes.findFirst({ where: eq(notes.id, noteId) });
    if (!note || note.ownerId !== auth.user.id) {
      throw new FlarebaseError("NOT_FOUND", "Note not found");
    }
    await ctx.jobs.send("email.noteShared", {
      noteId,
      toEmail,
      fromUserId: auth.user.id,
    });
    return { queued: true };
  },
});
