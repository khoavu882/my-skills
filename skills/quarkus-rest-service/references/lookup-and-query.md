# Lookups, queries and persistence: find, get, validate, and which exception

The prefix of a lookup says what it does when nothing matches. Callers depend on that, so the same name never throws in one place and returns empty in another. Examples come from an imperative service on Hibernate ORM with the Hibernate annotation processor. For a reactive repo the same rules apply with `Uni<Optional<T>>` and `onItem().ifNull().failWith(...)`.

## Naming contract

| Prefix | Layer | Returns | Absent / refused |
|---|---|---|---|
| `find*` | port.out, adapter, application | `Optional<T>`, `List<T>`, `OptionalInt` | empty; never throws for absence |
| `get*` | application (port.in) | `T` | throws a catalogue `ServiceException` |
| `validate*` | application, domain aggregate | `void` or the checked value | throws a catalogue `ServiceException` (application) or a `DomainException` (domain) |
| `findAndLock*` | port.out, adapter | `Optional<T>` with the row locked | empty when absent; `RowLockTimeoutException` when the lock is not granted |
| `getAndLock*` | application | `T` locked | not-found kind, or the lock timeout |
| `getOrCreate*` | application | `T` | creates on absence; never throws for absence |

Rules:
- Ports and adapters only `find`. They do not know which absence is a 404, a 409 or a normal branch; the use case does.
- A `get*` on a port.in is the use-case contract: it is documented with the keys it can throw (OpenAPI `OperationErrorKeys` or the repo's equivalent).
- `orElseThrow()` with no argument is allowed only where absence is impossible by construction (a row just inserted in the same transaction); it is a defect signal and answers 500.
- Never return `null` for "absent" from a port.

## Query layer (imperative, Hibernate processor)

Queries are methods on typed interfaces in `adapter.out.persistence.query`; callers use the generated `*Queries_` class. Reasons to prefer them: compile-checked HQL, and native SQL where JPQL lacks a feature (`ON DUPLICATE KEY`). Whether Jakarta Data repositories are available and fit depends on the project's Quarkus BOM; check before choosing.

```java
public interface OrderQueries {
    @HQL("SELECT o FROM OrderEntity o WHERE o.customerId = :customerId AND o.orderUuid = :orderUuid")
    TypedQuery<OrderEntity> orderById(long customerId, UUID orderUuid);

    @SQL("""
            INSERT INTO customer_order (order_uuid, customer_id, reference, created_at, updated_at)
            VALUES (:orderUuid, :customerId, :reference, :at, :at)
            ON DUPLICATE KEY UPDATE id = id""")
    int insertOrderIfAbsent(String orderUuid, long customerId, String reference, Instant at);
}
```

- A query returns `TypedQuery<T>`, `List<T>` or a record projection; the adapter decides how many rows it wants.
- Reads select plain values or record projections, not entities, so nothing read is managed or dirty-checked. Writes and locking reads use entities.
- Use `@Find` for a simple by-key lookup if the repo uses it; follow the repo.
- Queries are built only in the typed query interfaces. An architecture rule bans `create*Query` and string-built HQL outside the query package.
- Uniqueness: let the database key refuse a duplicate and translate the named constraint into the specific `*TakenException`. Never pre-read to check: two requests both pass the pre-read, and the second fails as a 500.

Panache or Jakarta Data repos: same naming contract; `findByIdOptional`, `find(...).firstResultOptional()` back a `find*`, never a `get*`.

## Adapter

```java
@ApplicationScoped
public class OrderJpaRepository implements OrderRepository {
    private final EntityManager entityManager;
    private final OrderEntityMapper mapper;

    OrderJpaRepository(EntityManager entityManager, OrderEntityMapper mapper) { ... }

    @Override
    public Optional<Order> findAndLock(long customerId, UUID orderUuid) {
        return PersistenceFailures.locking(EntitiesConstant.ORDER, () ->
                OrderQueries_.orderById(entityManager, customerId, orderUuid)
                        .setLockMode(LockModeType.PESSIMISTIC_WRITE)
                        .getResultList().stream().findFirst()
                        .map(mapper::toDomain));
    }
}
```

- `getResultList().stream().findFirst()` instead of `getSingleResult()`: no `NoResultException` / `NonUniqueResultException` to translate. Returning `Optional<T>` straight from a query method is fine when its WHERE clause names a unique key; otherwise return `List<T>` and let the adapter choose.
- `PersistenceFailures.locking(row, statement)` turns MySQL 1205 (lock wait timeout) and 1213 (deadlock) into the domain `RowLockTimeoutException(row, cause)`; anything else is rethrown. Guarded UPDATEs and INSERTs also wait on row locks and can deadlock: wrap them too, or translate 1205 and 1213 found anywhere in the cause chain at one shared point, so a lock wait never answers 500. A named unique-key violation becomes the specific domain `*TakenException` in the adapter that knows the key name.
- A locking query that returns an entity already loaded in the same persistence context hands back the managed instance with its old state. When the row may have been read earlier in the transaction, lock with `entityManager.refresh(entity, LockModeType.PESSIMISTIC_WRITE)` and test the read-then-lock case.
- The adapter maps entity → domain/view; entities never leave the adapter.

## Primary and replica reads

- One named persistence unit per datasource, and every injection point names its unit.
- Replica reads live in their own query interfaces (`OrderReadQueries`) that hold no write and no lock.
- A read that decides a write (a lookup before a reserve, a count that gates a limit, a read-back) runs on the primary.
- A state-changing use case never reaches a replica read port, and one transaction stays on one unit.
- A read port (`OrderReadPort`) returns records (`OrderSummaryView`). Only the writer repository port returns aggregates, so an aggregate loaded from a replica can never be changed and saved.
- Architecture tests enforce each rule.

## Transactions (imperative)

- Write and locking adapters are `@Transactional(MANDATORY)`, so a write outside a transaction fails loudly. Read adapters are `SUPPORTS` or carry no annotation: `MANDATORY` on a read fails with a `TransactionalException` wrapping `TransactionRequiredException` (a 500) when a read-only use case opens no transaction.
- The entry use case opens no transaction (`NEVER` where no caller may wrap it), because no transaction stays open across a call that leaves the process (an outbound call, a broker send): the connection would wait on the network. A use case that makes no such call may open one `REQUIRED` transaction instead.
- Outbound calls run before the write (inputs) or after commit (events, cache eviction).
- Each write is a `REQUIRES_NEW` method on its own bean: the transaction boundary is then one named method that tests can call directly.
- A unique-key race is retried once in a new transaction.
- A read-only use case is `SUPPORTS`.
- Set `quarkus.transaction-manager.default-transaction-timeout` (default `60S`) to the request budget.

The Quarkus guide suggests the endpoint as the boundary; this pattern keeps resources thin, so the boundary is the write bean. No connection waits on the network, and a write never runs half outside a transaction.

```java
@ApplicationScoped
public class PlaceOrderService implements PlaceOrderUseCase {
    @Transactional(Transactional.TxType.NEVER)
    public OrderResult place(PlaceOrder command) {
        PriceQuote quote = pricing.getQuote(command);      // input: before any transaction
        OrderResult result = write.place(command, quote);  // REQUIRES_NEW, own bean; appends to the outbox if the event must not be lost
        cache.evict(result.orderId());                     // after commit
        return result;
    }
}
@ApplicationScoped
public class PlaceOrderWrite {
    @Transactional(Transactional.TxType.REQUIRES_NEW)
    public OrderResult place(PlaceOrder command, PriceQuote quote) { ... }
}
```

## Isolation, waits and locks

- State the primary datasource's isolation level in configuration (see the datasource config reference of the project's version) and check locking reads against that level; snapshot and gap-lock behaviour differ between levels.
- MySQL has no `FOR UPDATE WAIT n`: set the lock wait as a driver session variable.
- Set a socket timeout and a connect timeout; a JDBC driver can wait forever by default. The parameter names are driver specific. MySQL Connector/J and MariaDB Connector/J both take `connectTimeout` and `socketTimeout` in milliseconds on the JDBC URL; the defaults are 0 (no timeout) for MySQL and 30 000 for the MariaDB `connectTimeout`. Check the driver's documentation for any other.
- A state move can be one guarded UPDATE (`... WHERE id = :id AND status = :from`) that returns the rows changed: 1 means applied, 0 means refused.
- A counter moves by `SET n = n + 1 WHERE n < :limit`.
- Write down the lock order for transactions that lock several rows, and keep to it.

