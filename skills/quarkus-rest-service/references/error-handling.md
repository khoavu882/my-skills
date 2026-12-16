# Error handling: catalogue, kinds, mappers, bundles

The pattern, condensed from a production imperative Quarkus service. Package names are left out; put each type where the target's layout says (see `references/class-structure.md`). Code marked "sketch" is a shape to adapt, not code to paste. If the target already answers in a different envelope that a consumer depends on, keep that envelope and apply the rest of this file behind it (section 9).

## Contents

1. Trace the existing contract first
2. Catalogue: `AppError`, `ErrorsEnum`, key constants
3. `ServiceException` and its kinds
4. Domain exceptions and the one translation
5. `ErrorResponses`: the one builder
6. Mappers, including infrastructure failures
7. Bundles and the safe fallback
8. Logging and privacy
9. Legacy wire envelopes: wrap at the end
10. Quarkus mapper APIs: Jakarta `ExceptionMapper` or `@ServerExceptionMapper`
11. Boilerplate gaps (do not copy)
12. Adding an error: checklist and tests
13. Upstream (dependency) errors

Request filter, language and trace context, bundle reader and log helpers: `references/request-context-and-support.md`.

## 1. Trace the existing contract first

Read, in this order: an exception class and one throw site; the mapper that answers it; the envelope record; the bundle the message comes from; the log line; the tests that freeze them (bundle-key tests, mapper status tests, integration tests of the error body). Then extend that path. A second envelope, a parallel exception hierarchy or a second bundle splits the contract in two, and the halves drift.

## 2. Catalogue

```java
public interface AppError extends Serializable {
    String entityName();
    String errorKey();

    default String fullKey() { return String.join(".", entityName(), errorKey()); }

    default String bundle() { return AppConstant.I18N_ERROR; } // "i18n/error_messages"

    /** @throws MissingResourceException when the bundle has no message for the key */
    default String message(Locale locale, Object... args) {
        return String.format(locale, ResourceBundleUtil.getKeyWithResourceBundle(bundle(), locale, fullKey()), args);
    }
}

@Getter @Accessors(fluent = true) @RequiredArgsConstructor
public enum ErrorsEnum implements AppError {
    SYSTEM_BAD_REQUEST(EntitiesConstant.SYSTEM, ErrorsKeyConstant.BAD_REQUEST),
    SYSTEM_UNAUTHORIZED(EntitiesConstant.SYSTEM, ErrorsKeyConstant.UNAUTHORIZED),
    SYSTEM_FORBIDDEN(EntitiesConstant.SYSTEM, ErrorsKeyConstant.FORBIDDEN),
    SYSTEM_NOT_FOUND(EntitiesConstant.SYSTEM, ErrorsKeyConstant.NOT_FOUND),
    SYSTEM_INTERNAL_SERVER_ERROR(EntitiesConstant.SYSTEM, ErrorsKeyConstant.INTERNAL_SERVER_ERROR),
    SYSTEM_LOCK_TIMEOUT(EntitiesConstant.SYSTEM, ErrorsKeyConstant.LOCK_TIMEOUT),
    SYSTEM_DATABASE_UNAVAILABLE(EntitiesConstant.SYSTEM, ErrorsKeyConstant.DATABASE_UNAVAILABLE),
    ORDER_NOT_FOUND(EntitiesConstant.ORDER, ErrorsKeyConstant.NOT_FOUND),
    ORDER_REFERENCE_CONFLICT(EntitiesConstant.ORDER, ErrorsKeyConstant.REFERENCE_CONFLICT),
    PRICING_QUOTE_FAILED(EntitiesConstant.PRICING, ErrorsKeyConstant.QUOTE_FAILED),
    PRICING_UNAVAILABLE(EntitiesConstant.PRICING, ErrorsKeyConstant.UNAVAILABLE);

    private final String entityName;
    private final String errorKey;
}
```

Rules:
- Key `<entity>.<action>`, snake_case, both halves literal constants (`EntitiesConstant`, `ErrorsKeyConstant`), so a key can be searched for in code.
- The entry carries no HTTP status and no text. The kind thrown with it decides the status; the bundle holds the text. That keeps one key usable from a 404 in one use case and a hidden 404 in another.
- The `system.*` entries above are the generic set every service needs: the REST layer's 400/401/403/404, the catch-all 500, the lock timeout 503 and the database outage 503.
- Dependency failures live in the same catalogue (section 13); a second client-error enum is a second catalogue.

## 3. `ServiceException` and its kinds

```java
public abstract class ServiceException extends RuntimeException {
    @Getter @Accessors(fluent = true)
    private final AppError error;
    /** Only fills the message in; does not survive serialization. */
    private final transient List<Object> args;

    protected ServiceException(AppError error, Object... args) { this(error, null, args); }

    protected ServiceException(AppError error, Throwable cause, Object... args) {
        super(cause);
        this.error = error;
        this.args = Collections.unmodifiableList(Arrays.asList(args.clone()));
    }

    public List<Object> args() { return args == null ? List.of() : args; }

    /** English, for logs and stack traces; never throws. */
    @Override
    public String getMessage() {
        try {
            return error.message(Locale.ENGLISH, args().toArray());
        } catch (MissingResourceException | IllegalFormatException e) {
            return error.fullKey() + " " + args();
        }
    }
}
```

One subclass per answer, each a two-constructor class (`(AppError, Object...)` and, where a cause is wrapped, `(AppError, Throwable, Object...)`):

| Kind | Status | Throw it when |
|---|---|---|
| `BadRequestException` | 400 | Input is wrong in a way only the service can see (unknown cursor, attribute rules across fields). |
| `UnauthorizedException` | 401 | The call carries no usable caller identity (no session, no resolved customer). |
| `EntityNotFoundException` | 404 | What the request names does not exist, or exists for another customer (do not reveal which). |
| `EntityConflictException` | 409 | It exists, but its state refuses the change (already final, reference taken, amount mismatch). |
| `TooManyRequestsException` | 429 | A quota or lockout refuses the call; pass the retry time as an arg. |
| `InternalServerErrorException` | 500 | A defect or broken invariant the caller cannot fix (wrap the cause). |
| `BadGatewayException` | 502 | A dependency answered, but with a failure or an answer we cannot use. |
| `ServiceUnavailableException` | 503 | A dependency or the database did not answer, or a lock wait ran out; the caller may retry. |

