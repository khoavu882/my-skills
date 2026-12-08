# Outbound clients: timeouts, retries, outcomes, propagation

How an adapter under `adapter/out/<dependency>` calls another service. The mapping of failures to 502 and 503 is in `references/error-handling.md` section 13; this file covers how the call is made. Check key names against the project's REST client config reference.

## Contents

- Client choice
- Timeouts
- Retries and unknown outcomes
- Degrading with an outcome
- Circuit breaker and bulkhead
- Default exception mapper
- Trace and headers

## Client choice

The default is the framework REST client (`@RegisterRestClient(configKey = ...)`). Use the JDK `HttpClient` or a vendor SDK only with a stated reason, and build it in a producer (`references/configuration.md`).

## Timeouts

- Every client has explicit connect and read timeouts sized to the caller's budget, set per client key: `quarkus.rest-client.<key>.connect-timeout` and `.read-timeout`, in milliseconds. The global values are overridden by client-specific settings.
- The platform default is not a budget; check what it is in the project's version and set your own.
- A test proves that a timeout maps to the 503 kind (stub server slower than the deadline, not a mock that throws).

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
- With fault-tolerance annotations, set each strategy's values explicitly; never retry without a timeout; retry only idempotent calls. Do not rely on defaults.

## Default exception mapper

The REST client's default exception mapper throws for an HTTP status of 400 or above (`>= 400`). The adapter catches that exception and converts it to the 502 kind, with one test per status family. A client method that returns `Response` (or `RestResponse`) and handles the status itself sets `quarkus.rest-client.<key>.disable-default-mapper=true`.

## Trace and headers

- If the client does not propagate the trace context, inject it through the OpenTelemetry propagator (the tracing guide's manual context propagation). Check in a test that the outgoing request carries the trace header rather than assuming it.
- A client the extension does not instrument (for example the JDK `HttpClient`) gets a small helper that opens a client span around the call and injects the propagator headers; attributes are method, host and status, never the URL or an id in it (`references/json-and-config.md`, telemetry).
- Forward only the headers the dependency's contract names, from one outbound filter under `adapter/out`. Never forward session or authorization headers by default.
- The dependency's message never reaches the caller.

## Avoid

- `tls.trust-all: true` in the base profile.
- Client logging scope `request-response` outside a local profile.
- An outbound filter under `adapter/in` that forwards session headers wholesale.
- Passing the dependency's message to the caller.
- Required config checked in a lazy bean's constructor.
- A default production host in the mapping.
- `@Retry` with default values on a non-idempotent call.
- Testing timeouts by mocking the client to throw.
