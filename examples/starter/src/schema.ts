/**
 * Database schema — plain drizzle sqliteTable definitions (D1 is SQLite).
 * This file is the single source of truth for:
 *   - SQL migrations            (drizzle-kit generate)
 *   - the typed ctx.db client   (drizzle-orm/d1)
 *   - row-level access policies (defineSchema policies below)
 *   - generated Kotlin/Swift models (drizzle-zod -> codegen)
 *
 * NOTE: app definition modules must import from @flarebase/core ONLY
 * (never @flarebase/server) so they stay loadable by `flarebase codegen`.
 */
import { eq, or, relations, sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { defineSchema } from "@flarebase/core";

// ---------------------------------------------------------------------------
// Better-Auth core tables.
// Field names follow Better-Auth's core schema; if you upgrade better-auth,
// verify with `npx @better-auth/cli generate` that these still match.
// ---------------------------------------------------------------------------

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------------------------------------------------------------------------
// App tables
// ---------------------------------------------------------------------------

export const notes = sqliteTable(
  "notes",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index("notes_owner_idx").on(t.ownerId)],
);

export const files = sqliteTable(
  "files",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    key: text("key").notNull().unique(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index("files_owner_idx").on(t.ownerId)],
);

export const notesRelations = relations(notes, ({ one }) => ({
  owner: one(user, { fields: [notes.ownerId], references: [user.id] }),
}));

export const userRelations = relations(user, ({ many }) => ({
  notes: many(notes),
}));

export const tables = { user, session, account, verification, notes, files };

// ---------------------------------------------------------------------------
// Schema + row-level policies (enforced by the auto-CRUD API only; actions
// use ctx.db directly and enforce their own rules).
//   - missing operation policy  -> denied
//   - returns undefined         -> allowed, unrestricted
//   - returns SQL               -> allowed, restricted to matching rows
// ---------------------------------------------------------------------------

export const schema = defineSchema({
  tables,
  policies: {
    notes: {
      // Anyone can read public notes; owners can read all of theirs.
      select: ({ auth }) =>
        auth ? or(eq(notes.ownerId, auth.user.id), eq(notes.isPublic, true)) : eq(notes.isPublic, true),
      // Signed-in users can insert; ownerId is always forced server-side.
      insert: ({ auth }, values) => {
        if (!auth) return false;
        values.ownerId = auth.user.id;
      },
      // Owners can only touch their own rows.
      update: ({ auth }) => (auth ? eq(notes.ownerId, auth.user.id) : sql`0`),
      delete: ({ auth }) => (auth ? eq(notes.ownerId, auth.user.id) : sql`0`),
    },
    files: {
      select: ({ auth }) => (auth ? eq(files.ownerId, auth.user.id) : sql`0`),
      insert: ({ auth }, values) => {
        if (!auth) return false;
        values.ownerId = auth.user.id;
      },
      delete: ({ auth }) => (auth ? eq(files.ownerId, auth.user.id) : sql`0`),
    },
    // user/session/account/verification intentionally have NO policies:
    // they are managed by Better-Auth under /api/auth/* and are not
    // reachable through the client CRUD API.
  },
});
