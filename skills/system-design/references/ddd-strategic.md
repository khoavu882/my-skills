# Strategic DDD: subdomains, contexts, maps

Contents: 1. When it pays · 2. Subdomains · 3. Language and bounded contexts · 4. Boundary checks · 5. Context map patterns · 6. Discovery · 7. Teams · 8. Deciding between splits · 9. Context canvas · 10. Where sources disagree · 11. Anti-patterns · Sources

## 1. When it pays

Strategic DDD pays where the domain is the hard part: dense rules and invariants, several groups using the same words differently, unclear boundaries between parts. A part that is CRUD-shaped with validation only is simple; algorithms and invariants make it complex. Apply depth to complex parts and keep simple parts simple. There is no mechanical process that yields the right design; boundaries are re-evaluated as understanding grows.

Domain before data model: model the domain without thinking of persistence first; the storage question tends to answer itself once the model settles. Exception: for DynamoDB-style key-value stores, the vendor's guide says not to design the schema until the questions it must answer are known, so list the access patterns early (`starting-points.md`).

## 2. Subdomains

| Class | Meaning | Effort |
|---|---|---|
| Core | gives the business its edge | the deepest modelling; build it yourself |
| Supporting | needed by the business, not differentiating | simpler design; but a supporting part with real complexity may be a core part not yet recognised |
| Generic | a problem the industry has solved (for example sign-in) | buy or adopt a standard solution |

- Classify first; the class tells you where to spend modelling effort and feeds build, buy or outsource choices.
- Find subdomains iteratively. Good starting points: the organisation's groups and the key domain object in each area. Do not take the first list or today's org chart as final.
- Complexity and differentiation are separate axes and the placement is a judgement. Use the chart to start a conversation (engineers judge complexity, product judges differentiation), not as a measurement, and do not try to show everything on one chart.

## 3. Language and bounded contexts

A bounded context is the boundary within which one model and one language hold.

- A change in vocabulary is the main signal of a new context. When resolving an ambiguous term means splitting it ("placed order" vs "packed order"), two contexts are probably present.
- Model the same real-world thing separately per context, keeping only the attributes that context uses: a shipment in the delivery context is not the shipment in the billing context. One shared model makes every change satisfy every team.
- Write each context's purpose in business language, with no technical detail.
- Name each context's role (for example, one that analyses data into insights vs one that executes a workflow) to avoid coupling unlike responsibilities.
- Keep a glossary per context: term, meaning in this context, example, the term other contexts use for the same thing.

## 4. Boundary checks

| Check | Passes when |
|---|---|
| Relationships | few strong relationships between models; typical operations rarely merge data from several contexts |
| Capability, not size | the split follows business capabilities; size is not the goal |
| Change test | a typical business change touches one context or module |
| Not entity-shaped | contexts are not one per entity (Order, Customer, Product, Payment, Invoice), which makes "place an order" touch five |
| Not one giant context | one context does not hold the whole catalogue of entities and handlers |
| Calls | after a split, no chatty calls and no lockstep releases between the parts; if a split makes them chatty, they belong together |
| Non-functional fit | team size, data type, scale, availability and security can split one candidate or merge several; the domain model alone does not decide deployment |
| Coupling balance | integration strength, distance and volatility are judged together: strong coupling across a large distance is the costly case; a part that rarely changes tolerates more |

## 5. Context map patterns

Draw small maps, each answering one question; several maps are better than one map that answers everything. For each link, name the pattern and why.

| Pattern | Use when | Cost or risk |
|---|---|---|
| Anti-corruption layer | the upstream is external, legacy, or its model does not fit; translate it into your model through its existing interface | latency, another component to run and monitor; keep it translation only, no business rules or orchestration |
| Conformist | the upstream model fits well enough and you cannot influence it | your model is shaped by theirs; choose it knowingly |
| Shared kernel | two teams agree to share a small, explicit part of the model | every change needs both teams; keep it small |
| Partnership | either context failing means both fail to deliver; plan and integrate jointly | coordination cost |
| Customer / supplier | the downstream's priorities enter the upstream's planning | needs a real planning agreement; a plain dependency is not this |
| Open host service with published language | a provider with many consumers | the provider owns a versioned public model; consumers choose to conform or translate |
| Separate ways | integration costs more than it returns | duplicated effort |

