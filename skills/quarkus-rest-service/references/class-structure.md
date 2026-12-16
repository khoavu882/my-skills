# Class structure: ports and adapters

The layout this pattern uses, from a production imperative service. The target repo's packages and architecture tests win; read them before adding a package or type.

```
<base>/
├── domain/                     # aggregates, enums, events; no Quarkus, JAX-RS, JPA, CDI
│   └── exception/              # sealed DomainException and its data-only subclasses
├── application/
│   ├── port/in/                # use-case interfaces and their command/query/result records
│   ├── port/out/               # repository and client interfaces, view records
│   ├── exception/              # ServiceException kinds (BadRequest, EntityNotFound, ...) and DomainExceptions.translate
│   └── <area>/                 # <Area>Service implements a port.in
├── adapter/
│   ├── in/rest/                # resources, dto/request (validated records), dto/vm, mapper/, validator/
│   ├── in/filter/              # request filter: trace id, language
│   ├── in/appenvelope/         # the legacy envelope response filter and its code table, when a consumer needs one
│   ├── in/messaging/           # consumers; validate records with the injected Validator
│   ├── in/scheduler/           # jobs: thin, call one use case
│   ├── out/<dependency>/       # outbound clients; translate failures to BadGateway/ServiceUnavailable here
│   ├── out/cache/              # cache adapters behind a typed port
│   └── out/persistence/        # entity/, query/ (*Queries interfaces), repository/ (adapters), PersistenceFailures
├── common/
│   ├── exception/              # AppError, ErrorsEnum, ServiceException
│   ├── constant/               # EntitiesConstant, ErrorsKeyConstant, ValidationKeyConstant, AppConstant
│   ├── context/                # LanguageContext, RequestTraceContext (request scoped), TraceContext (the one span reader)
│   ├── logging/                # SanitizedCause
│   └── util/                   # ResourceBundleUtil, UTF8Control, ExceptionUtil (JDK only)
└── config/
    ├── handler/                # ErrorResponses, ErrorResponse, ErrorMessage, ErrorsHandler, LoggedValues
    ├── handler/mapper/         # one ExceptionMapper per type
    ├── annotations/            # composed constraints such as RequiredText
    ├── bean/                   # producers: Clock, third-party clients; the one ObjectMapperCustomizer
    ├── observability/          # OpenTelemetry-facing helpers: client spans, SDK customizer
    ├── properties/             # @ConfigMapping interfaces
    └── AppMessageInterpolator  # the one MessageInterpolator bean
```

