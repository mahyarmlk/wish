package dev.flarebase.client

/** Thrown whenever the server answers `{ ok: false, error: ... }`. */
public class FlarebaseException(
    public val code: String,
    message: String,
    public val status: Int,
) : Exception("[$code] $message") {

    public val isUnauthorized: Boolean get() = code == "UNAUTHORIZED"
    public val isForbidden: Boolean get() = code == "FORBIDDEN"
    public val isNotFound: Boolean get() = code == "NOT_FOUND"
    public val isValidation: Boolean get() = code == "VALIDATION"
}
