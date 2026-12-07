# Lookups and queries: find, get, validate, and which exception

The prefix of a lookup says what it does when nothing matches. Callers depend on that, so the same name never throws in one place and returns empty in another. Examples come from an imperative service on Hibernate ORM 7 with the Hibernate annotation processor. For a reactive repo the same rules apply with `Uni<Optional<T>>` and `onItem().ifNull().failWith(...)`.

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
    @HQL("SELECT o FROM OrderEntity o WHERE o.customerId = :customerId AND o.externalId = :externalId")
    TypedQuery<OrderEntity> orderById(long customerId, UUID externalId);

    @SQL("""
            INSERT INTO customer_order (external_id, customer_id, reference, created_at, updated_at)
            VALUES (:externalId, :customerId, :reference, :at, :at)
            ON DUPLICATE KEY UPDATE id = id""")
    int insertOrderIfAbsent(String externalId, long customerId, String reference, Instant at);
}
```

- A query returns `TypedQuery<T>`, `List<T>` or a record projection; the adapter decides how many rows it wants.
- Reads select plain values or record projections, not entities, so nothing read is managed or dirty-checked. Writes and locking reads use entities.
- Use `@Find` for a simple by-key lookup if the repo uses it; follow the repo.
- Reads that decide something (an order by reference just before it is shipped) go to the primary; mark them as the repo does (a read-routing qualifier, for example).

Panache or Jakarta Data repos: same naming contract; `findByIdOptional`, `find(...).firstResultOptional()` back a `find*`, never a `get*`.

## Adapter

```java
@ApplicationScoped
public class OrderJpaRepository implements OrderRepository {
    private final EntityManager entityManager;
    private final OrderEntityMapper mapper;

    OrderJpaRepository(EntityManager entityManager, OrderEntityMapper mapper) { ... }

    @Override
    public Optional<Order> findAndLock(long customerId, UUID externalId) {
        return PersistenceFailures.locking(EntitiesConstant.ORDER, () ->
                OrderQueries_.orderById(entityManager, customerId, externalId)
                        .setLockMode(LockModeType.PESSIMISTIC_WRITE)
                        .getResultList().stream().findFirst()
                        .map(mapper::toDomain));
    }
}
```

- `getResultList().stream().findFirst()` instead of `getSingleResult()`: no `NoResultException` / `NonUniqueResultException` to translate.
- `PersistenceFailures.locking(row, statement)` turns MySQL 1205 (lock wait timeout) and 1213 (deadlock) into the domain `RowLockTimeoutException(row, cause)`; anything else is rethrown. A named unique-key violation becomes the specific domain `*TakenException` in the adapter that knows the key name.
- The adapter maps entity → domain/view; entities never leave the adapter.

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
| A reference inside the request names nothing (a cursor, a parent id in the body) | `BadRequestException` | 400 | `<entity>.<field>_unknown` |
| Request shape is fine but a cross-field or stored-state rule refuses it | `BadRequestException` | 400 | `<entity>.<rule>` |
| It exists, its state refuses the change (final, already done, taken, mismatch) | `EntityConflictException` | 409 | `<entity>.<state>` |
| Idempotent repeat of a finished change | no exception: answer the stored result | 200 | |
| Quota, lockout, rate limit | `TooManyRequestsException` | 429 | `<entity>.<limit>`; arg: retry time |
| Lock wait ran out, deadlock | domain `RowLockTimeoutException` → `ServiceUnavailableException` | 503 | `system.lock_timeout` |
| Dependency did not answer / timed out / circuit open | `ServiceUnavailableException` | 503 | `<dependency>.unavailable` |
| Dependency answered with a failure or an answer we cannot read | `BadGatewayException` | 502 | `<dependency>.<operation>_failed` |
| A row that must exist is missing, two rows where one is allowed, an impossible state | `InternalServerErrorException` (cause wrapped) or `IllegalStateException` | 500 | `system.internal_server_error` |

Decide 404 vs 400 by where the id came from: the resource the URL names (404) versus a value the caller passed to qualify the request (400). Decide 409 vs 400 by whether a retry with the same input could ever succeed after the state changes (409) or never (400).

## Tests

- Unit test each `get*`/`validate*` branch: the absent case throws the kind and key with the args; the found case returns the value.
- Unit test that a `find*` returns empty, never throws, for absence.
- Adapter integration test: lock timeout becomes `RowLockTimeoutException`; the projection maps every column.
- Endpoint integration test of each new 404/409/400 body: status, `errors[0].key`, localized `message`.