```java
public static Response.Status status(Class<? extends ServiceException> kind) {
    if (BadRequestException.class.isAssignableFrom(kind)) return Response.Status.BAD_REQUEST;
    if (UnauthorizedException.class.isAssignableFrom(kind)) return Response.Status.UNAUTHORIZED;
    if (EntityNotFoundException.class.isAssignableFrom(kind)) return Response.Status.NOT_FOUND;
    if (EntityConflictException.class.isAssignableFrom(kind)) return Response.Status.CONFLICT;
    if (TooManyRequestsException.class.isAssignableFrom(kind)) return Response.Status.TOO_MANY_REQUESTS;
    if (ServiceUnavailableException.class.isAssignableFrom(kind)) return Response.Status.SERVICE_UNAVAILABLE;
    if (BadGatewayException.class.isAssignableFrom(kind)) return Response.Status.BAD_GATEWAY;
    // InternalServerErrorException, and any kind this table does not know yet: never the caller's fault.
    return Response.Status.INTERNAL_SERVER_ERROR;
}
```

The table is static and takes a `Class`, so OpenAPI declarations and tests use the same source as the answer. `isAssignableFrom` rather than `getClass().equals` lets a subclass keep its parent's status.

One kind per status. Never add a second kind for a status that has one (an `InvalidFieldException` beside `BadRequestException`): the code table is keyed by key, so a second kind adds nothing, and readers assume the kind chooses the code.

`UnauthorizedException` is thrown from the request filter that checks the session. That filter is ordered after the filter that fills language and trace, so the answer carries a specific key (a session-required key), the request's language and the `errorId`.

Architecture rules for the error path:
- No `jakarta.ws.rs..` import in the application layer: the kinds share simple names with `BadRequestException`, `InternalServerErrorException` and `ServiceUnavailableException` from Jakarta REST, and a wrong import compiles.
- Adapters throw no `WebApplicationException` subclass.
- Every `Throwable` in `application.exception` is a `ServiceException` kind.

Args: pass identifying values (ids, codes, limits, times) in the order the message's `%1$s`, `%2$s` use them. Personal data (phone numbers, names, account numbers) never goes in as an arg: the message carries args to the caller, and the log line would have to drop them anyway.

## 4. Domain exceptions and the one translation

The domain does not know HTTP or bundles. It throws data:

```java
public abstract sealed class DomainException extends RuntimeException
        permits ReferenceTakenException, OrderLockTimeoutException, RowLockTimeoutException /* ... */ {
    protected DomainException() { super(); }
    /** Keeps the cause's text out of this one's message. */
    protected DomainException(Throwable cause) { super(null, cause); }
    protected abstract Map<String, Object> context();
    @Override public final String getMessage() { return context().toString(); }
}
```

The application translates every one in one place, an exhaustive `switch` with no `default`, so adding a permitted subclass breaks the build until it is mapped:

```java
public static ServiceException translate(DomainException exception) {
    return switch (exception) {
        case OrderLockTimeoutException e -> new ServiceUnavailableException(ErrorsEnum.SYSTEM_LOCK_TIMEOUT, e, e.orderId());
        case RowLockTimeoutException e -> new ServiceUnavailableException(ErrorsEnum.SYSTEM_LOCK_TIMEOUT, e, e.row());
        case ReferenceTakenException e -> new EntityConflictException(ErrorsEnum.ORDER_REFERENCE_CONFLICT, e, e.reference());
        // A state only a defect reaches: 500, cause kept.
        case DuplicateFinalStateException e -> new InternalServerErrorException(ErrorsEnum.SYSTEM_INTERNAL_SERVER_ERROR, e, e.orderId());
    };
}
```

A use case that handles one differently (retry in a new transaction, treat as success) catches that one itself before it reaches the mapper. `DomainExceptionMapper` calls `translate` for the rest. Invariant guards stay JDK `IllegalArgumentException` / `IllegalStateException` with plain text and fall to the 500 handler.

Persistence adapters turn driver failures into domain exceptions at the adapter, never in the service: lock wait timeout or deadlock (MySQL error 1205 / 1213; other databases have their own codes) → `RowLockTimeoutException`; a named unique key violation → the specific `*TakenException`. Anything else is rethrown unchanged and becomes a 500.

## 5. `ErrorResponses`: the one builder

```java
@ApplicationScoped
public class ErrorResponses {
    private static final Logger LOG = Logger.getLogger(ErrorResponses.class);
    private static final String LINE = "errorId=%s status=%d keys=%s args=%s cause=%s";

    private final RequestTraceContext trace;
    private final LanguageContext language;
    private final MeterRegistry meters;

    ErrorResponses(RequestTraceContext trace, LanguageContext language, MeterRegistry meters) {
        this.trace = trace;
        this.language = language;
        this.meters = meters;
    }

    public Response of(int status, AppError error, Throwable cause) { return of(status, null, error, cause); }

    public Response of(int status, String path, AppError error, Throwable cause) {
        List<Object> args = cause instanceof ServiceException e ? e.args() : List.of();
        return of(status, List.of(new ErrorMessage(path, error.fullKey(), message(error, args))), cause);
    }

    public Response of(int status, List<ErrorMessage> errors, Throwable cause) {
        String errorId = TraceContext.traceId(trace).orElseGet(() -> UUID.randomUUID().toString());
        List<String> keys = errors.stream().map(ErrorMessage::key).toList();
        List<Object> args = cause instanceof ServiceException e ? e.args() : List.of();
        if (status == 500) {
            LOG.errorf(SanitizedCause.of(cause), LINE, errorId, status, keys, LoggedValues.args(args), LoggedValues.causes(cause));
        } else {
            LOG.warnf(LINE, errorId, status, keys, LoggedValues.args(args), LoggedValues.causes(cause));
            if (status == 502 || status == 503) {
                // name and tags are fixed sets (status, catalogue key): never an id, a message or an arg
                keys.forEach(key -> meters.counter("app.errors.upstream", "status", String.valueOf(status), "key", key).increment());
            }
        }
        return Response.status(status).type(MediaType.APPLICATION_JSON_TYPE)
                .entity(new ErrorResponse(errorId, errors)).build();
    }

    /** A missing key or a format its args do not fit answers with the key: a bundle gap never fails the error. */
    private String message(AppError error, List<Object> args) {
        try {
            return error.message(locale(), args.toArray());
        } catch (MissingResourceException e) {
            // logs once per bundle, locale and key, not on every request
            return ResourceBundleUtil.getKeyWithResourceBundleOrFallback(error.bundle(), locale(), error.fullKey());
        } catch (IllegalFormatException e) {
            LOG.errorf("the %s message for key %s does not fit its args", locale(), error.fullKey());
            return error.fullKey();
        }
    }

    private Locale locale() { return Locale.forLanguageTag(language.getLanguage().tag()); }
}

public record ErrorResponse(String errorId, List<ErrorMessage> errors) {
    public ErrorResponse { errors = List.copyOf(errors); }
}

public record ErrorMessage(@JsonInclude(JsonInclude.Include.NON_NULL) String path, String key, String message) {}
```

