# API design: resources, models, lists, idempotency, compatibility

Use when adding a resource or an operation, choosing request and response models, or changing a published contract. **The target repository's own contract wins**: an endpoint that already exists keeps its names, envelope, cursor type and status codes. Apply these rules to new resources, and to old ones only when the contract is being versioned anyway. They are advice, not a record of what any service has proven; where the repository or its consumers decide otherwise, follow them and keep the rest.

Covered elsewhere: error kinds, keys and envelope (`references/error-handling.md`), which status for which case (`references/lookup-and-query.md`), constraints and mappers (`references/validation-and-mapstruct.md`), JSON settings and instants (`references/json-and-config.md`), events and outbox (`references/messaging-and-jobs.md`).

## Contents

- Resources and methods
- Names
- Models
- Partial update
- Responses
- Values
- Generating public ids
- Lists
- Idempotent create
- Actions and states
- Compatibility
- Events
- Avoid
- Tests
- Sources

## Resources and methods

- Paths are plural kebab-case nouns under a major version, with at most one nested level: `/api/v1/orders/{orderUuid}`.
- `GET` reads, `POST` creates or runs an action, `PATCH` changes part of a resource. `DELETE` is for a resource that really goes away, and answers 204.
- A state change is an action with its own path, model and error keys: `POST /orders/{orderUuid}/cancel`. A `status` field in a create or update request would bypass the transition rules, so it is not accepted there. When the action creates something with its own id, model that thing instead: `POST /orders/{orderUuid}/refunds`.

## Names

- There are two kinds of id, with two names. `id` is the internal numeric key and never leaves the service. `<entity>Uuid` is the id for clients and any other external party: paths, bodies, events and other services.
- So a UUID is never called `id` or `<entity>Id` on the wire, and a numeric `id` never appears in a response. The name alone tells which kind it is, and what a bare UUID identifies.
- Check the first half with a lint rule on the contract: a property, path parameter or query parameter with `format: uuid` has a name that ends in `Uuid` (headers such as `Idempotency-Key` are exempt). Check the second half with a test: seed a recognizable numeric key, then assert that no response, decoded cursor or event contains it or a field named `id`.
- Type the public id `UUID` in the response record, not `String`: MapStruct converts a numeric `id` to a `String id` silently, but has no conversion to a `UUID`, so the mapping fails at build time.
- Any other field does not repeat the name of the object it belongs to. An order has `code`, `name`, `status`, not `orderCode`, `orderName`, `orderStatus`. Its own id, `orderUuid`, is the one exception.
- Keep the prefix when the field describes another object (`storeCode` in an order) and in a domain term (`accountNumber`, even inside an account).
- `version` has one meaning. Use it for a business version and `rowVersion` for the optimistic-lock counter. Choose the two names before the first release: with one word for both, the prefix can no longer be dropped.
- Check the names with a lint rule on the contract: a property that starts with its schema's entity name fails, apart from `<entity>Uuid` and a short list of allowed domain terms.
- A rename is cheap only before the first consumer. Once another team or an app reads a field, the old name stays, so settle names in the contract review, not in the pull request.
- Renaming a wire name after that: the compiler does not find a JSON name, so unit tests can stay green while text request bodies still use the old one. Search text bodies, path templates, query parameters and API collections, list the enum values too (a lookup type can keep a value `..._ID` after its field became `...Uuid`) and decide each, then run the whole integration set. A rename without an alias needs a release order: service and caller change together, and the caller breaks between the two deployments, which is acceptable for one internal caller. Otherwise add the new name first and remove the old one later (advice).

## Models

| Role | Java | Shared with |
|---|---|---|
| Create | `OrderCreateDTO` | nothing |
| Partial update | `OrderUpdateDTO` | nothing |
| Action | `OrderCancelDTO` | nothing, even if another action has the same fields today |
| List query | `OrderListQueryDTO` (`@BeanParam`) | nothing |
| One row of a list | `OrderSummaryVM` | nested lists of the same resource |
| Full resource | `OrderDetailVM` | `GET`, create, update and every action |
| Page | `OrderPageVM` | nothing |

The role word sits before the `DTO` or `VM` suffix, so a name says what the model is for. Use it for new resources; the names of an existing lookup stay.

