import { FlarebaseClientError } from "./errors";
import type { HttpTransport } from "./http";

export interface RealtimeEvent<T = unknown> {
  channel: string;
  event: string;
  data: T;
}

type Handler = (event: RealtimeEvent<never>) => void;

/**
 * A live websocket connection to the RealtimeGateway Durable Object.
 *
 * ```ts
 * const rt = await client.realtime.connect();
 * const off = rt.subscribe("notes", (e) => console.log(e.event, e.data));
 * // ...later: off(); rt.close();
 * ```
 */
export class RealtimeSocket {
  private readonly ws: WebSocket;
  private readonly handlers = new Map<string, Set<Handler>>();
  private readonly pending: string[] = [];
  readonly ready: Promise<void>;

  constructor(ws: WebSocket) {
    this.ws = ws;
    this.ready = new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        for (const msg of this.pending.splice(0)) ws.send(msg);
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new FlarebaseClientError({ code: "INTERNAL", message: "Realtime connection failed", status: 0 }));
      };
      const cleanup = () => {
        ws.removeEventListener("open", onOpen);
        ws.removeEventListener("error", onError);
      };
      if (ws.readyState === WebSocket.OPEN) onOpen();
      else {
        ws.addEventListener("open", onOpen);
        ws.addEventListener("error", onError);
      }
    });

    ws.addEventListener("message", (ev) => {
      let frame: { type?: string; channel?: string; event?: string; data?: unknown };
      try {
        frame = JSON.parse(String(ev.data)) as typeof frame;
      } catch {
        return;
      }
      if (frame.type === "event" && frame.channel) {
        const set = this.handlers.get(frame.channel);
        if (!set) return;
        const payload = {
          channel: frame.channel,
          event: frame.event ?? "message",
          data: frame.data,
        } as RealtimeEvent<never>;
        for (const handler of set) handler(payload);
      }
    });
  }

  subscribe<T = unknown>(channel: string, handler: (event: RealtimeEvent<T>) => void): () => void {
    let set = this.handlers.get(channel);
    if (!set) {
      set = new Set();
      this.handlers.set(channel, set);
      this.send({ type: "subscribe", channels: [channel] });
    }
    set.add(handler as Handler);

    return () => {
      const current = this.handlers.get(channel);
      if (!current) return;
      current.delete(handler as Handler);
      if (current.size === 0) {
        this.handlers.delete(channel);
        this.send({ type: "unsubscribe", channels: [channel] });
      }
    };
  }

  close(): void {
    this.ws.close(1000);
  }

  private send(message: unknown): void {
    const raw = JSON.stringify(message);
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(raw);
    else this.pending.push(raw);
  }
}

export class RealtimeApi {
  constructor(private readonly transport: HttpTransport) {}

  /** Mint a one-time ticket (auth) and open the websocket. */
  async connect(opts: { shard?: string } = {}): Promise<RealtimeSocket> {
    const grant = await this.transport.call<{ ticket: string; path: string }>(
      "POST",
      "/realtime/ticket",
      {},
    );
    const shard = opts.shard ? `&shard=${encodeURIComponent(opts.shard)}` : "";
    const ws = new WebSocket(
      `${this.transport.wsBaseUrl}${grant.path}?ticket=${encodeURIComponent(grant.ticket)}${shard}`,
    );
    const socket = new RealtimeSocket(ws);
    await socket.ready;
    return socket;
  }
}