`errorId` is the current span's trace id, so it opens the trace directly; with no span, one random UUID (`UUID.randomUUID()`, exempt from the public-id generator rule of `references/api-design.md`) chosen by the request filter and reused for every error and log line of the request (`references/request-context-and-support.md`). A caller-supplied request-id header is never the error id: the caller would control what support searches for, and it links to no trace.

## 6. Mappers, including infrastructure failures

Each mapper is thin, with constructor injection, and only picks status, path and key:

| Mapper | Handles | Answer |
|---|---|---|
| `ServiceExceptionMapper` | `ServiceException` | `status(kind)`, the exception's key and args |
| `DomainExceptionMapper` | `DomainException` | `translate(e)`, then as above |
| `ConstraintViolationExceptionMapper` | `jakarta.validation.ConstraintViolationException` | 400, one entry per violation (validation reference, section 6) |
| `MismatchedInputExceptionMapper` | Jackson `MismatchedInputException` | 400 `system.bad_request`, `path` = innermost field name, value never repeated |
| `WebApplicationExceptionMapper` | `WebApplicationException` | the REST layer's own status in the platform body; 401/403/404 → `system.*`, other 4xx → `system.bad_request`, 5xx → `system.internal_server_error` |
| `JdbcConnectionExceptionMapper` | Hibernate `org.hibernate.exception.JDBCConnectionException`, which can arrive wrapped: match it by walking the cause chain (in the catch-all mapper or a helper), not by the mapper's declared type | 503 `system.database_unavailable` (sketch below) |
| `RollbackExceptionMapper` | `jakarta.transaction.RollbackException` | the mapped answer of the first `ServiceException`/`DomainException` in its cause chain, else 500 `system.internal_server_error`; never its message (sketch below) |
| `ErrorsHandler` | `Throwable` | 500 `system.internal_server_error`, cause logged sanitized |

```java
@Provider
public class ServiceExceptionMapper implements ExceptionMapper<ServiceException> {
    private final ErrorResponses errors;
    ServiceExceptionMapper(ErrorResponses errors) { this.errors = errors; }

    @Override
    public Response toResponse(ServiceException exception) {
        return errors.of(status(exception.getClass()).getStatusCode(), exception.error(), exception);
    }
}

@Provider
public class WebApplicationExceptionMapper implements ExceptionMapper<WebApplicationException> {
    private final ErrorResponses errors;
    WebApplicationExceptionMapper(ErrorResponses errors) { this.errors = errors; }

    @Override
    public Response toResponse(WebApplicationException exception) {
        int status = exception.getResponse().getStatus();
        return errors.of(status, errorOf(status), exception);
    }

    static ErrorsEnum errorOf(int status) {
        if (Family.familyOf(status) == Family.SERVER_ERROR) return ErrorsEnum.SYSTEM_INTERNAL_SERVER_ERROR;
        return switch (Response.Status.fromStatusCode(status)) {
            case UNAUTHORIZED -> ErrorsEnum.SYSTEM_UNAUTHORIZED;
            case FORBIDDEN -> ErrorsEnum.SYSTEM_FORBIDDEN;
            case NOT_FOUND -> ErrorsEnum.SYSTEM_NOT_FOUND;
            case null, default -> ErrorsEnum.SYSTEM_BAD_REQUEST;
        };
    }
}
```

