# Outbound clients: timeouts, retries, outcomes, propagation

How an adapter under `adapter/out/<dependency>` calls another service. The mapping of failures to 502 and 503 is in `references/error-handling.md` section 13; this file covers how the call is made. Read the project's Quarkus version from its build file or BOM first, and check every key and default below in the guide for that version (section "Official pages used"). Numbers are the documented defaults at the time of writing; the key names are what to look up.

## Contents

- Client choice
- Timeouts and connection settings
- Retries and unknown outcomes
- Degrading with an outcome
- Circuit breaker and bulkhead
- Default exception mapper and status checks
- Blocking, `Uni`, and bodies
- Trace and headers
- Startup and missing configuration
- Testing a client
- Traffic logging
- Official pages used

## Client choice

The default is the framework REST client (`@RegisterRestClient(configKey = ...)`). Use the JDK `HttpClient` or a vendor SDK only with a stated reason, and build it in a producer (`references/configuration.md`).

- A generic forwarder is a fair reason: a dev-only mock forwarder, or a proxy that picks the path at run time and passes arbitrary statuses and headers through. Keep it out of production paths, build it in one producer, and forbid `java.net.http` everywhere else with an architecture rule.
- When the base URI or the timeouts must come from a validated `@ConfigMapping` (an existing environment contract, a `Duration` budget), build the client in one producer with `QuarkusRestClientBuilder` (`newBuilder().baseUri(...).build(Api.class)`). Check which timeout setters the project's version offers. New services prefer declarative keys.

## Timeouts and connection settings

- Every client has explicit connect and read timeouts sized to the caller's budget, set per client key: `quarkus.rest-client.<key>.connect-timeout` and `.read-timeout`, in milliseconds. The global values are overridden by client-specific settings.
- The defaults are not a budget (the documented defaults at the time of writing are 15000 ms for connect and 30000 ms for read; check yours); set your own.
- **Connect plus read is not a whole-call deadline.** They are separate bounds; their sum is the least the worst case can be, because the guide does not say whether a wait for a pool slot or a slow body is bounded. If the contract promises one deadline, add SmallRye Fault Tolerance `@Timeout(value = ..., unit = ...)` on a guarded bean method that wraps the call, or test the sum on the project's version with a stub that trickles the body. The timeout fails with `org.eclipse.microprofile.faulttolerance.exceptions.TimeoutException`, which the adapter maps like no answer: the 503 kind, or `NoAnswer` for a non-idempotent write. The guide does not say whether `@Timeout` works on the client interface method itself; test that on the project's version, and always set `value` (the documented default at the time of writing is one second). Write the choice next to the config.
- State the connection settings the budget depends on, next to the timeouts: `connection-pool-size` (documented default at the time of writing: 50 per client), `keep-alive-enabled` (true), `connection-ttl` (60000 ms; set in ms but applied in whole seconds, so a value under 1000 means no limit), and `http2` (false); check the defaults for the project's version. Raise the pool only when the measured concurrency per pod needs it.
- A test proves that a timeout maps to the 503 kind, or `NoAnswer` for a non-idempotent write (stub server slower than the deadline, not a mock that throws).

```yaml
quarkus:
  rest-client:
    inventory:
      connect-timeout: 200     # ms
      read-timeout: 500        # ms; connect + read together must fit the caller's budget
```

## Retries and unknown outcomes

Retry only idempotent calls. For a non-idempotent write, return a typed result that separates "provably not sent" from "sent, no answer" and "unreadable":

```java
sealed interface PaymentSendResult {
    record Accepted(String providerReference) implements PaymentSendResult {}
    record Refused(String reasonCode) implements PaymentSendResult {}
    record NotSent() implements PaymentSendResult {}      // never left: retry or refund is safe
    record NoAnswer() implements PaymentSendResult {}     // may have applied: hold, check status
    record Unreadable() implements PaymentSendResult {}   // answered, cannot read: hold, check status
}
```

A `NoAnswer` or `Unreadable` result means the outcome is unknown: hold the operation, then check status. Never retry or refund on it.

## Degrading with an outcome

When the use case may go on without the dependency, the port returns an outcome instead of throwing (`CreditCheck.APPROVED / DECLINED / UNKNOWN`).

