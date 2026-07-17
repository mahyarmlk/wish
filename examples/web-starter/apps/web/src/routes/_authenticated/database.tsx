import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Code, Output } from "~/components/Code";
import { listPublicPosts } from "~/lib/flarebase.functions";

export const Route = createFileRoute("/_authenticated/database")({
  loader: () => listPublicPosts(),
  component: DatabasePage,
});

function DatabasePage() {
  const rows = Route.useLoaderData();
  const router = useRouter();

  return (
    <>
      <h1 className="page-title">Auto-CRUD</h1>
      <p className="page-lead">
        <code className="mono">client.db.posts.list</code> with SQL-side policies from{" "}
        <code className="mono">schema.ts</code>. Loaded on the server for this page.
      </p>

      <section className="panel">
        <h2>What runs in the loader</h2>
        <Code>{`await client.db.posts.list({
  where: { isPublic: true },
  orderBy: { createdAt: "desc" },
  limit: 20,
});`}</Code>
      </section>

      <section className="panel stack">
        <div className="row">
          <h2 style={{ margin: 0, flex: 1 }}>Public posts</h2>
          <button type="button" className="secondary" onClick={() => void router.invalidate()}>
            Refresh
          </button>
        </div>
        <Output value={rows} />
      </section>
    </>
  );
}
