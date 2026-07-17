/**
 * Schema — single source of truth for migrations, ctx.db, row policies, and codegen.
 *
 * This playground uses a simple `posts` table so every Flarebase surface has
 * something concrete to demo: actions, auto-CRUD policies, realtime, AI, jobs.
 */
import { eq, or, relations, sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { defineSchema } from "@flarebase/core";

// ---------------------------------------------------------------------------
// Better-Auth tables (managed by /api/auth/* — no CRUD policies on purpose)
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

export const posts = sqliteTable(
  "posts",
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
  (t) => [index("posts_owner_idx").on(t.ownerId)],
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

export const postsRelations = relations(posts, ({ one }) => ({
  owner: one(user, { fields: [posts.ownerId], references: [user.id] }),
}));

export const userRelations = relations(user, ({ many }) => ({
  posts: many(posts),
}));

export const tables = { user, session, account, verification, posts, files };

/**
 * Row-level policies for auto-CRUD (`client.db.posts.*`).
 * Actions bypass these — they use `ctx.db` as a trusted escape hatch.
 */
export const schema = defineSchema({
  tables,
  policies: {
    posts: {
      select: ({ auth }) =>
        auth
          ? or(eq(posts.ownerId, auth.user.id), eq(posts.isPublic, true))
          : eq(posts.isPublic, true),
      insert: ({ auth }, values) => {
        if (!auth) return false;
        values.ownerId = auth.user.id;
      },
      update: ({ auth }) => (auth ? eq(posts.ownerId, auth.user.id) : sql`0`),
      delete: ({ auth }) => (auth ? eq(posts.ownerId, auth.user.id) : sql`0`),
    },
    files: {
      select: ({ auth }) => (auth ? eq(files.ownerId, auth.user.id) : sql`0`),
      insert: ({ auth }, values) => {
        if (!auth) return false;
        values.ownerId = auth.user.id;
      },
      delete: ({ auth }) => (auth ? eq(files.ownerId, auth.user.id) : sql`0`),
    },
  },
});