Resources in `src/main/resources/i18n/`: `error_messages.properties` and `validation_messages.properties` (base = the service's default language), plus one file of each per supported language (`_en`, `_vi`, ...).

## Dependency rules

- `domain` depends only on the domain, `java..` and `lombok..`. Write the architecture rule as an allow-list: a deny-list lets a new framework slip in.
- `application` depends on `domain` and `common`; never on `adapter` or `config`.
- `adapter.in` reaches only `port.in`; `adapter.out` implements `port.out`.
- `config` and `common` are shared; the domain uses neither.
- The application rule covers indirect paths, and a rule covers package cycles, not only direct imports (`references/testing-and-build.md`).
- Enforce these with an architecture test (ArchUnit). A new service starts with an ArchUnit suite; an existing one extends its own (starter rules: `references/testing-and-build.md`).

## Domain model

- Aggregates enforce their own invariants: a `create(...)` factory for new state, a `restore(...)` factory for persisted state, moves as methods that check the current state and throw a `DomainException`, and no public setters. Each invariant then lives in one place, and the persistence mapper cannot bypass it.
- Value objects are records that check their invariant in the compact constructor. Equality is record equality. A failed guard is a defect (500), because the edge already validated the shape.
- A set of states that means something ("still active", "final") is defined once, as a method or constant of the domain enum, and every layer asks it. The same group written again in a query, a mapper and a service drifts when a state is added.
- Time: inject a `Clock` produced once in `config/bean`. Only the audit listener stamps created and updated columns. An architecture rule bans `Instant.now()` in persistence and in adapters that hold a `Clock`, so tests can pin the time.

```java
public final class Order {
    public static Order create(OrderId id, CustomerId customer, Money total) { ... }
    public static Order restore(OrderId id, CustomerId customer, Money total, OrderStatus status) { ... }

    public void ship() {
        if (status != OrderStatus.PAID) throw new OrderNotShippableException(id, status);   // sealed DomainException
        status = OrderStatus.SHIPPED;
    }
}

public record Money(BigDecimal amount, Currency currency) {
    public Money {
        Objects.requireNonNull(currency);
        if (amount.signum() < 0) throw new IllegalArgumentException("amount below zero");
    }
}
```

## Entities

JPA entities live in `adapter/out/persistence/entity/`, never in `domain`, so the domain stays framework-free and a schema change does not ripple into the rules. The entity is never the domain model.

```java
@Entity @Table(name = "customer_order")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class OrderEntity {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(name = "order_uuid", nullable = false, updatable = false) private UUID orderUuid;
    @Column(name = "customer_id", nullable = false, updatable = false) private long customerId;   // another aggregate, by id
    @Setter @Enumerated(EnumType.STRING) @Column(nullable = false) private OrderStatus status;
    @Version private long version;
}
```

- Lombok: class-level `@Getter`; `@Setter` only on the fields a write path changes; a `protected` no-arg constructor. Never `@Data`, `@Value`, `@ToString` or `@EqualsAndHashCode`, and no hand-written `equals`, `hashCode` or `toString`: a generated `toString` triggers lazy loads, and field-based equality breaks before the id is assigned. Entities never leave the adapter, so they never need equality. An architecture rule enforces all of this.
- A row that two requests may update has an optimistic `@Version` column, so a lost update becomes a detected conflict.
- An entity holds other aggregates by id. It maps no `@OneToMany`, `@ManyToOne`, `@OneToOne` or `@ManyToMany` across aggregates, which avoids hidden N+1 and cascades across aggregate boundaries. If a repo already maps associations, set `fetch = LAZY` explicitly.
- Enum columns use `@Enumerated(EnumType.STRING)`, never ordinal, because reordering an ordinal enum silently corrupts data. A legacy numeric column gets an `AttributeConverter` that names each code. Renaming a constant is a data migration. A test asserts the stored values.
- JSON columns: map the column as `String` (`columnDefinition = "json"`) and convert it in the persistence mapper through one codec on the injected `ObjectMapper` (`references/json-and-config.md`). The stored shape is a record in the persistence package (`OrderLinesJson`) that holds only JDK types and strings, never a domain enum, so a domain rename can never change stored data.

## Resource

```java
@Path("/api/v1/orders")
@Produces(MediaType.APPLICATION_JSON)
public class OrderLookupResource {
    private final OrderLookupUseCase lookup;
    private final OrderVmMapper mapper;

    OrderLookupResource(OrderLookupUseCase lookup, OrderVmMapper mapper) {
        this.lookup = lookup;
        this.mapper = mapper;
    }

    @GET
    public OrderLookupVM getOrderByReference(@QueryParam(AppConstant.PARAM_REFERENCE)
            @NotBlank(message = ValidationKeyConstant.ORDER_REFERENCE_INVALID) String reference) {
        return mapper.toVm(lookup.getOrderByReference(reference));
    }
}
```

A resource binds and validates by annotation, calls one use case, maps the result. It does not catch exceptions, build error `Response`s, read bundles or decide business rules. The operation id is the method name; keep it stable if the OpenAPI document is a contract.

## Service

```java
@ApplicationScoped
public class OrderLookupService implements OrderLookupUseCase {
    private final OrderReadRepository orders;

    public OrderLookupService(OrderReadRepository orders) { this.orders = orders; }

    @Override
    @Transactional(Transactional.TxType.SUPPORTS)   // a read-only use case; write use cases: references/lookup-and-query.md
    public OrderLookup getOrderByReference(String reference) {
        return orders.findByReference(reference).map(this::toLookup)
                .orElseThrow(() -> new EntityNotFoundException(ErrorsEnum.ORDER_NOT_FOUND, reference));
    }
}
```

`@ApplicationScoped` with constructor injection; no field `@Inject`; never built by a producer (interceptors such as `@Transactional` apply only to managed beans). Lookup naming and exception choice: `references/lookup-and-query.md`.

## Local rules to confirm

- Does an architecture test enforce boundaries or naming?
- Resources call a use-case interface, an application service, or a Panache repository?
- Where do transactions sit (use case, service, repository, reactive wrapper)?
- How are read projections, queries, cache, scheduling and CDI injection done?
- Where do enums, JSON columns and the clock live (below)?

Do not carry another service's specific types (its read-routing qualifiers, cache annotations, single-writer helpers) into a service that has no use for them.

## Avoid

- `@Data`, `@ToString` or a class-level `@Setter` on a JPA entity.
- JPA entities in the `domain` package.
- A stored JSON record that embeds a domain enum.
- An enum field with no `@Enumerated`, which is stored by ordinal.
- `@ManyToOne` or `@OneToMany` between aggregates, or an EAGER association.
- `Instant.now()` in a class that otherwise has a `Clock`.