Infrastructure failures (sketches; confirm with a test which exception the target's stack actually raises):

```java
/** The database did not answer: retryable, so 503, not 500. */
@Provider
public class JdbcConnectionExceptionMapper implements ExceptionMapper<JDBCConnectionException> {
    private final ErrorResponses errors;
    JdbcConnectionExceptionMapper(ErrorResponses errors) { this.errors = errors; }

    @Override
    public Response toResponse(JDBCConnectionException exception) {
        return errors.of(Response.Status.SERVICE_UNAVAILABLE.getStatusCode(), ErrorsEnum.SYSTEM_DATABASE_UNAVAILABLE, exception);
    }
}

/** A failed commit: answer what caused it; its own message names internals and never reaches the wire. */
@Provider
public class RollbackExceptionMapper implements ExceptionMapper<RollbackException> {
    private final ErrorResponses errors;
    RollbackExceptionMapper(ErrorResponses errors) { this.errors = errors; }

    @Override
    public Response toResponse(RollbackException exception) {
        Optional<ServiceException> cause = ExceptionUtil.findCause(exception, ServiceException.class)
                .or(() -> ExceptionUtil.findCause(exception, DomainException.class).map(DomainExceptions::translate));
        return cause.map(e -> errors.of(status(e.getClass()).getStatusCode(), e.error(), exception))
                .orElseGet(() -> errors.of(Response.Status.INTERNAL_SERVER_ERROR.getStatusCode(),
                        ErrorsEnum.SYSTEM_INTERNAL_SERVER_ERROR, exception));
    }
}
```

How each infrastructure case is answered:

| Case | Answer | Why |
|---|---|---|
| Database connection failure | 503 `system.database_unavailable` | The caller can retry; 500 would say the service is broken. Hibernate may convert failures into Jakarta Persistence exceptions, and a commit failure can come wrapped in `RollbackException`, so the sketch's mapper alone can miss it: test the wrapped case and find the cause by walking the chain. |
| JTA `RollbackException` at commit | the cause's own answer, else 500 without its message | Its message names the transaction internals. Jakarta REST uses at most one exception mapper per request (the Jakarta REST specification, "Server Runtime"), so a mapper cannot rethrow the cause to another mapper; resolve the cause inside it. Whether the commit failure reaches the mapper as `RollbackException` or wrapped depends on where the transaction ends; a test that forces a rollback shows it. |
| A bundle gap (`MissingResourceException`) | never reaches a mapper | Every lookup on the error path falls back to the key (sections 5 and 7). No mapper for it. |
| Unknown path 404, wrong method 405, unsupported media type 415 | `WebApplicationExceptionMapper`, status kept, platform body | Jakarta REST raises `NotFoundException`, `NotAllowedException`, `NotSupportedException`, all `WebApplicationException`s, when matching finds no resource, method or media type (the Jakarta REST specification, "Request Matching"). One mapper keeps the envelope for all of them. |
| A checked `URISyntaxException` from service code | the catch-all's 500 | It is a defect in building a URI, not a caller error. |

Prove each infrastructure answer with a test that forces the failure (stop the database; fail a commit) and asserts status and key; do not assume the 503 and rollback answers. A connection-pool acquisition timeout is also "the database did not answer": map it to the same 503 key once a test shows which exception the stack raises.

Streaming endpoints (server-sent events, `Multi`, large downloads) run neither exception mappers nor response filters once part of the response may be written. Validate and fail before the first byte, and test a mid-stream failure on its own.

A response filter is skipped when the client drops the connection. A filter that records something (audit, metrics) and must always run is marked `@Cancellable(false)` (`org.jboss.resteasy.reactive.server.Cancellable`), or `@ServerResponseFilter(cancellable = false)` for a declarative filter. Check the project's Quarkus version has the attribute. The envelope filter does not need it: nobody reads the answer.

`MismatchedInputExceptionMapper` is declared for that exact type because Quarkus REST ships its own mapper for it, which answers with no body. Jakarta mapper selection picks the nearest superclass, so `ErrorsHandler` on `Throwable` never shadows the specific mappers (`Providers.getExceptionMapper`: "Returns the provider whose generic type is the nearest superclass of type").

## 7. Bundles and the safe fallback

- Files: `src/main/resources/i18n/error_messages.properties` (base), plus one per supported language (`_en`, `_vi`, ...). The base file is the service's default language. Every file holds the same key set.
- Messages are `String.format` templates with positional specifiers only (`%1$s`, `%2$s`). Every language uses the same positions.
- Read with one `ResourceBundleUtil` through a strict UTF-8 `ResourceBundle.Control` whose `getFallbackLocale` returns `null`: requested locale, then base, never the JVM default, so the answer does not depend on the host. A malformed byte fails the load instead of printing U+FFFD. Code: `references/request-context-and-support.md`.
- A missing key or a format its args do not fit answers with the key and logs once. The error path must not throw, or a bundle gap becomes a 500 with no body.
- Error keys and validation keys never share a bundle or a key.

```properties
# error_messages_en.properties
order.not_found=No order was found for this reference.
shipment.track_too_early=The shipment %1$s cannot be tracked yet. Try again after %2$s.
system.database_unavailable=The service is temporarily unavailable. Please retry later.
```

## 8. Logging and privacy

- 500 (a defect): ERROR with `SanitizedCause.of(cause)`, a copy of the chain with class names and frames and no messages (drivers and parsers put the rejected value in the message).
- A 502 or 503 the caller may retry (lock wait, dependency or database not answering): WARN, one line with the cause chain as class names, plus a counter per key. An alert on the counter reports the outage, so one outage raises one alert instead of thousands of ERROR stacks.
- A line that an alert matches (a counter name, a log text) is written in one place, by one helper or constant, and carries the id someone needs to act on it. Copies at each call site drift, and a copy that drops the id cannot be acted on.
- Every other status: WARN, one line, no stack trace, so a flood of bad requests writes one line each.
- The line carries `errorId`, status, keys, args written only as ids, numbers, booleans, enums, times (anything else as its type name), and the cause chain as class names (`LoggedValues`). `LoggedValues` trusts types, not meaning: a customer number typed `long` prints in clear. Never pass a customer identifier as an exception arg or lock id; if support needs it, pass it masked as text.
- Put `errorId`, `status` and `keys` in the MDC for the error line, and the fallback trace id only when no span is current. In JSON logs the MDC sits under `mdc` unless `quarkus.log.console.json.mdc.flat-fields=true`; match the field name the log pipeline indexes.
- A caller's correlation id may be an MDC field but never the `errorId`. Cut it to a fixed length, replace characters outside a safe set, set it in a pre-matching filter and remove it in a response filter. Quarkus keeps the MDC in the request's duplicated context, so worker-thread lines carry it.
- Outside the error builder, adapters and jobs never log `e.getMessage()` or a full exception. Log the exception class and a reason code, because driver and client messages carry values.
- Hibernate logs the driver's message of a failed statement itself: under a logger category that differs between Hibernate ORM versions (`org.hibernate.orm.jdbc.error` in recent ones, `org.hibernate.engine.jdbc.spi.SqlExceptionHelper` in older ones; check the project's version). Driver text can hold values, so set that category to ERROR or `OFF` in configuration, under the category the project's version uses (for example `quarkus.log.category."org.hibernate.orm.jdbc.error".level`).
- A response filter that rewrites an already-logged error to another status logs the rewrite.
- Spans record the exception type only, never its message, and a test fails if an upgrade starts recording messages. A 4xx leaves the span unmarked; spans the service opens set error status from the same `status(kind)` table. Span attributes and MDC values carry no personal data, and no user ids.
- The OpenTelemetry Java SDK has no public stable switch for this. The `exception.*` attributes come from an `ExceptionAttributeResolver` (`io.opentelemetry.sdk.common.internal`), set on the `SdkTracerProviderBuilder` only through `io.opentelemetry.sdk.trace.internal.SdkTracerProviderUtil.setExceptionAttributeResolver`, a class its Javadoc calls internal, experimental and unstable. Use it from the place that customises the SDK tracer provider only if the test above guards it, and re-check it on every SDK upgrade.
- Set the trace sampler explicitly per profile; error lines carry the trace id whatever the sampling. The default sampler differs between Quarkus versions (a ratio below 100% in production in some, `parentbased_always_on` with ratio 1.0, so every trace, in others): check the guide for the project's version. `quarkus.otel.traces.sampler` is a build-time property and its `.arg` is a runtime one.
- Read the trace id only through one trace helper that checks `SpanContext.isValid()`: an invalid span's trace id is all zeros and must never be stored.
- Request data (language, trace) lives in request-scoped beans or the duplicated context, never in a bare `ThreadLocal`: thread locals are not propagated to `@RunOnVirtualThread` methods.
- The wire gets the key and the bundle message. Never `exception.getMessage()` of a library exception, a stack trace, a SQL state, or a dependency's own error text.

## 9. Legacy wire envelopes: wrap at the end

