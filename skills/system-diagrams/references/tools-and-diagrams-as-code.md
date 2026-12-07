# Tools and diagrams as code

Draw as code by default: the source lives in the repository next to what it describes, reviewers read a text diff, and a change is an edit, not a redraw. Tool facts below come from each tool's own documentation and can change: before relying on a limit, check the version in use.

## Comparison

| Tool | Strengths | Limits and gotchas |
|---|---|---|
| PlantUML | Many UML types (sequence, use case, class, object, activity, component, deployment, state, timing) and others (JSON, YAML, network, wireframe, Gantt, ER, mind map). Several layout engines | The default engine, Graphviz, is an external program; Smetana, VizJs and ELK avoid it. Some old syntax is deprecated (the guillemet actor syntax; the old activity syntax is still supported but not recommended for new diagrams). With the default engine, deployment diagrams want a nested element before a simple element. Mixing deployment or state elements into class or object diagrams needs the `allowmixing` directive. GitHub does not list it among its natively rendered syntaxes |
| Mermaid | Text diagrams inside Markdown (flowchart, sequence, class, state, ER, journey, Gantt, C4, timeline and more). GitHub renders it in Markdown files, issues, discussions, pull requests and wikis | The ER diagram is marked experimental and several types (swimlanes, use case, architecture and others) are marked Beta in the docs. C4 support has no fully automated layout (placement follows statement order), no layout statements, and no sprites, tags, links or legend. Its intro page lists security limits: sanitising input can break diagrams and sandboxed mode blocks interactivity |
| Structurizr DSL | One model, many views (system context, container, component, deployment, dynamic, filtered); version-control friendly; exports to PlantUML, C4-PlantUML, Mermaid, WebSequenceDiagrams (dynamic views only), a static site, PNG/SVG, JSON. Made by the author of the C4 model | Exports do not support every shape or feature the native tools do. Its views are system landscape, system context, container, component, filtered, dynamic, deployment, custom and image: no state-machine or ER view, and a custom view takes only custom elements (from its documentation) |
| D2 | Declarative language; three layout engines (dagre by default, ELK, TALA). TALA is made for software-architecture diagrams | With dagre, a connection from a container to its own child does not work; fixing a top or left position and per-container direction need TALA. TALA has randomness: a small label change can produce a different layout. Check the licence and cost of TALA before adopting it |
| Context Mapper | A text language (CML) for strategic and tactical DDD models: context maps (upstream/downstream roles, short tags for the patterns, arrow from upstream to downstream), bounded contexts, aggregates, entities, value objects, domain events, application services, processes, use cases and user stories. This skill uses it as the notation reference for context maps | Check its documentation for what it renders or generates before choosing it for diagrams |

## Picking a tool for diagrams reviewed in git

Guidance, in this order:

1. Use what the repository already uses. A second tool means a second renderer, style and review habit.
2. Nothing in place, and the diagrams live in Markdown on GitHub: Mermaid. GitHub renders it in Markdown, and GitHub's documentation lists it, but not PlantUML or D2, among the syntaxes it renders. Accept its Beta and experimental types, and draw ER or C4 views elsewhere if they matter.
3. Wide UML coverage, deployment or layout control, and a build step is acceptable: PlantUML. Budget for Java and Graphviz in CI.
4. A C4 set with several views over one model, to avoid redrawing the same element many times: Structurizr DSL, exported to an image format for documents.
5. General box-and-arrow architecture where layout quality matters: D2, knowing the layout-engine limits above.

Keep one source per diagram, a stable file name, and the rendered image generated, not hand-edited.

## Verify a render

A diagram that parses can still be wrong. For each diagram:

1. Render it with the same tool and engine the repository uses. A non-zero exit or an error image fails the check.
2. Open the output and read it against `drawing-mistakes.md`: title, legend, labelled arrows, one level, nothing clipped or overlapping.
3. Search the rendered text or output for the words "deprecated" and "warning", where the tool emits them. PlantUML marks only some deprecated syntax: on version 1.2026.9 the SVG text carries a deprecation note for a coloured activity step such as `#red:step;`, while the old guillemet actor syntax and the old `(*) -->` activity syntax rendered with no marker. The search gives partial assurance; check new diagrams against the syntax the tool's current documentation recommends. Do not rely on a parse-only check.
4. Look for overlapping text: view the render at normal size, then zoom in on the dense areas and on labels near lines. A quick comparison of text positions in the SVG can help, but PlantUML leaves the text-length attribute off some short labels (checked on version 1.2026.9), so a clean comparison proves little.
5. Fix and re-render. Do not leave a diagram that renders with a warning. For layout and readability defects, re-render at most twice, then hand over and list what remains.

PlantUML: `plantuml --svg file.puml` renders SVG output; `plantuml --check-syntax file.puml` checks syntax without generating images; an error gives a non-zero exit code. Other tools: use the CLI or renderer the repository documents.

## Text alternative, accessibility and dark mode

