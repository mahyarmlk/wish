import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Code, Output } from "~/components/Code";
import { listPosts, summarizePost } from "~/lib/flarebase.functions";

export const Route = createFileRoute("/_authenticated/ai")({
  loader: () => listPosts(),
  component: AiPage,
});

function AiPage() {
  const posts = Route.useLoaderData();
  const router = useRouter();
  const [summary, setSummary] = useState<unknown>();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSummarize(postId: string) {
    setPending(true);
    setError(null);
    try {
      setSummary(await summarizePost({ data: { postId } }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Summarize failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="page-title">Workers AI</h1>
      <p className="page-lead">
        Posts load via SSR. Summarize calls a server function → Flarebase action →{" "}
        <code className="mono">ctx.ai.run</code>.
      </p>

      <section className="panel">
        <Code>{`await client.actions.posts.summarize({ postId });`}</Code>
      </section>

      <section className="panel stack">
        <div className="row">
          <h2 style={{ margin: 0, flex: 1 }}>Your posts</h2>
          <button type="button" className="secondary" onClick={() => void router.invalidate()}>
            Refresh
          </button>
        </div>
        {error ? <p className="error">{error}</p> : null}
        <ul className="list">
          {posts.map((p) => (
            <li key={p.id} className="row" style={{ justifyContent: "space-between" }}>
              <div>
                <h3>{p.title}</h3>
                <p>{p.body.slice(0, 120) || "—"}</p>
              </div>
              <button type="button" disabled={pending} onClick={() => void onSummarize(p.id)}>
                Summarize
              </button>
            </li>
          ))}
        </ul>
        <Output value={summary} />
      </section>
    </>
  );
}
