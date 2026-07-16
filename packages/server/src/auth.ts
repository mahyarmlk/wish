import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/d1";
import type { AnyAppDef, AuthSession } from "@flarebase/core";

/** Minimal env surface the auth layer needs. */
export interface AuthEnv {
  DB: D1Database;
  BETTER_AUTH_SECRET?: string;
  APP_URL?: string;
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

/**
 * Better-Auth instances are expensive to build; cache one per (env, origin).
 * The Worker isolate reuses them across requests.
 */
const authCache = new WeakMap<object, Map<string, AuthInstance>>();

export function getAuthInstance(app: AnyAppDef, env: AuthEnv, origin: string): AuthInstance {
  let byOrigin = authCache.get(env as object);
  if (!byOrigin) {
    byOrigin = new Map();
    authCache.set(env as object, byOrigin);
  }
  const baseURL = env.APP_URL ?? origin;
  const cached = byOrigin.get(baseURL);
  if (cached) return cached;

  const db = drizzle(env.DB, { schema: app.schema.tables });
  const auth = betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL,
    trustedOrigins: [baseURL],
    database: drizzleAdapter(db, { provider: "sqlite" }),
    emailAndPassword: { enabled: app.auth?.emailAndPassword !== false },
    plugins: [
      // Bearer tokens for native/mobile clients (Kotlin, Swift); cookies keep
      // working for browsers at the same time.
      bearer(),
      // --- enable more providers as needed ---------------------------------
      // magicLink({ sendMagicLink: async ({ email, url }) => { ... } }),
      // anonymous(),
    ],
    // socialProviders: {
    //   github: { clientId: env.GITHUB_CLIENT_ID!, clientSecret: env.GITHUB_CLIENT_SECRET! },
    //   google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! },
    // },
  });
  const instance = auth as unknown as AuthInstance;
  byOrigin.set(baseURL, instance);
  return instance;
}

/**
 * Resolve the session for a request. The bearer plugin makes Better-Auth read
 * `Authorization: Bearer <token>` in addition to cookies, so the same code path
 * serves browsers, the TS client and the Kotlin/Swift SDKs.
 */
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