- The adapter maps an error status, a timeout, a refused connection and an unusable answer to `UNKNOWN`, and logs the cause class.
- The use case decides what `UNKNOWN` means.
- Throw `BadGatewayException` or `ServiceUnavailableException` only when the use case cannot go on.
- A gateway 404 with an HTML body is not a business "not found".

## Circuit breaker and bulkhead

- Put a timeout on every call. Add a circuit breaker only on a request-path dependency that can hang and whose failure cascades; add a bulkhead when one slow dependency could take every worker thread, by measurement.
- The breaker goes on the call that throws, not on an adapter method that already turned the failure into a fallback value, because then the breaker never sees a failure.
- Put the guarded call in its own bean or method, so the annotation's boundary is explicit and testable.
- With fault-tolerance annotations, set each strategy's values explicitly; never retry without a timeout; retry only idempotent calls. Defaults are not budgets: for `@CircuitBreaker` the documented defaults at the time of writing are `requestVolumeThreshold` 20, `failureRatio` 0.5, `delay` 5 seconds and `successThreshold` 1 (check yours), so a breaker left at the defaults opens only after 20 calls and stays open 5 seconds.
- An open breaker throws `CircuitBreakerOpenException`; the adapter maps it like "no answer" (503 kind).
- Values can be overridden per method in configuration: `quarkus.fault-tolerance."<class>/<method>".timeout.value`, `.circuit-breaker.<member>`. The Quarkus key wins over the MicroProfile form. With Micrometer or OpenTelemetry metrics present, strategy metrics are on by default (`quarkus.fault-tolerance.metrics.enabled`).

## Default exception mapper and status checks

- The REST client's default mapper throws for an error status, but the guide's texts have disagreed on the threshold ("higher than 400" in one place, "400 or above" and `>= 400` in others, and "not in the successful range (2xx)" in a fourth). Pin the threshold with a test on the project's version instead of citing either. The adapter catches the exception and converts it to the 502 kind, with one test per status family.
- The default mapper never fires on a success status. If the contract treats every status except one (for example "anything but 200 is unknown"), a 201 or 204 (and, depending on the version, a 3xx) can reach the caller as success; test each. Return `RestResponse<T>` (or `Response`), set `quarkus.rest-client.<key>.disable-default-mapper=true` (it applies only to methods returning one of those types; a client built with `QuarkusRestClientBuilder` uses `.disableDefaultMapper(true)` instead), and compare the status in the adapter:

```java
@GET @Path("/{id}/summary")
RestResponse<String> summary(@RestPath long id);
// adapter
var answer = api.summary(id);
if (answer.getStatus() != 200) return Outcome.UNKNOWN;
```

- To map a status to a typed exception, use one `@ClientExceptionMapper static RuntimeException toException(Response r)` on the interface, or a `ResponseExceptionMapper` registered with `@RegisterProvider`. A mapper that returns `null` passes the response to the next mapper; a lower `getPriority()` runs first; `@ClientExceptionMapper` uses the default priority unless `priority` is set. The exception is one of your kinds, never one carrying the dependency's body.

## Blocking, `Uni`, and bodies

- An imperative service declares blocking client methods; the guide says a blocking call "should not be invoked on the event loop", so call it from worker threads only.
- A reactive service returns `Uni`. Every subscription calls the remote service again: `onFailure().retry()` re-sends the request, so use it only on idempotent calls and with a bound; never subscribe twice by accident.
- When an existing wire (member order, null omission, number format) must stay byte for byte, send a pre-serialised `String` with `@Consumes(APPLICATION_JSON)` and read the answer as `String`, then parse it with the one injected `ObjectMapper`. Typed DTOs are for new contracts; they change which answers count as unreadable, so the switch is a wire change, frozen by characterization tests first.

```java
@POST @Consumes(MediaType.APPLICATION_JSON) @Produces(MediaType.APPLICATION_JSON)
RestResponse<String> quote(@HeaderParam("X-Customer") String customer, String jsonBody);
```

## Trace and headers

