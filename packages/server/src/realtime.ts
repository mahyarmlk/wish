import type { Hono } from "hono";
import { DurableObject } from "cloudflare:workers";
import { FlarebaseError, type AnyAppDef, type AuthSession } from "@flarebase/core";
import { jsonError, jsonOk } from "./http";

export interface RealtimeRouteDeps {
  getSession: (headers: Headers, env: unknown) => Promise<AuthSession | null>;
}

const TICKET_TTL_SECONDS = 60;

/**
 * Realtime over WebSockets, backed by a Durable Object using the WebSocket
 * Hibernation API (so idle connections cost ~nothing).
 *
 * Flow:
 *  1. client calls `client.realtime.connect()`
 *  2. TS/Kotlin SDK POSTs /realtime/ticket (bearer auth) -> one-time 60s ticket
 *  3. SDK opens wss://<host>/realtime/ws?ticket=... -> Worker forwards to the DO
 *  4. DO redeems the ticket against KV, upgrades, and tags the socket with the userId
 *  5. actions call `ctx.realtime.publish(channel, event, data)` -> DO broadcast
 *     to sockets subscribed to that channel
 */
export function registerRealtimeRoutes(hono: Hono, _app: AnyAppDef, deps: RealtimeRouteDeps): void {
  hono.post("/realtime/ticket", async (c) => {
    try {
      const auth = await deps.getSession(c.req.raw.headers, c.env);
      if (!auth) throw new FlarebaseError("UNAUTHORIZED", "Authentication required");

      const ticket = crypto.randomUUID();
      const kv = (c.env as { KV: KVNamespace }).KV;
      await kv.put(
        `realtime:ticket:${ticket}`,
        JSON.stringify({ userId: auth.user.id }),
        { expirationTtl: TICKET_TTL_SECONDS },
      );
      return jsonOk({ ticket, path: "/realtime/ws", expiresIn: TICKET_TTL_SECONDS });
    } catch (err) {
      return jsonError(err);
    }
  });

  hono.get("/realtime/ws", async (c) => {
    const ns = (c.env as { REALTIME: DurableObjectNamespace }).REALTIME;
    const shard = c.req.query("shard") ?? "global";
    const stub = ns.get(ns.idFromName(shard));
    return stub.fetch(c.req.raw);
  });
}

interface SocketAttachment {
  userId: string;
  channels: string[];
}

interface PublishMessage {
  channel: string;
  event: string;
  data: unknown;
}

/**
 * The RealtimeGateway Durable Object. One instance per shard key
 * ("global" by default; shard per tenant/room for scale).
 */
export class RealtimeGateway extends DurableObject<Record<string, unknown>> {
  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.endsWith("/ws")) {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected a WebSocket upgrade", { status: 426 });
      }
      const ticket = url.searchParams.get("ticket");
      const kv = (this.env as { KV: KVNamespace }).KV;
      const raw = ticket ? await kv.get(`realtime:ticket:${ticket}`) : null;
      if (!raw) return new Response("Invalid or expired ticket", { status: 401 });
      await kv.delete(`realtime:ticket:${ticket}`); // one-time use
      const { userId } = JSON.parse(raw) as { userId: string };

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
      this.ctx.acceptWebSocket(server); // hibernation-capable
      server.serializeAttachment({ userId, channels: [] } satisfies SocketAttachment);
      server.send(JSON.stringify({ type: "welcome", userId }));
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/publish" && request.method === "POST") {
      const { channel, event, data } = (await request.json()) as PublishMessage;
      const frame = JSON.stringify({ type: "event", channel, event, data });
      let delivered = 0;
      for (const ws of this.ctx.getWebSockets()) {
        const meta = ws.deserializeAttachment() as SocketAttachment | null;
        if (meta?.channels?.includes(channel)) {
          try {
            ws.send(frame);
            delivered++;
          } catch {
            // socket died between listing and send; hibernation cleanup handles it
          }
        }
      }
      return Response.json({ delivered });
    }

    return new Response("Not found", { status: 404 });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    let msg: { type?: string; channels?: unknown };
    try {
      msg = JSON.parse(String(message)) as typeof msg;
    } catch {
      ws.send(JSON.stringify({ type: "error", message: "Messages must be JSON" }));
      return;
    }
    const meta = (ws.deserializeAttachment() ?? { userId: "", channels: [] }) as SocketAttachment;

    if (msg.type === "subscribe" && Array.isArray(msg.channels)) {
      const channels = msg.channels.filter((ch): ch is string => typeof ch === "string");
      meta.channels = [...new Set([...meta.channels, ...channels])];
      ws.serializeAttachment(meta);
      ws.send(JSON.stringify({ type: "subscribed", channels: meta.channels }));
    } else if (msg.type === "unsubscribe" && Array.isArray(msg.channels)) {
      const drop = new Set(msg.channels);
      meta.channels = meta.channels.filter((ch) => !drop.has(ch));
      ws.serializeAttachment(meta);
      ws.send(JSON.stringify({ type: "subscribed", channels: meta.channels }));
    } else if (msg.type === "ping") {
      ws.send(JSON.stringify({ type: "pong" }));
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    ws.close(1000, "closing");
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    ws.close(1011, "error");
  }
}
