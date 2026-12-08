# Cache: optional, typed, never the source of truth

Use when a service caches read-mostly data. Check how the repo already caches before adding a second mechanism.

## Port and adapter

- A typed port per use (`ProductCatalogueCache`) in `application.port.out`; the adapter in `adapter.out.cache`.
- The cache is optional: a store failure never fails the caller.
- A lookup has three states: hit, miss, unavailable. Only a real miss is filled; an unavailable store is never written back.
- Client timeouts are short, and the store is not part of readiness.
- One meter per outcome (hit, miss, unavailable, failure).
- Key = namespace + cache name + format version + parts. The TTL comes from config.
- Values are JSON through the one `ObjectMapper` (`references/json-and-config.md`), with a size limit.
- Invalidate after commit, never inside the transaction.
- Single-flight per key and version-bump invalidation are options for expensive or bulk-invalidated data.

```java
public interface ProductCatalogueCache {
    Lookup find(ProductKey key);
    void put(ProductKey key, ProductView value);
    void evict(ProductKey key);

    sealed interface Lookup {
        record Hit(ProductView value) implements Lookup {}
        record Miss() implements Lookup {}
        record Unavailable() implements Lookup {}   // never written back
    }
}
```

## What to cache

- Cache read-mostly reference data and display reads.
- Never cache money, holds or reservations, counters that gate a limit, per-customer state that decides a write, or auth answers.
- Never serve stale values for balances or stock.

## Outages

Log a store outage once when it starts and once more after recovery, and count every failure in a meter. Logging the store exception's message on every failure floods the log and can carry values.

## Quarkus cache annotations

- `@CacheResult` locks per key on a miss, but only inside one instance: N pods means N loads. Its `lockTimeout` is disabled by default, so set it.
- Every cache declares `expire-after-write` (a Redis cache entry without it is never evicted); a Caffeine cache also sets `maximum-size`.
- `@CacheInvalidate` on a local cache clears only the pod it runs on.
- Every non-primitive argument that is part of the key implements `equals()` and `hashCode()`. Use small immutable records that include everything that varies the answer (language, tenant). An injected normal-scoped bean is a client proxy and cannot be a key; pass a value derived from it.

## Expiry and version keys

- Add TTL jitter when warming many keys at once. Jitter does nothing for one hot key; use single-flight there.
- With version-key invalidation, a failed version read is a miss. Never fall back to version 0, because old version-0 entries would become readable again.

## Avoid

- Writing or invalidating the cache inside the transaction.
- One `Optional` for both "miss" and "store failed".
- Logging the store exception's message on every failure.
- A cache with no TTL.
- Assuming `@CacheResult` loads once per fleet.