- If the client does not propagate the trace context, inject it through the OpenTelemetry propagator (the tracing guide's manual context propagation). Check in a test that the outgoing request carries the trace header rather than assuming it.
- A client the extension does not instrument (for example the JDK `HttpClient`) gets a small helper that opens a client span around the call and injects the propagator headers; attributes are method, host and status, never the URL or an id in it (`references/json-and-config.md`, telemetry).
- The extension also instruments the REST client, and the tracing guide does not list that span's attributes; the REST client guide says only that its metrics use the `http.clients` prefix with a `clientName` tag. When a path or query carries a personal id, keep one test with the SDK on and an in-memory exporter that asserts the stub received a `traceparent` and that no span attribute and no metric tag holds the id. If it fails, the guide documents no per-client switch (`quarkus.otel.instrument.*` keys turn off a whole instrumentation, and the one REST client key is for RESTEasy Classic): strip the attribute before export with a public-API `SpanExporter` wrapper, as for gap d in `references/json-and-config.md` section 6, and keep the test.
- Forward only the headers the dependency's contract names, from one outbound filter under `adapter/out`. Never forward session or authorization headers by default.
- The dependency's message never reaches the caller.

## Startup and missing configuration

The base URL of a declarative client is mandatory unless every method takes an `@Url` parameter; the guide does not say what happens at start when it is missing. Decide per client and test the choice on the project's version:

- **Refuse the start** for a dependency the service cannot work without: inject the client eagerly (for example into a `@Startup` bean).
- **Refuse only this dependency** for an optional vendor: inject `@RestClient Provider<Api>` and report the missing key from a readiness or settings check.

## Testing a client

- **Wire behaviour** (status, timeout, refused connection, exact URI, headers and body) runs in a `@QuarkusTest` against a stub HTTP server. A `QuarkusTestResourceLifecycleManager` starts it and returns `quarkus.rest-client.<key>.url` in the map its `start` method returns. A `QuarkusTestProfile` with `getConfigOverrides()` points one test group at a failure address (a slow stub, an unused port). The guide uses WireMock; any stub will do, and `com.sun.net.httpserver.HttpServer` avoids a dependency. Test resources are global unless restricted (`@QuarkusTestResource(restrictToAnnotatedClass = true)`), and a profile change restarts Quarkus, so keep few profiles (`references/testing-and-build.md`); restricting a resource also restarts Quarkus.
- A declarative client needs the Quarkus runtime, so a wire test cannot be a boot-free unit test; the guides do not say otherwise.
- **Answer parsing** stays in unit tests, with a hand-written fake of the client interface.
- `@InjectMock` on a `@RestClient` (needs `quarkus-junit-mockito`) is for callers of the adapter, never for timeouts or status handling. The guide says mocking does not work with `@QuarkusIntegrationTest`.

## Traffic logging

- `quarkus.rest-client.logging.scope` takes `request-response`, `all` or `none`; use `request-response` only in a local profile.
- `logging.body-limit` defaults to 100 characters.
- `logging.masked-headers` hides header values. Some guide versions list `Authorization` and `Cookie` as the default and say that setting the key replaces that default; check yours, then list them again and add any header that carries an id or a token.

## Official pages used

Each guide has a version selector: open the one that matches the project's Quarkus version.

- [REST Client](https://quarkus.io/guides/rest-client): configuration reference (timeouts, pool, keep-alive, TTL, logging, `disable-default-mapper`), exception mappers, `QuarkusRestClientBuilder`, asynchronous support, mocking, mock HTTP server, metrics.
- [SmallRye Fault Tolerance](https://quarkus.io/guides/smallrye-fault-tolerance): the `quarkus.fault-tolerance."<class>/<method>"` key form, `@Timeout` and `@CircuitBreaker` defaults, metrics key.
- [OpenTelemetry tracing](https://quarkus.io/guides/opentelemetry-tracing): instrumented list, default propagators, `quarkus.otel.instrument.*`.
- [Testing](https://quarkus.io/guides/getting-started-testing): `QuarkusTestProfile`, test resources and their scope, restart on a profile change.
- Not settled in the guides (the mapper threshold is worded inconsistently, so pin it with a test) or not stated; test on the project's version: the default mapper threshold, the client span's attributes, startup with a missing URL, `@Timeout` on a client interface method.

## Avoid

- `tls.trust-all: true` in the base profile.
- Client logging scope `request-response` outside a local profile.
- An outbound filter under `adapter/in` that forwards session headers wholesale.
- Passing the dependency's message to the caller.
- Required config checked in a lazy bean's constructor.
- A default production host in the mapping.
- `@Retry` with default values on a non-idempotent call.
- Testing timeouts by mocking the client to throw.
- The default mapper as the check of a "200 only" contract.
- Reading connect plus read timeout as one deadline.
- Quoting a default exception threshold without a test.
