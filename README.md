# Flarebase

**The open-source, type-safe Backend-as-a-Service on Cloudflare.**
Drizzle + Better-Auth + Workers, D1, KV, R2, Durable Objects, Queues, Workflows, Cron and Workers AI — with end-to-end typesafe clients for **TypeScript** (zero codegen) and **Kotlin** (generated; Swift next).

```
 your schema + actions (TypeScript, zod, drizzle)
            │
            ├─► executed by one Worker            (createWorker(app))
            ├─► imported as a type by TS clients  (createClient<App>)
            └─► compiled to native SDKs           (flarebase codegen)
```

---

## Why

Firebase-style velocity without leaving the Cloudflare ecosystem, and without
giving up types at the client boundary — *including* on native mobile:

- **One definition, three consumers.** Your `app.ts` is executed by the Worker,
  imported as a *type* by TypeScript clients, and compiled into Kotlin/Swift
  SDKs by the codegen. Nothing can drift.
- **Actions** — your custom logic in plain TypeScript. Inputs/outputs declared
  in zod; validated at runtime; inferred in TS; generated as native models.
- **The whole Cloudflare toolbox, wired for you**: D1 (Drizzle), KV, R2,
  Durable Objects (realtime), Queues (typed jobs), Workflows (typed durable
  flows), Cron triggers, Workers AI.
- **Auth by Better-Auth** — email/password out of the box, bearer tokens for
  native clients, cookies for browsers, OAuth/magic-link one comment away.
- **Row-level policies** on auto-CRUD, compiled into SQL inside D1 — not
  filtered in JS after the fact.

## Feature matrix

| Capability | Where | Surface |
|---|---|---|
| Actions (custom logic) | `defineAction<Ctx>()` | `client.actions.notes.create(...)` |
| Database (D1 + Drizzle) | `defineSchema({ tables, policies })` | `ctx.db` / `client.db.notes.list(...)` |
| Auth | Better-Auth | `client.auth.signUp/signIn/getSession` |
| Storage (R2) | one-time upload URLs | `client.storage.upload(...)` |
| Realtime (Durable Objects, WS hibernation) | `ctx.realtime.publish` | `client.realtime.connect().subscribe(...)` |
| Jobs (Queues) | `defineJobs` + `ctx.jobs.send` | typed payloads end-to-end |
| Workflows | `defineWorkflows` + `ctx.workflows.start` | durable multi-step flows |
| Cron | `defineCrons` | typed scheduled handlers |
| Workers AI | `ctx.ai.run(...)` | any `@cf/*` model |
| Kotlin SDK | `flarebase codegen --lang kotlin` | KMP: JVM / Android / iOS |
| Swift | `flarebase codegen --lang swift` (experimental) | Codable models today |

## Quickstart

```bash
# 1. scaffold
npx @flarebase/cli init my-app && cd my-app
pnpm install

# 2. provision Cloudflare resources (free tier works)
npx wrangler login
npx wrangler d1 create my-app-db            # paste database_id into wrangler.toml
npx wrangler kv namespace create KV         # paste id into wrangler.toml
npx wrangler r2 bucket create my-app-files  # paste bucket_name into wrangler.toml
npx wrangler queues create my-app-jobs      # paste queue name into wrangler.toml

# 3. secrets + migrations + dev
cp .dev.vars.example .dev.vars              # set BETTER_AUTH_SECRET (openssl rand -base64 32)
pnpm db:generate && pnpm db:migrate
pnpm dev                                    # http://localhost:8787

# 4. generate the Kotlin SDK any time
pnpm codegen:kotlin
```

## The core idea: Actions

Server — `src/actions/notes.ts`:

```ts
import { defineAction } from "@flarebase/core";
import type { Ctx } from "../context";

const action = defineAction<Ctx>();          // bind your context type once

export const create = action({
  input:  z.object({ title: z.string().min(1), isPublic: z.boolean().default(false) }),
  output: noteSchema,                        // zod; from drizzle-zod. Optional, but
                                             // required for precise Kotlin/Swift models
  handler: async (ctx, input) => {
    const auth = ctx.requireAuth();          // typed session or UNAUTHORIZED
    const rows = await ctx.db.insert(notes)  // fully typed Drizzle client
      .values({ id: crypto.randomUUID(), ownerId: auth.user.id, ...input })
      .returning();
    await ctx.realtime.publish("notes", "created", rows[0]);
    await ctx.jobs.send("notes.dailyDigest", { userId: auth.user.id });   // typed job
    return rows[0]!;
  },
});
```

TypeScript client — **no codegen, types flow across the wire**:

