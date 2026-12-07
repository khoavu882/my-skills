# Bringing an existing service onto the pattern without changing its wire

For a service that already has consumers: hard-coded response texts, hand-parsed request bodies, one catch-all mapper, no bundles, perhaps a legacy app envelope with int codes. The goal is the pattern inside and the same bytes outside. Each step leaves the build green, so the work can stop after any step.

The wire is the contract the consumers were built against. A change to it, even a "better" status or message, is a product decision for the owner, not a refactoring side effect; that is why step (a) comes first and step (f) runs the same tests unchanged.

## Contents

- (a) Freeze the wire
- (b) Catalogue, bundles, args
- (c) `ErrorResponses`, mappers, catch-all
- (d) Validation
- (e) The envelope filter reads the platform body last
- (f) Re-run the frozen tests unchanged
- What to report

## (a) Freeze the wire

Write characterization tests against the running code before changing it, and run them green on the old code. They assert what a consumer sees: HTTP status, headers the consumer reads, and the body (for a legacy envelope: `success`, `code`, `readableCode`, and `message` only if a consumer reads it).

Cover, per route:
- each field in the contract: absent, JSON `null`, wrong JSON type, each boundary, blank text, unknown enum name;
- two invalid fields: the first one in the contract's order answers;
- missing body, a body that is not JSON at all, a body that is not a JSON object, unknown members, a malformed lenient member (call succeeds without it);
- another method, content type or `Accept`; on a route with a path id, an invalid id together with an invalid body (which one answers);
- each business refusal and each "not found";
- the REST layer's own 404/405/415, a 401 without a session;
- an unexpected failure (a test double that throws) and a dependency timeout.

Where today's behavior looks wrong, freeze it anyway and list it for the owner. Fixing it is a separate, approved change.

## (b) Catalogue, bundles, args

- Add `AppError`, `ErrorsEnum` and the `ServiceException` kinds (`references/error-handling.md`, sections 2 and 3). Key every existing error by `<entity>.<action>`. Where a legacy table already maps key strings to codes, keep those strings.
- Move hard-coded texts into `error_messages*` bundles, one file per supported language, same key set. Args in the constructor, positional `%1$s`.
- Add the bundle tests now (section 12 of the error reference); they guard every later step.

## (c) `ErrorResponses`, mappers, catch-all

- One `ErrorResponses` builder; one thin mapper per type that only picks status and key (section 6), in the API the service already uses (Jakarta `ExceptionMapper` or `@ServerExceptionMapper`, section 10).
- A catch-all on `Throwable` that answers 500 `system.internal_server_error` in the platform body. A mapper that answers an empty body leaves a later envelope filter nothing to read but the status.
- The request filter for language and the fallback trace id (`references/request-context-and-support.md`).
- Sanitized 500 logs, one WARN line for every other status (a retryable 502 or 503 is WARN plus a counter).

## (d) Validation

- Add `io.quarkus:quarkus-hibernate-validator` if missing.
- Replace hand parsing (`JsonNode` reads with `if` chains throwing a field exception) with typed request records, small `JsonNode` constraints where a wrong type must answer the field's own key, one validation group per field in a redefined default group sequence for "first invalid field wins", `@GroupSequenceProvider` for conditional rules, lenient members converted in the mapper, and the absent body validated as an empty record (`references/validation-and-mapstruct.md`, section 10).
- The violation `path` follows the new rule (after the method and parameter nodes, `[i]` for a list position) unless consumers already depend on another form; a frozen wire keeps the `path` they see today.
- Field keys become validation keys `<entity>.<field>.invalid` in the validation bundles. Keep the same key strings the code table maps; remove them from the catalogue and the error bundles; delete the field exception class when no throw site is left.

## (e) The envelope filter reads the platform body last

When a consumer gets a legacy envelope, one response filter that runs last turns the platform body into it (`references/error-handling.md`, section 9):
- the first error's key → the code table, keyed by key string, so validation keys and catalogue keys share one table;
- a key the table does not know is passed on as `null`, so the status family decides the code;
- the message is copied only for 4xx;
- refusals with data, required bare statuses and already-enveloped successes are handled in the filter and named in its tests;
- mappers and resources no longer build the envelope or hold texts such as "Invalid request".

## (f) Re-run the frozen tests unchanged

Run the step (a) tests without editing them. A failure is a wire change: fix the code. If a test must change, stop and ask the owner, quoting the old and new answer. Then run the module's full suite and the repository's verification task.

## What to report

- Routes covered by characterization tests, and any not covered.
- Behavior frozen as-is that looks wrong, for the owner to decide.
- Remaining gaps outside the task's scope.
