import { defineConfig } from "drizzle-kit";

// Migrations are plain SQL, applied through wrangler (`pnpm db:migrate`),
// which works identically for local dev and remote D1.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema.ts",
  out: "./drizzle/migrations",
});
