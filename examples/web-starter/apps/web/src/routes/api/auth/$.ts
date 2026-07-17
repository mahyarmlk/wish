import { createFileRoute } from "@tanstack/react-router";

async function handle({ request }: { request: Request }) {
  const { env } = await import("cloudflare:workers");
  const { createAuth } = await import("~/lib/auth");
  const auth = createAuth(env.DB, {
    BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: env.BETTER_AUTH_URL,
  });
  return auth.handler(request);
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: handle,
      POST: handle,
    },
  },
});