- A request never reuses a response model. A response model is never an entity, a domain type, a stored JSON record or an event: each changes for its own reason, and one shared record turns every internal rename into a contract change.
- A read for staff or an internal caller gets its own response record too, even when its fields match today.
- A request has no field the server decides: the caller's identity, the state, a computed amount.
- Summary and detail use the same name, type and meaning for the same field. While they are identical, keep only the detail.
- Publish schema names without the Java suffix, because consumers generate classes from them and a hand-written `*VM` of theirs would clash: `@Schema(name = "OrderDetail")` on `OrderDetailVM`. Keep those names stable; a rename breaks the consumer's build.
- Data with several shapes is a `type` plus exactly one object of the same name: `{"type": "PICKUP", "pickup": {"storeUuid": "5c0f6c0e-7d1a-4f44-8c1e-2b8d3a9e4f10"}}`. Validate that the object matches the type.

## Partial update

A record component is `null` both when the member was absent and when it was `null`. So both mean "keep", and clearing is explicit.

```java
/** Null or absent keeps the value; clearFields removes it. */
public record OrderUpdateDTO(
        @Size(max = 200, message = ValidationKeyConstant.ORDER_NOTE_INVALID) String note,
        Set<OrderClearableField> clearFields) {}

public enum OrderClearableField { NOTE }
```

- A field that is both set and cleared is a 400.
- Add `clearFields` only when some field can be emptied.
- `null` has the same meaning on every endpoint. An existing endpoint whose contract is JSON Merge Patch, where `null` removes the member, keeps it: bind a type that keeps presence (for example `JsonNode`) and check that every client can send an explicit `null`.

## Responses

- A write answers the same detail model as `GET`. A create answers 201 with `Location`.
- Every field is always present: `null` when there is no value, `[]` for an empty list. Declare it so the contract says the same:

```java
@Schema(name = "OrderDetail")
public record OrderDetailVM(
        @Schema(required = true) UUID orderUuid,
        @Schema(required = true) OrderStatus status,
        @Schema(required = true) Long totalAmount,
        @Schema(required = true, nullable = true) String note,
        @Schema(required = true) Instant createdAt) {}
```

- Do not add a generic `expand` parameter. Add the field to the detail model, or a separate endpoint.
- Enum values are `UPPER_SNAKE_CASE`. Say in the contract whether a response enum is open (may grow) or closed. Treat it as open when in doubt.

## Values

- Money is a whole number in the currency's smallest unit: `Long totalAmount`. State the currency in the contract, or send a `currency` field when there can be more than one.
- A percentage is a number from 0 to 100: `BigDecimal taxPercent`.
- Suffixes: `...At` for an instant, `...Date` for a calendar date, the unit for a duration (`holdMinutes`).
- A phone number is a string, with its format in the contract. A country is ISO 3166-1 alpha-2.

## Generating public ids

Every `<entity>Uuid` and event id the service creates is a UUIDv7 from one injected bean, never `UUID.randomUUID()` at the call site.

```java
@ApplicationScoped
public class PublicIdGenerator {
    public UUID next() {
        return UuidCreator.getTimeOrderedEpoch();   // UUIDv7
    }
}

@ArchTest
static final ArchRule publicIdsComeFromOneBean = noClasses()
        .that().haveNameNotMatching(".*\\.(PublicIdGenerator|ErrorResponses|HttpFilters)")   // the generator and the two classes that make a fallback error id and trace id
        .should().accessTargetWhere(describe("UUID.randomUUID", (JavaAccess<?> access) ->
                access.getTargetOwner().isEquivalentTo(UUID.class) && access.getName().equals("randomUUID")));
```

- Check your JDK for a v7 generator. If it has none, use a library (for example `com.github.f4b6a3:uuid-creator`) or a small generator, behind the one injected bean. Pass the id into the domain factory instead of making it there (advice), so the domain stays free of the generator.
- `callMethod` does not see the method reference `UUID::randomUUID`, so the rule uses `accessTargetWhere`. The sketch exempts the classes whose random id is not a public id: the fallback error id and fallback trace id of `references/error-handling.md` and `references/request-context-and-support.md` keep `UUID.randomUUID()`.
- Accept any valid UUID version as input: older ids, ids of other services, a client's `Idempotency-Key`. Do not validate for v7.
- A v7 carries its creation time, to the millisecond, for anyone who has it. Where that must stay private, use v4 and write down why. No UUID of any version is a secret or an access token.
- Order is only approximate between instances. Business order comes from `created_at` and the internal id.
- Time-ordered ids keep new index entries together (RFC 9562); on a small table expect a small gain, and measure before relying on it. Do not use v8; it is for custom layouts.

