import { createClient } from "@flarebase/client";
import type { App } from "@flarebase/web-api";

const fallbackUrl = import.meta.env.VITE_FLAREBASE_URL ?? "http://localhost:8787";

/**
 * Typed Flarebase data client.
 *
 * Web auth is Better Auth cookies (see `auth-client.ts`). When calling the API
 * Worker on another origin, pass the session token from Better Auth:
 *
 *   createFlarebaseClient(session.session.token)
 */
export function createFlarebaseClient(token?: string | null) {
  return createClient<App>({
    url: fallbackUrl,
    token: token ?? null,
  });
}

export type { App };
export const apiUrl = fallbackUrl;