When a consumer fixes another envelope, for example a mobile app that reads `{success, code, readableCode, message, data}` at HTTP 200 with one int code per error, the service does not change its errors for it. Everything up to the mappers stays this contract: catalogue keys, validation keys, kinds, `ErrorResponses`, the platform body, bundles, logs. One response filter at the very end wraps the finished platform answer into the legacy envelope.

```
throw site / constraint -> mapper -> ErrorResponses -> platform body {errorId, errors[{path,key,message}]}
                                                             |
                         response filter, runs last          v
                         this call needs the envelope? -> errors[0].key -> code table -> HTTP 200 {success:false, code, ...}
                         otherwise                     -> platform body unchanged
```

Jakarta REST sorts response filters in descending priority order, the reverse of request filters (the Jakarta REST specification, "Priorities"), so a low priority value runs late. A mapped error response goes through the response filter chain like any other ("Server Runtime"), which is what lets the filter see every error.

Sketch of the filter (`EnvelopeAdapter`, `Selection`, `AppReply`, `AppWire` stand for the service's or a shared library's envelope types):

```java
public class AppEnvelopeFilter {
    private static final Logger LOG = Logger.getLogger(AppEnvelopeFilter.class);

    /** A low value: response filters run in descending priority, so this one runs after the others. */
    @ServerResponseFilter(priority = Priorities.AUTHENTICATION)
    public void respond(ContainerRequestContext request, ContainerResponseContext response, ResourceInfo route) {
        var selection = adapter.select(facts(request));          // caller type, app version, route
        if (selection.form() != WireForm.ENVELOPE || alreadyOnTheAppWire(route, response)) {
            return;                                               // other callers keep the platform answer
        }
        var reply = reply(selection, response.getStatus(), response.getEntity());
        if (reply.httpStatus() != response.getStatus() && response.getEntity() instanceof ErrorResponse error) {
            LOG.warnf("errorId=%s status=%d rewritten to status=%d", error.errorId(), response.getStatus(), reply.httpStatus());
        }
        response.setStatus(reply.httpStatus());
        response.setEntity(reply.body() == null ? null : AppWire.of(reply.body()), NO_ANNOTATIONS, MediaType.APPLICATION_JSON_TYPE);
    }

    AppReply reply(Selection selection, int status, Object entity) {
        if (entity instanceof ErrorResponse error) {               // the platform body, read back by key
            var first = error.errors().getFirst();
            // A key the code table does not know goes on as null, so the status family decides the code.
            var key = adapter.codes().entries().containsKey(first.key()) ? first.key() : null;
            // The app shows its own text by code; the message is a debug aid, copied only for a caller error.
            var message = Family.familyOf(status) == Family.CLIENT_ERROR ? first.message() : null;
            return adapter.respond(selection, status, null, key, message);
        }
        return adapter.respond(selection, status, entity, null, null);  // a success: data = entity
    }
}
```

The code table is keyed by the key string, so it covers validation keys and catalogue keys in one place:

```java
// Sketch: codes are illustrative.
public final class AppErrorCodes {
    public record AppCode(int code, String readableCode) {}

    /** Keyed by the key on the platform body: validation keys and catalogue keys alike. */
    private static final Map<String, AppCode> CODES = Map.ofEntries(
            Map.entry(ValidationKeyConstant.QUOTE_AMOUNT_INVALID, new AppCode(1030, "QUOTE_AMOUNT_INVALID")),
            Map.entry(ValidationKeyConstant.QUOTE_MERCHANT_ID_INVALID, new AppCode(1031, "QUOTE_MERCHANT_INVALID")),
            Map.entry(ErrorsEnum.QUOTE_REFERENCE_CONFLICT.fullKey(), new AppCode(1020, "REFERENCE_CONFLICT")),
            Map.entry(ErrorsEnum.SYSTEM_BAD_REQUEST.fullKey(), new AppCode(1046, "BAD_REQUEST")),
            Map.entry(ErrorsEnum.SYSTEM_INTERNAL_SERVER_ERROR.fullKey(), new AppCode(1047, "INTERNAL_ERROR")));

    private AppErrorCodes() {}

    public static Optional<AppCode> of(String key) { return Optional.ofNullable(CODES.get(key)); }
}
```

Rules:
- **Keys stay the contract inside.** Throw sites, constraints, mappers and tests speak keys and HTTP statuses. Only the filter knows int codes, through the one table above, kept in the service.
- **Unknown keys fall to the status family.** The filter passes a key the table does not know as `null`, and the envelope code then follows the status: the generic code for 401/403, for other 4xx, or for 5xx. Whether such a call also gets a metric, or a bare status on some paths, is the envelope component's rule; freeze it in the filter tests.
- **The filter reads the platform body, never an exception.** It keys off the finished entity's first error key. So a mapper always produces the platform body, a 5xx included: an empty body leaves the filter only the status to go on.
- **The message is copied only for 4xx.** The app displays its own text by code; a 5xx message adds nothing for it and can only leak. Decided once in the filter and frozen in its tests, never by hard-coded strings such as "Invalid request" in a mapper.
- **Which form a call gets is decided per request** (caller type, app version, route), in the filter. Mappers and resources do not decide it. When the form depends on the route, mark routes with an annotation read from `ResourceInfo`, and keep a path-prefix rule for calls no route matched (unknown path, other method, other media type), which need the same form because `ResourceInfo` is empty for them. Test one unmatched call per marked path.
- **Refusals that carry data** (a refused reservation with amounts and a reason) are a success-shaped domain outcome that the filter turns into `success:false` with `data`, through a small interface; they are not exceptions. Give each refusal reason a code-table key in its own namespace, generated from the reason enum and flagged as carrying data; the code-table test exempts that namespace from the bundle check and asserts one unique code per reason.
- **Required bare statuses** (a 401 that makes the app log out) are produced by the builder, through a variant that takes a status, a key and the cause: it logs like any error and returns no entity. The filter leaves a no-entity status alone, and a filter test pins this.
- **Successes**: a route whose contract already is the envelope builds it in its resource and the filter leaves it; other successes are wrapped as `{success:true, code:<ok>, data}`.
- **First invalid field wins** comes from validation, not from the filter: the record's group sequence leaves exactly one violation (validation reference, section 10).
- **A shared envelope library** is resolved like the organization's other internal libraries; see "Repositories and credentials" in `references/testing-and-build.md`.

Tests: section 12. Moving an existing service onto this without changing its wire: `references/migration.md`.

