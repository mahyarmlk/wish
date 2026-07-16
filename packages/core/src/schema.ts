import type { SQL } from "drizzle-orm";
import type { AnySQLiteTable } from "drizzle-orm/sqlite-core";
import type { AuthSession } from "./context";

/** What a policy function sees when deciding access. */
export interface PolicyContext {
  auth: AuthSession | null;
}

/**
 * Row-level access policy for one table, enforced by the auto-CRUD API
 * (`client.db.<table>.*`). Actions bypass policies — they use `ctx.db`
 * directly and enforce their own rules.
 *
 * Semantics:
 *  - operation missing from the policy object  -> **denied** (secure by default)
 *  - policy returns `undefined`                -> allowed, no row filter
 *  - policy returns a drizzle `SQL` fragment   -> allowed, restricted to matching rows
 *  - insert policy returns `false`/throws      -> denied (it may also mutate `values`)
 *
 * ```ts
 * policies: {
 *   notes: {
 *     select: ({ auth }) =>
 *       auth ? or(eq(notes.ownerId, auth.user.id), eq(notes.isPublic, true))
 *            : eq(notes.isPublic, true),
 *     insert: ({ auth }, values) => { if (!auth) return false; values.ownerId = auth.user.id; },
 *     update: ({ auth }) => auth ? eq(notes.ownerId, auth.user.id) : sql`0`,
 *     delete: ({ auth }) => auth ? eq(notes.ownerId, auth.user.id) : sql`0`,
 *   },
 * }
 * ```
 */
export interface TablePolicy {
  select?: (ctx: PolicyContext) => SQL | undefined;
  insert?: (ctx: PolicyContext, values: Record<string, unknown>) => boolean | void;
  update?: (ctx: PolicyContext) => SQL | undefined;
  delete?: (ctx: PolicyContext) => SQL | undefined;
}

export type Policies<Tables extends Record<string, AnySQLiteTable>> = {
  [K in keyof Tables]?: TablePolicy;
};

export interface SchemaDef<Tables extends Record<string, AnySQLiteTable> = Record<string, AnySQLiteTable>> {
  readonly tables: Tables;
  readonly policies?: Policies<Tables>;
}

/**
 * Declare your database schema. Tables are plain drizzle `sqliteTable`s —
 * the single source of truth for migrations (drizzle-kit), the typed
 * `ctx.db` client, the auto-CRUD API and the generated Kotlin/Swift models.
 */
export function defineSchema<Tables extends Record<string, AnySQLiteTable>>(def: {
  tables: Tables;
  policies?: Policies<Tables>;
}): SchemaDef<Tables> {
  return def;
}
