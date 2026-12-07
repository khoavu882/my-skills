# Worked examples: behaviour

Small PlantUML examples for sequence, state, topic map, process and domain message flow, with neutral subjects (orders, payments, shipping). Each has a title, a legend and labelled single-ended arrows. Copy the shape, not the names. Structure, data and deployment examples are in `worked-examples.md`.

In PlantUML sequence diagrams, `->` draws a filled arrowhead (synchronous call) and `->>` an open arrowhead (asynchronous message); say so in the legend. In every example the label names the command or event; line style or arrowhead says sync or async, never the label's wording alone. Render each diagram and read it before you keep it.

## 1. Sequence with an outbox (one scenario, sync and async marked)

```plantuml
@startuml
title Sequence: place an order and publish OrderPlaced
participant "Client" as c
participant "OrderService" as os
database "Orders database\n(orders + outbox tables)" as db
participant "Outbox relay" as relay
queue "Order events topic" as t
participant "ShippingConsumer" as sc

c -> os : POST /v1/orders
os -> db : insert order and outbox row (one transaction)
alt transaction committed
  db --> os : committed
  os --> c : 201 Created
else transaction fails
  db --> os : rolled back
  os --> c : 503 Service Unavailable (no order, no event)
end
...
relay -> db : poll unsent outbox rows
relay ->> t : publish OrderPlaced event
alt broker accepts the message
  relay -> db : mark outbox row as sent
else broker unavailable
  relay -> relay : leave row unsent, retry on next poll
end
t ->> sc : deliver OrderPlaced event
sc -> sc : create shipment (idempotent by order id)
legend right
  Filled arrowhead: synchronous call. Open arrowhead: asynchronous message.
  Dashed arrow: reply. The dotted gap marks time passing.
  Cylinder: data store. Queue shape: message topic.
end legend
@enduml
```


## 2. State (lifecycle of one object)

```plantuml
@startuml
title State machine: Order lifecycle
[*] --> Draft
Draft --> Placed : customer places order
Placed --> Paid : payment confirmed
Placed --> Cancelled : customer cancels or payment fails
Paid --> Shipped : carrier collects parcel
Paid --> Refunded : cancelled after payment (compensation)
Shipped --> Closed : delivery confirmed
Cancelled --> [*]
Refunded --> [*]
Closed --> [*]
legend right
  Boxes are states of one Order. Arrows are transitions; labels are the triggering events.
end legend
@enduml
```


## 3. Event flow / topic map (convention, not a standard)

Event-flow and topic-map diagrams have no notation defined in the C4, arc42 or cloud-guide material, so this is a convention: producers on the left, topics in the middle, consumers on the right where the layout allows; every line is dashed (asynchronous) and the legend says so; the arrow label is the message name; fan-out is several arrows leaving one topic. The arrow direction (into a topic: publish; out of a topic: consumed by) differs from initiator to dependency, so the legend declares it. Synchronous calls go in a container or sequence diagram, not here.

```plantuml
@startuml
title Topic map: order events
left to right direction
rectangle "OrderService" as os
rectangle "PaymentService" as ps
queue "orders.events" as t1
queue "payments.events" as t2
rectangle "ShippingConsumer" as sh
rectangle "LoyaltyConsumer" as ly
os -[dashed]-> t1 : OrderPlaced
ps -[dashed]-> t2 : PaymentConfirmed
t1 -[dashed]-> ps : OrderPlaced
t1 -[dashed]-> ly : OrderPlaced
t2 -[dashed]-> sh : PaymentConfirmed
legend right
  Convention for this diagram: every dashed line is an asynchronous message.
  Arrow into a topic: publishes. Arrow out of a topic: consumed by. Label: message name.
  Queue shape: message topic.
end legend
@enduml
```


## 4. Process with swimlanes (activity)

```plantuml
@startuml
title Process: refund approval
|Customer|
start
:request refund;
|Support|
:check order and reason;
if (amount above limit?) then (yes)
  |Finance|
  :approve or reject;
else (no)
endif
|Support|
:notify customer;
stop
legend right
  Lanes show who is responsible for each step. Arrows show the order of steps.
end legend
@enduml
```


## 5. Domain message flow (5 to 9 messages between contexts)

```plantuml
@startuml
title Domain message flow: checkout
participant "Customer" as c
participant "Ordering" as o
participant "Payments" as p
participant "Shipping" as s
c -> o : PlaceOrder (command)
o ->> p : OrderPlaced (event)
p ->> o : PaymentConfirmed (event)
o ->> s : OrderPaid (event)
s ->> o : ShipmentDispatched (event)
legend right
  Participants are actors and bounded contexts. Filled arrowhead: synchronous request.
  Open arrowhead: asynchronous message. The label says whether it is a command or an event.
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
