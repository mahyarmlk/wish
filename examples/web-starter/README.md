# Flarebase web starter (playground)

Turborepo example that teaches Flarebase with a **TanStack Start** app (SSR, like Next.js)
and a Flarebase Worker API.

| Package | Role |
|---|---|
| `apps/api` | Flarebase Worker — schema, actions, jobs, workflows, cron, Better Auth (bearer for native) |
| `apps/web` | TanStack Start playground — Better Auth cookies + SSR loaders |

## Auth model

- **Web**: Better Auth + official `tanstackStartCookies` plugin. Handler at `/api/auth/$`. Cookie sessions, SSR `getSession()` in `beforeLoad`.
- **API**: Same D1 auth tables. Validates `Authorization: Bearer <session.token>` on actions/CRUD (and still mounts `/api/auth/*` for Kotlin/Swift).
- **Plugins**: add any Better Auth plugin in `apps/api/src/worker.ts` via `createWorker(app, { auth: { plugins: [...] } })`.

## Run

From the **flarebase repo root**:

```bash
pnpm install
pnpm setup:web
pnpm dev:web
```

- Playground: http://localhost:3000  
- API: http://localhost:8787  

### Turbo commands

| Command | What |
|---|---|
| `pnpm setup:web` | Env files (shared secret) + D1 migrate |
| `pnpm dev:web` | API + web |
| `pnpm typecheck:web` | Typecheck both |

## What to read

| File | Feature |
|---|---|
| `apps/web/src/lib/auth.ts` | Better Auth + `tanstackStartCookies` |
| `apps/web/src/lib/auth.functions.ts` | SSR `getSession` |
| `apps/web/src/routes/api/auth/$.ts` | Auth route handler |
| `apps/web/src/routes/_authenticated.tsx` | Protected layout (SSR) |
| `apps/api/src/worker.ts` | Where to attach Better Auth plugins |
| `apps/api/src/actions/posts.ts` | Actions, realtime, AI, jobs |
