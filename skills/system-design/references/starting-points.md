# Starting points

Contents: 1. What a starting point is · 2. The starting points · 3. Questions each one forces · 4. Default order for a new service · 5. Change to an existing system · 6. Where sources disagree · 7. Anti-patterns · Sources

## 1. What a starting point is

A starting point is the first question the design answers; its answer constrains the rest. It is independent of the architecture style: a domain-first design can end as a modular monolith or as services, and an access-pattern-first design can end in any style. Every starting point leaves something out, so a design usually combines two or three and returns to the numbers at the end.

## 2. The starting points

| Starting point | Start here when | It produces | It leaves out | Pair with |
|---|---|---|---|---|
| Domain (DDD) | business rules are dense, words mean different things to different groups, service boundaries are unclear | subdomains (core, supporting, generic), bounded contexts, context map, aggregates, candidate services | load, latency, cost, failure behaviour; technology is ignored at first on purpose | budget, failure, contract per context |
| Events (discovery workshop) | the process crosses several departments; flows and hand-offs are unclear; the target is event-driven | a timeline of domain events, hot spots, emerging boundaries | data model, contract detail, numbers | domain, workflow, async contract |
| Data model and access patterns | the store is a DynamoDB-style key-value store, whose vendor guide says to know the questions before the schema; or an existing system has query logs | a numbered list of access patterns, then keys and indexes that serve each in one query | domain meaning and invariants; a wrong pattern list gives a wrong schema | domain for meaning; budget for partition and throughput limits |
| API contract (synchronous) | many or external consumers; clients and server built in parallel; the interface must be exact | an API description written before code, with docs, stubs and clients generated from it | internal behaviour, data layout, cost; some HTTP APIs cannot be fully described | consumer-driven contracts; use cases for what it carries |
| Event or message contract | the system is event-driven; producers and consumers need one shared spec | a spec of channels, messages, producers and consumers | delivery guarantees, ordering and replay | events workshop; message contract tests |
| Consumer-driven contracts | known internal consumers of a service | contracts as concrete examples from consumer tests, checked against the provider | provider behaviour no consumer uses; side effects, load, functional rules; public APIs and pass-through layers fit poorly | API contract; failure and budget |
| Use case / vertical slice | requests split into commands and queries with little shared logic | code organised per feature slice, from entry to storage | needs refactoring skill; shared rules must be noticed and moved into a domain layer | scenarios per slice |
| Behaviour: scenarios | behaviour must be agreed by example | given / when / then scenarios, executable specifications | structure, data, non-functional targets | slices; state machines |
| Behaviour: state machine | an entity has a lifecycle with guarded transitions (an order, a payment, a shipment) | states, nested states, guarded and timed transitions, an allowed-transition table | volume, integration, failures between services | scenarios per transition; workflow when transitions cross services |
| Workflow (saga) | one business transaction spans services that each own their data | local transactions with compensations, choreographed or orchestrated | no automatic rollback; no isolation between concurrent runs; needs atomic update-and-publish | outbox; state machine |
| Capacity and latency budget | a launch, campaign or seasonal peak is coming; a resource limit could bite; variants must be compared before building | demand per scenario, resource estimates, known limits; back-of-envelope cost per variant from measured figures | the functional shape | service-level objectives; cost |
| Service-level objective | users have reliability expectations that need a measurable target | indicators, a target below 100%, an error budget and a policy for spending it | the design shape | budget; failure |
| Failure | critical flows exist and a failure is costly (money, orders, a live path being changed) | per flow: components, dependencies, failure modes with likelihood, effect, mitigation, detection | needs the flows first | workflow for compensation; objectives for budgets |
| Threat | data crosses a trust boundary; money or personal data is involved | threats per boundary and their mitigations | non-security failures such as overload from legitimate traffic | run on the data flows and contracts from the other starts |
| Cost | the budget is a hard constraint | a cost model and baseline with growth, guardrails, sizing per environment | functional and reliability trade-offs; cheapest is not the same as cost-optimised | budget |

## 3. Questions each starting point forces

| Starting point | Questions the design must answer |
|---|---|
| Domain | Which subdomains are core, supporting or generic, and where does modelling effort go? Where does one word mean different things in two groups? Where does an external system touch the model, and what translates it? |
| Events | Which business events happen, in what order, and where are the hot spots? Is each event a notification, a carrier of state, or a command in disguise? |
| Data | What are the reads and writes (filters, ranges, sort) with expected frequency? Are entities queried together or apart? Which store owns each fact? Does a screen need a shape the store cannot serve? |
| Contract | Which interface is public and who consumes it? What does the error contract look like? How does a retried request identify itself? Which messages are published or consumed, on which channels, with what payload? What does each known consumer rely on, and what is not covered by contract tests? |
| Use case | What does one slice (one command or query) touch end to end? Which rules are shared by many slices and so belong in a domain layer? |
| Behaviour | Which scenarios, including failing ones, define done? Which states and transitions exist, who may trigger each, under what guard? |
| Workflow | Which steps cross services, what compensates each, what happens to two runs at once, how does the client learn the outcome? |
| Budget | What are peak and average load and data growth? Which limit is hit first? What does one request cost in calls and time? What do users care about, and what is the objective and error budget? |
| Failure | For each critical flow: components, dependencies, failure modes, effect, mitigation, detection. Which dependencies are strong (the flow fails without them) and which are weak (a feature degrades)? |
| Threat | What are we building, what can go wrong, what will we do about it, did we do enough? Which threat categories apply at each trust boundary? |
| Cost | What is the cost per request or per unit of business output? Which quality is traded for cost, and who accepted it? Which environments need full production shape? |