## 10. Quarkus mapper APIs: Jakarta `ExceptionMapper` or `@ServerExceptionMapper`

Pick one API per service and follow the repo's. Mixing a Jakarta mapper chain with `@ServerExceptionMapper` methods for the same types makes precedence hard to reason about. Both delegate to the same `ErrorResponses` and status table, so the wire is the same.

- Jakarta `ExceptionMapper<T>` is synchronous: `Response toResponse(T)`. Never declare `Uni<Response> toResponse` on it.
- Quarkus REST `@ServerExceptionMapper` (`org.jboss.resteasy.reactive.server.ServerExceptionMapper`) methods take the exception and optionally context objects such as `ContainerRequestContext`, and return `Response`, `RestResponse`, `Uni<Response>` or `Uni<RestResponse>`. A method inside a resource class applies only to exceptions thrown in that class; global ones live in a class outside the resources (Quarkus REST guide, "Exception mapping").
- Building a `Response` from in-memory data is fine on any thread. Do not do blocking I/O in a mapper on an event-loop thread.

The mappers of section 6 in the `@ServerExceptionMapper` API (sketch):

```java
/** Every caller-visible failure, in one class outside the resources. */
@ApplicationScoped   // explicit bean, so constructor injection works; verify the methods are called (a 404 test does it)
public class ExceptionMappers {
    private final ErrorResponses errors;

    ExceptionMappers(ErrorResponses errors) { this.errors = errors; }

    @ServerExceptionMapper
    public Response service(ServiceException exception) {
        return errors.of(status(exception.getClass()).getStatusCode(), exception.error(), exception);
    }

    @ServerExceptionMapper
    public Response domain(DomainException exception) {
        ServiceException translated = DomainExceptions.translate(exception);
        return errors.of(status(translated.getClass()).getStatusCode(), translated.error(), translated);
    }

    @ServerExceptionMapper
    public Response violations(ConstraintViolationException exception) {
        return errors.of(Response.Status.BAD_REQUEST.getStatusCode(), ViolationEntries.of(exception), exception);
    }

    @ServerExceptionMapper
    public Response mismatchedInput(MismatchedInputException exception) {
        return errors.of(Response.Status.BAD_REQUEST.getStatusCode(), MismatchedInputs.field(exception),
                ErrorsEnum.SYSTEM_BAD_REQUEST, exception);
    }

    @ServerExceptionMapper
    public Response webApplication(WebApplicationException exception) {
        int status = exception.getResponse().getStatus();
        return errors.of(status, WebApplicationExceptionMapper.errorOf(status), exception);
    }

    @ServerExceptionMapper
    public Response databaseUnavailable(JDBCConnectionException exception) {
        return errors.of(Response.Status.SERVICE_UNAVAILABLE.getStatusCode(), ErrorsEnum.SYSTEM_DATABASE_UNAVAILABLE, exception);
    }

    @ServerExceptionMapper
    public Response unexpected(Throwable exception) {
        return errors.of(Response.Status.INTERNAL_SERVER_ERROR.getStatusCode(), ErrorsEnum.SYSTEM_INTERNAL_SERVER_ERROR, exception);
    }
}
```

- `ViolationEntries.of` and `MismatchedInputs.field` are the bodies of the Jakarta mappers moved to static helpers, so both forms share them. `status` and `errorOf` are the same static tables.
- Quarkus ships `BuiltinMismatchedInputExceptionMapper`. A mapper for exactly `MismatchedInputException` keeps the precedence described in section 6. If the service maps `JsonMappingException` as a whole, disable the built-in one, or the more specific built-in mapper answers first: `quarkus.rest.exception-mapping.disable-mapper-for=io.quarkus.resteasy.reactive.jackson.runtime.mappers.BuiltinMismatchedInputExceptionMapper`. Keep the wrong-type integration test; whether a `ConstraintViolationException` mapper takes precedence over the built-in one is shown by the violation integration test.
- Wrapped exceptions: Quarkus REST's `@UnwrapException` lets a mapper match the cause of a wrapper type. Its default strategy, `UNWRAP_IF_NO_MATCH`, unwraps only when no mapper exists for the wrapper or any of its supertypes, so with a `Throwable` catch-all it never unwraps; use `strategy = ExceptionUnwrapStrategy.UNWRAP_IF_NO_EXACT_MATCH` (Quarkus REST guide, "Exception mapping"; check the attribute exists in the project's Quarkus version).
- Reactive services: a Mutiny `CompositeException` wraps several failures. Unwrap it to the first cause that has a mapper and delegate through `ErrorResponses`; do not keep a second copy of the status table in the composite mapper.

## 11. Boilerplate gaps (do not copy)

Older boilerplate versions of this pattern carry defects. When you find one in a target, do not copy it into new code; list it for the user.

