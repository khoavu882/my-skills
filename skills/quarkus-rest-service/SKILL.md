---
name: quarkus-rest-service
description: "Build, change, or review Quarkus REST services: endpoints, application/use-case structure, entities and transactions, persistence queries and find/get/validate lookups, the error catalogue and exception mappers, message bundles, Bean Validation, mapping, Kafka/outbox and scheduled jobs, cache, configuration, REST client timeouts and upstream client errors, legacy app envelopes, API design (resource paths, request and response models, paging, idempotent create, compatibility), and tests. Use whenever a request involves Quarkus REST resources, request validation, exception mapping, i18n error messages, an app wire contract with fixed error codes, moving an existing service's error handling or validation onto a cleaner pattern without breaking consumers, or a Quarkus build/test workflow, even if the user does not name the pattern."
---

# Quarkus REST service

Build Quarkus services in the target repository's architecture and version. The pattern below (one error catalogue, exception kinds that decide the status, one response builder, thin mappers, bundle messages, Bean Validation with explicit keys) is the default when the repository has none of its own. It comes from a production imperative service; reactive services use the same contract.

## Workflow

1. Read the target repository's `AGENTS.md`/`CLAUDE.md`, build files, CI tasks, and nearby implementation and tests.
2. Identify Maven vs Gradle, Quarkus version, REST extension, persistence and transaction stack, and the wire contract (envelope, status table, any legacy app codes fixed by a consumer).
3. Trace one existing error end to end: throw site → exception kind → mapper → envelope → bundle message → log line. Then trace one validated request the same way.
4. For exact Quarkus APIs use the Quarkus Agent MCP docs search, or the official guide for the project's version (`references/official-quarkus.md`). APIs move between versions, so memory is not a source.
5. Make the smallest change that fits. Verify with the narrowest test, then the repository's verification task.

**When the repo already has the pattern, extend it**: a new key in the catalogue, a new message in every bundle, the existing exception kind. A second envelope, mapper chain or bundle splits the contract and the halves drift.

**When the repo is missing parts of it** (hard-coded response text, one catch-all mapper, no bundles, no error id, unsanitized logs, hand-parsed bodies), build new code on the pattern inside the task's scope, keep the existing wire byte-for-byte, and list the remaining gaps for the user. A full move is its own task (below).

## Architecture

`REST resource → port.in use case → application service → port.out → adapter`. The resource binds, validates by annotation, calls one use case and maps the answer. Business decisions live in the application and domain. The target's packages and architecture tests win over this shape. See `references/class-structure.md`.

Imperative (Hibernate ORM over JDBC, blocking REST) and reactive (Hibernate Reactive, `Uni`/`Multi`) are separate models. Detect which one the repo uses and keep it end to end. See `references/reactive-vs-imperative.md`.

## Domain model and persistence

Details: `references/class-structure.md` (domain, entities), `references/lookup-and-query.md` (queries, transactions).

- **Aggregates guard themselves** (`create`/`restore` factories, no public setters). JPA entities live in the persistence adapter, hold other aggregates by id, use `@Enumerated(STRING)` and a `@Version` where two requests can write.
- **Transactions.** Write and locking adapters `MANDATORY` (read adapters `SUPPORTS` or no annotation), the entry use case opens none, each write is a `REQUIRES_NEW` method on its own bean, outbound calls stay outside, because no transaction stays open across a call that leaves the process (a use case with no such call may open one `REQUIRED` transaction). Replica reads never decide a write.
- **Queries.** Typed query interfaces only; the database key refuses duplicates; lists are bounded and keyset-paged; no N+1; migrations own the schema; the pool is sized per pod.

## Lookups: find, get, validate

The method name states what happens when nothing matches, and callers rely on it.

| Prefix | Returns | When nothing matches / input is wrong |
|---|---|---|
| `find*` | `Optional<T>`, `List<T>`, `OptionalInt` | Empty. Never throws for "absent". |
| `get*` | `T` | Throws `EntityNotFoundException(ErrorsEnum.<ENTITY>_NOT_FOUND, id)`. |
| `validate*` | `void` or the checked value | Throws `BadRequestException` / `EntityConflictException` with its catalogue key. |
| `findAndLock*` / `getAndLock*` | as above, row locked | Lock not granted → domain `RowLockTimeoutException` → 503 `system.lock_timeout`. |

Ports and adapters expose `find*`; the application service turns absence into a `get*` failure, case by case. See `references/lookup-and-query.md` for the throw table (404 vs 409 vs 400 vs 429 vs 502 vs 503 vs 500).

## Error handling

Details and code: `references/error-handling.md`; request filter and helpers: `references/request-context-and-support.md`.