## 4. Default order for a new service

This order is this skill's default, combined from the sources; no single source prescribes it. Each pass may send you back to an earlier one.

| Step | Start | Why here | Carry forward |
|---|---|---|---|
| 1 | Use cases and rough targets: load, latency, error budget, cost ceiling, each guess labelled as a guess | everything later is checked against them | use-case list, one-page budget |
| 2 | Domain, with an events workshop if the process is cross-department | finds language, boundaries and invariants before data or API shape can fix them | contexts, events, aggregates, glossary |
| 3 | Behaviour: lifecycles, scenarios, workflows across services | lifecycles and compensations are domain rules that decide what contracts and stores carry | transition tables, scenarios incl. failures, workflow steps |
| 4 | Contracts: API and messages, consumer-driven tests for known internal consumers | contracts follow use cases and events, written before code | API and message specs, idempotency and error contract |
| 5 | Data from access patterns plus aggregates | needs use cases and aggregates; comes first for DynamoDB-style key-value stores | schema, keys, indexes, access-pattern table with load |
| 6 | Failure on critical flows, threats on trust boundaries | needs flows and contracts to exist | failure-mode table, threat list |
| 7 | Re-check budget and cost on the chosen design | step 1 numbers were guesses; now there are real call counts and payloads | updated budget |
| 8 | Code structure: slices, with a domain layer where rules are shared | depends on how much shared logic steps 2 and 3 found | module layout |

When the domain is simple, skip step 2 to a glossary of a few lines and start from use cases and data.

## 5. Change to an existing system

Do not run the greenfield order. Design the delta, from evidence:

| Step | Do | Why |
|---|---|---|
| 1 | Read what exists: contracts and their consumers, stored data and its current shapes, query logs, load history, current objective burn, existing contract tests | evidence replaces guesses |
| 2 | Name the use case and the slice it changes, plus the unchanged behaviour that must stay | keeps the change minimal |
| 3 | Contract delta: who reads the changed field or message, in which language or system, and who breaks | compatibility is the main risk on a live service |
| 4 | Data delta: new or changed access patterns, backfill, rows written in the old shape, migration path | stored data is the costly part to reverse |
| 5 | Failure delta: rollout order, old and new code running at once, partial deployment; threats only if a trust boundary or data flow moved | limits analysis to what moved |
| 6 | Capacity and cost delta against the measured baseline | the baseline exists, so the delta is measurable |
| 7 | Domain pass only if the change moves a boundary or changes what a word means | avoids a full domain pass for a local change |

Adding a field and a new consumer is a typical change: check every existing reader tolerates the new field, that producers give it a default for old rows and old messages, and which side deploys first.

**Variant: split an existing codebase.** The code already shows where the boundaries are cheap and where they are not, so start from that evidence before drawing contexts on a whiteboard. This variant is the skill's own synthesis from the boundary checks and data-ownership rules; no single source prescribes it.

| Step | Look at | Why |
|---|---|---|
| 1 | Data ownership: which code writes each table or collection; facts written by more than one candidate context | one owner per fact (`ddd-tactical-and-consistency.md` §8); facts with several writers are the hardest cut |
| 2 | Shared tables and internal types used across candidates | each one becomes a contract or a copy to define before the parts can separate |
| 3 | Change and coupling: what changes together in version history, which parts call each other heavily | parts that change together or chat belong together (`ddd-strategic.md` §4) |
| 4 | Candidate contexts from steps 1 to 3, checked against where words change meaning | evidence first, then the domain pass |
| 5 | Enforce module boundaries inside the existing deployable first, then extract one context at a time, each on a named trigger; what remains stays a modular deployable (`architecture-styles-and-choosing.md` §5) | moving a boundary inside one codebase is cheaper than across services |

## 6. Where sources disagree

