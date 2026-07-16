package dev.flarebase.client

import io.ktor.client.HttpClient
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.header
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.contentType
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.serializer

/** Shared JSON configuration: tolerant to new server fields, omits nulls. */
public val FlarebaseJson: Json = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = true
}

/**
 * Entry point of the Flarebase Kotlin SDK.
 *
 * ```kotlin
 * val client = FlarebaseClient("https://api.myapp.com")
 * client.auth.signIn("ada@example.com", "password")
 * val note = client.api.actions.notes.create(NotesCreateInput(title = "Hello"))
 * ```
 *
 * `client.api` (the generated facade) comes from `flarebase codegen --lang kotlin`.
 */
public class FlarebaseClient(
    baseUrl: String,
    httpClient: HttpClient = HttpClient(),
) {
    public val transport: Transport = Transport(baseUrl.trimEnd('/'), httpClient)
    public val auth: AuthApi = AuthApi(transport)
    public val storage: StorageApi = StorageApi(transport)
    public val realtime: RealtimeApi

    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    init {
        realtime = RealtimeApi(transport, scope)
    }

    public fun setToken(token: String?) {
        transport.token = token
    }
}

/** Low-level HTTP plumbing shared by the runtime APIs and the generated facade. */
public class Transport internal constructor(
    @PublishedApi internal val baseUrl: String,
    @PublishedApi internal val http: HttpClient,
) {
    /** Bearer session token. Persist it however your platform prefers. */
    public var token: String? = null

    public suspend inline fun <reified I, reified O> action(name: String, input: I): O =
        call("POST", "/actions/$name", encodeValue(input))

    public suspend inline fun <reified O> dbCall(table: String, op: String, body: JsonObject): O =
        call("POST", "/db/$table/$op", body)

    /** Call an envelope endpoint and unwrap `data`, throwing [FlarebaseException] on error. */
    public suspend inline fun <reified O> call(method: String, path: String, body: JsonElement? = null): O {
        val response = rawRequest(method, path, body)
        val text = response.bodyAsText()
        val envelope = FlarebaseJson.parseToJsonElement(text).jsonObject
        val ok = envelope["ok"]?.jsonPrimitive?.booleanOrNull
            ?: throw FlarebaseException("INTERNAL", "Malformed response from $path", response.status.value)
        if (!ok) {
            val error = envelope["error"]?.jsonObject
            throw FlarebaseException(
                code = error?.get("code")?.jsonPrimitive?.content ?: "INTERNAL",
                message = error?.get("message")?.jsonPrimitive?.content ?: "HTTP ${response.status.value}",
                status = response.status.value,
            )
        }
        return FlarebaseJson.decodeFromJsonElement(serializer<O>(), envelope["data"] ?: JsonNull)
    }

    @PublishedApi
    internal suspend fun rawRequest(method: String, path: String, body: JsonElement? = null): HttpResponse =
        http.request("$baseUrl$path") {
            this.method = HttpMethod.parse(method)
            applyAuth()
            if (body != null) {
                contentType(ContentType.Application.Json)
                setBody(FlarebaseJson.encodeToString(JsonElement.serializer(), body))
            }
        }

    @PublishedApi
    internal suspend fun rawBytes(
        method: String,
        path: String,
        body: ByteArray?,
        contentType: ContentType?,
    ): HttpResponse =
        http.request("$baseUrl$path") {
            this.method = HttpMethod.parse(method)
            applyAuth()
            if (contentType != null) contentType(contentType)
            if (body != null) setBody(body)
        }

    internal fun HttpRequestBuilder.applyAuth() {
        // Better Auth CSRF requires Origin on auth POSTs; native clients must set it.
        header(HttpHeaders.Origin, baseUrl)
        token?.let { header(HttpHeaders.Authorization, "Bearer $it") }
    }

    internal val wsBaseUrl: String
        get() = baseUrl.replaceFirst(Regex("^http"), "ws")
}

/** Encode any @Serializable value into a JsonElement. */
public inline fun <reified T> encodeValue(value: T): JsonElement = FlarebaseJson.encodeToJsonElement(value)

/** Build a request body, skipping null values. */
public fun bodyOf(vararg pairs: Pair<String, Any?>): JsonObject = buildJsonObject {
    for ((key, value) in pairs) {
        val element = anyToJson(value) ?: continue
        put(key, element)
    }
}

internal fun anyToJson(value: Any?): JsonElement? = when (value) {
    null -> null
    is JsonElement -> value
    is String -> JsonPrimitive(value)
    is Number -> JsonPrimitive(value)
    is Boolean -> JsonPrimitive(value)
    else -> throw IllegalArgumentException("Unsupported JSON value of type ${value::class.simpleName}")
}
