import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@flarebase/client";
import type { App } from "@flarebase/web-api";

async function client() {
  const { getRequestHeaders } = await import("@tanstack/react-start/server");
  const { env } = await import("cloudflare:workers");
  const { createAuth } = await import("~/lib/auth");
  const auth = createAuth(env.DB, {
    BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: env.BETTER_AUTH_URL,
  });
  const session = await auth.api.getSession({ headers: getRequestHeaders() });
  if (!session) throw new Error("Unauthorized");
  return createClient<App>({
    url: env.FLAREBASE_URL ?? "http://localhost:8787",
    token: session.session.token,
  });
}

export const listPosts = createServerFn({ method: "GET" }).handler(async () => {
  return (await client()).actions.posts.list({ limit: 50 });
});

export const listPublicPosts = createServerFn({ method: "GET" }).handler(async () => {
  return (await client()).db.posts.list({
    where: { isPublic: true },
    orderBy: { createdAt: "desc" },
    limit: 20,
  });
});

export const createPost = createServerFn({ method: "POST" })
  .validator((data: { title: string; body: string; isPublic: boolean }) => data)
  .handler(async ({ data }) => {
    return (await client()).actions.posts.create(data);
  });

export const removePost = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    return (await client()).actions.posts.remove(data);
  });

export const summarizePost = createServerFn({ method: "POST" })
  .validator((data: { postId: string }) => data)
  .handler(async ({ data }) => {
    return (await client()).actions.posts.summarize(data);
  });

export const enqueueDigest = createServerFn({ method: "POST" }).handler(async () => {
  return (await client()).actions.posts.enqueueDigest({});
});

export const listFiles = createServerFn({ method: "GET" }).handler(async () => {
  return (await client()).actions.files.list({ limit: 20 });
});
