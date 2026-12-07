---
name: system-design
description: "Design or review the shape of a system or a change to one. Picks where to start (domain, data and access patterns, API or event contract, use case, behaviour and state, events, load and latency budget, failure and threat) apart from the architecture style (layered, hexagonal, modular monolith, service-based, microservices, event-driven, CQRS, event sourcing, pipeline, serverless); splits a domain into bounded contexts and aggregates when the domain is the hard part; compares options with trade-offs; tests the facts it stands on; records the decision. Use when asked how to structure a new service or feature, how to split a system, domain or codebase, whether DDD, microservices, events, sagas or CQRS fit, where a rule or consistency boundary belongs, how to move traffic to a new component safely, or to review a design, even if the user does not name the approach. Also use it to push back when a request asks for more design than the problem needs, such as DDD for a CRUD tool. Not for drawing diagrams alone."
---

# System design

A design makes two separate choices: the **starting point** (which question you answer first) and the **architecture style** (which structural constraints you accept). DDD is one starting point, not the default. Size the design to the decision: a reversible choice in a small system gets a paragraph, not a context map.

## When to use and when not

Use it for: a new service or feature with more than one plausible shape; splitting a domain or an existing codebase; choosing a style or an integration pattern; a rule that spans entities or services; a risky change to a live path (traffic shift, contract change, data migration); reviewing someone's design; pushing back on a request for more design than the problem needs.

Do not use it, or answer in the short shape below, for: a CRUD screen or admin tool over one store with no cross-entity rules; a small local change whose approach is not in question; framework or library API questions; drawing only (use the `system-diagrams` skill).

## Workflow

1. **Frame the decision.** Write in one line the decision being made, then the constraints (team size and count, deadline, load and latency, consistency needs, regulation, what already exists) and what "done" looks like. If the request names only a method ("do DDD", "use microservices"), ask which decision it should settle; meanwhile name the starting points that fit the constraints, DDD among them.
2. **Classify the decision** (details in `references/options-and-decision-records.md`; rungs from `references/testing-a-design.md`):

   | Class | Examples | Evidence needed | Options |
   |---|---|---|---|
   | Reversible | module layout, internal naming, a read model you can rebuild | informal reasoning; one check if cheap | one is fine; name the alternative |
   | Costly | service split, public contract, schema of stored data, style choice | load-bearing facts at "cited" or higher | two or more with trade-offs |
   | Irreversible | data deleted or reshaped in place, a contract external parties build on, money or legal records | load-bearing facts at "tested" or higher | two or more, plus a way back or a reason there is none |

3. **New design or change?** For a change to an existing system, start from what exists (contracts, stored data, access patterns, load, consumers) and design only the delta; do a domain pass only if the change moves a boundary or a word's meaning. Splitting an existing codebase is a change too: start from who writes which data, shared tables and what changes together. See `references/starting-points.md` (change variant).
4. **Choose the starting point(s)** from the signal in the problem: domain language unclear or rules dense → domain; a key-value store designed around its queries → access patterns; many or external consumers → contract; lifecycle with guarded transitions → state; steps across services → workflow; hard load, latency or cost limits → budget; money, personal data or a live path at risk → failure and threat. Most designs combine two or three; `references/starting-points.md` gives the default order.
5. **Choose the style by constraints**, not by fashion. A style only pays while its constraints are kept. Default while boundaries are unknown: a modular monolith, one module per context, with boundaries enforced by tests. See `references/architecture-styles-and-choosing.md`.
6. **Do the domain work** when the domain is a starting point: language per context, candidate contexts, a small context map, then aggregates and their invariants, then how rules that cross aggregates stay consistent. See `references/ddd-strategic.md` and `references/ddd-tactical-and-consistency.md`.
7. **Generate and compare options.** Give each option a different starting point or a different binding constraint so the options really differ. Before judging, write the rubric: a few criteria taken from the frame that each option can be scored on. Two answers that agree because they came from the same prompt, model or assumption count as one piece of evidence, not two.
8. **Test the load-bearing facts.** Name the one or two facts the chosen option stands on, rate how sure each is, and raise the weakest with the cheapest proof. Check the places text search misses. Ask the failure and threat questions. See `references/testing-a-design.md`.
9. **Record the decision.** Costly and irreversible decisions get a short record: context, options, choice, consequences, confidence, revisit trigger; one decision per record, and a changed decision gets a new record. A reversible decision gets a line in the design note.
10. **Hand off diagrams** to the `system-diagrams` skill when the design needs views: list which ones (context, containers, a sequence for the risky flow, state for a lifecycle).

## Small systems get small designs

