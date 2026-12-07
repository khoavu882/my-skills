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
│   ├── out/<dependency>/       # outbound clients; translate failures to BadGateway/ServiceUnavailable here
│   └── out/persistence/        # entity/, query/ (*Queries interfaces), repository/ (adapters), PersistenceFailures
├── common/
│   ├── exception/              # AppError, ErrorsEnum, ServiceException
│   ├── constant/               # EntitiesConstant, ErrorsKeyConstant, ValidationKeyConstant, AppConstant
│   ├── context/                # LanguageContext, RequestTraceContext (request scoped)
│   ├── logging/                # SanitizedCause
│   └── util/                   # ResourceBundleUtil, UTF8Control, ExceptionUtil (JDK only)
└── config/
    ├── handler/                # ErrorResponses, ErrorResponse, ErrorMessage, ErrorsHandler, LoggedValues
    ├── handler/mapper/         # one ExceptionMapper per type
    ├── annotations/            # composed constraints such as RequiredText
    └── AppMessageInterpolator  # the one MessageInterpolator bean
```

Resources in `src/main/resources/i18n/`: `error_messages.properties` and `validation_messages.properties` (base = the service's default language), plus one file of each per supported language (`_en`, `_vi`, ...).

## Dependency rules

- `domain` depends on nothing else in the service (Lombok is fine).
- `application` depends on `domain` and `common`; never on `adapter` or `config`.
- `adapter.in` reaches only `port.in`; `adapter.out` implements `port.out`.
- `config` and `common` are shared; the domain uses neither.
- Enforce these with an architecture test (ArchUnit) if the repo has one; extend it when adding a package.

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
    @Transactional(Transactional.TxType.SUPPORTS)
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

Do not carry another service's specific types (its read-routing qualifiers, cache annotations, single-writer helpers) into a service that has no use for them.
