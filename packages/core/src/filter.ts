/**
 * The portable filter DSL used by the auto-CRUD API (`client.db.<table>.list(...)`).
 * It is intentionally a small, serializable subset of drizzle expressions so
 * it can travel over JSON to the Worker, and maps naturally onto Kotlin/Swift builders.
 *
 * ```ts
 * await client.db.notes.list({
 *   where: {
 *     title: { like: "%edge%" },              // operator form
 *     isPublic: true,                          // shorthand for { eq: true }
 *     or: [{ ownerId: { eq: me } }, { isPublic: true }],
 *   },
 *   orderBy: { createdAt: "desc" },
 *   limit: 20,
 * });
 * ```
 */
export type ScalarFilter<T> =
  | T
  | {
      eq?: T;
      ne?: T;
      in?: T[];
      notIn?: T[];
      gt?: T;
      gte?: T;
      lt?: T;
      lte?: T;
      like?: T extends string ? string : never;
      isNull?: boolean;
    };

export type Where<Row> = {
  [K in keyof Row]?: ScalarFilter<NonNullable<Row[K]>>;
} & {
  and?: Where<Row>[];
  or?: Where<Row>[];
  not?: Where<Row>;
};

export type OrderBy<Row> = Partial<{ [K in keyof Row]: "asc" | "desc" }>;

export interface ListQuery<Row> {
  where?: Where<Row>;
  orderBy?: OrderBy<Row>;
  limit?: number;
  offset?: number;
}

export const MAX_LIMIT = 1000;
export const DEFAULT_LIMIT = 100;

/** Runtime operator whitelist, used by the server compiler. */
export const FILTER_OPERATORS = [
  "eq",
  "ne",
  "in",
  "notIn",
  "gt",
  "gte",
  "lt",
  "lte",
  "like",
  "isNull",
] as const;

export type FilterOperator = (typeof FILTER_OPERATORS)[number];
