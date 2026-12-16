# Messages and scheduled jobs: Kafka, outbox, consumers, dead letters, jobs

For services that publish or consume Kafka records or run scheduled work. Check the project's Quarkus version for channel attributes and failure strategies (`references/official-quarkus.md`).

## Contents

- Choosing delivery
- Outbox
- Ordering
- Consumers
- Failure strategy and dead letters
- Best-effort events
- Scheduled jobs
- Callbacks and start checks

## Choosing delivery

- An event that must not be lost goes through an outbox.
- An event whose loss is accepted is best effort, with the accepted loss written down.

## Outbox

- The event is appended in the same transaction as the state change: a `@Transactional(MANDATORY)` append, a unique `event_id`. The event id comes from the public-id generator bean (`references/api-design.md`, Generating public ids).
- A relay claims due rows with `FOR UPDATE SKIP LOCKED` in its own short transaction, publishes outside that transaction, then marks the rows sent. A claim expires after longer than the publish timeout.
- A replay keeps the original event id.
- Delivery is at-least-once. A polling relay does not keep commit order across concurrent transactions.
- Delete sent rows in small batches by age, and alert on the age of the oldest unsent row.
- Polling is the default shape. Log-based change data capture is the option when per-aggregate order across concurrent transactions matters.

```java
@ApplicationScoped
public class OutboxAppender {
    @Transactional(Transactional.TxType.MANDATORY)   // joins the state change's transaction, or fails
    public void append(UUID eventId, String topic, String key, String payloadJson) { ... }   // unique event_id
}
```

The claim query pattern is in `references/lookup-and-query.md` (claiming rows).

## Ordering

Produce with the aggregate id as the record key (`orderId`) and write down which order the consumer relies on. Kafka keeps order of records inside a partition, not inside a topic. Consumer-side `ordered=key` or `ordered=partition` needs `@Blocking(ordered = false)`.

## Consumers

- A delivery has no request context by default. Set the build-time property `quarkus.messaging.request-scoped.enabled=true` to get one per delivery, closed when the message is processed. `@ActivateRequestContext` on the consumer method also works, but the messaging guide says its lifecycle does not follow that of a message; prefer the property. Without either, a request-scoped bean fails there.
- Validate the payload with the injected `Validator`; log only the violation paths, never values.
- An invalid payload is a bad message: it goes to the dead letter with no retry.
- A fault on our side (database down, dependency timeout) is retried or held, not dead-lettered.
- Every path acks or nacks.
- The handler is idempotent on the event id: a processed-message row written in the same transaction as the effect, or a unique key or state check where the effect has a natural key. Delivery is at-least-once, so a rebalance can redeliver.
- The consumer adapter opens no transaction and calls one use case.
- Database work runs blocking: annotate the method `@Blocking` explicitly (the messaging guides also treat a `@Transactional` method as blocking; do not rely on it across versions).

## Failure strategy and dead letters

- Set `failure-strategy` explicitly on every incoming channel. The default, `fail`, stops the application on a nack. `dead-letter-queue` commits the failed offset and moves on, so use it only where per-key order is not needed. The current guide also lists `ignore` and `delayed-retry-topic`; check that the project's version has the one you pick.
- Store a dead letter with its reason code, source topic, partition and offset.
- Never copy payload values into headers or logs, and never log the broker's `failure.getMessage()`.
- Bound the capture retries.
- A replay republishes the stored record with its original event id through the normal publish path.

## Best-effort events

- Publish after commit, never inside the transaction.
- Never block the request: use an async send with bounded in-flight records, or a bounded queue drained by enough workers to beat the peak rate: workers divided by the per-send latency in seconds must be at least the peak rate per second. One worker is acceptable only when the rate is low and loss is accepted and counted (a full queue drops the event and counts it).
- Count sent, failed and dropped.
- `@Retry` on a method that returns before the broker answers retries nothing.

## Scheduled jobs

- A job is a thin adapter in `adapter/in/scheduler` that calls one use case.
- `concurrentExecution = SKIP` stops overlap inside one instance only; the guide says it is not intended to work across a cluster. Across instances, claim the work in the database or use a clustered scheduler.
- A job that alerts or sends mail runs once per fleet, not once per instance.
- Take `now` once per run.
- One `REQUIRES_NEW` transaction per item; a failed item is skipped for the rest of the run.
- Set `every` to `off` in the test profile and drive the use case directly.
- `quarkus.scheduler.tracing.enabled` is `false` by default; set it to `true` for a span per execution when the OpenTelemetry extension is present.

```java
@ApplicationScoped
class OrderExpiryJob {
    private final ExpireOrdersUseCase expire;
    OrderExpiryJob(ExpireOrdersUseCase expire) { this.expire = expire; }

    @Scheduled(identity = "order-expiry", every = "${orders.expiry.every}",
               concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    void run() { expire.expireDue(); }
}
```

## Callbacks and start checks

- A synchronous callback the caller may repeat is idempotent through the state machine: re-applying the same final state under the row lock is a no-op that answers like the first call.
- A producer validates its topic and mode at start. "Off" is an explicit mode, never a missing setting.

## Avoid

- `@Retry` on an async hand-off.
- `@Channel` injected into a field.
- Logging `failure.getMessage()` from the broker.
- One worker doing a blocking send behind a bounded queue, unless the rate is low and the loss is accepted and counted.
- A per-instance job that alerts, relying on `SKIP`.
- Publishing to Kafka inside the database transaction.
- The default `fail` strategy with a poison record.
- A path that neither acks nor nacks.
- Declaring the messaging or fault-tolerance extension when nothing uses it.
