import type { Hono } from "hono";
import { FlarebaseError, type AnyAppDef, type AuthSession } from "@flarebase/core";
import { jsonError, jsonOk, readJsonBody } from "../http";

export interface StorageRouteDeps {
  getSession: (headers: Headers, env: unknown) => Promise<AuthSession | null>;
}

interface UploadGrant {
  key: string;
  contentType: string;
  userId: string;
  maxSize: number;
}

const UPLOAD_TTL_SECONDS = 15 * 60;

/**
 * Storage API (R2-backed):
 *   POST   /storage/uploads          -> { key, uploadUrl }  (auth) — one-time, 15 min TTL
 *   PUT    /storage/uploads/:token   -> streams the bytes straight into R2
 *   GET    /storage/files/<key>      -> object bytes (publicPrefix is public; rest needs auth)
 *   DELETE /storage/files/<key>      -> owner only
 *
 * Uploads are worker-mediated (not S3 presigns) so they work uniformly from
 * browsers, Kotlin and Swift with nothing but HTTPS.
 */
export function registerStorageRoutes(hono: Hono, app: AnyAppDef, deps: StorageRouteDeps): void {
  const maxUploadMB = app.storage?.maxUploadSizeMB ?? 25;
  const publicPrefix = app.storage?.publicPrefix ?? "public/";

  hono.post("/storage/uploads", async (c) => {
    try {
      const auth = await deps.getSession(c.req.raw.headers, c.env);
      if (!auth) throw new FlarebaseError("UNAUTHORIZED", "Authentication required");

      const body = (await readJsonBody(c.req.raw)) as {
        key?: string;
        contentType?: string;
        size?: number;
      };
      const contentType = body.contentType || "application/octet-stream";
      if (typeof body.size === "number" && body.size > maxUploadMB * 1024 * 1024) {
        throw new FlarebaseError("BAD_REQUEST", `File exceeds the ${maxUploadMB} MB limit`);
      }

      const key = body.key
        ? sanitizeKey(body.key)
        : `u/${auth.user.id}/${crypto.randomUUID()}${extOf(contentType)}`;

      const token = crypto.randomUUID();
      const grant: UploadGrant = {
        key,
        contentType,
        userId: auth.user.id,
        maxSize: maxUploadMB * 1024 * 1024,
      };
      const kv = (c.env as { KV: KVNamespace }).KV;
      await kv.put(`upload:${token}`, JSON.stringify(grant), {
        expirationTtl: UPLOAD_TTL_SECONDS,
      });

      return jsonOk({ key, uploadUrl: `/storage/uploads/${token}`, expiresIn: UPLOAD_TTL_SECONDS });
    } catch (err) {
      return jsonError(err);
    }
  });

  hono.put("/storage/uploads/:token", async (c) => {
    try {
      const token = c.req.param("token");
      const env = c.env as { KV: KVNamespace; BUCKET: R2Bucket };
      const raw = await env.KV.get(`upload:${token}`);
      if (!raw) throw new FlarebaseError("NOT_FOUND", "Upload link expired or unknown");
      const grant = JSON.parse(raw) as UploadGrant;

      const length = Number(c.req.raw.headers.get("content-length") ?? 0);
      if (length > grant.maxSize) {
        throw new FlarebaseError("BAD_REQUEST", "File exceeds the upload size limit");
      }
      if (!c.req.raw.body) throw new FlarebaseError("BAD_REQUEST", "Missing file body");

      const object = await env.BUCKET.put(grant.key, c.req.raw.body, {
        httpMetadata: { contentType: grant.contentType },
        customMetadata: { ownerId: grant.userId },
      });
      await env.KV.delete(`upload:${token}`); // one-time use
      return jsonOk({ key: grant.key, size: object.size, contentType: grant.contentType });
    } catch (err) {
      return jsonError(err);
    }
  });

  hono.get("/storage/files/*", async (c) => {
    try {
      const key = c.req.path.slice("/storage/files/".length);
      if (!key) throw new FlarebaseError("BAD_REQUEST", "Missing object key");

      if (!key.startsWith(publicPrefix)) {
        const auth = await deps.getSession(c.req.raw.headers, c.env);
        if (!auth) throw new FlarebaseError("UNAUTHORIZED", "Authentication required");
      }

      const bucket = (c.env as { BUCKET: R2Bucket }).BUCKET;
      const object = await bucket.get(key);
      if (!object) throw new FlarebaseError("NOT_FOUND", "Object not found");

      const headers = new Headers();
      object.writeHttpMetadata(headers);
      headers.set("etag", object.httpEtag);
      headers.set("cache-control", key.startsWith(publicPrefix) ? "public, max-age=3600" : "private, no-store");
      if (c.req.query("download") === "1") {
        headers.set("content-disposition", `attachment; filename="${key.split("/").pop()}"`);
      }
      return new Response(object.body, { headers });
    } catch (err) {
      return jsonError(err);
    }
  });

  hono.delete("/storage/files/*", async (c) => {
    try {
      const auth = await deps.getSession(c.req.raw.headers, c.env);
      if (!auth) throw new FlarebaseError("UNAUTHORIZED", "Authentication required");

      const key = c.req.path.slice("/storage/files/".length);
      const bucket = (c.env as { BUCKET: R2Bucket }).BUCKET;
      const head = await bucket.head(key);
      if (!head) throw new FlarebaseError("NOT_FOUND", "Object not found");

      const ownerId = head.customMetadata?.ownerId;
      if (ownerId && ownerId !== auth.user.id) {
        throw new FlarebaseError("FORBIDDEN", "You can only delete your own files");
      }
      await bucket.delete(key);
      return jsonOk({ deleted: true, key });
    } catch (err) {
      return jsonError(err);
    }
  });
}

function sanitizeKey(key: string): string {
  const clean = key.replace(/\.{2,}/g, ".").replace(/^\/+/, "");
  if (!clean || clean.includes("\0")) throw new FlarebaseError("BAD_REQUEST", "Invalid object key");
  return clean;
}

function extOf(contentType: string): string {
  const map: Record<string, string> = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "application/pdf": ".pdf",
    "text/plain": ".txt",
    "application/json": ".json",
  };
  return map[contentType] ?? "";
}
