import type { z } from "zod";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { AnySQLiteTable } from "drizzle-orm/sqlite-core";
import type { AnyAppDef, ListQuery, Serialized, Where } from "@flarebase/core";

/** zod input type of an action definition. */
export type ActionInput<A> = A extends { input: infer I extends z.ZodTypeAny }
  ? z.input<I>
  : never;

/**
 * What the client actually receives from an action: the handler's return type,
 * awaited and mapped through the JSON serialization rules (Date -> string, ...).
 */
export type ActionResult<A> = A extends { handler: (...args: never[]) => infer R }
  ? Serialized<Awaited<R>>
  : never;

/** Actions whose input is entirely optional can be called with no argument. */
type CallSignature<A> = Record<string, never> extends ActionInput<A>
  ? (input?: ActionInput<A>) => Promise<ActionResult<A>>
  : (input: ActionInput<A>) => Promise<ActionResult<A>>;

/**
 * Maps the server's nested action tree onto callable client methods:
 * server `actions: { notes: { create } }` -> `client.actions.notes.create(input)`.
 */
export type ActionClient<Actions> = {
  [K in keyof Actions]: Actions[K] extends { __flarebase: "action" }
    ? CallSignature<Actions[K]>
    : Actions[K] extends object
      ? ActionClient<Actions[K]>
      : never;
};

/** Typed auto-CRUD surface for one table. */
export interface TableApi<Row, NewRow> {
  list(query?: ListQuery<Row>): Promise<Row[]>;
  first(query?: ListQuery<Row>): Promise<Row | null>;
  insert(values: NewRow): Promise<Row>;
  insertMany(values: NewRow[]): Promise<Row[]>;
  update(where: Where<Row>, set: Partial<NewRow>): Promise<Row[]>;
  delete(where: Where<Row>): Promise<Row[]>;
}

/** Maps your drizzle tables onto typed table APIs: `client.db.notes.list(...)`. */
export type DbClient<Tables> = {
  [K in keyof Tables]: Tables[K] extends AnySQLiteTable
    ? TableApi<Serialized<InferSelectModel<Tables[K]>>, InferInsertModel<Tables[K]>>
    : never;
};

/** The app type constraint for {@link import("./client").createClient}. */
export type ClientApp = AnyAppDef;