## Lists

Paging, page size and the query are in `references/lookup-and-query.md`. For the contract:

```java
public record OrderPageVM(List<OrderSummaryVM> items, Integer limit, String nextCursor) {}
```

- `limit` is the size applied. `nextCursor` is `null` on the last page, so no separate "has more" flag is needed.
- The cursor is an opaque `String`: base64url of a version mark and the last row's public id, `v1:<uuid>`. The caller sends it back unchanged with the same filters and does not rely on its format.
- The database key is never in the cursor, not even encoded: base64 is not encryption.
- Bean Validation checks the size of the cursor; the application decodes it, finds that row by public id **and by the caller's own scope**, and takes its sort value and database key for the next query. A cursor that cannot be used, because it does not decode or names no row of this caller, is one 400 `<entity>.cursor.invalid`: the caller cannot act differently on the two cases. Neither is an empty page.
- Sort by `(created_at, id)` and write the condition expanded, not as a row constructor:

```sql
WHERE customer_id = ?
  AND created_at <= ?
  AND (created_at < ? OR id < ?)
ORDER BY created_at DESC, id DESC
LIMIT ?   -- page size + 1
```

- With MySQL the index `(customer_id, created_at)` can serve this, because InnoDB appends the primary key columns to a secondary index (MySQL index extensions). `OFFSET` reads and discards every skipped row. The MySQL manual notes that a row constructor that does not cover an index prefix may use only part of the index, and that the expanded form can use all of it; check `EXPLAIN` for each list query on your MySQL version.
- A hard-deleted row ends its cursor. A list sorted by a value that can change must carry that value in the cursor too; the version mark makes room for it.
- Document the sort order, the default limit and the maximum.

## Idempotent create

A `POST` that creates something or causes a new side effect requires an `Idempotency-Key` header (a UUID). If the request already carries a unique business key from the caller, use that key and do not ask for both.

Store the key and a hash of the request on the created row, in the same transaction:

```sql
CREATE TABLE customer_order (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_uuid CHAR(36) NOT NULL,
    customer_id BIGINT NOT NULL,
    -- the order's own columns
    idempotency_key CHAR(36) NOT NULL,
    request_hash BINARY(32) NOT NULL,
    UNIQUE KEY uk_order_uuid (order_uuid),
    UNIQUE KEY uk_order_idempotency (customer_id, idempotency_key)
);
```

| Case | Answer |
|---|---|
| First request | 201 |
| Same key, same request | 200 with the resource as it is now; nothing runs again |
| Same key, different request | 400 `idempotency_key.reused` |
| Same key while the first is still running | 409 `idempotency_key.in_progress` |
| Key missing | 400 `idempotency_key.required` |

- The answer to a repeat is the resource, not a replay of the first response. It needs no table of stored responses and shows the caller the latest state.
- A reused key with another body is 400, by the rule that the same input can never succeed (`references/lookup-and-query.md`); the IETF draft recommends 422. Callers branch on the key, not the status.
- The unique index decides, not a read before the insert. On a duplicate key, let the transaction roll back, then read the winner in a new one.
- In a single-transaction create, the second insert waits for the first to commit, so `in_progress` never occurs. It is needed only when the work spans several transactions, for example around an outbound call. MySQL documents that when the first transaction rolls back while two or more sessions wait on the same key, those waiters can deadlock (see the InnoDB link): answer a deadlock as the retryable lock failure of `references/lookup-and-query.md`.
- A refused request (validation, conflict) stores no key, so the caller can retry with the same one.
- Hash only the non-null fields, in a fixed order. Otherwise a deploy that adds an optional field turns a pending retry into a false `reused`.
- The key lives as long as the row. Publish the retention when that is not true.

## Actions and states

- Keep a transition table in the contract: from, action, to, and the 409 key for a wrong state. Final states never change.
- Repeating an action whose target state is already reached answers 200 with the current resource and publishes no second event. Such an action needs no key.
- A result that is not known yet is a state, not an error: answer `"status": "PROCESSING"` and let the caller read again. A 5xx invites a retry of work that may have succeeded.
- When the caller has to do something next, say so in a field (`nextAction`, shaped as `type` plus object) instead of leaving it to be derived from the status.

## Compatibility