- **Catalogue.** Every caller-visible error is an `ErrorsEnum` entry implementing `AppError`, key `<entity>.<action>` (snake_case), which is also its bundle key. The entry holds no status and no text.
- **Kind decides status.** An abstract `ServiceException(AppError, [Throwable cause], Object... args)` has one subclass per answer the service gives (400, 401, 404, 409, 429, 500, 502 and 503 are the usual ones; never two kinds for one status). One static `status(Class)` table maps them; an unknown kind is 500, because a defect is never the caller's fault.
- **Domain exceptions carry data only.** A `sealed` `DomainException` is translated in one exhaustive `switch` with no `default`, so a new one does not compile until it is mapped.
- **One builder, thin mappers.** `ErrorResponses` builds every answer; each mapper only picks status and key. Infrastructure: database connection failure → 503 `system.database_unavailable`; a JTA `RollbackException` → its cause's answer or 500 without its message; the REST layer's 404/405/415 → `WebApplicationExceptionMapper` with the body; a catch-all on `Throwable` → 500.
- **Upstream errors are ours.** The outbound adapter turns a dependency failure into `BadGatewayException` (answered but unusable, `<dependency>.<operation>_failed`) or `ServiceUnavailableException` (no answer, timeout, circuit open, `<dependency>.unavailable`). The dependency's text never reaches the caller.
- **Body.** `{"errorId": "<trace id or one UUID per request>", "errors": [{"path"?, "key", "message"}]}`.
- **Messages from bundles only**, positional `%1$s`, strict UTF-8, no JVM-locale fallback. A missing key answers with the key and logs once, so a bundle gap never becomes a 500.
- **Logs never leak.** 500 at ERROR with a sanitized stack trace (no messages); a retryable 502/503 and everything else one WARN line, 502/503 with a counter. Args are logged only as ids, numbers, enums or times; spans, MDC and adapters carry no messages or personal data.
- **Language is resolved, never refused**: `?language`, then `Accept-Language`, then the configured default, set once by a request filter. `ContainerRequestContext.getLanguage()` is the request entity's language, not the one the caller accepts.
- **Mapper API.** Jakarta `ExceptionMapper` or Quarkus `@ServerExceptionMapper` methods in one class outside the resources: pick one per service, follow the repo's, delegate both to `ErrorResponses`.
- **Legacy wire envelopes wrap at the end.** Everything up to the mappers stays this contract and always produces the platform body, a 5xx included. One response filter that runs last turns the finished body into the legacy envelope: key → code table keyed by key string, an unknown key passed as null so the status family decides, the message copied only for 4xx.

## Validation

Details and code: `references/validation-and-mapstruct.md`. Needs the `quarkus-hibernate-validator` extension; with it Quarkus REST validates `@Valid` parameters, and the `ConstraintViolationExceptionMapper` replaces Quarkus's default violation report.

- **Shape at the edge, state in the service.** Bean Validation checks what the request alone shows (present, size, range, format, enum name). Anything that needs stored state is a `validate*`/`get*` that throws a catalogue error.
- **Every constraint names its key**: `message = ValidationKeyConstant.X`, keys `<entity>.<field>.invalid` (field in snake_case) in `i18n/validation_messages*`, never also in the error bundles.
- **One `AppMessageInterpolator` CDI bean**, filling only `{min}`, `{max}`, `{value}`, `{regexp}`; no `${...}` expressions, never the rejected value.
- **Bind typed, validate declaratively.** `@BeanParam` records with `@Valid`; bodies as `@Valid @NotNull(message = REQUEST_BODY_INVALID)` records; typed fields so a wrong type answers `system.bad_request` with `path`.
- **Fixed wire contracts stay Bean Validation.** When a consumer wants one code per field, the first invalid field in the contract's order, and a wrong type answered with the field's own key: type those components `JsonNode` with small null-tolerant constraints (`@WholeNumber`, `@Text`, `@EnumName`, `@UuidText`, `@Present` for required); one group per field in a `@GroupSequence` on the record; `@GroupSequenceProvider` for conditional rules; lenient members converted in the mapper; an absent body validated as an empty record. No hand-parsing with `if` chains. Freeze the wire with characterization tests first.
- **Violation answer**: 400, one entry per violation, `path` = property path after the method and parameter nodes with `[i]` for list positions (`items[2].sku`), `key` = template, `message` = interpolated, sorted.
- **Non-request input** (vendor answers, messages) is validated with the injected `Validator` at that adapter, not with `@Valid` on service methods (Quarkus answers those as 5xx). Config is validated by keyed constraints on the `@ConfigMapping`, checked at start, never by hand in a start-up bean.

## API design, messages, cache, configuration, outbound calls

