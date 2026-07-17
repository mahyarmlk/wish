import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Code, Output } from "~/components/Code";
import { enqueueDigest } from "~/lib/flarebase.functions";

export const Route = createFileRoute("/_authenticated/jobs")({
  component: JobsPage,
});

function JobsPage() {
  const [out, setOut] = useState<unknown>();
  const [error, setError] = useState<string | null>(null);

  async function onEnqueue() {
    setError(null);
    try {
      setOut(await enqueueDigest());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enqueue failed");
    }
  }

  return (
    <>
      <h1 className="page-title">Jobs & Cron</h1>
      <p className="page-lead">
        Server function enqueues <code className="mono">posts.digest</code> on the Worker. Watch
        the API terminal for <code className="mono">[jobs]</code> logs.
      </p>

      <section className="panel">
        <Code>{`await client.actions.posts.enqueueDigest({});
// cron locally:
// curl "http://localhost:8787/cdn-cgi/handler/scheduled"`}</Code>
      </section>

      <section className="panel stack">
        {error ? <p className="error">{error}</p> : null}
        <button type="button" onClick={() => void onEnqueue()}>
          Enqueue digest
        </button>
        <Output value={out} />
      </section>
    </>
  );
}