## Claiming rows for a job

- Read a page of due ids without a lock.
- Lock each one by primary key with `FOR UPDATE SKIP LOCKED` (native SQL, since JPQL has none), each in its own `REQUIRES_NEW` transaction.
- An item that fails is skipped for the rest of the run.
- Read `n + 1` to know whether more are due.

```sql
SELECT id FROM customer_order WHERE status = 'PENDING' AND expires_at < :now ORDER BY expires_at, id LIMIT :n;
-- per id, own transaction:
SELECT * FROM customer_order WHERE id = :id AND status = 'PENDING' FOR UPDATE SKIP LOCKED;
```

## Lists and N+1

- Entities map no associations, and related rows load in one `IN` query per relation, grouped in memory.
- An integration test asserts the statement count of each list read, with `quarkus.hibernate-orm.statistics=true` in the test profile. Each hot query has a plan test (expected key, no full scan, no filesort).
- Never page over a collection fetch; page the ids first.
- A table can hold rows the domain constructor refuses (data loaded by SQL, an old rule), and one such row would fail a whole list. Advice: a list read skips the unreadable row and logs its public id at ERROR, so someone repairs it; a write path stays strict and fails on it. Put simple scalar rules (ranges, allowed values, not-null) in `CHECK` constraints too, so the table refuses them first.
- Every list endpoint is bounded. Customer-facing lists use keyset paging: the query orders by the sort key with a unique tiebreak, and reading `limit + 1` finds the next page. The cursor on the wire and its errors: `references/api-design.md`, Lists. The page size is clamped, and the answer reports the size it applied. No COUNT per page unless the contract needs one. Offset paging only for small admin lists.