Draw an explicit boundary against external and legacy systems early; otherwise their schema and API leak into your model. Between contexts, a synchronous call needs both sides up at once; local copies fed by events remove that but bring eventual consistency. State which cost you take.

## 6. Discovery

- Discovery is not optional and is repeated; do it with domain experts, not from documents alone.
- Techniques include a big-picture event workshop, domain storytelling, example mapping and story mapping; none is required. Workshop output gives emerging contexts: places to dig deeper, not final contexts.
- Lanes per department make a flow readable but can copy today's org structure into the model.
- Agree a context's name as a team before filling in the rest; the name frames the design.

## 7. Teams

- Set boundaries by domain analysis, then align ownership on purpose. If one team must own several unrelated contexts, or one context needs many teams, revisit the boundaries or the teams.
- One context, one owning team. Two teams with different backlogs in one context is the case to avoid.
- If organisational constraints are fixed, sketch possible team structures before designing contexts you cannot staff.
- A candidate that could run as a standalone product, with its own words, is a better candidate for a separate stream of change. Treat such checklists as conversation starters, not verdicts.
- Split a context by owning team when its parts are owned by different teams; split by use case when parts serve different use cases; merge when a split is too fine and the parts are tightly coupled.

## 8. Deciding between splits

This sequence is the skill's method, assembled from the sources; it is not prescribed by any one of them.

1. Write the decision and the bar each option must clear before looking at options.
2. Discover with domain experts; record every word that changes meaning between groups.
3. List candidate subdomains and classify them, marked as a judgement.
4. Draft at least two splits with different cut lines, for example A by language and capability, B by owning team or use case, C a coarser merged variant.
5. Describe each candidate context on a canvas (section 9).
6. Draw one small context map per option, with a pattern per link and the reason.
7. Score every option on the same criteria: language clashes, change test, chatty calls and lockstep releases, coupling balance, one team per context and cognitive load, integration running cost. Weights belong to the owner.
8. Write a trade-off table and classify the decision. Model splits and merges can be refactored; stored data and public contracts make a split costly.
9. When evidence is thin, prefer the coarser option and name what would trigger a split.
10. Record the decision with its assumptions and the measures that would show it was wrong, and set a revisit point.

## 9. Context canvas

Per candidate context: name; purpose in business language; role; core, supporting or generic; inbound and outbound messages (commands, queries, events) with their counterpart; key terms of its language; assumptions; open questions; measures that would show the boundary is wrong.

## 10. Where sources disagree

| Topic | Positions | Default taken |
|---|---|---|
| Is a context a service? | A context may hold several services but not the reverse; services map to subdomains; a context is the largest boundary a service may have | Where each context is owned and deployed on its own, a service never spans two contexts; several contexts may share one deployable (including what remains during an extraction) only as modules with enforced boundaries and one owner per context; a context may be a module or one or several services; deployment is decided separately |
| One team, several contexts | Revisit boundaries or teams; or normal in small organisations | Allowed with explicit boundaries |
| Design boundaries first or learn them from code | Shared domain understanding before technology; build a monolith first to find the boundaries | Both: discover first, then a modular monolith that can be split |
| How objective is classification | Complexity heuristics exist; others call placement subjective | A discussion artefact, not a measurement |

## 11. Anti-patterns

- Every subdomain modelled to the same depth.
- Custom-building a generic problem and calling it core.
- One "Customer" or "Order" model forced on groups that use the word differently; the difference hidden in flags and status fields.
- Contexts drawn so that most operations join across them; entity-per-module splits.
- Upstream terms and schema leaking into the downstream model; business rules inside a translation layer.
- Calling every dependency customer/supplier without a planning agreement; a large common module both teams edit freely.
- Boundaries presented as certain, with no assumption or measure that could show them wrong.
- Committing to the first decomposition; treating a split as one-way.

