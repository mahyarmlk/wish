package dev.flarebase.client

import io.ktor.client.plugins.websocket.webSocket
import io.ktor.websocket.Frame
import io.ktor.websocket.readText
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

@Serializable
private data class RealtimeTicket(val ticket: String, val path: String, val expiresIn: Int)

public class RealtimeEvent(
    public val channel: String,
    public val event: String,
    public val data: JsonElement,
)

/**
 * A live websocket connection to the RealtimeGateway Durable Object.
 *
 * ```kotlin
 * val rt = client.realtime.connect()
 * val off = rt.subscribe("notes") { event -> println(event.data) }
 * // later: off(); rt.close()
 * ```
 */
public class RealtimeSession internal constructor(
    private val transport: Transport,
    private val ticket: RealtimeTicket,
    private val shard: String?,
    private val scope: CoroutineScope,
) {
    private val listeners = mutableMapOf<String, MutableList<(RealtimeEvent) -> Unit>>()
    private val outbox = Channel<Frame>(Channel.UNLIMITED)
    private var job: Job? = null

    internal fun start() {
        val shardParam = shard?.let { "&shard=$it" } ?: ""
        val url = "${transport.wsBaseUrl}${ticket.path}?ticket=${ticket.ticket}$shardParam"
        job = scope.launch {
            transport.http.webSocket(url) {
                val sender = launch {
                    for (frame in outbox) send(frame)
                }
                try {
                    for (frame in incoming) {
                        val text = (frame as? Frame.Text)?.readText() ?: continue
                        dispatch(text)
                    }
                } finally {
                    sender.cancel()
                }
            }
        }
    }

    public fun subscribe(channel: String, handler: (RealtimeEvent) -> Unit): () -> Unit {
        val list = listeners.getOrPut(channel) { mutableListOf() }
        list.add(handler)
        send(buildJsonObject {
            put("type", "subscribe")
            putJsonArray("channels") { add(channel) }
        })
        return {
            listeners[channel]?.remove(handler)
            if (listeners[channel]?.isEmpty() == true) {
                listeners.remove(channel)
                send(buildJsonObject {
                    put("type", "unsubscribe")
                    putJsonArray("channels") { add(channel) }
                })
            }
        }
    }

    public fun close() {
        job?.cancel()
        outbox.close()
    }

    private fun send(json: JsonObject) {
        outbox.trySend(Frame.Text(json.toString()))
    }

    private fun dispatch(text: String) {
        val json = runCatching { FlarebaseJson.parseToJsonElement(text).jsonObject }.getOrNull() ?: return
        if (json["type"]?.jsonPrimitive?.content != "event") return
        val channel = json["channel"]?.jsonPrimitive?.content ?: return
        val event = RealtimeEvent(
            channel = channel,
            event = json["event"]?.jsonPrimitive?.content ?: "message",
            data = json["data"] ?: JsonNull,
        )
        listeners[channel]?.toList()?.forEach { it(event) }
    }
}

public class RealtimeApi internal constructor(
    private val transport: Transport,
    private val scope: CoroutineScope,
) {
    /** Mint a one-time ticket (auth required) and open the websocket. */
    public suspend fun connect(shard: String? = null): RealtimeSession {
        val ticket = transport.call<RealtimeTicket>("POST", "/realtime/ticket", JsonObject(emptyMap()))
        return RealtimeSession(transport, ticket, shard, scope).also { it.start() }
    }
}
