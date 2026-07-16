import type { Hono } from "hono";
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  inArray,
  isNull,
  isNotNull,
  like,
  lt,
  lte,
  ne,
  not,
  notInArray,
  or,
  type SQL,
} from "drizzle-orm";
import type { AnySQLiteTable, SQLiteColumn } from "drizzle-orm/sqlite-core";
import {
  DEFAULT_LIMIT,
  FILTER_OPERATORS,
  FlarebaseError,
  MAX_LIMIT,
  type AnyAppDef,
  type AuthSession,
  type FilterOperator,
  type PolicyContext,
  type TablePolicy,
} from "@flarebase/core";
import { drizzle } from "drizzle-orm/d1";
import { jsonError, jsonOk, readJsonBody } from "../http";

export interface CrudRouteDeps {
  getSession: (headers: Headers, env: unknown) => Promise<AuthSession | null>;
}

type WhereInput = Record<string, unknown>;

/**
 * Auto-CRUD API: POST /db/<table>/<list|insert|update|delete>
 *
 * Every operation requires a matching table policy (`defineSchema({ policies })`);
 * tables without a policy are not reachable here at all (secure by default).
 * Row-level policies are compiled into the same SQL `WHERE` clause as the
 * client filter, so enforcement happens inside D1 — never in JS after the fact.
 */
export function registerCrudRoutes(hono: Hono, app: AnyAppDef, deps: CrudRouteDeps): void {
  hono.post("/db/:table/:op", async (c) => {
    try {
      const tableName = c.req.param("table");
      const op = c.req.param("op") as "list" | "insert" | "update" | "delete";
      const table = app.schema.tables[tableName];
      if (!table) throw new FlarebaseError("NOT_FOUND", `Unknown table "${tableName}"`);
      if (!["list", "insert", "update", "delete"].includes(op)) {
        throw new FlarebaseError("NOT_FOUND", `Unknown operation "${op}"`);
      }

      const policy = app.schema.policies?.[tableName];
      const auth = await deps.getSession(c.req.raw.headers, c.env);
      const pctx: PolicyContext = { auth };
      const body = (await readJsonBody(c.req.raw).catch(() => ({}))) as Record<string, unknown>;

      const db = drizzle((c.env as { DB: D1Database }).DB, { schema: app.schema.tables });
      const columns = getTableColumns(table);

      switch (op) {
        case "list": {
          const policySql = requirePolicy(policy, "select", tableName)(pctx);
          const filterSql = compileWhere(columns, (body.where ?? {}) as WhereInput);
          const limit = clampLimit(body.limit);
          const offset = typeof body.offset === "number" ? Math.max(0, body.offset) : 0;
          const rows = await db
            .select()
            .from(table)
            .where(and(policySql, filterSql))
            .orderBy(...compileOrderBy(columns, body.orderBy))
            .limit(limit)
            .offset(offset);
          return jsonOk(rows);
        }
        case "insert": {
          const check = requireInsertPolicy(policy, tableName);
          const values = Array.isArray(body.values) ? body.values : [body.values];
          if (values.length === 0 || values.some((v) => typeof v !== "object" || v === null)) {
            throw new FlarebaseError("BAD_REQUEST", "insert expects `values` (object or object[])");
          }
          for (const row of values as Record<string, unknown>[]) {
            assertKnownColumns(columns, row);
            const verdict = check(pctx, row);
            if (verdict === false) {
              throw new FlarebaseError("FORBIDDEN", `Insert into "${tableName}" denied by policy`);
            }
          }
          const rows = (await db
            .insert(table)
            .values(values as never)
            .returning()) as unknown[];
          return jsonOk(Array.isArray(body.values) ? rows : rows[0]);
        }
        case "update": {
          const policySql = requirePolicy(policy, "update", tableName)(pctx);
          const set = (body.set ?? {}) as Record<string, unknown>;
          assertKnownColumns(columns, set);
          const filterSql = compileWhere(columns, (body.where ?? {}) as WhereInput);
          const rows = await db
            .update(table)
            .set(set)
            .where(and(policySql, filterSql))
            .returning();
          return jsonOk(rows);
        }
        case "delete": {
          const policySql = requirePolicy(policy, "delete", tableName)(pctx);
          const filterSql = compileWhere(columns, (body.where ?? {}) as WhereInput);
          const rows = await db
            .delete(table)
            .where(and(policySql, filterSql))
            .returning();
          return jsonOk(rows);
        }
      }
    } catch (err) {
      return jsonError(err);
    }
  });
}

