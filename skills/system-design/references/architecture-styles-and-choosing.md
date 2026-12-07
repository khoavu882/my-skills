# Architecture styles and how to choose

Contents: 1. Styles are constraints · 2. Styles · 3. How to choose · 4. Constraint to candidate styles · 5. Bounded context, module, service · 6. Mixing styles · 7. Where sources disagree · 8. Anti-patterns · Sources

## 1. Styles are constraints

A style is a set of constraints; its benefits appear only while the constraints hold. Choose for a stated reason, and relax a constraint when purity costs more than it returns. A style too simple for the domain decays into a big ball of mud; one too complex for it buys distribution cost with no return.

The style is a separate choice from the starting point (`starting-points.md`). Pick the starting point first, then the style that fits the constraints the frame named.

## 2. Styles

| Style | Shape | Fits when | Fails when | Key trade-off |
|---|---|---|---|---|
| Layered / N-tier | presentation, business, data; a layer calls only layers below | requirements still evolving; migrating an existing layered app with little change | the middle tier only passes CRUD through; features need independent deployment; business logic ends up depending on the data layer | low learning cost vs one change touching every layer |
| Hexagonal (ports and adapters) | the core is reached only through ports; adapters connect users, tests, batch jobs, stores | the same logic is driven by users, programs, tests or batch | simple CRUD gains little from the indirection (judgement, not stated by the source) | isolation and testability vs more indirection |
| Clean / onion | dependencies point inward to domain code; frameworks and I/O on the outside | same intent as hexagonal | same | same |
| Monolith | one deployable; all calls local | small team, new product, boundaries unknown, ACID transactions wanted | many teams in one codebase; build and test slow as it grows | local calls and ACID vs team autonomy |
| Modular monolith | one deployable with explicit internal modules and boundaries | early product stages; boundaries still being learned | boundaries erode without enforcement; deployment and configuration still shared | keeps the option to split later vs discipline cost |
| Service-based | a few coarse-grained, separately deployed domain services; one source suggests they often share a database; a service holding several contexts follows rule 2 in §5 | one source suggests it as a smaller step off a monolith than microservices | a shared database limits independence | pragmatism vs independence |
| SOA | the term has several meanings; one common sense is asynchronous document messaging between systems | integration-heavy estates | teams mean different things by the word | integration vs ambiguity; define the term before using it |
| Microservices | small services, each owning a capability and its data, deployed independently | complex domain, frequent change, several autonomous teams, mature delivery and operations | domain not understood (wrong boundaries); no rapid provisioning, deployment and monitoring; simple system; lockstep changes | team independence and scaling vs distribution, eventual consistency, operating cost paid up front |
| Event-driven (broker or mediator) | producers emit events; consumers react; no component owns a multistep transaction's state (broker) or a mediator coordinates | several consumers of the same events; near real time; high volume; independent scaling | simple request-response; strong consistency across services; team new to async systems | decoupling vs eventual consistency, ordering, harder debugging |
| CQRS | separate models for writes and reads, optionally separate stores | read/write asymmetry; task-based UIs; collaborative data | simple domain or rules; plain CRUD is enough | independent tuning vs complexity and stale reads |
| Event sourcing | state stored as an append-only sequence of events; current state rebuilt by replay | audit trail, history, intent capture or replay needed on selected parts | CRUD; prototypes; immediate consistency needed; team new to event-driven systems | auditability vs schema evolution, migration cost, conflict with deletion duties for personal data |
| Pipes and filters | processing split into steps joined by channels | steps with separate responsibilities and contracts that scale independently | request-response; one atomic transaction across steps | reuse and scaling vs more connections and idempotency work |
| Web-queue-worker | web front end, queue, background worker | simple domain with some heavy or long-running work | front end and worker grow into two monoliths; shared schemas hide dependencies; write-then-publish gap | simplicity vs needing an outbox for consistency |
| Serverless | managed functions and back-end services, paid per use | bursty traffic, wish to outsource operations | integration testing and local development are hard; dependence on the provider | outsourced operations vs testing and conceptual overhead |
| Space-based | in-memory data grids shared by stateless processing units | extreme or spiky load, low latency | hard consistency needed; data stored twice; technical complexity | elasticity vs consistency |

## 3. How to choose

1. Name the problem and the business drivers; turn them into architecture characteristics (latency, availability, consistency, modifiability, cost, auditability).
2. Prioritise the characteristics with the owner. Write the top three; a style that serves the fifth at the cost of the first is wrong.
3. Classify the decision (reversible, costly, irreversible); see `options-and-decision-records.md`. Prefer choices you can undo, and use flags, canaries and small experiments to keep them undoable.
4. Check prerequisites before a distributed style: can the team provision, deploy and monitor many services quickly? If not, microservices are not an option yet.
5. Draft at least two styles for a costly choice, each serving a different top characteristic, and compare them on the same rubric.
6. Keep measuring after the choice; fitness checks (dependency rules, latency budgets) turn the chosen constraints into tests.

Evaluation methods exist for larger decisions: an attribute-driven method decomposes the system recursively by quality attribute requirements; a trade-off analysis method evaluates an architecture against quality goals and reports risks, non-risks and risk themes. Use the idea (risks and non-risks reported apart) even when the full method is too heavy.

