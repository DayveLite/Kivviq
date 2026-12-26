package dev.kivviq;

import java.io.IOException;
import java.lang.reflect.Method;
import java.net.ConnectException;
import java.net.NoRouteToHostException;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.net.http.HttpTimeoutException;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeoutException;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.regex.Pattern;
import javax.net.ssl.SSLException;

/**
 * The privacy gate.
 *
 * Kivviq records operational metadata only. Nothing a customer's end user typed,
 * nothing a model said and nothing a tool received or returned may leave the
 * application. This class holds the rules that make that true:
 *
 *  - labels (agent, tool and model names) must look like plain identifiers and
 *    must not look like private data;
 *  - exceptions are reduced to a category, a class name and a safe code. The
 *    exception message, its cause and its stack trace are never read;
 *  - numbers are accepted only as bounded integers.
 *
 * The same rules are written down in schemas/telemetry-v1.schema.json, and the
 * backend enforces them again. This class is the SDK's copy.
 *
 * None of these helpers ever put a rejected value into a log line, because the
 * rejected value may be exactly the private text we are trying to keep out.
 */
final class Sanitizer {
    private Sanitizer() {}

    static final Logger LOG = Logger.getLogger("kivviq");

    // Matched with Pattern.matches(), which must consume the whole string. Java's "$"
    // would also accept a trailing newline, so the patterns carry no anchors.
    static final Pattern LABEL = Pattern.compile("[A-Za-z0-9][A-Za-z0-9_.:/-]{0,63}");
    static final Pattern ENV = Pattern.compile("[A-Za-z0-9][A-Za-z0-9_.-]{0,31}");
    static final Pattern CODE = Pattern.compile("[A-Za-z0-9_.-]{1,64}");
    static final Pattern CLASS = Pattern.compile("[A-Za-z_][A-Za-z0-9_]{0,79}");