- **API design** (`references/api-design.md`; load it for a new resource or operation, new request and response models, or a published-contract change): paths and actions, `<entity>Uuid` as the public id with `id` internal, one model per role, explicit partial update, opaque cursors, idempotent create, additive compatibility. The target repository's contract wins.
- **Kafka and jobs** (`references/messaging-and-jobs.md`): an outbox for events that must not be lost; consumers idempotent on the event id, every path acks or nacks, an explicit failure strategy; jobs are thin adapters that claim work in the database.
- **Cache** (`references/cache.md`): an optional typed port with hit, miss and unavailable; TTL on every cache; never money, holds or limit counters.
- **Configuration** (`references/configuration.md`): `@ConfigMapping` is the one API, defaults only in `@WithDefault`, `${VAR}` without default in prod, secrets typed `Secret<T>`.
- **JSON, config boundary, telemetry** (`references/json-and-config.md`): one CDI `ObjectMapper` plus one customizer (never `new ObjectMapper()` or a produced one), one fixed-digit Instant format, `String` JSON columns through one helper with typed records, golden tests on the production mapper, `config` never importing adapters, the OpenTelemetry extension before any hand-written trace code.
- **Outbound clients** (`references/outbound-clients.md`): a declarative client per dependency with explicit connect and read timeouts (separate bounds; `@Timeout` for one deadline), retry only idempotent calls, a typed outcome when the result may be unknown. The status is checked in the adapter when the contract is narrower than the default mapper; a frozen wire stays `String`; ids in client spans are tested; wire tests run against a stub server in `@QuarkusTest`.

## Bringing an existing service onto the pattern without changing its wire

Details: `references/migration.md`.

1. Freeze the wire with characterization tests, green on the old code.
2. Catalogue, bundles, args.
3. `ErrorResponses`, mappers, a catch-all on `Throwable`.
4. Validation as above, fixed wire contracts included.
5. If a legacy envelope exists, the filter reads the platform body last: unknown key as null so the status family decides, message only for 4xx.
6. Re-run the frozen tests unchanged. A test that must change is a wire change for the owner to approve.

## Mapping

MapStruct is the default for new services unless the project restricts dependencies; then handwritten mappers with named factory methods, not long positional constructors, and the same rule that mapping lives in one place. MapStruct uses one shared `@MapperConfig` (CDI component model, `unmappedTargetPolicy = ERROR`, constructor injection); a repo that maps by hand keeps it, with round-trip tests. Inject mappers; never `Mappers.getMapper`. A mapper only maps.

## Build and verification

Use committed wrappers and the repository's CI tasks: `./mvnw test` / `./gradlew test`, then `./mvnw verify` or `./gradlew check`/`build` as the repo defines them. Source sets: `test` (unit and architecture, no container), `intTest` (`@QuarkusTest`), `e2eTest`; never call one `integrationTest`. A new service starts with an ArchUnit suite. Keep format, static-analysis and coverage gates; never lower a threshold to pass. Details: `references/testing-and-build.md`.

Every new error or constraint needs the bundle-key tests passing, a unit test of the throw site's kind and key, and an integration test of status, `key`, `path` and localized `message` where the endpoint is new.

## Style defaults

Apply unless the target repository or the user says otherwise: focused diffs, no speculative abstractions or extra dependencies; constructor injection on `@ApplicationScoped` beans; comments only for non-obvious rationale; no local paths, private planning notes or transient ids in committed code, docs, tests or messages; executable checks over quality claims; match existing naming and formatting.

## References

- `references/error-handling.md`: catalogue, kinds, domain translation, `ErrorResponses`, mappers (infrastructure included), bundles, logging, legacy envelopes and code table, both mapper APIs, boilerplate gaps, bundle and filter tests, upstream errors.
- `references/validation-and-mapstruct.md`: keys, interpolator, binding, custom constraints, violation mapper, non-request validation, MapStruct, tests, fixed wire contracts (section 10).
- `references/request-context-and-support.md`: request filter, `LanguageContext`, trace id, `ResourceBundleUtil`, `UTF8Control`, `LoggedValues`, `SanitizedCause`.
- `references/migration.md`: the six-step move of an existing service, wire frozen.
- `references/lookup-and-query.md`: find/get/validate, typed queries, repository adapters, transactions, claims, lists, schema and pool, the throw table.
- `references/class-structure.md`: hexagonal layout, domain model, entities, and where each type lives.
- `references/api-design.md`: resources and methods, public and internal ids, models by role, partial update, lists and cursors, idempotent create, actions, compatibility.
- `references/configuration.md`: defaults, profiles, secrets, validated mappings.
- `references/json-and-config.md`: the one mapper, Instant format, JSON columns, golden tests, the config package rule, telemetry.
- `references/messaging-and-jobs.md`: outbox, consumers, dead letters, scheduled jobs.
- `references/cache.md`: cache port, what not to cache, Quarkus cache annotations.
- `references/outbound-clients.md`: timeouts, connection settings, retries, outcomes, status checks, propagation, client tests.
- `references/testing-and-build.md`: source sets, required tests, architecture rules, build gates.
- `references/reactive-vs-imperative.md`: model detection, transactions, build and test boundaries.
- `references/official-quarkus.md`: official docs, version checks, Quarkus Agent MCP.

Each reference ends with an Avoid list. Compile and test against the target project's Quarkus version and extensions; examples are shapes, not code to paste blindly.
