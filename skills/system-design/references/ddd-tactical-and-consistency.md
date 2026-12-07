# Tactical design and consistency

Contents: 1. Aggregates and invariants · 2. Model behaviour · 3. Rules that cross aggregates · 4. Across services: sagas · 5. Outbox, inbox, idempotency · 6. Delivery semantics · 7. Event and data contracts · 8. Data ownership and read models · 9. Checklist · 10. Where sources disagree · Sources

## 1. Aggregates and invariants

- An invariant is a rule the business needs true at every moment. Find the invariants first; the aggregate is exactly the data one invariant needs consistent in one transaction. Cluster by rule, not by relationship: being linked does not put two things in one aggregate.
- Keep aggregates small. Small ones load less, scale better and conflict less on commit. Estimate how many writers hit one instance at once; a hot instance (one account, one order book) is a design problem, not a tuning one.
- A transaction changes one aggregate. Outside code reaches inside only through the root.
- Refer to other aggregates by id, never by object reference. Ids that other services store must stay stable and meaningful; choose natural or surrogate keys on purpose, and do not leak an internal key that can change.
- Where each context is owned and deployed on its own, a microservice is no smaller than one aggregate and no larger than one bounded context. Several contexts may share one deployable only as modules with enforced boundaries and one owning team per context (`architecture-styles-and-choosing.md` §5).

Review each aggregate on: invariants enforced, state transitions, commands handled, events emitted, expected size and throughput. Many corrective policies outside the aggregate mean logic leaked out of it.

## 2. Model behaviour

- Behaviour lives on the object that owns the data. Objects that are only getters and setters, with rules in service classes, carry a domain model's cost with none of its benefit.
- No public setters. State changes go through named methods that check the rules and raise the matching event.
- Never leave an entity half-changed: validate before mutating, or make the change all-or-nothing.
- Name commands for business intent ("reserve stock"), not field updates ("set status to reserved").
- Concepts without identity are immutable value objects (an amount, an address, a date range). Make value objects the default; promote to an entity only when identity over time matters.
- A domain event is a business fact in the past tense ("order cancelled"), raised after the state change, never edited. "Row inserted" is not a domain event.
- Domain events stay inside the context; integration events cross it, asynchronously, after the originating transaction commits. Do not expose internal domain events as the public contract.
- Decide on purpose whether event handlers run before commit (same transaction) or after (separate transactions, so eventual consistency and compensation).
- An event can carry state so receivers keep their own copy; but a flow spread over notifications is hard to see, so name who owns each flow.

## 3. Rules that cross aggregates

When a rule needs data from two aggregates (an eligibility check that counts uses of other offers; a stock check across warehouses), list the options and their cost before choosing.

| Option | How | Cost |
|---|---|---|
| Redraw the boundary | move the data the rule needs into one aggregate | a bigger aggregate: more contention, more loaded per change |
| One local transaction | change or lock both in one transaction, inside one context and one store | locks more rows, more conflicts; breaks the one-aggregate rule; impossible across services |
| Eventual, by domain event | commit the first change; an event drives the second in its own transaction | a window where the rule can be broken; needs detection and compensation, or a business that accepts the window |
| Reservation (semantic lock) | mark the resource "pending" in its own aggregate first, confirm or release later | pending states, timeouts and cleanup; other readers must respect the mark |
| Check against a local copy | read a copy of the other data fed by events | the copy is stale, so the rule is approximate; acceptable only if a late violation is tolerable |
| Saga | when the aggregates live in different services (section 4) | compensations, no isolation |

Questions that decide it: Can the business tolerate the rule being broken for seconds, and what does it cost if it is? How often do two requests race on the same data? Is the data in one store? Who would fix a violation? Ask the domain expert the first question; the answer is a business rule, not a technical one.

Concurrent requests: an application-level "check, then act" lets two requests both pass the check before either commits. Enforce what must never be violated with something the store enforces, such as a uniqueness constraint or an atomic insert-if-absent; this follows the deduplication rule in section 5.

## 4. Across services: sagas

- With a database per service there is no two-phase commit; a saga is a sequence of local transactions, coordinated reliably, with compensating steps on failure.
- Classify each step as compensable, pivot (point of no return) or retryable. Steps after the pivot are idempotent and retried to completion. A compensation can itself fail; say what happens then.
- Sagas have no isolation: plan countermeasures (semantic lock, commutative updates, re-reading values, versioning).
- Choreography suits a few participants; orchestration suits long or growing flows but adds a coordinator that can fail. Under choreography each participant owns its timeouts and retries.
- Avoid a saga when a plain local transaction can give a real rollback; moving the boundary is often cheaper.

