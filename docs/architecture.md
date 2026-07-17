# Flarebase architecture

This document explains how the pieces fit together and why the key decisions
were made. Read it before contributing.

## 1. The single artifact

Everything flows from one value: the app definition returned by `defineApp()`.

```
schema.ts ─┐
actions/* ─┤
jobs.ts ───┼─► app.ts = defineApp({...}) ─┬─► createWorker(app)   → Worker runtime
workflows ─┤                              ├─► type App            → TS client inference
crons.ts ──┘                              └─► buildManifest(app)  → Kotlin/Swift codegen
```

The app object is deliberately **plain data + closures**: no decorators, no
module system, no container. That is what lets the same file be (a) executed
by the Worker, (b) imported as a type, and (c) walked by codegen in plain Node.

## 2. Request lifecycle

```
client ──HTTP──► Worker fetch (Hono)
                   ├─ /api/auth/*       → Better-Auth handler (bearer plugin)
                   ├─ /actions/<name>   → session → zod input parse → ctx → handler
                   │                      → (dev) output re-validation → envelope
                   ├─ /db/<table>/<op>  → session → policy SQL + filter DSL → Drizzle → D1
                   ├─ /storage/*        → upload grants (KV) / R2 streaming
                   ├─ /realtime/ticket  → one-time ticket (KV, 60s)
                   ├─ /realtime/ws      → forwarded to RealtimeGateway DO
                   └─ /health           → liveness
```

### Envelope protocol

Every JSON endpoint answers:

```jsonc
// success
{ "ok": true,  "data": <T> }
// failure
{ "ok": false, "error": { "code": "VALIDATION", "message": "...", "details": { "issues": [...] } } }
```

Codes: `BAD_REQUEST · UNAUTHORIZED · FORBIDDEN · NOT_FOUND · CONFLICT ·
VALIDATION · RATE_LIMITED · INTERNAL`, mapped to HTTP 400/401/403/404/409/422/
429/500. TS and Kotlin clients unwrap `data` or raise a native exception with
the same code (`FlarebaseClientError` / `FlarebaseException`).

### Serialization

JSON with these mappings (type-level: `Serialized<T>` in core, so the TS
client sees exactly what the runtime sends):

| runtime | wire |
|---|---|
| `Date` | ISO-8601 string |
| `bigint` | decimal string |
| `Uint8Array` | base64 string |
| `Map` | plain object |
| functions | dropped |

## 3. Auth

Better-Auth with the Drizzle adapter over D1. The `bearer()` plugin is enabled
by default (native SDKs). **Any Better Auth plugin** can be attached from
`worker.ts`:

```ts
createWorker(app, {
  auth: {
    plugins: [/* magicLink, twoFactor, organization, … */],
    options: { socialProviders: { /* … */ } },
  },
});
```

Web apps (see `examples/web-starter`) should use Better Auth’s TanStack Start
integration (`tanstackStartCookies` + `/api/auth/$`) with cookie sessions, then
pass `session.token` as Bearer when calling the Worker from another origin.

- Session resolution happens once per request and is cached per isolate;
  the Better-Auth instance itself is cached per (env, origin).
- The auth tables (`user`, `session`, `account`, `verification`) live in your
  ordinary drizzle schema — one migration story, one source of truth. They
  have **no CRUD policies**, so they are unreachable through `/db/*`.

## 4. The policy engine (auto-CRUD)

`client.db.<table>.*` compiles two things into one SQL statement inside D1:

1. the **table policy** from `defineSchema({ policies })` — mandatory; a table
   without a policy for that operation is denied (secure by default);
2. the portable **filter DSL** (`Where<Row>`: `eq/ne/in/gt/gte/lt/lte/like/
   isNull` + `and/or/not`), whitelisted against `getTableColumns`.

Because enforcement is SQL-side, there is no "forgot to filter" class of bug.
Actions bypass policies intentionally — `ctx.db` is the trusted escape hatch,
like service-role access in Supabase.

## 5. Realtime

```
client ──POST /realtime/ticket (bearer)──► KV: ticket → userId (TTL 60s)
client ──wss /realtime/ws?ticket= ──► DO redeems ticket (one-time) ──► 101 upgrade
action ──ctx.realtime.publish(...)──► stub.fetch /publish ──► DO fans out
```

- The Durable Object uses the **WebSocket Hibernation API**
  (`ctx.acceptWebSocket`), so idle sockets cost no DO wall-time; subscription
  state lives in `serializeAttachment`.
- Tickets instead of tokens-on-the-socket: the DO never has to understand the
  auth schema, and websocket URLs never carry reusable credentials.
- Sharding: `ctx.realtime.publish(..., { shard })` and `connect({ shard })`
  route to per-tenant/room DO instances; default is a single "global" gateway.

## 6. Jobs, Workflows, Cron

| Primitive | Producer | Consumer | Guarantees |
|---|---|---|---|
| Jobs (Queues) | `ctx.jobs.send(name, input)` — validated against `jobSchemas` | `queue()` dispatches to `jobHandlers` | handler throws → message retry; malformed → ack + log (no poison loops) |
| Workflows | `ctx.workflows.start(name, input)` — validated | `FlarebaseWorkflows.run` routes by name | durable steps via `step.do`, `step.sleep` |
| Cron | wrangler `[triggers]` | `scheduled()` matches `crons[event.cron]` | run under `waitUntil` |

All three reuse the same `ctx` builder as actions — same `db`, `ai`, `jobs`,
`workflows`, `realtime` handles, with `auth: null` (no request identity).

## 7. Codegen pipeline

```
zod v4 schemas ──┐
                 ├─► zodToIR walker ─► TypeNode IR ─► AppManifest (flarebase.manifest.json)
drizzle tables ──┘   (ir.ts)                              │
                                                          ├─► kotlin.ts → @Serializable models,
                                                          │     suspend action facades, table APIs
                                                          └─► swift.ts  → Codable models (experimental)
```

Design choices worth knowing:

- **zod as the IDL.** One schema drives TS inference (via `z.infer`), runtime
  validation, and native codegen. drizzle-zod derives table schemas, so even
  your row types have a single source.
- **Structural dedup.** Identical shapes are emitted once (canonical-key
  hashing); tables are registered first so action outputs reuse `NotesRow`.
- **Graceful degradation.** Unrepresentable types (custom transforms,
  non-discriminated unions) become `JsonElement`/`AnyCodable` with a codegen
  warning — never a hard failure, never a silent lie.
- **The IR is inspectable.** `flarebase.manifest.json` is written next to the
  generated code; diffing it in CI tells you exactly what changed in your API.

## 8. Trade-offs and non-goals (v0)

- **RPC over HTTP, not GraphQL/REST resources.** Actions are the API;
  auto-CRUD covers simple reads. REST/OpenAPI export from the manifest is on
  the roadmap.
- **Single-region by design** (D1). Sharding stories for DO/realtime exist;
  multi-region D1 does not.
- **Policies are per-table, not per-column.** Column-level masking is planned.
- **Insert timestamps**: client-supplied values for `timestamp_ms` columns
  must be epoch millis or omitted (server `$defaultFn` handles creation).