A sacrificial design is a valid choice for a fast-moving product: build what serves now, keep internal quality, and plan its replacement.

## 4. Constraint to candidate styles

This table is the skill's default synthesis; it is a starting list for options, not a rule.

| Constraint | Candidates | Cost to accept |
|---|---|---|
| Small team | modular monolith, layered or hexagonal inside | boundaries held by discipline; one deployable |
| Tight deadline | modular monolith; web-queue-worker if there is heavy background work | rework if team count or scale grows; accept sacrificial parts |
| Strong consistency across the rule | monolith or one service with local transactions | one database's scale ceiling; team coupling |
| Spiky or elastic load | web-queue-worker; event-driven with queues; serverless; space-based at the extreme | eventual consistency, harder testing, cost at steady high volume |
| Many independent teams | microservices; service-based as a step | distribution, consistency and platform cost; wrong boundaries become a handicap |
| Regulated audit trail | first, an append-only audit log or table beside current-state storage; event sourcing only on a part that needs replay, intent capture or history as the record of truth | audit log: a second write per change; event sourcing: deletion duties, schema evolution, migration cost |
| Boundaries not yet understood | monolith first, internally modular | discipline to keep modules clean |
| Multi-step process across services | saga: choreography for few participants, orchestration for many or growing flows | hidden flow vs a coordinator that can fail |
| Read-heavy with a different read shape | CQRS on that part only | stale reads, messaging |
| Several processing steps with different scaling | pipes and filters | idempotency, ordering, backpressure |

## 5. Bounded context, module, service

These are different boundaries:

- **Bounded context**: a model and language boundary. Found by domain work (`ddd-strategic.md`).
- **Module**: a code boundary inside one deployable, enforced by package rules or tests.
- **Deployable**: what ships and runs as one unit; a modular monolith is one deployable holding several modules.
- **Service**: a deployable that runs on its own and is reached by other parts over the network. It holds one context (rule 1) or, as a modular deployable, several (rule 2).

Rules this skill follows:

1. Where each context is owned and deployed on its own, a service lies inside one bounded context and never spans two. One source states this for microservices: no smaller than an aggregate, no larger than a bounded context.
2. Where several contexts share one deployable, it is a modular deployable. This covers a modular monolith, what remains of one during an incremental extraction, and a coarse domain service in a service-based style. Each context is its own module behind an enforced boundary (reached only through the module's interface, dependency rules checked by tests), with one owning team per context.
3. A bounded context may be a module in a modular deployable, one service, or several services.
4. A service is no smaller than one aggregate; splitting an aggregate across services makes its invariant need a distributed transaction.
5. Where the deployment boundary sits is a separate decision, driven by team ownership, load profile, availability and security needs, and the need to deploy independently. Those can split one candidate service, merge several candidates of one context, or keep several contexts as modules in one deployable.
6. After drawing services, check them: chatty calls or lockstep releases between two services suggest they belong together. More services move complexity from inside services to between them; add a service to solve a stated problem.
7. One team per context. One team owning several contexts is normal in a small organisation if the boundaries are explicit; two teams in one context is the worse case.

## 6. Mixing styles

Styles apply per part. A modular monolith can hold one CQRS read model, one event-sourced ledger and one pipeline for imports. Apply the heavier style only to the part whose constraint needs it, and write which part and why.

## 7. Where sources disagree

| Topic | Positions | Default taken |
|---|---|---|
| Greenfield start | Monolith first while boundaries are unknown (older and recent sources); one report suggests microservices for every greenfield project | Modular monolith first |
| Choreography or orchestration | Choreography avoids a single point of failure; orchestration simplifies global timeouts, retries and visibility, but the coordinator can bottleneck | By participant count and the need to see flow state |
| Modular monolith in practice | Recommended for early stages; a large case reported that almost no component had a complete, strong boundary yet | Recommend it, and enforce module rules with tests |
| One team, several contexts | Revisit boundaries or teams if a team owns unrelated contexts; or normal in small organisations | Allowed with explicit boundaries |

## 8. Anti-patterns

| Anti-pattern | Sign |
|---|---|
| Distributed monolith | deployed as services, built as one: shared tables, synchronous call chains, lockstep releases |
| Premature microservices | a small team spending its time on the complexity the split created |
| Microservices without domain understanding | poorly aligned boundaries; constant cross-service changes |
| Over-granular services; avoiding all data duplication at any cost; shared libraries between services | complexity and coupling rise |
| Fashion-driven choice | the style is chosen because others use it, with no constraint named |
| Pass-through middle tier | a layer that only forwards CRUD |
| Event sourcing everywhere | applied to profile data or static reference data instead of a ledger-like part |

## Sources

- https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles/ — Architecture Styles — 2026-11-04
- https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles/n-tier — N-tier Architecture Style — 2026-10-11
- https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/ — The Onion Architecture: part 1 — 2008-07-29 — OLD
- https://alistair.cockburn.us/hexagonal-architecture/ — The Hexagonal (Ports & Adapters) Architecture — 2005-09-04 — OLD
- https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html — The Clean Architecture — 2012-08-13 — OLD
- https://microservices.io/patterns/monolithic.html — Pattern: Monolithic Architecture — undated
- https://www.thoughtworks.com/en-br/insights/blog/microservices/modular-monolith-better-way-build-software — When (modular) monolith is the better way to build software — 2023-06-03
- https://shopify.engineering/shopify-monolith — Under Deconstruction: The State of Shopify's Monolith — 2020-09-16 — OLD
- https://www.infoq.com/news/2016/10/service-based-architecture — Service-based architecture (search summary only) — 2016 — OLD
- https://martinfowler.com/bliki/ServiceOrientedAmbiguity.html — Service Oriented Ambiguity — 2005-07-01 — OLD
- https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles/microservices — Microservices Architecture Style — 2026-08-06
- https://martinfowler.com/bliki/MicroservicePremium.html — Microservice Premium — 2015-05-13 — OLD
- https://martinfowler.com/articles/microservice-trade-offs.html — Microservice Trade-Offs — 2015-07-01 — OLD
- https://microservices.io/patterns/microservices.html — Microservice Architecture pattern — undated
- https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles/event-driven — Event-Driven Architecture Style — 2026-11-17
- https://learn.microsoft.com/en-us/azure/architecture/patterns/saga — Saga Design Pattern — 2025-02-25 (also shown as 2026-11-30)
- https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/saga-choreography.html — Saga choreography pattern — undated
- https://learn.microsoft.com/en-us/azure/architecture/patterns/cqrs — CQRS Pattern — undated (updated 2026-10-11)
- https://martinfowler.com/bliki/CQRS.html — CQRS — 2011-07-14 — OLD
- https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing — Event Sourcing Pattern — 2026-09-25
- https://martinfowler.com/eaaDev/EventSourcing.html — Event Sourcing — 2005-12-12 — OLD
- https://learn.microsoft.com/en-us/azure/architecture/patterns/pipes-and-filters — Pipes and Filters pattern — 2026-11-17
- https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles/web-queue-worker — Web-Queue-Worker Architecture Style — 2026-11-02
- https://martinfowler.com/articles/serverless.html — Serverless Architectures — 2018-05-22 — OLD
- https://www.techtarget.com/searchAppArchitecture/tip/Harnessing-space-based-architecture-for-high-performance — Harnessing space-based architecture for high performance — 2025-01-14
- https://www.sei.cmu.edu/library/attribute-driven-design-method-collection/ — Attribute-Driven Design Method Collection — 2012-11-30 — OLD
- https://www.sei.cmu.edu/library/architecture-tradeoff-analysis-method-collection/ — Architecture Tradeoff Analysis Method Collection — 2018-02-14 — OLD
- https://learn.microsoft.com/en-us/azure/architecture/guide/design-principles/ — Design Principles for Azure Applications — 2025-09-25 (also shown as 2026-01-20)
- https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html — AWS Well-Architected Framework — 2026-11-16
- https://martinfowler.com/bliki/MonolithFirst.html — Monolith First — 2015-06-03 — OLD
- https://www.thoughtworks.com/en-us/radar/languages-and-frameworks/spring-modulith — Spring Modulith (Technology Radar) — 2023-09-27
- https://martinfowler.com/bliki/MicroservicePrerequisites.html — Microservice Prerequisites — 2014-08-28 — OLD
- https://martinfowler.com/bliki/SacrificialArchitecture.html — Sacrificial Architecture — 2014-10-20 — OLD
- https://www.martinfowler.com/articles/evo-arch-forward.html — Foreword to Building Evolutionary Architectures — 2017-10-05 — OLD
- https://learn.microsoft.com/dotnet/architecture/microservices/architect-microservice-container-applications/identify-microservice-domain-model-boundaries — Identify domain-model boundaries for each microservice — 2018-09-20, updated 2025-07-31
- https://learn.microsoft.com/en-us/azure/architecture/microservices/model/tactical-domain-driven-design — Use Tactical DDD to Design Microservices — undated (updated 2026-09-29)
- https://learn.microsoft.com/en-us/azure/architecture/microservices/model/microservice-boundaries — Identify microservice boundaries — 2022-07-26, updated 2025-10-30
- https://microservices.io/post/antipatterns/2019/05/21/antipattern-more-the-merrier.html — Microservices adoption anti-pattern: More the merrier — 2019-05-21 — OLD
- https://www.teamtopologies.com/s/Finding-software-boundaries-for-fast-flow-Team-Topologies-and-Domain-Driven-Design-mini-book-MB81-v1.pdf — Finding software boundaries for fast flow — 2023-05
- https://vladikk.com/2018/01/26/revisiting-the-basics-of-ddd/ — Revisiting the Basics of Domain-Driven Design — 2018-01-26 — OLD
- https://www.gremlin.com/blog/is-your-microservice-a-distributed-monolith — Is your microservice a distributed monolith? — 2020-09-30 — OLD
- https://www.twilio.com/en-us/blog/developers/best-practices/goodbye-microservices/ — Goodbye Microservices — 2018-07-10 — OLD