| Do not reach for | when | because the simple choice is right if |
|---|---|---|
| Full DDD (context maps, aggregates) | the work is CRUD and validation, with few rules that span entities | one team, one store, one vocabulary; a layered or slice layout is enough |
| Microservices | one team, boundaries still being learned, no fast independent deploy, provisioning or monitoring | a modular monolith keeps ACID transactions and local calls; split later on a named trigger |
| Event sourcing | no audit, history or replay need; prototype or MVP; immediate consistency needed | plain state storage is enough for most parts; a separate audit log can keep each operation's history without it |
| CQRS with separate stores | reads and writes have the same shape and load | one model with tuned queries serves both |
| Sagas | the steps can live in one local transaction | moving the boundary is cheaper than compensations |
| Events between parts | a plain call is enough and both sides change together | a call keeps the flow visible in one place |

## Defaults where sources disagree

- Domain before data model when the domain is complex, so storage does not fix the boundaries; access patterns first for DynamoDB-style key-value stores, whose vendor guide says not to design the schema before the questions it must answer are known; existing evidence first for a change.
- Monolith-first (modular) while boundaries are unknown, because moving a boundary across services costs far more than inside one codebase; split on a stated problem.
- Where each context is owned and deployed on its own, a service is no larger than one bounded context. Several contexts may share one deployable (a modular monolith, what remains of one during an extraction, a coarse domain service) only as modules with enforced boundaries and one owning team per context; one context may also be one service or several. The deployment boundary is a separate decision driven by team, load and independent-deploy needs, because the model boundary and the deployment boundary answer different questions.
- One aggregate changed per transaction, because bigger transactions lock more and conflict more. A same-transaction exception, inside one context and one store, needs a named rule that cannot tolerate delay and low write contention.
- Consumers are built for at-least-once delivery, whatever the broker's label, because exactly-once claims stop at the broker's edge.
- Choreography for a few participants; orchestration when the flow is long, grows, or its state must be visible, because a flow spread over events is hard to see.
- Contract written before code when consumers are many or build in parallel, so they can start at once; code-first is fine for a prototype whose requirements still move.

## Which reference to open

| Question | Reference |
|---|---|
| Where do I start; which questions does each start force; what about a change to a live system or splitting an existing codebase? | `references/starting-points.md` |
| Which style fits these constraints; context vs service vs module; style anti-patterns | `references/architecture-styles-and-choosing.md` |
| Subdomains, language, bounded contexts, context map patterns, team fit, choosing between splits | `references/ddd-strategic.md` |
| Aggregates, invariants, rules across aggregates, sagas, outbox, idempotency, event schemas, data ownership | `references/ddd-tactical-and-consistency.md` |
| Decision classes, generating real options, rubric, trade-off table, decision record | `references/options-and-decision-records.md` |
| How sure is each fact, what text search misses, failure, rollout and threat questions | `references/testing-a-design.md` |
| All sources with dates | `references/sources.md` |

## Output contract

Pick the reply's shape from the request and the decision class.

- **Clarify first**, used solely when a method or tool is named with no problem described ("can you DDD our platform?"); a request that names a method and also describes its problem gets the short or full shape: the question about which decision to settle, the constraints you need, the starting points that may fit and why, and a next step for each likely answer. A few lines.
- An open business meaning (what a rule means, what a violation costs) is not a reason to stop: state the assumption, design on it, and list the question under open questions.
- **Short**, for a reversible decision or a heavy design you decline: the decision, the reason, the small design, what would change the answer, and any open questions. A few lines; no options table, record or diagram list.
- **Full**, for a costly or irreversible decision, in this order:
  1. **Decision and class**: the one-line decision, constraints, and costly / irreversible.
  2. **Starting point(s) and style**, each with the constraint that chose it, and what was set aside and why.
  3. **Options table**: option, its starting point or binding constraint, what it gains, what it costs, cost to reverse, score against the rubric stated above the table. At least two options; no made-up straw option. Irreversible: a way back per option, or why there is none.
  4. **Recommendation**, with the weights it assumes; the owner may weigh differently.
  5. **Load-bearing facts**: each fact, its rung (claimed, cited, argued, tested, observed), and the cheapest proof that would raise it.
  6. **Risks** (with likelihood, effect, mitigation, detection) and, in a separate list, **ruled-out** concerns with the check that ruled each out. A fact no check has settled stays labelled an open assumption.
  7. **Open questions**, each with who can answer it.
  8. **Decision record**: a short record in the shape of `references/options-and-decision-records.md`.
  9. **Diagrams to draw**, for the `system-diagrams` skill.