## 5. Outbox, inbox, idempotency

| Concern | Rule |
|---|---|
| Dual write | write the state change and the outgoing message in one local transaction (outbox); save-then-publish loses events, publish-then-commit announces rolled-back changes |
| Relay | reads unpublished rows, publishes, marks them done, and preserves order per aggregate |
| Key and id | the aggregate id as the message key keeps per-aggregate order in a partition; a unique event id lets consumers deduplicate |
| Duplicates | the relay may publish twice; the outbox always pairs with idempotent consumers |
| Inbox | store the processed-message key and the business effects in the same transaction |
| Dedup key | a producer-assigned message id or a business operation key, never a broker delivery id or receive time |
| Races | enforce dedup with a uniqueness constraint or atomic insert-if-absent, not check-then-set |
| Retention | keep dedup records at least as long as redelivery is possible, dead-letter resubmits included |
| Natural idempotency | prefer upserts by business key, absolute values and state-carrying events over increments; add dedup bookkeeping only where that fails |
| Downstream | pass the idempotency key on to services the consumer calls |
| Client retries | a client-generated idempotency key returns the saved first result; a retry with different parameters is an error |

## 6. Delivery semantics

At-least-once is the usual default: messages are not lost but may repeat. Broker-side deduplication and idempotent producers reduce duplicates within what the broker controls; they do not make your side effects exactly-once. Design every handler to be safe under redelivery and out-of-order arrival.

## 7. Event and data contracts

- The service that owns an event publishes its schema.
- Pick a compatibility mode and enforce it in a schema registry or contract test. New fields get defaults. In backward-compatible mode, upgrade consumers before producing the new shape.
- Consumers read only the fields they need and ignore the rest, so additive changes do not break them.
- Never change a field's meaning in place. For a breaking change, one source suggests a new event type, version or channel, with old events converted when read.

## 8. Data ownership and read models

- Each service's data is private and reached through its API. Sharing a database server is fine; sharing a schema or tables couples schema changes and runtime behaviour.
- One service owns each fact; others hold eventually consistent copies of only the fields they need, and never act as authority on them.
- Two services that keep exchanging data may be one boundary drawn wrong; consider moving the boundary before adding APIs.
- Separate read models only where reads and writes differ enough to pay for it. The read side lags; plan for users acting on stale data. Feed it from the owner's events with an outbox on the write side and an idempotent updater on the read side.

## 9. Checklist

| # | Ask | For |
|---|---|---|
| 1 | Each invariant in one line; does every member of the aggregate appear in one? | aggregate |
| 2 | Largest instance and concurrent writers per instance? | aggregate |
| 3 | Does any command change two aggregates in one transaction; which rule forces it; can the business accept a delay? | aggregate |
| 4 | References by id only; ids stable if another service stores them? | aggregate |
| 5 | Every state change a named method with no half-applied state; no public setters; commands named as intent? | aggregate |
| 6 | Value objects immutable; events past-tense business facts? | aggregate |
| 7 | State change and outgoing message in one local transaction? | cross-context write |
| 8 | What orders events per aggregate? | cross-context write |
| 9 | Each consumer's dedup key, where stored, committed with the effect, what enforces uniqueness, how long kept? | consumer |
| 10 | Is the key passed to downstream calls? | consumer |
| 11 | Safe under redelivery and reordering? | consumer |
| 12 | Each cross-service step compensable, pivot or retryable; what if a compensation fails; which isolation countermeasure; who owns the flow? | saga |
| 13 | Could the work stay in one local transaction by moving the boundary? | saga |
| 14 | Schema owner, compatibility mode, defaults for new fields, tolerant consumers, plan for a breaking change? | contract |
| 15 | Source of truth per fact; anyone reading another's tables? | data |
| 16 | Which reads need a separate model; is its lag acceptable? | data |

## 10. Where sources disagree

| Topic | Positions | Default taken |
|---|---|---|
| One aggregate per transaction | Other aggregates change in separate transactions via events; or event side effects may run in the same transaction, dispatched before commit; one guide says both can be right by domain and scale | One per transaction; a same-transaction exception needs a named rule that cannot wait, one store, and low contention |
| Do you need a saga | Sagas are the answer across separate stores; a vendor blog says use one only when real rollback is impossible | Agree on both: try a local transaction by moving the boundary first |
| Exactly-once | A broker lists exactly-once as a mode; others say it is impractical end to end | Scope differs; design for at-least-once |
| Choreography or orchestration | No single point of failure; or a visible flow and central recovery | By participant count and need to see flow state |
| CQRS | Risky complexity for most systems; or useful for collaborative, read-heavy, task-based parts | Only on a part with a real read/write asymmetry |
| Shared database | Coupling; or a shared server is fine if schemas are not shared | Never share schemas or tables; a server is an infrastructure choice |

