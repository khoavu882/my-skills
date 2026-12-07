# Request context and support code

The small classes the error and validation path depend on, condensed from a production imperative Quarkus service. Imports and Javadoc are trimmed; Lombok `@Getter`/`@Setter` stand for plain accessors. Rename packages to the target's layout.

## Contents

1. Request filter: language and fallback trace id
2. Context beans: `LanguageContext`, `RequestTraceContext`, `TraceContext`
3. `Language` and the locale configuration
4. Why not `ContainerRequestContext.getLanguage()`
5. Bundle reading: `ResourceBundleUtil`, `UTF8Control`
6. Log helpers: `ExceptionUtil`, `LoggedValues`, `SanitizedCause`

## 1. Request filter: language and fallback trace id

One pre-matching filter fills the request contexts before routing, so an unmatched path or a rejected parameter is answered in the same language and envelope as any other error.

```java
/**
 * Language: the {@code language} query parameter when it names a supported language; else the most preferred
 * Accept-Language whose primary subtag names a supported one; else the configured default. A value that names
 * no supported language is passed over, never refused. Every response names its language and varies on
 * Accept-Language, so a cache never serves one caller's language to another.
 */
@Provider
@PreMatching
public class HttpFilters implements ContainerRequestFilter, ContainerResponseFilter {
    private final RequestTraceContext trace;
    private final LanguageContext language;
    /** Read per request: the filter is built before runtime configuration is available. */
    private final jakarta.inject.Provider<LocaleConfig> locales;

    HttpFilters(RequestTraceContext trace, LanguageContext language, jakarta.inject.Provider<LocaleConfig> locales) {
        this.trace = trace;
        this.language = language;
        this.locales = locales;
    }

    @Override
    public void filter(ContainerRequestContext request) {
        trace.setFallbackTraceId(UUID.randomUUID().toString());

        LocaleConfig locales = this.locales.get();
        language.setLanguage(locales.baseDefault());                  // stands when nothing below names a language
        String requested = request.getUriInfo().getQueryParameters().getFirst(AppConstant.PARAM_LANGUAGE);
        Language.fromWireCode(requested)
                .filter(locales.supported()::contains)
                .or(() -> accepted(request, locales))
                .ifPresent(language::setLanguage);
    }

    private static Optional<Language> accepted(ContainerRequestContext request, LocaleConfig locales) {
        List<Locale> acceptable;
        try {
            acceptable = request.getAcceptableLanguages();
        } catch (WebApplicationException e) {                          // a malformed header is passed over
            return Optional.empty();
        }
        return acceptable.stream()
                .map(Locale::getLanguage)
                .flatMap(tag -> Language.fromPrimaryTag(tag).stream())
                .filter(locales.supported()::contains)
                .findFirst();
    }

    @Override
    public void filter(ContainerRequestContext request, ContainerResponseContext response) {
        if (language.getLanguage() != null) {
            response.getHeaders().putSingle(HttpHeaders.CONTENT_LANGUAGE, language.getLanguage().tag());
        }
        String vary = response.getHeaderString(HttpHeaders.VARY);
        if (vary == null || Arrays.stream(vary.split(",")).map(String::strip)
                .noneMatch(HttpHeaders.ACCEPT_LANGUAGE::equalsIgnoreCase)) {
            response.getHeaders().add(HttpHeaders.VARY, HttpHeaders.ACCEPT_LANGUAGE);
        }
    }
}
```

- With no `Accept-Language` header, `getAcceptableLanguages()` returns a single wildcard locale with language `"*"` (`HttpHeaders` Javadoc), which names no supported language, so the default stands.
- The fallback trace id is used only while no span is current (section 2).
- A caller's correlation id may be an MDC field but never the `errorId`. Cut it to a fixed length, replace characters outside a safe set, set it in this pre-matching filter and remove it in the response filter. Quarkus keeps the MDC in the request's duplicated context, so lines logged on a worker thread carry it.
- Read the trace id only through the one `TraceContext` helper (section 2), which checks `SpanContext.isValid()`.
- Request data (language, trace) lives in request-scoped beans or the duplicated context, never in a bare `ThreadLocal`: thread locals are not propagated to `@RunOnVirtualThread` methods.

## 2. Context beans

```java
/** The language the current request is answered in, set once by the request filter. */
@RequestScoped @Getter @Setter
public class LanguageContext {
    private Language language;
}

/** The trace id the request falls back to when no span is current, set once by the request filter. */
@RequestScoped @Getter @Setter
public class RequestTraceContext {
    private String fallbackTraceId;
}

/** The one place that reads the trace, so the request log line, the error body and the log records name the same id. */
public final class TraceContext {
    private TraceContext() {}

    /** The current span's trace id, else the request's fallback; empty only when the request has neither. */
    public static Optional<String> traceId(RequestTraceContext request) {
        return currentTraceId().or(() -> Optional.ofNullable(request.getFallbackTraceId()));
    }

    /** The current span's trace id, 32 lowercase hex characters; empty when no valid span is current. */
    public static Optional<String> currentTraceId() {
        SpanContext span = Span.current().getSpanContext();      // io.opentelemetry.api.trace
        return span.isValid() ? Optional.of(span.getTraceId()) : Optional.empty();
    }
}
```

