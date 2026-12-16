# JSON, application config and telemetry: centralize from the start

A new service decides these once, in one place each, before the first endpoint ships. Otherwise each class re-decides them, and the wire, the stored JSON and the published messages drift apart. A repo that already does it another way keeps its own way unless the task is to move it. Typed config keys and defaults are in `references/configuration.md`; this page adds the JSON rules, the config package boundary and the telemetry split.

Examples use the `ObjectMapperCustomizer` of the `com.fasterxml.jackson` packages. Another Jackson major version uses another customizer type and other package names: check the Quarkus guide for the project's version. The rules hold; the code differs, and the Instant and coercion results below come from a local run on one Jackson version, so check them on the project's.

## Contents

1. One ObjectMapper
2. One Instant wire format
3. JSON columns
4. Golden round-trip tests
5. The config package and adapters
6. Telemetry: the extension first
7. Official pages used
8. Avoid

## 1. One ObjectMapper

Rule: the CDI `ObjectMapper` Quarkus builds is the only one. It is set by explicit `quarkus.jackson.*` keys plus exactly one `ObjectMapperCustomizer` in `config/bean`. No `new ObjectMapper()` and no `ObjectMapper.builder`-style construction in service code, and no custom `@Produces ObjectMapper`.

Why:

- Everything that reads or writes JSON (REST, messages, stored columns, cache values) then follows one set of rules.
- The guide says that a service which provides its own mapper must itself inject and apply every `ObjectMapperCustomizer` bean, and that failing to do so drops the customizations the extensions provide. A producer is a second place to forget one; the customizer is the supported place to add settings.

Set the keys even where Quarkus' default already matches, so a platform bump cannot change them:

```yaml
quarkus:
  jackson:
    fail-on-unknown-properties: false   # additive JSON: an unknown key never fails a read
    write-dates-as-timestamps: false    # ISO-8601 text, never numbers
    timezone: UTC
```