```ts
import { createClient } from "@flarebase/client";
import type { App } from "./app";            // export type App = typeof app

const client = createClient<App>({ url: "http://localhost:8787" });
await client.auth.signIn({ email, password });

const note = await client.actions.notes.create({ title: "hi", isPublic: false });
//    ^? { id: string; title: string; createdAt: string; ... }
//      (Dates become ISO strings — see Serialized<T>; rename the action
//       or change a field type and this file stops compiling)
```

Kotlin client — **generated from the same zod schemas**:

```kotlin
val client = FlarebaseClient("https://api.myapp.com")
client.auth.signIn("ada@example.com", "password")

val note = client.api.actions.notes.create(NotesCreateInput(title = "hi", isPublic = false))
//    ^ NotesRow — a @Serializable data class derived from your drizzle table
```

## How type safety works (three lanes)

1. **TypeScript ↔ TypeScript: pure inference.** The server exports
   `type App = typeof app`. The client maps your nested action tree to call
   signatures (`ActionResult` = awaited handler return mapped through
   `Serialized<T>` — `Date → string`, `bigint → string`, functions dropped).
   No build step, no codegen, instant autocomplete.
2. **TypeScript → Kotlin/Swift: zod as the IDL.** `flarebase codegen` walks
   your zod schemas and drizzle tables (via drizzle-zod) into a language-neutral
   IR (`flarebase.manifest.json`) and emits native models + suspend functions.
   Actions without an `output` schema still work — they surface as untyped
   JSON with a codegen warning.
3. **Runtime: same schemas validate.** Inputs are parsed on the Worker before
   your handler runs (`422` with structured issues on failure); outputs are
   optionally re-validated in development to catch server-side bugs early.

## The one import rule

> **App definition modules (`schema.ts`, `actions/*`, `jobs.ts`, `app.ts`) import
> from `@flarebase/core` only. Only `worker.ts` imports `@flarebase/server`.**

That keeps your definition loadable in plain Node — which is exactly how
`flarebase codegen` reads it, and how your TS client can import its types
without dragging the server runtime into a browser bundle.

## Cloudflare bindings

| Binding | Used for |
|---|---|
| `DB` (D1) | all app + auth tables via Drizzle |
| `KV` | one-time upload grants, realtime tickets |
| `BUCKET` (R2) | file storage |
| `AI` | `ctx.ai.run(...)` inside actions/jobs |
| `JOBS` (Queue producer+consumer) | `ctx.jobs.send` / typed consumers |
| `WORKFLOWS` | `ctx.workflows.start` / `FlarebaseWorkflows` class |
| `REALTIME` (Durable Object) | websocket gateway with hibernation |
| `[triggers] crons` | `defineCrons` handlers |

Setup commands for each: [`docs/cloudflare.md`](docs/cloudflare.md).

## Repository layout

```
packages/
  core      defineApp / defineAction / defineSchema / policies / IR types
  server    createWorker: Hono router, Better-Auth, CRUD, storage,
            RealtimeGateway DO, queue/workflow/cron dispatch
  client    zero-dependency typed TS client (proxy-based)
  codegen   zod v4 → IR walker, Kotlin emitter, Swift emitter (experimental)
  cli       flarebase init / dev / deploy / db / codegen
examples/
  starter       notes Worker using every binding; src/client-demo.ts shows the TS client
  web-starter   Turborepo playground: Flarebase API + TanStack Start feature tour
sdks/
  kotlin    KMP runtime + the generated client for the starter app
docs/
  architecture.md · cloudflare.md · roadmap.md
```

### Web starter (Turborepo)

```bash
pnpm install
pnpm setup:web
pnpm dev:web
```

Opens a feature playground with **SSR** TanStack Start + Better Auth cookies
(`tanstackStartCookies`), talking to the Flarebase Worker. See
[`examples/web-starter/README.md`](examples/web-starter/README.md).

## Design guarantees

- **Secure by default**: tables without a policy are unreachable via CRUD;
  actions default to `auth: "required"`.
- **No hidden magic**: the server is a thin, readable Hono app; every CLI
  command is a transparent wrapper (wrangler, drizzle-kit, tsx).
- **Protocol is stable and boring**: `POST /actions/<name>` with a
  `{ ok, data | error }` envelope. Easy to hand-roll a client for any language.

## Status

Early (v0.1). The TypeScript lane (server + client + codegen) is fully wired
and typechecked. The Kotlin SDK covers the full client surface; Swift emits
Codable models. See [`docs/roadmap.md`](docs/roadmap.md).

## License

MIT © Flarebase contributors