Outside a request (start-up, a scheduled job) the request-scoped beans are not active; the interpolator checks that `Arc.container()` is not null and its request context is active before reading `LanguageContext`, so it also works in plain unit tests (validation reference, section 3).

## 3. `Language` and the locale configuration

```java
/** wireCode is the API's language parameter value; tag is the language tag. They may differ (vn vs vi). */
@Getter @Accessors(fluent = true) @RequiredArgsConstructor
public enum Language {
    EN("en", "en"),
    VN("vn", "vi");

    private final String wireCode;
    private final String tag;

    public static Optional<Language> fromWireCode(String wireCode) {
        return Arrays.stream(values()).filter(l -> l.wireCode.equals(wireCode)).findFirst();
    }

    /** Exact match on the lower-case primary subtag; a case-insensitive match would fold non-ASCII letters. */
    public static Optional<Language> fromPrimaryTag(String primaryTag) {
        return Arrays.stream(values()).filter(l -> l.tag.equals(primaryTag) || l.wireCode.equals(primaryTag)).findFirst();
    }
}

/** A value that names no language fails the start rather than a request. Config rules: `references/configuration.md`. */
@ConfigMapping(prefix = "app.locale")
public interface LocaleConfig {
    Language baseDefault();

    @NotEmpty(message = ValidationKeyConstant.LOCALE_SUPPORTED_INVALID)
    Set<Language> supported();
}
```

The languages are the service's; the shape stays.

## 4. Why not `ContainerRequestContext.getLanguage()`

Some boilerplates resolve the response language with `ContainerRequestContext.getLanguage()` and default to English. In Jakarta REST that method is "Get the language of the entity. Returns: the language of the entity or null if not specified" (`ContainerRequestContext` Javadoc), and `HttpHeaders.getLanguage()` is "Get the language of the request entity". The language a caller wants the answer in is `getAcceptableLanguages()`: "Get a list of languages that are acceptable for the response". In HTTP terms the entity's language is its `Content-Language` header, so a GET with `Accept-Language: vi` gets English from such a boilerplate. Use `LanguageContext`, filled by the filter in section 1, and the configured default instead of a hard-coded English.

## 5. Bundle reading

```java
/** Requested locale, then base, never the JVM default; read as strict UTF-8. */
public final class ResourceBundleUtil {
    private static final System.Logger LOG = System.getLogger(ResourceBundleUtil.class.getName());
    /** Bounded by the keys the code names times the supported locales. */
    private static final Set<List<Object>> LOGGED_GAPS = ConcurrentHashMap.newKeySet();

    private ResourceBundleUtil() {}

    /** @throws MissingResourceException when neither bundle has the key */
    public static String getKeyWithResourceBundle(String bundleName, Locale locale, String key) {
        return ResourceBundle.getBundle(bundleName, locale, UTF8Control.INSTANCE).getString(key);
    }

    /** The message, or the key itself when neither bundle has it: logged once per bundle, locale and key. */
    public static String getKeyWithResourceBundleOrFallback(String bundleName, Locale locale, String key) {
        try {
            return getKeyWithResourceBundle(bundleName, locale, key);
        } catch (MissingResourceException e) {
            if (LOGGED_GAPS.add(List.of(bundleName, locale, key))) {
                LOG.log(System.Logger.Level.WARNING, "no {0} message for key {1} in bundle {2}", locale, key, bundleName);
            }
            return key;
        }
    }
}

/** Strict UTF-8 .properties; no bundle class lookup; no fallback to the JVM default locale. */
public final class UTF8Control extends ResourceBundle.Control {
    /** Stateless; ResourceBundle.getBundle caches per control, so every caller shares this one. */
    public static final UTF8Control INSTANCE = new UTF8Control();

    private UTF8Control() {}

    @Override public List<String> getFormats(String baseName) { return FORMAT_PROPERTIES; }

    @Override public Locale getFallbackLocale(String baseName, Locale locale) { return null; }

    @Override
    public ResourceBundle newBundle(String baseName, Locale locale, String format, ClassLoader loader, boolean reload)
            throws IOException {
        if (!FORMAT_PROPERTIES.contains(format)) return null;
        String name = toResourceName(toBundleName(baseName, locale), "properties");
        try (InputStream in = open(loader, name, reload)) {
            if (in == null) return null;
            try (Reader reader = new InputStreamReader(in, StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT))) {
                return new PropertyResourceBundle(reader);
            }
        }
    }

    private static InputStream open(ClassLoader loader, String name, boolean reload) throws IOException {
        if (!reload) return loader.getResourceAsStream(name);
        URL url = loader.getResource(name);
        if (url == null) return null;
        URLConnection connection = url.openConnection();
        connection.setUseCaches(false);
        return connection.getInputStream();
    }
}
```