| Boilerplate | Problem | Fix |
|---|---|---|
| `ServiceExceptionMapper` defaults every unknown kind to 400 | A defect is reported as the caller's fault | Unknown kind → 500 |
| `getClass().equals(X.class)` status checks | A subclass loses its status | `isAssignableFrom` in one static table |
| One mapper per kind (`EntityNotFoundExceptionMapper`, `EntityConflictExceptionMapper`) beside a `ServiceExceptionMapper` | Two status tables; their `ex.getMessage()` is English, not the request's language | One `ServiceExceptionMapper`, message from `ErrorResponses` |
| `withLocale(locale)` / `withArgs(...)` fluent setters on the exception | Throw sites must know the request language; mutable exception | Args in the constructor; `ErrorResponses` localizes from `LanguageContext` |
| `errorId` from a caller header, `"unknown-error-id"` fallback | Caller controls the id; no trace link | Span trace id, else one UUID per request |
| `log.error(..., ex.getMessage(), ex)` for every error | 4xx flood logs; messages leak rejected values | 5xx ERROR sanitized; 4xx WARN one line |
| `CompositeExceptionMapper` with its own status table | Two tables drift | Delegate to the one table and builder |
| Status-only 401/403/404/405 with no body (`NotAllowedExceptionMapper`, `NotFoundExceptionMapper`, `NotSupportedExceptionMapper`, `URISyntaxExceptionMapper` answering a bare 404) | Clients get no key; a `URISyntaxException` in service code is answered as the caller's 404 | `WebApplicationExceptionMapper` with the platform body; `URISyntaxException` → catch-all 500 |
| `JdbcConnectionExceptionMapper` answers 500 | A database outage looks like a defect; callers do not retry | 503 `system.database_unavailable` |
| `RollbackExceptionMapper` puts `ex.getMessage()` on the wire | Transaction internals reach the caller | The cause's answer, else 500 with the catalogue message |
| `MissingResourceExceptionMapper` answers a bundle gap as 400 | A missing translation is reported as the caller's fault | Lookups fall back to the key; no mapper |
| `ClientException(passThrough = true, clientMessage)` returns the upstream text raw as 400 | The dependency's text, possibly internal or personal, reaches the caller; a dependency failure becomes the caller's fault | `BadGatewayException` / `ServiceUnavailableException` with our own key (section 13) |
| `ClientExceptionMapper` answers every client error 500 | No difference between "answered badly" and "no answer"; no retry signal | 502 or 503 by case |
| A separate `ClientErrorsEnum` catalogue | Two catalogues, two bundles of keys to keep in step | Dependency keys in the one `ErrorsEnum` |
| `ClientException(entityName, errorKey, cause)` leaves the enum `null`, then the mapper calls `getErrorsEnum().getFullKey()` | The error handler throws `NullPointerException` | Every kind takes an `AppError` |
| `@RequestScoped` on an exception class | An exception is a value, not a bean; the scope does nothing useful and invites injection into it | Plain class |
| `ResourceBundleUtil.getKeyWithResourceBundleOrThrow` called in a mapper | A mapper that throws loses the answer (at most one mapper runs per request) | Fallback lookup that answers with the key |
| `@RequestScoped` mappers reading `ContainerRequestContext.getLanguage()` | That is the request entity's language, not `Accept-Language` (`references/request-context-and-support.md`) | `LanguageContext` filled by the request filter |
| Property path `substring(indexOf('.') + 1)` | `create.body.name` → `body.name`, not the field | Property path after the method and parameter nodes, with `[i]` for a list position (`references/validation-and-mapstruct.md`, section 6) |
| Interpolator cache keyed by template and locale while filling attributes | Two constraints with one key and different `max` share a message | Cache the bundle text; fill attributes per call |
| Constraints without `message` keys | Default Hibernate text, not in bundles | `message = ValidationKeyConstant.X` everywhere, enforced by test |

Also avoid:
- A second kind for a status that already has one.
- A database outage answered as 500 through the catch-all.
- An HTTP status stored in the catalogue entry.
- Assuming every body binds, with no test for a syntactically broken body.
- Relying on mappers for a failure in a streamed response.

## 12. Adding an error: checklist and tests

1. Add the action constant to `ErrorsKeyConstant` if new, and the entry to `ErrorsEnum`.
2. Add its message to every `error_messages*` file, same positions.
3. Throw the right kind at the throw site with identifying args (section 3 table; `references/lookup-and-query.md` for lookups).
4. If the operation's OpenAPI lists its error keys, add it there.
5. If a legacy envelope maps keys to codes, add the code or confirm the status-family fallback is intended.
6. Tests:
   - bundle tests (skeletons below);
   - mapper status test per kind;
   - domain translation test when a domain exception is added;
   - unit test of the service: given the absent/refused case, it throws this kind with this key and args;
   - integration test of the endpoint: status, `errors[0].key`, `path`, localized `message` per language, and `errorId` present.

### Bundle test skeletons

Condensed; JUnit 5. `MainConstraints` is a test helper that collects every constraint annotation declared on the main classes (an ArchUnit `ClassFileImporter` over the main package, then fields, methods, constructors, parameters and type arguments, skipping composing constraints of a `@ReportAsSingleViolation` constraint). `AppMessageInterpolator.fill` is the interpolator's package-visible fill step.

```java
/** Every catalogue key and constraint key has a message in each bundle; the base answers a locale with no bundle. */
class MessageBundlesTest {
    private static final ResourceBundle.Control NO_DEFAULT_LOCALE =
            ResourceBundle.Control.getNoFallbackControl(ResourceBundle.Control.FORMAT_PROPERTIES);

    @Test
    void theErrorBundlesHoldTheSameKeysAndEveryCatalogueKey() throws IOException {
        Set<String> base = keys(AppConstant.I18N_ERROR, "");
        assertEquals(base, keys(AppConstant.I18N_ERROR, "_en"));            // one line per language
        Arrays.stream(ErrorsEnum.values()).forEach(e -> assertTrue(base.contains(e.fullKey()), e.fullKey()));
    }

    @Test
    void theValidationBundlesHoldTheSameKeysAndEveryConstraintsMessageKey() throws IOException {
        Set<String> base = keys(AppConstant.I18N_VALIDATION, "");
        assertEquals(base, keys(AppConstant.I18N_VALIDATION, "_en"));
        MainConstraints.all().stream().map(MainConstraints::message).forEach(t -> assertTrue(base.contains(t), t));
    }

    @Test
    void noKeyIsInBothTheErrorAndTheValidationBundles() throws IOException {
        Set<String> both = keys(AppConstant.I18N_ERROR, "");
        both.retainAll(keys(AppConstant.I18N_VALIDATION, ""));
        assertTrue(both.isEmpty(), both.toString());
    }

    @Test
    void everyConstraintNamesItsKey() {
        MainConstraints.all().stream().map(MainConstraints::message).forEach(t -> assertFalse(t.startsWith("{"), t));
    }

    @ParameterizedTest
    @ValueSource(strings = {AppConstant.I18N_ERROR, AppConstant.I18N_VALIDATION})
    void aLocaleWithNoBundleOfItsOwnGetsTheBase(String bundle) {
        ResourceBundle other = ResourceBundle.getBundle(bundle, Locale.FRENCH, NO_DEFAULT_LOCALE);  // a language with no file
        ResourceBundle base = ResourceBundle.getBundle(bundle, Locale.ROOT, NO_DEFAULT_LOCALE);
        base.keySet().forEach(key -> assertEquals(base.getString(key), other.getString(key), key));
    }

    /** The keys one file declares itself, without those a parent bundle would lend it. */
    private static Set<String> keys(String bundle, String suffix) throws IOException { /* load the .properties as UTF-8 */ }
}

/** Placeholders are positional, filled by the args the throw sites pass, at the same positions in every language. */
class ErrorMessagesTest {
    private static final Pattern SPECIFIER = Pattern.compile("%(?:(\\d+)\\$)?[-#+ 0,(]*\\d*(?:\\.\\d+)?[a-zA-Z%]");
    /** The args each entry with a placeholder is thrown with, in order. A new placeholder message needs a row. */
    private static final Map<ErrorsEnum, List<Object>> ARGS = Map.of(
            ErrorsEnum.SHIPMENT_TRACK_TOO_EARLY, List.of("SHIPMENT-1", Instant.EPOCH));

    @Test void everyBundleHoldsEveryEntrysKeyAndNothingElse() { /* key set of each file == catalogue keys */ }

    @ParameterizedTest
    @ValueSource(strings = {"", "_en"})
    void everyPlaceholderIsPositionalAndFilledByTheArgsItsThrowSitesPass(String suffix) {
        // for each entry with a specifier: a row in ARGS exists, every position <= args.size(),
        // and error.message(locale, args) leaves no '%'
    }

    @Test void everyLanguageFillsTheSamePositions() { /* positions(base) == positions(other) per key */ }
    @Test void everyRowIsAnEntryWhoseMessageHasAPlaceholder() { /* no stale ARGS rows */ }
}

/** Every {...} in a validation message is filled by every constraint using its key; no bundle holds an expression. */
class ValidationMessagePlaceholdersTest {
    private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*}");

    @Test
    void everyPlaceholderIsFilledByEveryConstraintUsingItsKey() throws IOException {
        for (String suffix : List.of("", "_en")) {
            Properties bundle = load(AppConstant.I18N_VALIDATION + suffix);
            for (Annotation constraint : MainConstraints.all()) {
                String text = bundle.getProperty(MainConstraints.message(constraint));
                String filled = AppMessageInterpolator.fill(text, MainConstraints.attributes(constraint));
                assertFalse(PLACEHOLDER.matcher(filled).find(), suffix + ' ' + constraint + " leaves: " + filled);
            }
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {AppConstant.I18N_ERROR, AppConstant.I18N_VALIDATION})
    void noBundleTextHoldsAnExpression(String bundle) { /* no text contains "${" in any language */ }
}
```

