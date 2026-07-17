import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Code, Output } from "~/components/Code";
import { authClient } from "~/lib/auth-client";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    ...(typeof search.redirect === "string" ? { redirect: search.redirect } : {}),
  }),
  beforeLoad: async ({ context, search }) => {
    if (context.session) {
      throw redirect({ to: search.redirect || "/actions" });
    }
  },
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { redirect: redirectTo } = Route.useSearch();
  const [mode, setMode] = useState<"signin" | "signup">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>();
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      if (mode === "signup") {
        const res = await authClient.signUp.email({
          email,
          password,
          name: name || email.split("@")[0]!,
        });
        if (res.error) throw new Error(res.error.message || "Sign up failed");
        setResult({ ok: true, user: res.data?.user.email });
      } else {
        const res = await authClient.signIn.email({ email, password });
        if (res.error) throw new Error(res.error.message || "Sign in failed");
        setResult({ ok: true, user: res.data?.user.email });
      }
      // Soft-nav into the app; cookies are already set by Better Auth.
      await navigate({ to: redirectTo && redirectTo.startsWith("/") ? redirectTo : "/actions" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="page-title">Auth</h1>
      <p className="page-lead">
        Cookie sessions via Better Auth + <code className="mono">tanstackStartCookies</code>. The
        handler lives at <code className="mono">/api/auth/*</code> in this Start app (same pattern
        as the official TanStack integration). D1 tables are shared with the Flarebase Worker.
      </p>

      <section className="panel">
        <h2>What you call</h2>
        <Code>{`import { authClient } from "~/lib/auth-client";

await authClient.signUp.email({ email, password, name });
await authClient.signIn.email({ email, password });
await authClient.signOut();

// SSR (server function):
const session = await getSession();`}</Code>
      </section>

      <section className="panel stack">
        <h2>Try it</h2>
        <form className="stack" onSubmit={onSubmit}>
          {mode === "signup" ? (
            <label>
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          ) : null}
          <label>
            Email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            Password
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error ? <p className="error">{error}</p> : null}
          <div className="row">
            <button type="submit" disabled={pending}>
              {pending ? "Working…" : mode === "signup" ? "Sign up" : "Sign in"}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
            >
              Switch to {mode === "signin" ? "sign up" : "sign in"}
            </button>
          </div>
        </form>
        <Output value={result} />
      </section>
    </>
  );
}
