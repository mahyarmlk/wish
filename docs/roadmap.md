# Roadmap

Ordered roughly by priority. Contributions welcome — see "good first issues"
at the bottom.

## v0.2 — hardening

- **Test suite**: vitest + `@cloudflare/vitest-pool-workers` for the runtime
  (actions, policies, storage flows, queue/cron dispatch), plus a codegen
  golden-file test against the starter manifest.
- **Kotlin SDK compile CI** (Gradle build of `sdks/kotlin` on every change).
- **OpenAPI export** from the manifest (`flarebase codegen --lang openapi`) so
  any REST tooling can consume the API; also gives a free Swagger UI.
- **Per-column policies** (field masking) on top of row policies.
- **OAuth + magic link recipes** in the starter (the Better-Auth config stubs
  are already in place — they need docs and smoke tests).

## v0.3 — Swift, properly

- Native **Swift client**: envelope transport, auth, storage, realtime via
  `URLSessionWebSocketTask`, generated from the manifest (models already emit).
- Alternative track: ship the Kotlin SDK to iOS via KMP and generate thin
  Swift wrappers (`SKIE`-style) for idiomatic `async/await`.
- Structured unions → Swift `enum` with associated values.

## v0.4 — developer experience

- **`flarebase dev` dashboard** (served from the worker in dev): action
  explorer with live invocation, table browser, job/workflow inspector,
  realtime monitor.
- **Optimistic updates + query cache** helpers in the TS client
  (`client.db.notes.useList()`-style hooks for React, kept framework-agnostic).
- **Offline queue** in the Kotlin SDK (persist mutations, replay on reconnect).

## Later / exploratory

- **Rate limiting** via a second Durable Object, exposed as
  `defineAction({ rateLimit: "100/min" })`.
- **Admin/impersonation** support in the auth layer.
- **Vectorize + Durable Object SQLite** as first-class bindings in `ctx`.
- **Zod 4 "mini" tree-shaking** evaluation for the client bundle.
- **Flutter SDK** generated from the same manifest (the IR is
  language-agnostic by design; Dart is a natural third emitter).

## Good first issues

- Swift emitter: discriminated unions → `enum` with payloads.
- Kotlin emitter: `sealed interface` option, KDoc from zod `.describe()`.
- Server: `GET /storage/files/<key>` range requests.
- Codegen: emit a machine-readable `api-diff` between two manifests.
- Docs: recipe guides (Resend email, Stripe webhooks via actions, Turnstile).