### Envelope filter test cases

Unit-test the filter with proxies of `ContainerRequestContext`, `ContainerResponseContext` and `ResourceInfo` (no server needed), one test per wire case:

| Case | Expect |
|---|---|
| A field error (validation key in the table), on each caller path | HTTP 200, `success:false`, its code and readable code, the 4xx message |
| A catalogue key in the table (a 409) | its code |
| A key not in the table, 4xx | the generic 4xx code |
| A key not in the table, 5xx | the generic 5xx code, no message |
| The REST layer's 404/405 with the platform body | the generic bad-request code |
| A refusal with data | its code with the refusal as `data` |
| A bare 401 that must stay bare | status 401, no entity |
| A success object | `success:true`, `data` = entity |
| A success that is not a JSON object | the generic internal-error code |
| A route whose resource already built the envelope | left alone |
| A caller that keeps the platform form (staff route, newer app version) | platform body unchanged |
| A path outside the app routes (health) | left alone |
| The code table | every key in it is a catalogue key or a validation key present in the bundles (the `refused` namespace is exempt); every code is unique |

## 13. Upstream (dependency) errors

A call to another service, a vendor API or a broker can fail in two ways the caller cares about: the dependency answered, but with a failure or an answer we cannot use; or it did not answer at all. Translate in the outbound adapter, where the client's exception types are known, so the application and the mappers only see catalogue kinds.

| Case | Kind | Status | Key |
|---|---|---|---|
| Answered with an error status, an error code in the body, or a body that fails validation | `BadGatewayException` | 502 | `<dependency>.<operation>_failed` |
| No answer: connection refused, read timeout, circuit open, bulkhead full | `ServiceUnavailableException` | 503 | `<dependency>.unavailable` |
| Answered "not found" for something the request named, when that is a normal outcome | the use case decides (`find*` returns empty; then `get*` throws 404 with our key) | 404 | `<entity>.not_found` |
| Answered with a business refusal the caller must see (limit reached, account closed) | the matching kind with our own key | 409 / 429 | `<entity>.<state>` |

```java
// Sketch: an outbound adapter for a dependency called "pricing".
@ApplicationScoped
class PricingAdapter implements PricingPort {
    private final PricingClient client;      // the REST client interface or SDK
    private final Validator validator;

    PricingAdapter(@RestClient PricingClient client, Validator validator) { this.client = client; this.validator = validator; }

    @Override
    public Quote getQuote(QuoteRequest request) {
        PricingQuoteDto answer;
        try {
            answer = client.quote(PricingWire.of(request));
        } catch (WebApplicationException e) {                    // it answered, with an error status
            throw new BadGatewayException(ErrorsEnum.PRICING_QUOTE_FAILED, e, e.getResponse().getStatus());
        } catch (ProcessingException e) {                        // no answer
            throw new ServiceUnavailableException(ErrorsEnum.PRICING_UNAVAILABLE, e);
        }
        if (!validator.validate(answer).isEmpty()) {             // answered, but unusable
            throw new BadGatewayException(ErrorsEnum.PRICING_QUOTE_FAILED);
        }
        return PricingWire.toQuote(answer);
    }
}
```

- Timeouts, retries, outcome types, breakers and header forwarding for the call itself: `references/outbound-clients.md`.
- The REST client's default exception mapper and when to disable it: `references/outbound-clients.md`, section "Default exception mapper and status checks".
- Which exception a client raises for an error status and for no answer depends on the client (a MicroProfile/Quarkus REST Client, the JDK `HttpClient`, a vendor SDK), its configuration (a `ResponseExceptionMapper`, fault-tolerance annotations) and the version. Verify against the client in use with a test against a stub (an error status, a timeout, a refused connection); the `catch` clauses above are placeholders for that.
- Never pass the dependency's text through: not as the message, not as an arg, not in a pass-through flag. It may be internal, personal or in another language, and it makes our contract depend on theirs. Pass its status code or its error code as an arg if support needs it; the log line writes numbers and enums.
- The cause is kept on the exception, so the 5xx log line has the sanitized chain.
- A retry, a fallback or a cached answer is the use case's decision, made before the exception reaches a mapper.
- Messages for these keys tell the caller whether to retry (`pricing.unavailable=... Please retry later.`).

Official: Quarkus REST exception mapping, https://quarkus.io/guides/rest#exception-mapping ; Jakarta RESTful Web Services specification and Javadoc, https://jakarta.ee/specifications/restful-ws/ (the version the project uses: "Request Matching", "Priorities", "Server Runtime", `Providers`)
