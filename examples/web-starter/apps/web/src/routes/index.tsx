import { Link, createFileRoute } from "@tanstack/react-router";
import { Code } from "~/components/Code";

export const Route = createFileRoute("/")({
  component: OverviewPage,
});

function OverviewPage() {
  const { session } = Route.useRouteContext();

  return (
    <>
      <h1 className="page-title">Flarebase playground</h1>
      <p className="page-lead">
        TanStack Start + Flarebase Worker. Auth uses Better Auth cookies (
        <code className="mono">tanstackStartCookies</code>
        ). Data calls go to the Worker with the session token — the same pattern as Next.js + a BaaS
        API.
      </p>

      <section className="panel">
        <h2>Session (SSR)</h2>
        <p>
          Root <code className="mono">beforeLoad</code> reads the Better Auth cookie on the server.
          Current user:{" "}
          <strong>{session?.user.email ?? "signed out"}</strong>
        </p>
      </section>

      <div className="feature-grid">
        <Link className="feature-card" to="/auth" search={{}}>
          <strong>Auth</strong>
          <span>Better Auth + tanstackStartCookies</span>
        </Link>
        <Link className="feature-card" to="/actions">
          <strong>Actions</strong>
          <span>Typed RPC via server functions</span>
        </Link>
        <Link className="feature-card" to="/database">
          <strong>Auto-CRUD</strong>
          <span>client.db with SQL policies</span>
        </Link>
        <Link className="feature-card" to="/storage">
          <strong>Storage</strong>
          <span>R2 uploads</span>
        </Link>
        <Link className="feature-card" to="/realtime">
          <strong>Realtime</strong>
          <span>Durable Object WebSockets</span>
        </Link>
        <Link className="feature-card" to="/ai">
          <strong>Workers AI</strong>
          <span>Edge models from actions</span>
        </Link>
        <Link className="feature-card" to="/jobs">
          <strong>Jobs & Cron</strong>
          <span>Typed Queues</span>
        </Link>
      </div>

      <section className="panel">
        <h2>How auth is wired</h2>
        <Code>{`// apps/web — Better Auth (cookies, SSR)
plugins: [tanstackStartCookies()]

// apps/api — Flarebase Worker validates the same D1 sessions
Authorization: Bearer <session.token>

// Any Better Auth plugin on the Worker:
createWorker(app, {
  auth: { plugins: [twoFactor(), organization(), /* … */] },
})`}</Code>
      </section>
    </>
  );
}