| Topic | Positions | Default taken |
|---|---|---|
| Domain, data or UI first | Domain understanding before technology; UI first; schema and UI together; one vendor says a relational model can be normalised before the queries are known, while for its key-value store the schema should wait for them | Domain first for complex rules; access patterns first for DynamoDB-style key-value stores, a judgement for other non-relational stores; evidence first for changes |
| Contract before code or code first | The specification community strongly favours design-first; a tool vendor says code-first is faster for prototypes and design-first is hard while requirements move | Design-first for many or parallel consumers; code-first for a prototype |
| Schema or examples as the contract | A described schema; or concrete examples from consumer tests, which also check that consumers call correctly | Both: publish the schema, test known consumers with examples |
| Layers or slices | Most requests need no layered abstraction; a layered core pays off when many features reuse the same complex rules, or with a rich domain model | Slices by default; a domain layer where rules are shared |
| How deep to go on failure | Skip mitigation beyond redundancy for very unlikely modes; test recovery by simulating failures | Analyse likely modes in design; prove recovery when verifying |

## 7. Anti-patterns

- One model shared by two subsystems that use the entity differently.
- An external system's schema or API leaking into the model with no translation layer.
- Naming a service early so that the name fixes its scope.
- An event notification that is really a command; CQRS adopted without a read/write asymmetry.
- Contract-testing a public API with unknown consumers, or treating a contract test as proof of side effects or load.
- A 100% objective, or indicators chosen because they are easy to measure.
- Failure analysis skipped, or done once and never updated.
- Estimates not grounded in measurements of your own components; guesses with no label later treated as requirements.
- Designing beyond planned growth; a risky cheap option chosen to cut cost.
- Starting from one approach only and never returning to the numbers.

## Sources

- https://learn.microsoft.com/en-us/azure/architecture/microservices/model/domain-analysis — Use Domain Analysis to Model Microservices — 2026-02-23
- https://www.eventstorming.com/ — EventStorming — undated
- https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-modeling-nosql.html — First steps for modeling relational data in DynamoDB — undated
- https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/data-modeling-foundations.html — Data Modeling foundations in DynamoDB — undated
- https://news.ycombinator.com/item?id=17251981 — Truth First, or Why You Should Mostly Implement Database-First Designs (discussion) — 2018-06 — OLD
- https://dev.to/anwar_nairi/database-or-business-first-approach-for-problem-solving-2k1g — Database or business first approach for problem solving — 2023-09-26
- https://learn.openapis.org/best-practices.html — Best Practices (OpenAPI Initiative) — undated
- https://swagger.io/blog/code-first-vs-design-first-api/ — Code-First vs. Design-First — 2023-04-24
- https://www.asyncapi.com/docs/tutorials/getting-started — Introduction, AsyncAPI — undated
- https://docs.pact.io/ — Introduction, Pact Docs — undated
- https://docs.pact.io/getting_started/what_is_pact_good_for — When to use Pact — undated
- https://www.jimmybogard.com/vertical-slice-architecture/ — Vertical Slice Architecture — 2018-04-19 — OLD
- https://milanjovanovic.tech/blog/when-to-choose-vertical-slice-architecture — When to Choose Vertical Slice Architecture Over Layered Architecture — 2026-08-13
- https://martinfowler.com/bliki/GivenWhenThen.html — GivenWhenThen — 2013-08-21 — OLD
- https://statecharts.dev/what-is-a-statechart.html — What is a statechart? — undated
- https://microservices.io/patterns/data/saga.html — Pattern: Saga — undated
- https://martinfowler.com/articles/201701-event-driven.html — What do you mean by "Event-Driven"? — 2017-02-07 — OLD
- https://learn.microsoft.com/en-us/azure/well-architected/performance-efficiency/capacity-planning — Architecture strategies for capacity planning — 2025-10-30
- https://highscalability.com/google-pro-tip-use-back-of-the-envelope-calculations-to-choo/ — Use Back-Of-The-Envelope-Calculations To Choose The Best Design — 2011-01-26 — OLD
- https://sre.google/sre-book/service-level-objectives/ — Service Level Objectives — undated (2017 footer) — OLD
- https://sre.google/workbook/implementing-slos/ — Implementing SLOs — undated
- https://learn.microsoft.com/en-us/azure/well-architected/reliability/failure-mode-analysis — Architecture strategies for performing failure mode analysis — 2026-09-11
- https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats — Threats, Microsoft Threat Modeling Tool — updated 2026-03-04
- https://www.threatmodelingmanifesto.org/ — Threat Modeling Manifesto — undated
- https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/design-principles.html — Design principles, Reliability Pillar — undated (historical)
- https://learn.microsoft.com/en-us/azure/well-architected/cost-optimization/principles — Cost Optimization design principles — 2025-05-27
- https://docs.aws.amazon.com/wellarchitected/latest/cost-optimization-pillar/design-principles.html — Design principles, Cost Optimization Pillar — undated (historical)
- https://learn.microsoft.com/en-us/azure/architecture/guide/design-principles/ — Design Principles for Azure Applications — 2025-09-25 (also shown as 2026-01-20)
- https://blog.allegro.tech/2026/01/starting-a-new-service-from-naming-to-structuring-the-project.html — Starting a new service: from naming to structuring the project — 2026-01-13