## Schema and pool

- Migrations own the schema. Set `quarkus.hibernate-orm.schema-management.strategy=none` in every packaged profile. The strategy defaults to `none`, but Dev Services switches it to `drop-and-create` when no schema-managing extension is present. The key is named differently in older Quarkus releases: read the project's config reference.
- Migrate at start only in dev and test. With a replica, Flyway runs on the primary only (`quarkus.flyway.<datasource>.migrate-at-start`). Tests validate the mapping against the migrated schema. The script that adds a column is released no later than the service that maps it: a service released against a schema that lacks the column fails at the first query.
- Set `quarkus.datasource[.<name>].jdbc.max-size` for each datasource (default 50) from a budget: max-size times datasources times pods, at the largest scale, must stay under the database's or proxy's connection limit, with room for other clients and for a rolling deploy.
- Turn on connection leak detection in dev and test (`leak-detection-interval`).
- Leave `validate-on-borrow` off, as the Quarkus guide advises, and rely on idle validation, unless a failover test shows failed requests; then enable it for that datasource only.
- When the pool is full while the database is idle, look for threads holding connections without running SQL (outbound calls inside a transaction). With virtual threads, the pool becomes the bottleneck.

## Application: case by case

```java
@Override
@Transactional(Transactional.TxType.SUPPORTS)
public OrderLookup getOrderByReference(String reference) {
    return orders.findByReference(reference)
            .map(this::toLookup)
            .orElseThrow(() -> new EntityNotFoundException(ErrorsEnum.ORDER_NOT_FOUND, reference));
}

private long getWarehouseId(UUID warehouseUuid, String region) {
    return warehouses.findWarehouse(warehouseUuid, region).map(Warehouse::id)
            .orElseThrow(() -> new EntityNotFoundException(ErrorsEnum.WAREHOUSE_NOT_FOUND, warehouseUuid));
}

private static String validateCarrierCode(Map<String, Object> attributes) {
    if (attributes.size() == 1 && attributes.get(JsonKeyConstant.CARRIER_CODE) instanceof String code
            && !code.isBlank() && code.length() <= AppConstant.CARRIER_CODE_MAX_LENGTH) {
        return code;
    }
    throw new BadRequestException(ErrorsEnum.SHIPMENT_CARRIER_CODE_INVALID, AppConstant.CARRIER_CODE_MAX_LENGTH);
}
```

