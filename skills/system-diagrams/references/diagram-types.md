# Diagram types

For each type: the question it answers, what it must show, what it must not mix, and when to pick it. "Basis" says where the not-mix rule comes from: **S** = a source states it, **G** = guidance from this skill (a reasoned reading, not a source fact). Worked examples: `worked-examples.md` (structure, data, deployment) and `worked-examples-behaviour.md`.

Viewpoints: structure, behaviour, data, deployment. Levels follow C4 names.

## Structure

| Type (level) | Question | Must show | Must not mix | Basis | Pick when |
|---|---|---|---|---|---|
| System context (system) | Where does the system sit, who uses it, what does it connect to? | One system as a single box, people, directly connected systems, an explicit boundary | Technologies, protocols, internals | S | Always first |
| Business context vs technical context | What data crosses the boundary vs over which channels? | Business: partners, data in and out. Technical: channels, media, mapping of inputs and outputs to channels | Draw them apart when a technical context is needed; arc42 allows combining them | S | Business always; technical when channels or hardware matter, else leave to deployment |
| Container (container) | Which runnable units and data stores exist and how do they talk? | Apps, data stores, main technology, protocol on each line, directly connected people and systems | Deployment detail (clustering, load balancers, replication, failover); components inside containers | S | Second diagram, after context |
| Block / functional (system) | Which capabilities exist, regardless of product? | Technology-agnostic blocks, data and processing flow | Named products (write "message bus", not the broker's name) | S | Early domain modelling and requirements |
| Component (component) | What is inside one container and what is each part responsible for? | Components of one container, their responsibilities and technology, neighbours as supporting elements | Components of several containers on one diagram | S | Only when it adds value; show important, risky, complex or volatile parts, not all of them |
| Class / domain model (code) | How do classes or domain concepts relate? | Classes, relations, key operations | Runtime, deployment or flow concerns | G | Rarely for architecture; for domain-model and code structure |
| Architecture delta (same level as both views) | What changes between two versions of the structure? | A before view and an after view at one level, the same element names and order in both, unchanged elements in both, a change list with four kinds: added, removed, changed, rewired | A change mark that rests on colour alone, or that reuses square brackets where the diagram uses them for technology; elements at a different level in the two views; changes that are not in the list | G | Reviewing a proposed change, a migration step, a release |
| Dependency graph (module or service) | Which modules or services depend on which, and where are the cycles? | Arrows from the dependent to what it depends on, elements layered by dependency depth, each cycle marked and explained in the legend | Runtime calls with build or package dependencies; one arrow per call (draw one per dependency) | G | Untangling a codebase, ordering a migration, finding a cycle |
| Context map | How do bounded contexts, and the teams owning them, relate? | Contexts, upstream or downstream or mutual dependency, the relationship pattern written out | Single API calls (show those in a message flow or sequence) | G | After domains are split; to analyse an existing landscape |

## Behaviour

| Type | Question | Must show | Must not mix | Basis | Pick when |
|---|---|---|---|---|---|
| Sequence | In what order do participants exchange messages in one scenario; which calls are sync or async? | Initiating actor, participants matching the structure diagram, end condition, the most common failures | Whole-system flows: split sub-scenarios (for example authentication) into their own diagrams | S | Scenario behaviour, API design, fault analysis |
| Dynamic / communication | How do elements of the static model collaborate for one feature? | Numbered interactions between systems, containers or components | Static structure already drawn elsewhere | S | Sparingly, for interesting or recurring patterns |
| Domain message flow | Which commands, events and queries pass between actors, contexts and systems in one scenario? | Message names, order, optional data | More than about 5 to 9 messages; defer message data if it breaks the flow | S | After candidate contexts exist, to test their dependencies |
| State machine | Which states can one object or workflow be in; what triggers each transition? | States, triggers, transitions, compensating paths. Where the layout allows, keep the main path in one line, waits and retries apart from it, and terminal outcomes (cancelled, failed, refunded) apart again; write a transition that applies from every state once, as a note | The normal flow of many objects: one object per diagram. One arrow per state for an "any state" transition | G | Lifecycle of an order, payment or shipment |
| Flowchart / activity / swimlane | How does a process or decision flow; who does each step? | Steps, decisions, branches; lanes for responsibility | Structure and deployment | G | Approvals, runbooks, business process |
| Event flow / topic map | Who publishes and who consumes which channel? | Producers, channel, consumers, fan-out | Request/response calls drawn with the same line style as event publishing | G | Event-driven designs. The reference material defines no notation; use the convention in `worked-examples-behaviour.md` |

## Data

| Type | Question | Must show | Must not mix | Basis | Pick when |
|---|---|---|---|---|---|
| Entity-relationship (logical, then physical) | What data is stored and how do entities relate? | Entities, attributes, keys, cardinalities | Logical and physical detail: logical for domain alignment, physical for indexes and partitioning | S | Before implementation |
| Data flow | How does data move, change, rest and leave? | Sources, sinks, transformations, stores; for threat models also trust boundaries and the flows that cross them | Control flow and deployment | G | Lineage, governance, bottlenecks, threat modelling |

## Deployment

| Type | Question | Must show | Must not mix | Basis | Pick when |
|---|---|---|---|---|---|
| Deployment | What runs where, in one environment? | Nested deployment nodes, instances of containers, infrastructure nodes (DNS, load balancer, firewall) | Other environments on the same diagram; logical structure | S | Distributed systems, ops, scaling |
| Network connectivity | Where do components cross network boundaries? | Segmentation, failure points, ingress and egress; one diagram for east-west and one for north-south traffic | Application logic | S | Security audits, compliance, incident response |

## Workshop artefacts (inputs, not kept diagrams)

| Artefact | Question | Basis for scope | Use it to |
|---|---|---|---|
| EventStorming: Big Picture | What happens across a whole line of business; where are the conflicts? | S (goal), G (not mix: software detail) | Explore a domain |
| EventStorming: Process Modelling | How does one process run now; where are bottlenecks? | S (goal), G | Study one process |
| EventStorming: Software Design | How should the event-driven software be shaped inside a context? | S (outcome), G | Design one context |
| Bounded Context Canvas | What is one context's purpose, language, rules, inbound and outbound messages? | S (contents), G | Define one agreed context |
| Aggregate Design Canvas | What does one aggregate own, enforce and emit? | S (contents), G | Design one aggregate |
| Event Modeling blueprint | What facts are recorded, in what order, what does the user see, who owns each slice? | S (contents), G | Plan work and ownership. Name events in the past tense (OrderPlaced), commands as imperatives (PlaceOrder) and read models by the purpose they serve (OrdersAwaitingShipment). Column order is sequence, not elapsed time |

Draw the kept diagram (context map, state machine, sequence) from the board or canvas.

## Architecture delta: drawing rules

- Draw both views at the same level and with the same element names; keep the order of elements the same where the layout allows. Automatic layout does not promise matching positions, so treat that as best effort.
- Mark each added, removed or changed element in its label (a line such as "change: added") as well as in any colour or line style. Do not use square brackets for this where they mean technology.
- Relationships change too: list each added, removed or rewired one by its endpoints in the change list (for example "Orders API -> Mailer (sync) became Orders API -> Order events (async)"); draw the old arrow in the before view and the new one in the after view.
- The change list sits in the legend or the caption, one line per change, so a reader can check every difference without comparing the two views by eye.
- One level and one question per delta. A change that crosses levels gets one delta per level.
- Example: `worked-examples.md`, number 8.

## Choosing quickly

- Boundary or "what is this system": system context.
- "How is it built": container, then component for one container.
- "What happens, in what order": sequence for one scenario; swimlane for a human process.
- "What states": state machine for one object.
- "What changes": architecture delta, with the change list.
- "What depends on what": dependency graph.
- "How are domains related": context map.
- "What data": logical ER; data flow if movement matters.
- "Where does it run": deployment, one per environment.
- "Who publishes what": topic map with the stated convention.

## Sources
- https://c4model.com/diagrams/system-context, /container, /component, /dynamic, /deployment, /notation, /checklist, undated.
- https://docs.arc42.org/section-3/, /section-5/, /section-6/, /section-7/, /section-8/, undated.
- https://learn.microsoft.com/en-us/azure/well-architected/architect-role/design-diagrams, ms.date 2025-08-13, updated 2025-12-09.
- https://microsoft.github.io/code-with-engineering-playbook/design/diagram-types/ and /sequence-diagrams/, last update 2024-08-26.
- https://en.wikipedia.org/wiki/Sequence_diagram, page last edited 2026-08-18.
- https://en.wikipedia.org/wiki/Entity%E2%80%93relationship_model, page last edited 2026-11-27.
- https://en.wikipedia.org/wiki/Swimlane, page last edited 2026-11-13.
- https://github.com/ddd-crew/domain-message-flow-modelling, /context-mapping, /bounded-context-canvas, /aggregate-design-canvas, /eventstorming-glossary-cheat-sheet, undated.
- https://eventmodeling.org/posts/what-is-event-modeling/, 2019-06-23, OLD (concept only).
