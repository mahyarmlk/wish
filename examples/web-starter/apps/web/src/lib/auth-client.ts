import { createAuthClient } from "better-auth/react";

/**
 * Browser auth client. Talks to `/api/auth/*` on this Start origin
 * (see `routes/api/auth/$.ts`), which runs Better Auth with cookie sessions.
 */
export const authClient = createAuthClient();
