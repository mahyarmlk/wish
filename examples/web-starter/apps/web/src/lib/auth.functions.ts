import { createServerFn } from "@tanstack/react-start";

async function loadSession() {
  const { getRequestHeaders } = await import("@tanstack/react-start/server");
  const { env } = await import("cloudflare:workers");
  const { createAuth } = await import("~/lib/auth");
  const auth = createAuth(env.DB, {
    BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: env.BETTER_AUTH_URL,
  });
  return auth.api.getSession({ headers: getRequestHeaders() });
}

/** Current Better Auth session (cookie), or null. Safe for SSR `beforeLoad`. */
export const getSession = createServerFn({ method: "GET" }).handler(async () => {
  return loadSession();
});

/** Throws if there is no session — use inside protected server functions. */
export const ensureSession = createServerFn({ method: "GET" }).handler(async () => {
  const session = await loadSession();
  if (!session) throw new Error("Unauthorized");
  return session;
});
