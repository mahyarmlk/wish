import { betterAuth, type BetterAuthOptions, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/d1";
import type { AnyAppDef, AuthSession } from "@flarebase/core";

/** Minimal env surface the auth layer needs. */
export interface AuthEnv {
  DB: D1Database;
  BETTER_AUTH_SECRET?: string;
  APP_URL?: string;
  /** Comma-separated list of extra browser origins allowed to call auth. */
  TRUSTED_ORIGINS?: string;
}

/**
 * Runtime auth overrides passed to `createWorker(app, { auth })`.
 * Use this to attach any Better Auth plugin (2FA, organization, magic link, …)
 * or merge additional `betterAuth()` options. `database` / `baseURL` stay owned
 * by Flarebase so D1 + Worker routing stay consistent.
 */
export interface AuthRuntimeOptions {
  /**
   * Extra Better Auth plugins. Appended after Flarebase defaults
   * (bearer, unless `bearer: false`).
   */
  plugins?: BetterAuthPlugin[];
  /**
   * Merged into `betterAuth({...})`. Cannot override `database` or `baseURL`
   * (those are derived from the Worker env / request).
   */
  options?: Omit<BetterAuthOptions, "database" | "baseURL">;
  /** Include the bearer plugin for native SDKs. Default: true. */
  bearer?: boolean;
}

/**
 * The slice of the Better-Auth instance the runtime uses, typed structurally
 * so we are not coupled to Better-Auth's internal generic parameter inference.
 */
export interface AuthInstance {
  handler: (request: Request) => Promise<Response> | Response;
  api: {
    getSession: (args: { headers: Headers }) => Promise<{
      session: { id: string; token: string; userId: string; expiresAt: Date };
      user: {
        id: string;
        email: string;
        name?: string | null;
        emailVerified?: boolean;
        image?: string | null;
      };
    } | null>;
  };
}

const authCache = new WeakMap<object, Map<string, AuthInstance>>();

function splitOrigins(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getAuthInstance(
  app: AnyAppDef,
  env: AuthEnv,
  origin: string,
  runtime: AuthRuntimeOptions = {},
): AuthInstance {
  let byOrigin = authCache.get(env as object);
  if (!byOrigin) {
    byOrigin = new Map();
    authCache.set(env as object, byOrigin);
  }

  const baseURL = env.APP_URL ?? origin;
  const trustedOrigins = [
    baseURL,
    origin,
    ...(app.auth?.trustedOrigins ?? []),
    ...splitOrigins(env.TRUSTED_ORIGINS),
    ...((runtime.options?.trustedOrigins as string[] | undefined) ?? []),
  ];

  const useBearer = runtime.bearer ?? app.auth?.bearer !== false;
  const plugins: BetterAuthPlugin[] = [
    ...(useBearer ? [bearer()] : []),
    ...(runtime.plugins ?? []),
    ...((runtime.options?.plugins as BetterAuthPlugin[] | undefined) ?? []),
  ];

  const cacheKey = JSON.stringify({
    baseURL,
    trustedOrigins: [...new Set(trustedOrigins)].sort(),
    bearer: useBearer,
    pluginCount: plugins.length,
    optionKeys: Object.keys(runtime.options ?? {}).sort(),
  });
  const cached = byOrigin.get(cacheKey);
  if (cached) return cached;

  const db = drizzle(env.DB, { schema: app.schema.tables });
  const userOptions = runtime.options ?? {};
  const {
    plugins: _ignorePlugins,
    trustedOrigins: _ignoreOrigins,
    emailAndPassword: userEmailAndPassword,
    secret: userSecret,
    ...restOptions
  } = userOptions;

  const auth = betterAuth({
    ...restOptions,
    secret: userSecret ?? env.BETTER_AUTH_SECRET,
    baseURL,
    trustedOrigins: [...new Set(trustedOrigins)],
    database: drizzleAdapter(db, { provider: "sqlite" }),
    emailAndPassword: userEmailAndPassword ?? {
      enabled: app.auth?.emailAndPassword !== false,
    },
    plugins,
  });

  const instance = auth as unknown as AuthInstance;
  byOrigin.set(cacheKey, instance);
  return instance;
}

export async function resolveSession(
  auth: AuthInstance,
  headers: Headers,
): Promise<AuthSession | null> {
  try {
    const result = await auth.api.getSession({ headers });
    if (!result || !result.session || !result.user) return null;
    return {
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name ?? null,
        emailVerified: Boolean(result.user.emailVerified),
        image: result.user.image ?? null,
      },
      session: {
        id: result.session.id,
        token: result.session.token,
        userId: result.session.userId,
        expiresAt: result.session.expiresAt,
      },
    };
  } catch (err) {
    console.error("[flarebase] session resolution failed:", err);
    return null;
  }
}