Other keys the guide lists (check the project's version): `write-durations-as-timestamps` (default true), `fail-on-empty-beans` (default true), `accept-case-insensitive-enums` (default false), `serialization-inclusion`, `property-naming-strategy`. Check each key's build-time marker in the config reference before documenting it as an environment override.

Who may hold an `ObjectMapper`: the JSON-column helper, the adapters that write or read a message, an outbox payload, an outbound call body or a cached value, and `config/bean`. Nothing else, so one mapper's rules decide every byte. Name only packages the service has (`references/testing-and-build.md`: an exemption never names a package that does not exist). The rules check production classes only, so the test helper in section 4 is not flagged:

```java
@AnalyzeClasses(packages = "com.example.orders", importOptions = ImportOption.DoNotIncludeTests.class)
class ArchitectureTest {
@ArchTest
static final ArchRule ONLY_THE_CODECS_USE_THE_OBJECT_MAPPER = noClasses().that()
        .resideOutsideOfPackages(PERSISTENCE_JSON, MESSAGING, OUTBOUND_CLIENTS, CACHE, CONFIG_BEAN)
        .should().dependOnClassesThat().areAssignableTo(ObjectMapper.class);

@ArchTest
static final ArchRule NOTHING_BUILDS_AN_OBJECT_MAPPER = noClasses()
        .should().callConstructorWhere(target(owner(assignableTo(ObjectMapper.class))))
        .orShould().callMethodWhere(target(owner(assignableTo(ObjectMapper.class)))
                .and(target(nameMatching("builder|copy"))));   // copy() would build a second mapper too
}
```

A bean count cannot prove "one mapper": a produced mapper replaces Quarkus' default bean, so the count stays one. These two rules are the guard, and the injected-mapper test (section 4) proves the injected one carries the customizer.

## 2. One Instant wire format

Rule: every `Instant` the service writes (REST bodies, messages, stored JSON, cache values, headers) uses one printer: UTC, a fixed number of fraction digits, a trailing `Z`. It is set once in the customizer. No per-field `@JsonFormat`, no per-DTO formatter.

Why: Jackson's default prints as many fraction digits as the value has. Local run (one Jackson version, `JavaTimeModule`, `WRITE_DATES_AS_TIMESTAMPS` off):

| Value | Default printer | Fixed 3 digits |
|---|---|---|
| `2026-12-10T03:00:00Z` | `"2026-12-10T03:00:00Z"` | `"2026-12-10T03:00:00.000Z"` |
| `...00.300Z` | `"...00.300Z"` | `"...00.300Z"` |
| `...00.000318Z` | `"...00.000318Z"` | `"...00.000Z"` (truncated, not rounded) |

So a clock that happens to land on a whole second changes the text, and consumers and golden tests drift. Reading stays with Jackson's own deserializer, so input with more, fewer or no fraction digits still parses.

```java
@Singleton
public class JacksonCustomizer implements ObjectMapperCustomizer {

    public static final DateTimeFormatter INSTANT_FORMAT =
            new DateTimeFormatterBuilder().appendInstant(3).toFormatter();   // not ISO_INSTANT: it drops trailing zeros

    @Override
    public void customize(ObjectMapper mapper) {
        mapper.registerModule(new SimpleModule("instant-format")
                .addSerializer(Instant.class, new StdSerializer<>(Instant.class) {
                    @Override
                    public void serialize(Instant value, JsonGenerator out, SerializerProvider p) throws IOException {
                        out.writeString(INSTANT_FORMAT.format(value));
                    }
                }));
    }

    @Override
    public int priority() {
        return QUARKUS_CUSTOMIZER_PRIORITY - 1;   // after the customizer that registers JavaTimeModule
    }
}
```

- Order matters: Jackson asks the last registered serializer first. Local run: with this serializer registered before `JavaTimeModule` the output stayed `"...:00Z"`. `priority()` makes the customizer run after Quarkus' own, whose priority is `QUARKUS_CUSTOMIZER_PRIORITY`. Pin it with the golden test below.
- A field that must be whole seconds (a contract with a consumer that cannot parse a fraction) truncates the value in the mapper (`truncatedTo(SECONDS)`) or is a `String` produced by one named formatter beside `INSTANT_FORMAT`. It does not change the printer for every other field.

## 3. JSON columns

- **Columns stay `String`.** One generic helper (`read(json, type)`, `readList(json, element)`, `write(value)`) holds the mapper, has one error policy (an unreadable stored value is a corrupt column: one exception kind; an unwritable value is a programming error: another) and imports no domain type. No repository touches the `ObjectMapper`.
- **Each stored shape is a typed record in one package** (`adapter/out/persistence/json`), named `*Json`, that imports no domain type. A domain enum is a `String` there; the persistence mapper converts it, so a domain rename never changes stored data. An ArchUnit rule pins both:

```java
@ArchTest
static final ArchRule JSON_SHAPES_KNOW_NO_DOMAIN = noClasses().that().resideInAPackage(PERSISTENCE_JSON)
        .should().dependOnClassesThat().resideInAPackage(DOMAIN);

@ArchTest
static final ArchRule JSON_SHAPES_ARE_RECORDS = classes().that().resideInAPackage(PERSISTENCE_JSON)
        .and().haveSimpleNameEndingWith("Json")
        .should().beAssignableTo(Record.class);
```

- **No `@JdbcTypeCode(SqlTypes.JSON)` on entities** once the REST mapper is customized. Which mapper Hibernate ORM uses for JSON columns by default (the global `ObjectMapper` or its own) and whether a customized REST mapper makes startup fail differ between Quarkus versions: check the Hibernate ORM guide for the project's version and rely on no default. Ways out, where they exist: `quarkus.hibernate-orm.mapping.format.global=ignore` (only when the customizations do not change the stored JSON) or a `FormatMapper` bean. A `String` column avoids both and keeps the stored text exactly what the helper wrote. What counts as customized, and how the version in use behaves, is in the guides.
- **Naming strategy is set once.** `quarkus.jackson.property-naming-strategy` takes a `PropertyNamingStrategies` constant (for example `SNAKE_CASE`) or a class name and applies to everything the mapper writes, so stored keys follow the REST wire naming. If stored JSON must be named differently from the wire (another system reads the columns), put one `@JsonNaming` on every `*Json` record and pin it with an ArchUnit rule that every `*Json` record carries it. Never a mix, or one record stores `two_words` and the next `twoWords`.
- **Whole-number fields read strictly, on every route.** Jackson accepts `1000.7` for a `long` (cut to `1000`), `"1000"`, and `""` (read as `0` for a primitive, `null` for a `Long`). Local run (one Jackson version; coercion defaults can differ between versions): with `DeserializationFeature.ACCEPT_FLOAT_AS_INT` disabled `1000.7` and `1000.0` are refused (`InvalidFormatException`); with the String and EmptyString coercions of `LogicalType.Integer` and `LogicalType.Float` set to fail, `"1000"` and `""` are refused. The settings sit on the one mapper, so they also change what REST bodies and consumed messages accept, not only stored rows. A new service sets them as a decision about its contract; for an existing service it is a wire change, so freeze the wire first (`references/migration.md`, step 1; fixed contracts: `references/validation-and-mapstruct.md`, section 10.2).

```java
mapper.disable(DeserializationFeature.ACCEPT_FLOAT_AS_INT);
for (LogicalType type : new LogicalType[] {LogicalType.Integer, LogicalType.Float}) {
    mapper.coercionConfigFor(type).setCoercion(CoercionInputShape.String, CoercionAction.Fail);
    mapper.coercionConfigFor(type).setCoercion(CoercionInputShape.EmptyString, CoercionAction.Fail);
}
```

A primitive still reads a `null` or a missing key as `0` (local run), so a required amount is a boxed `Long` with `@NotNull(message = ...)` (`references/validation-and-mapstruct.md`): absent is then a violation, never `0`. Strings and fractions are refused as above.

- **Additive evolution.** A key a record does not model must survive a read and a write, or a rolling deploy loses what the newer version stored. A plain record drops it, so each stored record ends with an any-setter and any-getter map. An empty or `null` map writes no key (local run). A modelled key that is absent reads as absent. Never rename or retype a stored key; add one.

```java
public record ShippingAddressJson(String street, Instant verifiedAt,
        @JsonAnySetter @JsonAnyGetter Map<String, Object> extra) {}
```

## 4. Golden round-trip tests

Rule: tests that pin JSON use the production mapper, never one built in the test (`new ObjectMapper()` has `FAIL_ON_UNKNOWN_PROPERTIES` on, the opposite of production, and prints Instants its own way). Pin the JSON text of every stored shape and every published message and body.

Two pieces keep unit tests fast and honest:

```java
// test support: the mapper Quarkus builds, without booting it, in the order Quarkus applies it
public final class TestObjectMapper {
    public static ObjectMapper create() {
        ObjectMapper mapper = new ObjectMapper()
                .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
                .registerModule(new Jdk8Module())
                .registerModule(new JavaTimeModule())
                .registerModule(new ParameterNamesModule());
        // plus every other quarkus.jackson key the service sets (naming strategy, inclusion)
        new JacksonCustomizer().customize(mapper);   // the production customizer, not a copy
        return mapper;
    }
}

// unit test: one golden literal per shape, plus an unknown-key round trip
class OrderJsonGoldenTest {
    private final JsonColumns json = new JsonColumns(TestObjectMapper.create());

    @Test
    void shippingAddress() {
        var shape = new ShippingAddressJson("12 Main St", Instant.parse("2026-09-24T10:15:30Z"), Map.of());
        assertEquals("{\"street\":\"12 Main St\",\"verifiedAt\":\"2026-09-24T10:15:30.000Z\"}", json.write(shape));

        String stored = "{\"street\":\"x\",\"verifiedAt\":null,\"newerKey\":{\"a\":[1]}}";
        assertEquals(stored, json.write(json.read(stored, ShippingAddressJson.class)));
    }
}

// two-word names, a null and an Instant: what a Map sample would hide
record Sample(Instant createdAt, String shippedTo, Long amount) {}

// @QuarkusTest: the injected mapper writes the golden text, so the goldens speak for the running service
@QuarkusTest
class ObjectMapperTest {
    @Inject ObjectMapper injected;

    @Test
    void theInjectedMapperWritesWhatTheTestMapperWrites() throws Exception {
        var sample = new Sample(Instant.parse("2026-09-24T10:15:30Z"), null, 150_000L);
        String golden = "{\"createdAt\":\"2026-09-24T10:15:30.000Z\",\"shippedTo\":null,\"amount\":150000}";
        assertEquals(golden, TestObjectMapper.create().writeValueAsString(sample));
        assertEquals(golden, injected.writeValueAsString(sample));
    }
}
```

Add the strict-number cases (`1000.7`, `"1000"`, `""` refused) and the Instant table of section 2 to the `@QuarkusTest`, so the customizer's priority is exercised by Quarkus' own ordering. The published-message goldens use the same mapper and fail when a field or its format changes.

## 5. The config package and adapters

`config` may depend on application ports and on the framework. It never depends on an adapter, with one exception: the producer that chooses between adapters for one port (`references/configuration.md`, third-party clients) has to name the adapter classes. Name each such class `*AdapterSelection` (one per port, in `config/bean`) and keep it to the choice; only it may import adapters. Code with one user lives with that user (the legacy code table in `adapter/in/appenvelope`, see `references/class-structure.md`); a type that config and an adapter both need lives in a shared place owned by neither.

```java
@ArchTest
static final ArchRule CONFIG_DEPENDS_ON_NO_ADAPTER = noClasses().that()
        .resideInAPackage(CONFIG)
        .and(not(resideInAPackage(CONFIG_BEAN).and(nameEndingWith("AdapterSelection"))))
        .should().dependOnClassesThat().resideInAPackage(ADAPTER);
```

Config keys, defaults, `${VAR}` and validation stay as in `references/configuration.md`: typed `@ConfigMapping` interfaces in `config/properties`, defaults only in `@WithDefault`, `application.yml` carrying framework keys, `${?ENV}` overrides and profile blocks.

## 6. Telemetry: the extension first

Rule: the OpenTelemetry extension does the generic tracing; hand-written code covers only the four gaps below.

What the extension does, so no class is written for it (tracing guide; check the guide for the project's Quarkus version):

- server spans for Quarkus REST, and `traceId`/`spanId` for the MDC (the guide's log format uses `%X{traceId}`);
- client spans and W3C propagation (`tracecontext`, `baggage` by default) for the Quarkus REST client (the guide lists no span attributes: test that an id in the path stays out of them, `references/outbound-clients.md`);
- a span per scheduled run when `quarkus.scheduler.tracing.enabled` is true (`references/messaging-and-jobs.md`);
- JDBC spans when `quarkus.datasource.jdbc.telemetry=true`. Optional: connection and statement spans can multiply the span count, so decide a sampler with it (`references/error-handling.md`, logging) and measure the volume before turning it on in production.

The four gaps, and where each is described:

| Gap | Hand-written piece | Where |
|---|---|---|
| a. No span is current (the SDK is disabled, for example the test profile) | A request-scoped fallback trace id and one helper that reads the span, so a NOT NULL trace id column never breaks a write | `references/request-context-and-support.md` sections 1-2 |
| b. A client the extension does not instrument (for example the JDK `HttpClient`) | A small helper that opens a client span and injects `traceparent`; keep URLs and ids out of span attributes | `references/outbound-clients.md`, trace and headers; helper placement below |
| c. A caller with no OpenTelemetry (a router or app that sends only its own request id) | A correlation id in the MDC, cleaned and length-limited, set in the existing pre-matching request filter and removed in the response filter; never the error id | `references/request-context-and-support.md` section 1; `references/error-handling.md`, logging |
| d. Exception messages and stack traces must not reach the trace backend | A customizer on the SDK that records the exception type only | `references/error-handling.md`, logging |

Gap d relies on classes inside the OpenTelemetry SDK (internal packages), and the tracing guide documents no switch for it. A platform bump can change them without a source change on your side. Keep one test that builds the SDK with the customizer, records an exception on a span, and asserts the exported event has `exception.type` and no message or stack trace; run it on every platform upgrade. If it breaks, the fallback is a public-API `SpanExporter` wrapper that strips those attributes before export.

Placement, matching `references/class-structure.md`: the request-scoped fallback holder and the single trace helper in `common/context`; the code that touches the OpenTelemetry API or SDK for gaps b and d (client-span helper, SDK customizer) in one `config/observability` package; the correlation id stays in the request filter (`adapter/in/filter`). One ArchUnit rule lets only the trace helper call `Span.current()`, so no other class reads the span or stores an all-zero trace id.

## 7. Official pages used

Each guide has a version selector: open the one that matches the project's Quarkus version.

- [Writing JSON REST services](https://quarkus.io/guides/rest-json): the CDI mapper defaults, `ObjectMapperCustomizer` as the suggested route (`JsonMapperBuilderCustomizer` where the project's Jackson major version uses it), the duty of a custom mapper producer to apply every customizer.
- [All configuration](https://quarkus.io/guides/all-config): the `quarkus.jackson.*` keys and defaults listed in section 1.
- [Quarkus migration guides](https://github.com/quarkusio/quarkus/wiki/Migration-Guides): the "JSON/XML mapping" entry for Hibernate format mappers (the failure behaviour, `quarkus.hibernate-orm.mapping.format.global` where it exists, the delegating `FormatMapper`); find the entry for the project's version.
- [Hibernate ORM](https://quarkus.io/guides/hibernate-orm): "Customizing JSON/XML serialization/deserialization", `@JsonFormat` / `@PersistenceUnitExtension`, the `mapping.format.global` key where the version has it (`ignore`, `warn`, `fail`).
- [OpenTelemetry tracing](https://quarkus.io/guides/opentelemetry-tracing): the instrumented list, MDC log format, `quarkus.datasource.jdbc.telemetry`, the sampler keys, default W3C propagators.
- [OpenTelemetry](https://quarkus.io/guides/opentelemetry): `quarkus.otel.sdk.disabled`, `quarkus.otel.traces.sampler` and `.arg`, `quarkus.otel.propagators`.
- Checked by a local run on one Jackson version, not by a page: the Instant table (section 2), the serializer order, the `1000.7`, `1000.0`, `"1000"` and `""` results and the any-setter round trip (section 3).

## 8. Avoid

- `new ObjectMapper()` or a `@Produces ObjectMapper` in service code, and a test-built mapper in a golden test.
- `@JsonFormat` on a field to fix an Instant, and `ISO_INSTANT` as the service's format.
- `@JdbcTypeCode(SqlTypes.JSON)` beside a customized REST mapper.
- A stored shape that imports a domain type, or sits beside its entity.
- A mix of the naming property and `@JsonNaming` on some stored records.
- A config class that imports an adapter.
- A hand-written trace class for something the extension already does.
