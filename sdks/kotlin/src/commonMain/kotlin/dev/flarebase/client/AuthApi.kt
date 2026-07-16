package dev.flarebase.client

import io.ktor.client.statement.bodyAsText
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

@Serializable
public data class AuthUser(
    val id: String,
    val email: String,
    val name: String? = null,
    val emailVerified: Boolean = false,
    val image: String? = null,
)

@Serializable
public data class AuthSessionInfo(
    val id: String,
    val token: String,
    val userId: String,
    val expiresAt: String,
)

@Serializable
public data class SessionResponse(
    val user: AuthUser,
    val session: AuthSessionInfo,
)

@Serializable
private data class SignUpRequest(val email: String, val password: String, val name: String)

@Serializable
private data class SignInRequest(val email: String, val password: String)

/**
 * Email/password auth against the Better-Auth endpoints.
 * The session token is extracted from the `set-auth-token` response header
 * (bearer plugin) and stored on the transport — every later call is authed.
 */
public class AuthApi internal constructor(private val transport: Transport) {

    public val token: String? get() = transport.token

    public suspend fun signUp(email: String, password: String, name: String? = null): AuthUser =
        tokenEndpoint(
            "/api/auth/sign-up/email",
            encodeValue(SignUpRequest(email, password, name ?: email.substringBefore("@"))),
        )

    public suspend fun signIn(email: String, password: String): AuthUser =
        tokenEndpoint("/api/auth/sign-in/email", encodeValue(SignInRequest(email, password)))

    public suspend fun signOut() {
        try {
            // Better Auth returns its own JSON shape, not the Flarebase envelope.
            transport.rawRequest("POST", "/api/auth/sign-out", JsonObject(emptyMap()))
        } finally {
            transport.token = null
        }
    }

    /** Current session, or null when the token is missing/expired. */
    public suspend fun getSession(): SessionResponse? {
        if (transport.token == null) return null
        val response = transport.rawRequest("GET", "/api/auth/get-session")
        if (response.status.value != 200) return null
        val text = response.bodyAsText()
        if (text.isBlank() || text == "null") return null
        return FlarebaseJson.decodeFromString(SessionResponse.serializer(), text)
    }

    private suspend fun tokenEndpoint(path: String, body: kotlinx.serialization.json.JsonElement): AuthUser {
        val response = transport.rawRequest("POST", path, body)
        val text = response.bodyAsText()
        val json = runCatching { FlarebaseJson.parseToJsonElement(text).jsonObject }.getOrNull()
        if (response.status.value !in 200..299) {
            throw FlarebaseException(
                code = if (response.status.value == 401) "UNAUTHORIZED" else "BAD_REQUEST",
                message = json?.get("message")?.jsonPrimitive?.content
                    ?: "Authentication failed (HTTP ${response.status.value})",
                status = response.status.value,
            )
        }
        val token = response.headers["set-auth-token"]
            ?: json?.get("token")?.jsonPrimitive?.content
            ?: throw FlarebaseException("INTERNAL", "Auth endpoint did not return a token", response.status.value)
        transport.token = token
        val user = json?.get("user")?.jsonObject
            ?: throw FlarebaseException("INTERNAL", "Auth endpoint did not return a user", response.status.value)
        return FlarebaseJson.decodeFromJsonElement(AuthUser.serializer(), user)
    }
}
