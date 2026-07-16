/**
 * End-to-end type safety demo. This file is typechecked but never deployed —
 * run it with `npx tsx src/client-demo.ts` while `pnpm dev` is up.
 *
 * Everything below is inferred from the server definition. Rename an action,
 * change an input field or its type, and this file fails to compile.
 * (Requires Node >= 22 for the native WebSocket used by realtime.)
 */
import { createClient } from "@flarebase/client";
import type { App } from "./app";

const client = createClient<App>({
  url: "http://localhost:8787",
  onTokenChange: (token) => console.log("[demo] token changed:", token?.slice(0, 12) ?? null),
});

// --- auth -------------------------------------------------------------------
const email = "ada@example.com";
const password = "correct-horse-battery-staple";
const { user } = await client.auth.signUp({ email, password, name: "Ada" }).catch(() =>
  client.auth.signIn({ email, password }),
);
console.log("[demo] signed in:", user.email);

// --- actions: fully typed inputs AND outputs --------------------------------
const note = await client.actions.notes.create({
  title: "Hello edge",
  body: "written from the typed client",
  isPublic: true,
});
//     ^? { id: string; ownerId: string; title: string; createdAt: string; ... }
//       (Date fields arrive as ISO strings — see Serialized<T>)

const { summary } = await client.actions.notes.summarize({ noteId: note.id });
console.log("[demo] AI summary:", summary);

await client.actions.notes.shareByEmail({
  noteId: note.id,
  toEmail: "grace@example.com",
});

const mine = await client.actions.notes.list({ limit: 10 });
console.log("[demo] my notes:", mine.length);

// --- auto-CRUD with row-level policies ---------------------------------------
const publicNotes = await client.db.notes.list({
  where: { isPublic: true, title: { like: "%edge%" } },
  orderBy: { createdAt: "desc" },
  limit: 20,
});
console.log("[demo] public notes matching filter:", publicNotes.length);

// --- storage ------------------------------------------------------------------
const uploaded = await client.storage.upload(new Blob(["hello from client"]), {
  contentType: "text/plain",
});
await client.actions.files.register({
  key: uploaded.key,
  contentType: "text/plain",
  size: uploaded.size,
});

// --- realtime -------------------------------------------------------------------
const rt = await client.realtime.connect();
const off = rt.subscribe("notes", (event) => {
  console.log("[demo] realtime:", event.event, event.data);
});
await client.actions.notes.create({ title: "Realtime me", body: "", isPublic: false });
await new Promise((r) => setTimeout(r, 500));
off();
rt.close();

await client.auth.signOut();
console.log("[demo] done.");
