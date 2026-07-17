import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, type ChangeEvent } from "react";
import { createClient } from "@flarebase/client";
import type { App } from "@flarebase/web-api";
import { Code, Output } from "~/components/Code";
import { authClient } from "~/lib/auth-client";
import { apiUrl } from "~/lib/flarebase";
import { listFiles } from "~/lib/flarebase.functions";

export const Route = createFileRoute("/_authenticated/storage")({
  loader: () => listFiles(),
  component: StoragePage,
});

function StoragePage() {
  const files = Route.useLoaderData();
  const router = useRouter();
  const [out, setOut] = useState<unknown>();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPending(true);
    setError(null);
    try {
      const { data: session } = await authClient.getSession();
      const token = session?.session.token;
      if (!token) throw new Error("No session");
      const client = createClient<App>({ url: apiUrl, token });
      const uploaded = await client.storage.upload(file, {
        contentType: file.type || "application/octet-stream",
      });
      const row = await client.actions.files.register({
        key: uploaded.key,
        contentType: uploaded.contentType,
        size: uploaded.size,
      });
      setOut({ uploaded, registered: row });
      await router.invalidate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="page-title">Storage (R2)</h1>
      <p className="page-lead">
        File list is SSR-loaded. Uploads run in the browser with the Better Auth session token
        passed to <code className="mono">createClient</code>.
      </p>

      <section className="panel">
        <h2>Pattern</h2>
        <Code>{`const { data } = await authClient.getSession();
const client = createClient<App>({
  url: import.meta.env.VITE_FLAREBASE_URL,
  token: data.session.token,
});
await client.storage.upload(file);`}</Code>
      </section>

      <section className="panel stack">
        <h2>Try it</h2>
        <label>
          Choose a file
          <input type="file" onChange={(e) => void onFile(e)} disabled={pending} />
        </label>
        {pending ? <p className="ok">Uploading…</p> : null}
        {error ? <p className="error">{error}</p> : null}
        <Output value={out ?? files} />
      </section>
    </>
  );
}