## Sources

- https://www.dddcommunity.org/wp-content/uploads/files/pdf_articles/Vernon_2011_1.pdf — Effective Aggregate Design Part I — 2011 — OLD
- https://www.dddcommunity.org/wp-content/uploads/files/pdf_articles/Vernon_2011_2.pdf — Effective Aggregate Design Part II — 2011 — OLD
- https://codeopinion.com/?p=11462 — Aggregates in DDD: Model Rules, Not Relationships — 2025-12-08
- https://github.com/ddd-crew/aggregate-design-canvas — Aggregate Design Canvas — undated
- https://martinfowler.com/bliki/DDD_Aggregate.html — DDD_Aggregate — 2013-04-23 — OLD
- https://www.informit.com/articles/article.aspx?p=2020371&seqNum=5 — Rule: Use Eventual Consistency Outside the Boundary — undated
- https://learn.microsoft.com/en-us/azure/architecture/microservices/model/tactical-domain-driven-design — Use Tactical DDD to Design Microservices — undated (updated 2026-09-29)
- https://martinfowler.com/bliki/AnemicDomainModel.html — Anemic Domain Model — 2003-11-25 — OLD
- https://learn.microsoft.com/en-us/azure/architecture/databases/guide/transactional-outbox-cosmos — Implement the Transactional Outbox Pattern by Using Azure Cosmos DB — 2026-11-27
- https://learn.microsoft.com/en-us/dotnet/architecture/microservices/microservice-ddd-cqrs-patterns/domain-model-layer-validations — Designing validations in the domain model layer — undated (updated 2026-04-28)
- https://learn.microsoft.com/en-us/azure/architecture/patterns/cqrs — CQRS Pattern — undated (updated 2026-10-11)
- https://martinfowler.com/bliki/ValueObject.html — Value Object — 2016-11-14 — OLD
- https://learn.microsoft.com/en-us/dotnet/architecture/microservices/microservice-ddd-cqrs-patterns/domain-events-design-implementation — Domain events: Design and implementation — 2018-10-08 — OLD
- https://martinfowler.com/articles/201701-event-driven.html — What do you mean by "Event-Driven"? — 2017-02-07 — OLD
- https://microservices.io/patterns/data/saga.html — Pattern: Saga — undated
- https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/saga-choreography.html — Saga choreography pattern — undated
- https://learn.microsoft.com/en-us/azure/architecture/patterns/saga — Saga Design Pattern — 2025-02-25 (also shown as 2026-11-30)
- https://www.atomikos.com/Blog/SagaVsTransactionalCallWhichOneShouldYouReallyUse — Saga vs Transactional Call (vendor blog) — 2025-09-16
- https://martinfowler.com/articles/microservices.html — Microservices — 2014-03-25 — OLD
- https://microservices.io/patterns/data/transactional-outbox.html — Pattern: Transactional outbox — undated
- https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html — Transactional outbox pattern — undated
- https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html — Outbox Event Router — undated
- https://learn.microsoft.com/en-us/azure/architecture/patterns/idempotent-consumer — Idempotent Consumer Pattern — undated (updated 2026-12-02)
- https://microservices.io/patterns/communication-style/idempotent-consumer.html — Pattern: Idempotent Consumer — undated
- https://kafka.apache.org/41/design/design/ — Apache Kafka Design — undated
- https://docs.confluent.io/kafka/design/delivery-semantics.html — Kafka Message Delivery Guarantees — 2025-09-26
- https://docs.stripe.com/api/idempotent_requests — Idempotent requests — undated
- https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html — Schema Evolution and Compatibility — 2026-11-09
- https://learn.microsoft.com/en-us/azure/architecture/microservices/design/data-considerations — Data Considerations for Microservices — 2022-07-26 (updated 2026-09-29)
- https://martinfowler.com/bliki/TolerantReader.html — Tolerant Reader — 2011-05-09 — OLD
- https://microservices.io/patterns/data/database-per-service.html — Pattern: Database per service — undated
- https://microservices.io/patterns/data/shared-database.html — Pattern: Shared database — undated
- https://www.capitalone.com/tech/software-engineering/how-to-avoid-loose-coupled-microservices/ — How to Avoid Coupling in Microservices Design — 2020-12-02 — OLD
- https://martinfowler.com/bliki/CQRS.html — CQRS — 2011-07-14 — OLD
- https://microservices.io/patterns/data/cqrs.html — Pattern: CQRS — undated
