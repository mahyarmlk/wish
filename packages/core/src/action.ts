import type { z } from "zod";

/**
 * Auth requirement for an action.
 *  - `"required"` (default): a valid session is mandatory, `ctx.auth` is non-null.
 *  - `"public"`:   no session needed; `ctx.auth` may be null.
 *  - `"optional"`: session is resolved when present, anonymous callers are allowed.
 */
export type AuthMode = "required" | "public" | "optional";

/**
 * A single unit of custom backend logic. Created with {@link defineAction}.
 *
 * The type parameters are the whole game for end-to-end type safety:
 *  - `I`   zod schema for the input  -> TypeScript client infers `z.input<I>`,
 *          codegen emits Kotlin/Swift input models from the same schema.
 *  - `O`   optional zod schema for the output -> precise generated models.
 *  - `R`   inferred handler return type -> the TS client result type.
 *  - `Ctx` the app's action context, bound once via `defineAction<Ctx>()`.
 */
export interface ActionDef<
  I extends z.ZodTypeAny = z.ZodTypeAny,
  O extends z.ZodTypeAny | undefined = z.ZodTypeAny | undefined,
  R = unknown,
  Ctx = unknown,
> {
  readonly input: I;
  readonly output?: O;
  readonly auth: AuthMode;
  readonly handler: (ctx: Ctx, input: z.output<I>) => R;
  /** Brand used by the client to distinguish actions from nested groups. */
  readonly __flarebase: "action";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyActionDef = ActionDef<any, any, any, any>;

/** Actions are organized as a nested tree; the leaf path becomes the RPC name ("notes.create"). */
export interface ActionTree {
  [key: string]: AnyActionDef | ActionTree;
}

export function isActionDef(value: unknown): value is AnyActionDef {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { __flarebase?: unknown }).__flarebase === "action"
  );
}

/** Flatten a nested action tree into `Map<"group.name", ActionDef>`. */
export function flattenActions(tree: ActionTree, prefix = ""): Map<string, AnyActionDef> {
  const out = new Map<string, AnyActionDef>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isActionDef(value)) out.set(path, value);
    else if (typeof value === "object" && value !== null) {
      for (const [p, def] of flattenActions(value as ActionTree, path)) out.set(p, def);
    }
  }
  return out;
}

/**
 * Create the action factory for your app. Curried so you bind your context
 * type once and never repeat it:
 *
 * ```ts
 * // context.ts
 * export type Ctx = ActionContext<Env, typeof tables, typeof jobSchemas>;
 *
 * // actions/notes.ts
 * const action = defineAction<Ctx>();
 *
 * export const create = action({
 *   input: z.object({ title: z.string().min(1) }),
 *   output: noteSchema,                      // optional, but required for precise Kotlin/Swift models
 *   handler: async (ctx, input) => {
 *     const auth = ctx.requireAuth();        // typed session, throws UNAUTHORIZED when missing
 *     // ctx.db / ctx.kv / ctx.bucket / ctx.ai / ctx.jobs / ctx.workflows / ctx.realtime ...
 *     return row;
 *   },
 * });
 * ```
 */
export function defineAction<Ctx>() {
  function define<I extends z.ZodTypeAny, O extends z.ZodTypeAny>(def: {
    input: I;
    output: O;
    auth?: AuthMode;
    handler: (ctx: Ctx, input: z.output<I>) => z.output<O> | Promise<z.output<O>>;
  }): ActionDef<I, O, z.output<O> | Promise<z.output<O>>, Ctx>;
  function define<I extends z.ZodTypeAny, R>(def: {
    input: I;
    auth?: AuthMode;
    handler: (ctx: Ctx, input: z.output<I>) => R;
  }): ActionDef<I, undefined, R, Ctx>;
  function define(def: {
    input: z.ZodTypeAny;
    output?: z.ZodTypeAny;
    auth?: AuthMode;
    handler: (ctx: Ctx, input: never) => unknown;
  }): AnyActionDef {
    return { auth: "required", ...def, __flarebase: "action" } as AnyActionDef;
  }
  return define;
}
