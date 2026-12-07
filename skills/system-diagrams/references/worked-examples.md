# Worked examples: structure, data and deployment

One small example per major diagram type, in PlantUML, with neutral subjects (orders, payments, shipping). Each one has a title, a legend that says what its own arrows mean, labelled single-ended arrows and one abstraction level. Where arrows are calls or messages (container, component, deployment), a solid line is synchronous and a dashed line asynchronous. Names and relationship patterns here are illustrative: when a request does not give them, draw a placeholder such as "unknown (confirm)" or "relationship pattern: to confirm". Copy the shape, not the names. Behaviour diagrams (sequence, state, topic map, process, message flow) are in `worked-examples-behaviour.md`. Other tools: `tools-and-diagrams-as-code.md`.

Layout engine, version and installed libraries change what a diagram looks like. Render each one and read it before you keep it.

## 1. System context (system level, any audience)

```plantuml
@startuml
title System context: Orders system
left to right direction
actor "Customer" as customer
rectangle "Orders system\n(takes and tracks orders)" as orders
rectangle "Payment provider\n(external)" as pay
rectangle "Shipping carrier\n(external)" as ship
customer --> orders : places and tracks orders
orders --> pay : requests payment
orders --> ship : requests delivery
legend right
  Stick figure: a person. Box: a software system. No protocols at this level.
  Arrows point from the initiator; the label says what is requested.
end legend
@enduml
```


## 2. Container (runnable units, technology and protocol on lines)

```plantuml
@startuml
title Container view: Orders system
left to right direction
actor "Customer" as customer
rectangle "Orders system" {
  rectangle "Web app\n[browser]" as web
  rectangle "Orders API\n[HTTP service]" as api
  database "Orders database\n[relational]" as db
  queue "Order events\n[message topic]" as topic
}
rectangle "Payment provider\n[external]" as pay
customer --> web : browses and places orders
web --> api : submits orders and reads status (HTTPS/JSON)
api --> db : reads and writes orders (SQL)
api -[dashed]-> topic : publishes OrderPlaced event
api --> pay : requests payment (HTTPS)
legend right
  Stick figure: a person. Cylinder: data store. Queue shape: message topic.
  Solid arrow: synchronous call. Dashed arrow: asynchronous message.
  Square brackets: technology. Deployment detail is out of scope.
end legend
@enduml
```


## 3. Component (inside one container)

```plantuml
@startuml
title Component view: Orders API
package "Orders API" {
  component "OrderController\n[REST resource]" as ctl
  component "PlaceOrder\n[use case]" as uc
  component "OrderRepository\n[SQL persistence]" as repo
  component "PaymentGateway client\n[HTTP client]" as pg
}
database "Orders database" as db
rectangle "Payment provider" as pay
ctl --> uc : passes a validated order request
uc --> repo : stores the order
uc --> pg : requests payment
repo --> db : reads and writes orders (SQL)
pg --> pay : sends the payment request (HTTPS/JSON)
legend right
  Only the components of the Orders API are shown. Square brackets: technology.
  Cylinder: data store. Solid arrow: synchronous call, from caller to callee.
end legend
@enduml
```


## 4. Entity-relationship (logical level)

```plantuml
@startuml
title Logical data model: Orders
hide circle
entity Customer {
  * customer_id
  --
  name
}
entity "Order" as ord {
  * order_id
  --
  customer_id
  status
}
entity OrderLine {
  * order_id
  * line_no
  --
  sku
  quantity
}
Customer ||--o{ ord : places
ord ||--|{ OrderLine : contains
legend right
  Logical model: entities, keys and cardinalities. Lines are relationships, read with the cardinality marks.
  Indexes belong on the physical model.
end legend
@enduml
```


## 5. Deployment (one environment)

```plantuml
@startuml
title Deployment view: production
node "Load balancer" as lb
node "App host (3 instances)" as app {
  component "Orders API" as api
}
node "Database host" as dbh {
  database "Orders database" as db
}
lb --> api : forwards HTTPS requests
api --> db : reads and writes (SQL)
legend right
  One environment per diagram. Nested boxes are infrastructure nodes. Cylinder: data store.
  Solid arrow: synchronous call.
end legend
@enduml
```


## 6. Context map (contexts and relationship types)