A found row that the rule still refuses is a separate branch with its own key, not a reuse of the absent one unless hiding it is intended:

```java
InvoiceView latest = invoices.findLatestInvoice(customerId, accountUuid, accountCode.strip())
        .orElseThrow(() -> new EntityNotFoundException(ErrorsEnum.INVOICE_NOT_FOUND, accountUuid));
if (!payability.getPayability(latest.invoiceUuid(), customerId).payable()) {
    // Hidden on purpose: an invoice that cannot be paid is not offered.
    throw new EntityNotFoundException(ErrorsEnum.INVOICE_NOT_FOUND, accountUuid);
}
```

## Which exception for which case

| Case | Kind | Status | Key shape |
|---|---|---|---|
| Path/query id names nothing | `EntityNotFoundException` | 404 | `<entity>.not_found` |
| It exists but belongs to another customer | `EntityNotFoundException` | 404 | same key: never reveal that it exists |
| A reference inside the request names nothing (a parent id in the body) | `BadRequestException` | 400 | `<entity>.<field>_unknown` |
| Request shape is fine but a cross-field or stored-state rule refuses it | `BadRequestException` | 400 | `<entity>.<rule>` |
| It exists, its state refuses the change (final, taken, mismatch). A repeat of an action whose target state is already reached is the row below, not a conflict | `EntityConflictException` | 409 | `<entity>.<state>` |
| Idempotent repeat of a finished change, or an action whose target state is already reached | no exception: answer the resource as it is now | 200 | |
| Quota, lockout, rate limit | `TooManyRequestsException` | 429 | `<entity>.<limit>`; arg: retry time |
| Lock wait ran out, deadlock | domain `RowLockTimeoutException` → `ServiceUnavailableException` | 503 | `system.lock_timeout` |
| Dependency did not answer / timed out / circuit open | `ServiceUnavailableException` | 503 | `<dependency>.unavailable` |
| Dependency answered with a failure or an answer we cannot read | `BadGatewayException` | 502 | `<dependency>.<operation>_failed` |
| A row that must exist is missing, two rows where one is allowed, an impossible state | `InternalServerErrorException` (cause wrapped) or `IllegalStateException` | 500 | `system.internal_server_error` |

Decide 404 vs 400 by where the id came from: the resource the URL names (404) versus a value the caller passed to qualify the request (400). Decide 409 vs 400 by whether a retry with the same input could ever succeed after the state changes (409) or never (400).

## Avoid

- A pre-read uniqueness check with no handling of the key violation.
- HQL built in a `StringBuilder` ("WHERE 1=1").
- `drop-and-create` in the main configuration.
- Counting rows by loading the list.
- Answering a page size that was never applied.
- Translating lock timeouts only around the SELECT.
- Comments about snapshot semantics with no isolation level pinned.
- `persist(); flush();` per item in a loop.
- `setMaxResults` over a collection `JOIN FETCH`.

## Tests

- Unit test each `get*`/`validate*` branch: the absent case throws the kind and key with the args; the found case returns the value.
- Unit test that a `find*` returns empty, never throws, for absence.
- Adapter integration test: lock timeout becomes `RowLockTimeoutException`; the projection maps every column.
- Endpoint integration test of each new 404/409/400 body: status, `errors[0].key`, localized `message`.
