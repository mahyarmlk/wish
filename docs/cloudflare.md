# Cloudflare bindings setup

Every binding Flarebase uses, the command to provision it, and the
`wrangler.toml` block it corresponds to. The starter's `wrangler.toml` already
contains all of these — you only need to paste real IDs after creating the
resources.

## D1 (database)

```bash
npx wrangler d1 create flarebase
# → copy database_id into wrangler.toml
pnpm db:generate     # drizzle-kit: SQL migrations from src/schema.ts
pnpm db:migrate      # apply locally
pnpm db:migrate:remote
```

```toml
[[d1_databases]]
binding = "DB"
database_name = "flarebase"
database_id = "<from wrangler d1 create>"
migrations_dir = "drizzle/migrations"
```

## KV (upload grants, realtime tickets)

```bash
npx wrangler kv namespace create KV
```

```toml
[[kv_namespaces]]
binding = "KV"
id = "<from wrangler kv namespace create>"
```

## R2 (file storage)

```bash
npx wrangler r2 bucket create flarebase-files
```

```toml
[[r2_buckets]]
binding = "BUCKET"
bucket_name = "flarebase-files"
```

Objects under `public/` (configurable via `app.storage.publicPrefix`) are
served without auth; everything else requires a session. Uploads go through
one-time worker-issued URLs (`POST /storage/uploads` → `PUT /storage/uploads/:token`).

## Workers AI

```toml
[ai]
binding = "AI"
```

No provisioning needed. Usage: `ctx.ai.run("@cf/meta/llama-3.1-8b-instruct", { messages })`.

## Queues (typed jobs)

```bash
npx wrangler queues create flarebase-jobs
```

```toml
[[queues.producers]]
binding = "JOBS"
queue = "flarebase-jobs"

[[queues.consumers]]
queue = "flarebase-jobs"
max_batch_size = 10
max_retries = 3
```

## Workflows

```toml
[[workflows]]
binding = "WORKFLOWS"
name = "flarebase-workflows"
class_name = "FlarebaseWorkflows"   # must match the export in worker.ts
```

## Durable Objects (realtime)

```toml
[[durable_objects.bindings]]
name = "REALTIME"
class_name = "RealtimeGateway"      # must match the export in worker.ts

[[migrations]]
tag = "v1"
new_sqlite_classes = ["RealtimeGateway"]
```

When you later add more DO classes, append a new `[[migrations]]` block
(`tag = "v2"`, `new_sqlite_classes = [...]`) — never edit the old one.

## Cron triggers

```toml
[triggers]
crons = ["0 9 * * *"]
```

Every expression here must have a matching key in `defineCrons()`. Test
locally with `curl "http://localhost:8787/__scheduled?cron=0+9+*+*+*"`
(inside `wrangler dev`, call `/cdn-cgi/handler/scheduled` on newer wrangler).

## Secrets and vars

```bash
# local dev
cp .dev.vars.example .dev.vars   # BETTER_AUTH_SECRET, APP_URL

# production
npx wrangler secret put BETTER_AUTH_SECRET
```

`APP_URL` should be your worker's public origin in production (used as
Better-Auth's base URL); in dev it defaults to the request origin.

## Regenerating binding types

`pnpm cf-typegen` runs `wrangler types` and regenerates the binding interface.
The starter keeps a hand-written `src/env.ts`; point it at the generated file
or keep editing it by hand — it's a plain interface.

## Local development notes

`wrangler dev` emulates D1, KV, R2, Queues, DOs, Workflows and cron locally
(including a local AI binding when available). Everything in the starter works
offline except actual email delivery (jobs log instead — plug in Resend /
MailChannels / SES in `src/jobs.ts`).
