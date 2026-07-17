import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { createClient, type RealtimeEvent } from "@flarebase/client";
import type { App } from "@flarebase/web-api";
import { Code, Output } from "~/components/Code";
import { authClient } from "~/lib/auth-client";
import { apiUrl } from "~/lib/flarebase";

export const Route = createFileRoute("/_authenticated/realtime")({
  component: RealtimePage,
});

function RealtimePage() {
  const [events, setEvents] = useState<RealtimeEvent[]>([]);
  const [status, setStatus] = useState("connecting…");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let off = () => {};
    let socket: Awaited<ReturnType<ReturnType<typeof createClient<App>>["realtime"]["connect"]>> | undefined;
    let alive = true;

    void (async () => {
      const { data } = await authClient.getSession();
      const token = data?.session.token;
      if (!token) {
        setStatus("no session");
        return;
      }
      const client = createClient<App>({ url: apiUrl, token });
      try {
        const rt = await client.realtime.connect();
        if (!alive) {
          rt.close();
          return;
        }
        socket = rt;
        setStatus("connected — create a post on Actions");
        off = rt.subscribe("posts", (event) => {
          setEvents((prev) => [event, ...prev].slice(0, 20));
        });
      } catch (err) {
        setStatus("disconnected");
        setError(err instanceof Error ? err.message : "Connect failed");
      }
    })();

    return () => {
      alive = false;
      off();
      socket?.close();
    };
  }, []);

  return (
    <>
      <h1 className="page-title">Realtime</h1>
      <p className="page-lead">
        WebSocket channel after a ticket redeem. Auth uses your Better Auth session token.
      </p>

      <section className="panel">
        <h2>Client</h2>
        <Code>{`const rt = await client.realtime.connect();
rt.subscribe("posts", (event) => console.log(event));`}</Code>
      </section>

      <section className="panel stack">
        <p>
          Status: <span className="pill">{status}</span>
        </p>
        {error ? <p className="error">{error}</p> : null}
        <Output value={events.length ? events : "No events yet"} />
      </section>
    </>
  );
}