This follows a convention, not a single standard notation (Context Mapper defines a text notation with upstream/downstream roles and short tags for the patterns). One box per bounded context, one arrow per relationship, arrow from upstream to downstream, relationship type written out in words on the arrow. The legend declares the direction, because it differs from initiator to dependency.

```plantuml
@startuml
title Context map: order domain
left to right direction
rectangle "Ordering" as o
rectangle "Payments" as p
rectangle "Shipping" as s
rectangle "Legacy invoicing" as l
p --> o : customer/supplier (Payments supplies, Ordering consumes)
o --> s : open-host service with published language (Ordering upstream)
l --> o : conformist (Ordering follows the legacy model)
legend right
  Arrow points from upstream to downstream. Label names the relationship pattern.
  Convention for this diagram set.
end legend
@enduml
```


## 7. Data flow (movement and trust boundary)

```plantuml
@startuml
title Data flow: card payment data
left to right direction
actor "Customer" as cust
frame "Trust boundary: our system" {
  rectangle "Orders API" as api
  rectangle "Payment adapter" as adapter
  database "Orders database" as db
}
rectangle "Payment provider" as pay
cust --> api : order and card token
api --> db : order (no card data)
api --> adapter : amount and card token
adapter --> pay : payment request over HTTPS
legend right
  Stick figure: a person. Cylinder: data store. Frame: trust boundary.
  Solid arrows are data flows, not control flow, labelled with the data that moves.
end legend
@enduml
```


## 8. Architecture delta (before and after, one level)

Two views at the same level with the same names, a "change: ..." line on every added, removed or changed element (square brackets stay for technology, as in the container example), and a change list in the legend that also names the relationships that changed. This example was rendered with PlantUML 1.2026.9 and the output read: the title, both frames, the change lines and the legend came through, and the output carried no deprecation or warning text.

```plantuml
@startuml
title Architecture delta: receipt sending, version 1 to version 2 (container level)
left to right direction
package "Before (v1)" as before {
  rectangle "Orders API\n[HTTP service]" as b_api
  database "Orders database\n[relational]" as b_db
  rectangle "Receipt mailer\n[HTTP service]\nchange: removed" as b_mail
  b_api --> b_db : stores orders (SQL)
  b_api --> b_mail : requests a receipt (sync call)
}
package "After (v2)" as after {
  rectangle "Orders API\n[HTTP service]\nchange: changed" as a_api
  database "Orders database\n[relational]" as a_db
  queue "Order events\n[message topic]\nchange: added" as a_topic
  rectangle "Notification service\n[worker]\nchange: added" as a_notify
  a_api --> a_db : stores orders (SQL)
  a_api ..> a_topic : publishes OrderPlaced (async)
  a_topic ..> a_notify : delivers OrderPlaced (async)
}
before -[hidden]-> after
legend bottom
  Box: container. Cylinder: data store. Queue shape: message topic. Frames: the two versions.
  Square brackets: technology. Change marks are the "change: ..." line in a label.
  Solid arrow: synchronous call. Dashed arrow: asynchronous message.
  Change list
  added: Order events; Notification service; Order events -> Notification service (async).
  removed: Receipt mailer.
  changed: Orders API (publishes an event instead of calling the mailer).
  rewired: Orders API -> Receipt mailer (sync) became Orders API -> Order events (async).
  Same names and the same level in both frames; unchanged elements appear in both.
end legend
@enduml
```


## Sources
- https://c4model.com/diagrams, "Diagrams / C4 model", undated: levels and what each shows.
- https://c4model.com/diagrams/notation, undated: label lines with intent.
- https://docs.arc42.org/section-5/, undated: building block view.
- https://github.com/ddd-crew/domain-message-flow-modelling, undated: 5 to 9 messages.
- https://github.com/ddd-crew/context-mapping, undated: context map patterns.
- https://en.wikipedia.org/wiki/Sequence_diagram, page last edited 2026-08-18: arrowhead meaning.
- https://learn.microsoft.com/en-us/azure/well-architected/architect-role/design-diagrams, ms.date 2025-08-13, updated 2025-12-09: legend, sync vs async, trust boundaries.
- https://plantuml.com/ (undated) and https://plantuml.com/activity-diagram-beta (undated): PlantUML syntax and the activity syntax recommended for new diagrams.