function requirePolicy(
  policy: TablePolicy | undefined,
  op: "select" | "update" | "delete",
  table: string,
): NonNullable<TablePolicy["select"]> {
  const fn = policy?.[op];
  if (!fn) {
    throw new FlarebaseError(
      "FORBIDDEN",
      `Table "${table}" has no "${op}" policy — direct client access is denied. ` +
        `Add one in defineSchema({ policies }) or go through an action instead.`,
    );
  }
  return fn;
}

function requireInsertPolicy(
  policy: TablePolicy | undefined,
  table: string,
): NonNullable<TablePolicy["insert"]> {
  const fn = policy?.insert;
  if (!fn) {
    throw new FlarebaseError(
      "FORBIDDEN",
      `Table "${table}" has no "insert" policy — direct client access is denied.`,
    );
  }
  return fn;
}

function assertKnownColumns(
  columns: Record<string, SQLiteColumn>,
  values: Record<string, unknown>,
): void {
  for (const key of Object.keys(values)) {
    if (!(key in columns)) {
      throw new FlarebaseError("BAD_REQUEST", `Unknown column "${key}"`);
    }
  }
}

function clampLimit(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) return DEFAULT_LIMIT;
  return Math.min(Math.max(1, Math.floor(value)), MAX_LIMIT);
}

function compileOrderBy(columns: Record<string, SQLiteColumn>, input: unknown): SQL[] {
  if (typeof input !== "object" || input === null) return [];
  const out: SQL[] = [];
  for (const [key, dir] of Object.entries(input as Record<string, unknown>)) {
    const col = columns[key];
    if (!col) throw new FlarebaseError("BAD_REQUEST", `Unknown column "${key}" in orderBy`);
    if (dir === "asc") out.push(asc(col));
    else if (dir === "desc") out.push(desc(col));
    else throw new FlarebaseError("BAD_REQUEST", `orderBy.${key} must be "asc" or "desc"`);
  }
  return out;
}

/** Compile the portable filter DSL into a drizzle SQL fragment. */
export function compileWhere(
  columns: Record<string, SQLiteColumn>,
  where: WhereInput,
): SQL | undefined {
  const parts: (SQL | undefined)[] = [];

  for (const [key, value] of Object.entries(where)) {
    if (key === "and") {
      const list = expectArray(value, "and").map((w) => compileWhere(columns, w as WhereInput));
      parts.push(and(...list));
      continue;
    }
    if (key === "or") {
      const list = expectArray(value, "or").map((w) => compileWhere(columns, w as WhereInput));
      parts.push(or(...list));
      continue;
    }
    if (key === "not") {
      const inner = compileWhere(columns, value as WhereInput);
      parts.push(inner ? not(inner) : undefined);
      continue;
    }

    const col = columns[key];
    if (!col) throw new FlarebaseError("BAD_REQUEST", `Unknown column "${key}" in where`);
    parts.push(compileScalar(col, key, value));
  }

  return and(...parts);
}

function compileScalar(col: SQLiteColumn, key: string, value: unknown): SQL {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return eq(col, value as never);
  }
  const ops = value as Record<string, unknown>;
  const parts: SQL[] = [];
  for (const [opRaw, operand] of Object.entries(ops)) {
    const op = opRaw as FilterOperator;
    if (!FILTER_OPERATORS.includes(op)) {
      throw new FlarebaseError("BAD_REQUEST", `Unknown operator "${opRaw}" on column "${key}"`);
    }
    switch (op) {
      case "eq":
        parts.push(eq(col, operand as never));
        break;
      case "ne":
        parts.push(ne(col, operand as never));
        break;
      case "in":
        parts.push(inArray(col, expectArray(operand, "in") as never[]));
        break;
      case "notIn":
        parts.push(notInArray(col, expectArray(operand, "notIn") as never[]));
        break;
      case "gt":
        parts.push(gt(col, operand as never));
        break;
      case "gte":
        parts.push(gte(col, operand as never));
        break;
      case "lt":
        parts.push(lt(col, operand as never));
        break;
      case "lte":
        parts.push(lte(col, operand as never));
        break;
      case "like":
        parts.push(like(col, String(operand)));
        break;
      case "isNull":
        parts.push(operand ? isNull(col) : isNotNull(col));
        break;
    }
  }
  const combined = and(...parts);
  if (!combined) throw new FlarebaseError("BAD_REQUEST", `Empty filter on column "${key}"`);
  return combined;
}

function expectArray(value: unknown, name: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new FlarebaseError("BAD_REQUEST", `"${name}" expects an array`);
  }
  return value;
}

/** Keep the unused-import contract explicit for table typing in this module. */
export type { AnySQLiteTable };
