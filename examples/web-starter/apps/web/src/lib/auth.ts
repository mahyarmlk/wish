/**
 * Better Auth for the TanStack Start app.
 *
 * Sessions live in the same D1 database as `apps/api`. Cookie handling uses the
 * official `tanstackStartCookies` plugin — no localStorage token hacks.
 *
 * The Flarebase Worker validates the same sessions via Bearer token
 * (`session.token`) when this app calls `/actions`, `/db`, etc.
 */
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { drizzle } from "drizzle-orm/d1";
import { account, session, user, verification } from "@flarebase/web-api/schema";

const authTables = { user, session, account, verification };

export function createAuth(db: D1Database, env: {
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL?: string;
}) {
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL ?? "http://localhost:3000",
    trustedOrigins: [env.BETTER_AUTH_URL ?? "http://localhost:3000"],
    database: drizzleAdapter(drizzle(db, { schema: authTables }), {
      provider: "sqlite",
    }),
    emailAndPassword: { enabled: true },
    plugins: [
      // Must be last — syncs Set-Cookie through TanStack Start's cookie APIs.
      tanstackStartCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