## Sources

- https://learn.microsoft.com/en-us/azure/architecture/microservices/model/domain-analysis — Use Domain Analysis to Model Microservices — 2026-02-23
- https://vladikk.com/2018/01/26/revisiting-the-basics-of-ddd/ — Revisiting the Basics of Domain-Driven Design — 2018-01-26 — OLD
- https://github.com/ddd-crew/core-domain-charts — Core Domain Charts — undated (repo active 2026)
- https://microservices.io/patterns/decomposition/decompose-by-subdomain.html — Pattern: Decompose by subdomain — undated (2017 metadata) — OLD
- https://github.com/ddd-crew/ddd-starter-modelling-process — DDD Starter Modelling Process — undated (repo active 2026)
- https://martinfowler.com/bliki/BoundedContext.html — Bounded Context — 2014-01-15 — OLD
- https://www.teamtopologies.com/s/Finding-software-boundaries-for-fast-flow-Team-Topologies-and-Domain-Driven-Design-mini-book-MB81-v1.pdf — Finding software boundaries for fast flow — 2023-05
- https://learn.microsoft.com/dotnet/architecture/microservices/architect-microservice-container-applications/identify-microservice-domain-model-boundaries — Identify domain-model boundaries for each microservice — 2018-09-20, updated 2025-07-31
- https://milanjovanovic.tech/blog/module-boundaries-bounded-contexts — Defining Module Boundaries With Bounded Contexts — 2026-08-13
- https://github.com/ddd-crew/bounded-context-canvas — Bounded Context Canvas — undated (repo active 2026)
- https://learn.microsoft.com/en-us/azure/architecture/microservices/model/microservice-boundaries — Identify microservice boundaries — 2022-07-26, updated 2025-10-30
- https://microservices.io/post/antipatterns/2019/05/21/antipattern-more-the-merrier.html — More the merrier — 2019-05-21 — OLD
- https://stackoverflow.com/a/13534101 — answer on entities across bounded contexts — 2012-11-24 — OLD
- https://github.com/ddd-crew/context-mapping — Context Mapping — undated (repo active 2026)
- https://contextmapper.org/docs/context-map/ — Context Map — 2026-10-23
- https://learn.microsoft.com/en-us/azure/architecture/patterns/anti-corruption-layer — Anti-corruption Layer pattern — 2026-05-28
- https://stackoverflow.com/a/16717369 — answer on integration between bounded contexts — 2013-05-23 — OLD
- https://github.com/ddd-crew/eventstorming-glossary-cheat-sheet — EventStorming Glossary & Cheat Sheet — undated (repo active 2026)
- https://domainstorytelling.org/ — Domain Storytelling — undated
- https://github.com/TeamTopologies/Independent-Service-Heuristics — Independent Service Heuristics — undated
- https://martinfowler.com/bliki/TeamTopologies.html — Team Topologies — 2023-07-25
- https://contextmapper.org/docs/ar-split-bounded-context-by-owners/ — Split Bounded Context by Owner — 2026-10-23
- https://contextmapper.org/docs/ar-merge-bounded-contexts/ — Merge Bounded Contexts — 2026-10-23
- https://contextmapper.org/docs/ar-split-bounded-context-by-features/ — Split Bounded Context by Features — 2026-10-23
- https://coupling.dev/posts/core-concepts/balance/ — Balancing Coupling — 2025-03-25, modified 2026-07-24
- https://martinfowler.com/bliki/MonolithFirst.html — Monolith First — 2015-06-03 — OLD
- https://blog.ploeh.dk/2023/10/23/domain-model-first/ — Domain Model first — 2023-10-23
- https://learn.microsoft.com/en-us/azure/architecture/microservices/model/tactical-domain-driven-design — Use Tactical DDD to Design Microservices — undated (updated 2026-09-29)