Give every diagram a one-sentence text alternative in the caption (see the output contract). Where the tool can also write it into the SVG, do that as well. Do not rely on colour alone, and check contrast when choosing colours. Notes per tool, each checked against the tool's documentation; a tool with no note here means nothing was verified for it, not that it has no support.

| Tool | Text alternative in the SVG | Dark output |
|---|---|---|
| PlantUML | `!option svgTitle "..."` and `!option svgDesc "..."` inside the diagram add `<title>` and `<desc>` to the SVG output (checked on version 1.2026.9) | `plantuml --dark-mode` renders in dark mode (checked on version 1.2026.9: dark background) |
| Mermaid | `accTitle: ...` and `accDescr: ...` (or `accDescr { ... }` over several lines) inside the diagram add `<title>`, `<desc>`, `aria-labelledby` and `aria-describedby` to the SVG. Not rendered here | Not verified, so not stated |
| D2 | Not verified, so not stated | `d2 --dark-theme <theme id or name>` makes the diagram follow the viewer's dark setting; styles set in the D2 code still apply, and its manual warns of unexpected results, so check the dark render. Not rendered here |
| Structurizr DSL | A view can carry `title` and `description` keywords. Not verified whether they reach an exported image | A `dark { ... }` block inside `styles` holds the styles used in dark mode. Not rendered here |

## Syntax sketches (same ideas, other tools)

Mermaid sequence with sync, async and reply arrows (`->>` solid with arrowhead, `-->>` dotted reply, `-)` open async arrow):

```mermaid
---
title: Sequence - place an order
---
sequenceDiagram
    participant C as Client
    participant O as OrderService
    participant B as Order events topic
    C->>O: POST /v1/orders (sync)
    O-->>C: 201 Created (reply)
    O-)B: publish OrderPlaced (async)
```

Mermaid state diagram (transitions labelled after a colon):

```mermaid
---
title: State machine - Order lifecycle
---
stateDiagram-v2
    [*] --> Draft
    Draft --> Placed: customer places order
    Placed --> Paid: payment confirmed
    Paid --> Shipped: carrier collects parcel
    Shipped --> [*]
```

Structurizr DSL, one model and a container view:

```
workspace "Orders" "Container view of the orders system" {
    model {
        customer = person "Customer" "Places orders"
        orders = softwareSystem "Orders system" "Takes and tracks orders" {
            api = container "Orders API" "Accepts and tracks orders" "HTTP service"
            db = container "Orders database" "Stores orders" "Relational database" "Database"
        }
        payments = softwareSystem "Payment provider" "External"
        customer -> api "Places orders using" "HTTPS"
        api -> db "Reads and writes orders" "SQL"
        api -> payments "Requests payment from" "HTTPS"
    }
    views {
        container orders "OrdersContainers" "Containers of the orders system" {
            include *
            autoLayout lr
        }
        styles {
            element "Database" {
                shape Cylinder
            }
        }
    }
}
```

D2, with a dashed line for the asynchronous call:

```
orders: Orders API
payments: Payment provider
topic: Order events topic {shape: queue}
orders -> payments: requests payment (sync, HTTPS)
orders -> topic: publishes OrderPlaced (async) {style.stroke-dash: 3}
```

These sketches follow each tool's documentation. Render them with the repository's toolchain before keeping them.

## Sources
- https://plantuml.com/svg, undated (`svgTitle`, `svgDesc`); https://plantuml.com/command-line, undated (`--dark-mode`).
- https://mermaid.js.org/config/accessibility.html, undated (`accTitle`, `accDescr`).
- https://d2lang.com/tour/themes/, undated (dark theme; the flag syntax is from the D2 docs source at https://github.com/d2lang/d2-docs/blob/master/docs/tour/themes.md).
- https://docs.structurizr.com/dsl/language, undated (`dark`, `theme`, `title`, `description`).
- https://plantuml.com/, undated; https://plantuml.com/deployment-diagram, undated; https://plantuml.com/activity-diagram-beta, undated.
- https://mermaid.js.org/intro/, undated; https://mermaid.js.org/syntax/c4.html, undated.
- https://github.com/mermaid-js/mermaid/blob/develop/docs/syntax/sequenceDiagram.md and /docs/syntax/stateDiagram.md, undated (arrow types, labelled transitions).
- https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams, undated.
- https://docs.structurizr.com/, undated; https://docs.structurizr.com/export, undated.
- https://github.com/structurizr/structurizr/blob/main/structurizr-dsl/src/test/resources/dsl/big-bank-plc.dsl, undated (view and relationship syntax).
- https://d2lang.com/tour/layouts/, undated; https://d2lang.com/tour/tala/, undated.
- https://github.com/ddd-crew/context-mapping, undated; https://contextmapper.org/docs/context-map/ and https://contextmapper.org/docs/language-reference/, undated.
- https://plantuml.com/command-line, undated (`--svg`, `--check-syntax`, exit codes).
- https://learn.microsoft.com/en-us/azure/well-architected/architect-role/design-diagrams, ms.date 2025-08-13, updated 2025-12-09 (source files in the same repository).