Within a major version only add. A breaking change opens `/v2`, and `/v1` stays until nobody calls it.

| Change | Same version? |
|---|---|
| New endpoint, new optional request field | yes |
| New response field | only if consumers ignore unknown fields |
| New value in an open response enum | only if consumers have a fallback |
| New required request field, tighter validation, changed default | no |
| Field removed, renamed or retyped; a field that becomes nullable | no (a rename for a single internal caller that deploys with the service may instead follow the release order above) |
| Published error key or its status changed | no |

A generated Java client may reject an unknown enum value or an unknown property. With openapi-generator, look at `enumUnknownDefaultCase` and `disallowAdditionalPropertiesIfNotPresent` (documented defaults at the time of writing: `false` and `true`), generate a client from the contract with the consumer's generator version, and test it against a response with a new field and a new enum value. Put the result in the integration guide of the service.

Write the generated document to a file at build time (`quarkus.smallrye-openapi.store-schema-directory`) and compare it with the published one in CI with an OpenAPI diff tool, as a gate from the first release, so that a breaking change fails the build instead of a review.

## Events

Carry the public id, the new state and the facts consumers act on, not the whole resource. Adding a field later is cheap; removing one is a breaking change. A consumer that needs the latest state reads it from the API. The compatibility table applies to the payload. A schema-version header goes up only for a breaking change, together with the event's own version (topic or type version) when it has one; adding an optional field changes neither.

## Avoid

- `status` in a `PATCH` body.
- One model for create and update, with every field optional.
- `null` meaning "clear" in one endpoint and "keep" in another.
- A numeric database key inside a cursor, a path or an event.
- `OFFSET`, or a row constructor such as `(created_at, id) < (?, ?)`, to read the next page of a large list.
- `UUID.randomUUID()` for a public id outside the generator bean.
- Storing and replaying whole response bodies when the resource itself can be read.
- A 200 whose body says the request failed, unless the endpoint speaks a legacy envelope that does this.
- Adding an enum value before checking how consumers parse it.

## Tests

- Same key twice: one row, one event, 201 then 200. Same key with another body: 400.
- Two concurrent creates with one key: one row (`references/testing-and-build.md`, concurrency on a real database).
- `PATCH` with a single field leaves the others unchanged; `clearFields` empties only what it names.
- The action run twice: 200 both times, one event. From every wrong state: 409 with the right key.
- Walk the pages until `nextCursor` is `null`: no row missing or repeated, including rows with the same sort value. Another caller's cursor, and text that does not decode: 400.
- The generator bean returns `uuid.version() == 7`, and an endpoint accepts a v4 id.
- A golden file of one detail response, with its `null` members. A rename changes the code, never the golden: a golden edited to pass is a contract change, so the diff should show it.

## Sources

- HTTP: [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110) (201 and `Location`), [RFC 5789](https://www.rfc-editor.org/rfc/rfc5789) (`PATCH`), [RFC 7396](https://www.rfc-editor.org/rfc/rfc7396) (JSON Merge Patch).
- Idempotency: [IETF Idempotency-Key draft-09](https://www.ietf.org/archive/id/draft-ietf-httpapi-idempotency-key-header-09.txt), still a draft at the time of writing; it recommends 422 for a reused key and a quoted key value. [Stripe: idempotent requests](https://docs.stripe.com/api/idempotent_requests). [InnoDB locks on duplicate keys](https://dev.mysql.com/doc/refman/en/innodb-locks-set.html).
- Design guides: Google AIP [136](https://google.aip.dev/136) (custom methods), [158](https://google.aip.dev/158) (pagination), [180](https://google.aip.dev/180) (compatibility). [Stripe: enums](https://docs.stripe.com/api/enums) (open and closed).
- UUID: [RFC 9562](https://www.rfc-editor.org/rfc/rfc9562) (v7, index locality, security), [uuid-creator](https://github.com/f4b6a3/uuid-creator). MySQL: [index extensions](https://dev.mysql.com/doc/refman/en/index-extensions.html), [row constructor optimization](https://dev.mysql.com/doc/refman/en/row-constructor-optimization.html).
- Tools: [Quarkus OpenAPI guide](https://quarkus.io/guides/openapi-swaggerui), [openapi-generator Java options](https://openapi-generator.tech/docs/generators/java/), [MapStruct implicit conversions](https://mapstruct.org/documentation/stable/reference/html/#implicit-type-conversions).