    // Things that look like private data. A label or code matching any of these is
    // rejected even if it is otherwise a legal identifier.
    private static final List<Pattern> PRIVATE = List.of(
            Pattern.compile("[0-9]{10,}"),                                           // phone, card or account numbers
            Pattern.compile("eyJ[A-Za-z0-9_-]{10,}"),                                // JWTs
            Pattern.compile("(sk|pk|rk|kvq|ghp|gho|xox[abp])[_-][A-Za-z0-9_-]{12,}"), // API keys
            Pattern.compile("[A-Za-z0-9]{32,}"),                                     // long opaque tokens
            Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")); // UUIDs

    static final Set<String> PROVIDERS = Set.of(
            "openai", "anthropic", "gemini", "mistral", "ollama", "bedrock",
            "azure_openai", "deepseek", "groq", "together", "fireworks",
            "openrouter", "xai", "perplexity", "other");

    static final Set<String> CATEGORIES = Set.of(
            "timeout", "rate_limit", "auth", "network", "provider_error",
            "validation", "tool_error", "internal", "unknown");

    static final Set<String> STOP_REASONS = Set.of("stop", "length", "tool_use", "content_filter", "error", "other");

    /** Provider error codes that are fixed vocabulary, never free text. */
    static final Set<String> SAFE_ERROR_CODES = Set.of(
            "rate_limit_exceeded", "insufficient_quota", "context_length_exceeded",
            "invalid_api_key", "invalid_request_error", "model_not_found",
            "server_error", "overloaded_error", "authentication_error",
            "permission_error", "not_found_error", "rate_limit_error", "api_error",
            "timeout", "ThrottlingException", "ValidationException",
            "AccessDeniedException", "ModelTimeoutException",
            "ServiceUnavailableException", "ModelNotReadyException",
            "InternalServerException", "ResourceNotFoundException");

    private static final Set<String> WARNED = ConcurrentHashMap.newKeySet();

    static void warnOnce(String kind, String message) {
        if (WARNED.add(kind)) LOG.log(Level.WARNING, "Kivviq: {0}", message);
    }

    /** For tests. */
    static void resetWarnings() {
        WARNED.clear();
    }

    static boolean looksPrivate(String text) {
        for (Pattern p : PRIVATE) {
            if (p.matcher(text).find()) return true;
        }
        return false;
    }

    static boolean isSafeLabel(Object value) {
        return isSafe(value, LABEL);
    }

    static boolean isSafe(Object value, Pattern pattern) {
        return value instanceof String s && pattern.matcher(s).matches() && !looksPrivate(s);
    }

    /**
     * Returns value if it is a legal label, otherwise "unknown".
     * The warning names what was rejected ("tool name") but never shows it.
     */
    static String cleanLabel(Object value, String what) {
        if (isSafeLabel(value)) return (String) value;
        warnOnce("label:" + what,
                "the " + what + " was replaced with 'unknown' because it is not a plain label "
                        + "(letters, digits, _ . : / -, up to 64 characters) or it looks like "
                        + "private data. Kivviq never records free text.");
        return "unknown";
    }

    static String cleanEnvironment(Object value) {
        if (value == null || "".equals(value)) return null;
        if (isSafe(value, ENV)) return (String) value;
        warnOnce("environment", "the environment name was ignored because it is not a plain label.");
        return null;
    }

    static String cleanProvider(Object value) {
        String text = value instanceof String s ? s.toLowerCase(Locale.ROOT).replace('-', '_') : "";
        return PROVIDERS.contains(text) ? text : "other";
    }

    /** A bounded integer, or null. Booleans, NaN, infinities and floats with fractions are refused. */
    static Long safeInt(Object value, long hi, long lo) {
        long n;
        if (value instanceof Long || value instanceof Integer || value instanceof Short || value instanceof Byte) {
            n = ((Number) value).longValue();
        } else if (value instanceof Double || value instanceof Float) {
            double d = ((Number) value).doubleValue();
            if (Double.isNaN(d) || Double.isInfinite(d) || d != Math.rint(d) || Math.abs(d) > 9.0e18) return null;
            n = (long) d;
        } else {
            return null;
        }
        return n >= lo && n <= hi ? Long.valueOf(n) : null;
    }

    static Long safeInt(Object value, long hi) {
        return safeInt(value, hi, 0);
    }

    private static final Map<String, String> STOP_MAP = Map.ofEntries(
            Map.entry("stop", "stop"), Map.entry("end_turn", "stop"), Map.entry("stop_sequence", "stop"), Map.entry("eos", "stop"),
            Map.entry("length", "length"), Map.entry("max_tokens", "length"), Map.entry("model_length", "length"),
            Map.entry("tool_calls", "tool_use"), Map.entry("tool_use", "tool_use"), Map.entry("function_call", "tool_use"),
            Map.entry("content_filter", "content_filter"), Map.entry("safety", "content_filter"),
            Map.entry("guardrail_intervened", "content_filter"), Map.entry("content_filtered", "content_filter"),
            Map.entry("recitation", "content_filter"), Map.entry("blocklist", "content_filter"),
            Map.entry("error", "error"));

    /** Maps a provider's stop reason (a String or an enum constant) onto the fixed vocabulary. */
    static String normalizeStopReason(Object value) {
        if (value == null || "".equals(value)) return null;
        String text;
        if (value instanceof Enum<?> e) text = e.name();
        else if (value instanceof String s) text = s;
        else return "other"; // never call toString() on an arbitrary object
        int dot = text.lastIndexOf('.');
        text = text.substring(dot + 1).strip().toLowerCase(Locale.ROOT);
        return STOP_MAP.getOrDefault(text, "other");
    }

    // ── Exceptions -> category, class name, code ──────────────────────────

    /** What may be recorded about a failure. */
    record ErrorInfo(String category, String exceptionClass, String code, boolean retryable) {}

    enum Context { LLM, TOOL, INTERNAL }

    private static final String[] STATUS_METHODS = {
            "statusCode", "getStatusCode", "getHttpStatus", "httpStatus", "getStatus", "status", "getRawStatusCode"};
    private static final String[] CODE_METHODS = {"getCode", "code", "getErrorCode", "errorCode", "getType", "type"};

    /** Calls a public no-argument accessor on the exception. Only numbers and strings are used by callers. */
    private static Object accessor(Throwable exc, String name) {
        try {
            Method m = exc.getClass().getMethod(name);
            Class<?> rt = m.getReturnType();
            boolean ok = rt == int.class || rt == long.class || rt == Integer.class || rt == Long.class || rt == String.class;
            if (!ok) return null;
            return m.invoke(exc);
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static Integer httpStatus(Throwable exc) {
        for (String name : STATUS_METHODS) {
            Object v = accessor(exc, name);
            if (v instanceof Number) {
                Long n = safeInt(v, 599, 100);
                if (n != null) return n.intValue();
            }
        }
        return null;
    }

    /** A provider's own error code, but only if it is in the fixed vocabulary. */
    private static String providerCode(Throwable exc) {
        for (String name : CODE_METHODS) {
            Object v = accessor(exc, name);
            if (v instanceof String s && SAFE_ERROR_CODES.contains(s)) return s;
        }
        return null;
    }

    private static String categoryFromStatus(int status) {
        if (status == 401 || status == 403) return "auth";
        if (status == 408 || status == 504) return "timeout";
        if (status == 429) return "rate_limit";
        if (status == 400 || status == 404 || status == 409 || status == 413 || status == 422) return "validation";
        if (status >= 500 && status <= 599) return "provider_error";
        return null;
    }

    /** Lower-cased simple class names of the exception and its superclasses, never its text. */
    private static String classNames(Throwable exc) {
        StringBuilder sb = new StringBuilder();
        for (Class<?> c = exc.getClass(); c != null && c != Object.class; c = c.getSuperclass()) {
            try {
                sb.append(c.getSimpleName().toLowerCase(Locale.ROOT)).append(' ');
            } catch (Throwable ignored) {
                // malformed class names: skip
            }
        }
        return sb.toString();
    }

    private static boolean anyOf(String joined, String... keys) {
        for (String k : keys) {
            if (joined.contains(k)) return true;
        }
        return false;
    }

    private static String categoryFromClass(Throwable exc) {
        String joined = classNames(exc);
        if (exc instanceof SocketTimeoutException || exc instanceof HttpTimeoutException || exc instanceof TimeoutException
                || anyOf(joined, "timeout", "timedout")) {
            return "timeout";
        }
        if (anyOf(joined, "ratelimit", "throttl", "toomanyrequests")) return "rate_limit";
        if (anyOf(joined, "authentication", "unauthorized", "forbidden", "permissiondenied", "accessdenied")) return "auth";
        if (exc instanceof ConnectException || exc instanceof UnknownHostException || exc instanceof NoRouteToHostException
                || exc instanceof SocketException || exc instanceof SSLException
                || anyOf(joined, "connectexception", "connectionexception", "connectionerror", "networkexception",
                        "networkerror", "unknownhost", "dnserror", "sslexception", "sslerror", "brokenpipe", "connectionreset")) {
            return "network";
        }
        if (joined.contains("validation") || exc instanceof IllegalArgumentException || exc instanceof ClassCastException) {
            return "validation";
        }
        return null;
    }

    /**
     * Reduces an exception to what Kivviq may record.
     *
     * The context decides only the generic bucket used when nothing more specific
     * is known. The exception's message, localized message, toString(), cause and
     * stack trace are never read: only its class names, its numeric HTTP status
     * and a provider code that is on the fixed list.
     */
    static ErrorInfo categorize(Throwable exc, Context context) {
        Integer status = httpStatus(exc);
        String category = status != null ? categoryFromStatus(status) : null;
        if (category == null) category = categoryFromClass(exc);
        if (category == null) {
            category = switch (context) {
                case LLM -> "provider_error";
                case TOOL -> "tool_error";
                default -> "unknown";
            };
        } else if (category.equals("validation") && context == Context.TOOL && status == null) {
            category = "tool_error";
        }

        String cls;
        try {
            cls = exc.getClass().getSimpleName();
        } catch (Throwable t) {
            cls = "";
        }
        if (!(CLASS.matcher(cls).matches() && !looksPrivate(cls))) cls = "Exception";

        String code = null;
        if (status != null) code = String.valueOf(status);
        else code = providerCode(exc);

        boolean retryable = category.equals("timeout") || category.equals("rate_limit") || category.equals("network")
                || (status != null && (status == 429 || (status >= 500 && status <= 599)));
        return new ErrorInfo(category, cls, code, retryable);
    }

    static ErrorInfo categorize(Throwable exc) {
        return categorize(exc, Context.INTERNAL);
    }
}
