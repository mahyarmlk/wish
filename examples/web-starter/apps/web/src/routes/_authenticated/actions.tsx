import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Code, Output } from "~/components/Code";
import { createPost, listPosts, removePost } from "~/lib/flarebase.functions";

export const Route = createFileRoute("/_authenticated/actions")({
  loader: () => listPosts(),
  component: ActionsPage,
});

function ActionsPage() {
  const posts = Route.useLoaderData();
  const router = useRouter();
  const [title, setTitle] = useState("Hello Flarebase");
  const [body, setBody] = useState("Created via a TanStack Start server function");
  const [isPublic, setIsPublic] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<unknown>();

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const post = await createPost({ data: { title, body, isPublic } });
      setLast(post);
      await router.invalidate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    }
  }

  async function onRemove(id: string) {
    setError(null);
    try {
      await removePost({ data: { id } });
      setLast({ deleted: id });
      await router.invalidate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  }

  return (
    <>
      <h1 className="page-title">Actions</h1>
      <p className="page-lead">
        SSR loader fetches posts through a server function that attaches your Better Auth session
        token to the Flarebase Worker client.
      </p>

      <section className="panel">
        <h2>Server function</h2>
        <Code>{`export const listPosts = createServerFn({ method: "GET" }).handler(async () => {
  const session = await readSession();
  const client = createClient<App>({
    url: env.FLAREBASE_URL,
    token: session.session.token,
  });
  return client.actions.posts.list({ limit: 50 });
});`}</Code>
      </section>

      <section className="panel stack">
        <h2>Try it</h2>
        <form className="stack" onSubmit={onCreate}>
          <label>
            Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} required />
          </label>
          <label>
            Body
            <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          <label className="row">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              style={{ width: "auto" }}
            />
            Public
          </label>
          {error ? <p className="error">{error}</p> : null}
          <button type="submit">Create post</button>
        </form>
        <Output value={last} />
        <ul className="list">
          {posts.map((p) => (
            <li key={p.id}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <div>
                  <h3>
                    {p.title}{" "}
                    <span className="pill muted">{p.isPublic ? "public" : "private"}</span>
                  </h3>
                  <p>{p.body || "—"}</p>
                </div>
                <button type="button" className="danger" onClick={() => void onRemove(p.id)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