- `ErrorResponses` and the interpolator use the fallback form; only `AppError.message` and the bundle tests use the throwing form, and `ErrorResponses` catches it.
- A plain `InputStreamReader(in, UTF_8)` replaces a bad byte with U+FFFD silently; the `REPORT` decoder fails the load, so a broken file is found by the bundle tests.

## 6. Log helpers

```java
/** The failure and its causes, outermost first; stops at a loop and after MAX_DEPTH. */
public final class ExceptionUtil {
    private static final int MAX_DEPTH = 32;
    private ExceptionUtil() {}

    public static List<Throwable> causeChain(Throwable failure) {
        Set<Throwable> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        List<Throwable> chain = new ArrayList<>();
        for (Throwable cause = failure; cause != null && chain.size() < MAX_DEPTH && seen.add(cause); cause = cause.getCause()) {
            chain.add(cause);
        }
        return chain;
    }

    public static <T extends Throwable> Optional<T> findCause(Throwable failure, Class<T> type) {
        return causeChain(failure).stream().filter(type::isInstance).map(type::cast).findFirst();
    }
}

/** What an error line says of args and causes: never a value that may be personal. */
final class LoggedValues {
    private LoggedValues() {}

    static String args(List<Object> args) { return list(args); }

    static String causes(Throwable failure) {
        return ExceptionUtil.causeChain(failure).stream().map(c -> c.getClass().getName()).collect(Collectors.joining(" <- "));
    }

    private static String list(Iterable<?> values) {
        return StreamSupport.stream(values.spliterator(), false).map(LoggedValues::value)
                .collect(Collectors.joining(", ", "[", "]"));
    }

    private static String value(Object arg) {
        return switch (arg) {
            case null -> "null";
            case UUID uuid -> uuid.toString();
            case Number number -> number.toString();
            case Boolean bool -> bool.toString();
            case Enum<?> constant -> constant.name();
            case TemporalAccessor time -> time.toString();
            case Iterable<?> values -> list(values);
            default -> arg.getClass().getSimpleName();              // text may be a phone number: type only
        };
    }
}

/** A copy of a failure for a log record: class names and frames of the chain, never a message. */
public final class SanitizedCause extends Throwable {
    private static final int MAX_DEPTH = 8;
    private final String type;

    private SanitizedCause(Throwable original, SanitizedCause cause) {
        super(null, cause, false, true);
        this.type = original.getClass().getName();
        setStackTrace(original.getStackTrace());
    }

    /** The chain as copies; a longer chain keeps its first MAX_DEPTH - 1 and its root. Null for no failure. */
    public static Throwable of(Throwable failure) {
        List<Throwable> chain = ExceptionUtil.causeChain(failure);
        SanitizedCause copy = null;
        for (int level = chain.size() - 1; level >= 0; level--) {
            if (level < MAX_DEPTH - 1 || level == chain.size() - 1) copy = new SanitizedCause(chain.get(level), copy);
        }
        return copy;
    }

    @Override public String toString() { return type; }
}
```

- `LoggedValues` trusts types, not meaning: a customer number typed `long` prints in clear. Never pass a customer identifier as an exception arg or lock id; if support needs it, pass it masked as text.
- Outside the error builder, adapters and jobs never log `e.getMessage()` or a full exception; log the exception class and a reason code, because driver and client messages carry values.
- `SanitizedCause` keeps frames, so a 5xx is still debuggable, but drops every message, which drivers and parsers fill with the value they refused.
- The original exception is not changed; suppressed exceptions are not copied.

## Avoid

- Parsing `Accept-Language` with the exact-match parser used for an API's own `language` value: `en-US` or a q-value list then falls back to the default.
- Reading `ContainerRequestContext.getLanguage()` for the answer.
- `ResourceBundle.getBundle(name, locale)` without a control.
- Logging a missing key on every request.
- `LOG.warn(msg, e)` or `e.getMessage()` in adapters.
- ERROR with a stack for every status.
- A caller header as `errorId`, with a literal fallback.
- A status rewrite that is not logged.

Official: `ContainerRequestContext` Javadoc, https://jakarta.ee/specifications/restful-ws/3.1/apidocs/jakarta.ws.rs/jakarta/ws/rs/container/ContainerRequestContext.html ; `HttpHeaders` Javadoc, https://jakarta.ee/specifications/restful-ws/3.1/apidocs/jakarta.ws.rs/jakarta/ws/rs/core/HttpHeaders.html
