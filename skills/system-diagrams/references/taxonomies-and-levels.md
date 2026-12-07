# Taxonomies and levels

Diagram types are divided on three axes at once. No single scheme covers all of them, so keep the axes apart when you choose.

## The three axes side by side

| Axis | Question it settles | Schemes that divide this way | Categories |
|---|---|---|---|
| Abstraction level and audience | How far in are we zoomed, and who reads this? | C4 model | Static levels: system context, container, component, code. Supporting: system landscape, dynamic, deployment |
| | | arc42 | Context and scope (business and technical), building blocks (levels 1, 2, ...) |
| Viewpoint | Which concern does the diagram answer? | 4+1 views | Logical, process, development, physical, plus scenarios |
| | | UML families | Structure (class, component, deployment, object, package), behaviour (activity, state machine, use case), interaction (sequence, communication, timing, interaction overview) |
| | | Engineering playbook | Structural (class, component), behavioural (sequence), deployment |
| | | arc42 | Building block, runtime, deployment, cross-cutting concepts |
| | | Cloud design-diagram guide | Context, high-level system, block, component, deployment, data flow, sequence, user flow, ERD, network, state, flowchart/activity, specialised (resilience, residency, identity flow) |
| Design stage or workshop | Which step of discovery or design produced it? | EventStorming levels | Big Picture, Process Modelling, Software Design |
| | | DDD starter process | Understand, Discover, Decompose, Strategize, Connect, Organise, Define, Code, each with a suggested technique |
| | | Domain message flow, context map, canvases | Used after contexts are proposed, to test and define them |

Reading the table:
- The axes are independent. A sequence diagram is a behaviour viewpoint, can sit at container or component level, and belongs to the design stage where scenarios are tested.
- Level names in this skill follow C4 where possible. The viewpoints are structure, behaviour, data and deployment.
- EventStorming levels are practice-defined, not standardised: sources disagree on whether Process Modelling and Software Design are one level or two.

## What each axis tells you to do (guidance)

This section is a synthesis, not a quotation from any one source.

| You know | Decide |
|---|---|
| Who reads it (executive, new team member, operator, developer) | The level: context for the widest audience, container for most teams, component for developers |
| What they must understand (boundary, responsibility split, order of events, lifecycle, data, placement) | The viewpoint and so the diagram type, see `diagram-types.md` |
| Which stage the design is in (exploring a domain, splitting it, shaping one context, implementing) | The artefact: workshop board early, context map after the split, canvases or aggregate states while defining, sequence and component diagrams while building |

A workshop board (an EventStorming wall, a canvas) is an input to a diagram, not a replacement. Keep the board as a working artefact and draw the kept diagram from it.

## Levels in practice

- Context and container diagrams are enough for most software teams; draw component and code levels only where they add value.
- A runtime view or a deployment diagram is not a level. It is a different viewpoint over the same elements; a sequence diagram, for example, is drawn at container or component level. Do not use it to avoid choosing a level.
- Draw from the outside in: context, then container, then one focused component or sequence diagram per question. Each diagram tells one part of the same story at one level.
- Technology on elements: C4 asks for technology on every container and component; a block diagram stays technology-agnostic. Default here: no technology in context and block diagrams, technology and protocol on container and component diagrams.

## Where the sources disagree

| Topic | One view | Other view | Default taken |
|---|---|---|---|
| Technology on elements | C4: each container and component names its technology | Cloud guide: block diagrams are technology-agnostic, component diagrams add technology | By diagram type, as above |
| What the context diagram carries | C4: no protocols or technologies | arc42: technical context shows channels, protocols and media; its section says to differentiate the two "if necessary", and its tips both advise differentiating them and combining them | Keep the system context free of protocols; when a technical context is needed, draw it apart from the business one |
| How many runtime diagrams | C4 dynamic: use sparingly | Playbook and cloud guide: sequence diagrams early and often; arc42: a representative selection | A representative selection, one scenario per diagram |
| Scope of C4 | C4 focuses on static structure and says to add other diagram kinds for the rest | 4+1 and arc42 treat runtime and deployment as first-class views | Use C4 levels for structure and add the other viewpoints as needed |
| Async notation | UML sequence: open arrowhead for async | Cloud guide: solid for sync, dashed for async, with a legend | Sequence diagrams: open arrowhead for async. Structure diagrams: dashed line for async. State the convention in the legend |
| EventStorming levels | Three levels in one cheat sheet | Other authors split or merge them | Name the workshop and its goal instead of its level number |

## Sources
- https://c4model.com/diagrams, "Diagrams / C4 model", undated.
- https://c4model.com/faq, undated.
- https://arxiv.org/pdf/2006.04975, "Architectural Blueprints - The 4+1 View Model of Software Architecture", IEEE Software 12(6), Nov 1995, OLD (concept only).
- https://en.wikipedia.org/wiki/4%2B1_architectural_view_model, page last edited 2026-07-07.
- https://docs.arc42.org/section-5/ (also /section-3/, /section-6/, /section-7/, /section-8/), undated.
- https://en.wikipedia.org/wiki/Unified_Modeling_Language, page last edited 2026-11-04.
- https://microsoft.github.io/code-with-engineering-playbook/design/diagram-types/, last update 2024-08-26.
- https://learn.microsoft.com/en-us/azure/well-architected/architect-role/design-diagrams, "Create architecture design diagrams", ms.date 2025-08-13, updated 2025-12-09.
- https://github.com/ddd-crew/eventstorming-glossary-cheat-sheet, undated.
- https://github.com/ddd-crew/ddd-starter-modelling-process, undated.
