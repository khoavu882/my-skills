# Validation and mapping

The pattern, condensed from a production imperative Quarkus service. `@RequiredText`, `@ValidEnumValue`, `ValidationKeyConstant`, `AppMessageInterpolator` and `CentralMapperConfig` are this pattern's classes, not Quarkus APIs; copy them into a new service, or reuse the target's equivalents.

## Contents

1. Where each check belongs
2. Keys and bundles
3. The message interpolator
4. Binding requests
5. Custom constraints
6. The violation answer
7. Input that is not a REST parameter
8. Mapping (MapStruct)
9. Tests
10. Fixed wire contracts: one code per field, first invalid field wins

## 1. Where each check belongs

| Check | Where | Failure |
|---|---|---|
| Present, length, range, pattern, enum name, list size | Bean Validation on the request record | 400, the constraint's validation key, `path` = field |
| Wrong JSON type (text for a UUID or number), unreadable body | Jackson, at binding | 400 `system.bad_request`, `path` = field (`MismatchedInputExceptionMapper`); under a fixed wire contract that wants the field's own key, see section 10 |
| Cross-field rule needing only the request (A requires B) | class-level constraint on the record, or a `validate*` in the application | 400, its validation or catalogue key |
| Rule needing stored state (exists, owned, not taken, cursor known) | `get*` / `validate*` in the application service | the kind from `references/lookup-and-query.md` |
| Domain invariant on a change | aggregate method `validate*` / guard | `DomainException` → translated kind |

Do not validate in the resource with `if` chains. Bind a typed record and annotate it. One declarative record per request also gives every refusal its `path`: checks written by hand in a resource, mapper or service tend to answer with an empty one.

Order of checks, for the same bad input to answer the same everywhere:

- Check the shape of a command before taking a lock. A command missing a required field that locks a row first is refused only after it has locked the row.
- A constraint on a method parameter (a header or query value) runs after the body has been read, so it comes later than a request filter. A check that must come first, such as the caller's identity (`references/request-context-and-support.md`), belongs in the filter and nowhere else.

A fixed wire contract (a mobile app envelope with one int code per field, the first invalid field in the contract's order wins, a wrong JSON type answers that field's own code, a malformed optional member is ignored) is still Bean Validation. Do not hand-parse a `JsonNode` with `if` chains for it. Section 10 gives the design: a typed record with `JsonNode` components where the wrong type must answer the field's key, small constraints on `JsonNode`, one validation group per field in a redefined default group sequence, and lenient members converted in the mapper.

Dependency: Bean Validation needs the `io.quarkus:quarkus-hibernate-validator` extension. With it, Quarkus REST validates `@Valid` and constrained endpoint parameters and answers violations with its built-in violation report; the service's `ConstraintViolationExceptionMapper` (section 6) replaces that report (Quarkus validation guide, "REST end point validation"). A service without the extension adds it before any of this applies.

## 2. Keys and bundles

```java
/** The message template of every constraint: a key <entity>.<field>.invalid of the validation bundles. */
public final class ValidationKeyConstant {
    public static final String REQUEST_BODY_INVALID = "request.body.invalid";
    public static final String ORDER_REFERENCE_INVALID = "order.reference.invalid";
    public static final String ORDER_HISTORY_CURSOR_INVALID = "order_history.cursor.invalid";
}
```

- Every constraint sets `message = ValidationKeyConstant.X`. A default `{jakarta.validation.constraints.NotNull.message}` template is in no bundle and is a defect.
- `<field>` is the request field name in snake_case (`customerUuid` becomes `customer_uuid`), so a key is spelled like the other keys (`<entity>.<action>`). The `path` of the answer keeps the name the request uses (`customerUuid`).
- Bundles `i18n/validation_messages{,_en,_vi}.properties`, same key set, strict UTF-8, separate from the error bundles.
- Placeholders only `{min}`, `{max}`, `{value}`, `{regexp}`, and only those the constraints using that key define. Never `${...}` (Expression Language) and never `${validatedValue}`.
- When one key serves both a presence check (`@Present`, which has no `max`) and `@Text(max = ...)`, its text cannot use `{max}`. Either write the bound into the text, with a test that it equals the constraint's `max`, or fold presence into the value constraint (`@Text(required = true, max = 64)`).
- Pin the test JVM's default locale, or set the supported and default locales in config: messages default to the build machine's locale otherwise.

```properties
# validation_messages_en.properties
request.body.invalid=The request body is required.
order.reference.invalid=reference is required and must be at most {max} characters.
```

## 3. The message interpolator

Quarkus injects a CDI bean of type `jakarta.validation.MessageInterpolator` into its `ValidatorFactory`; there is nothing else to wire (Quarkus validation guide, "Configuring the ValidatorFactory"). Declare one:

```java
@ApplicationScoped
public class AppMessageInterpolator implements MessageInterpolator {
    private static final Set<String> FILLED_ATTRIBUTES = Set.of("min", "max", "value", "regexp");
    /** Bundle text per locale and key; attributes are filled per call. */
    private final Map<String, String> messages = new ConcurrentHashMap<>();
    private final LanguageContext language;

    AppMessageInterpolator(LanguageContext language) { this.language = language; }

    @Override
    public String interpolate(String template, Context context) { return interpolate(template, context, requestLocale()); }

    @Override
    public String interpolate(String template, Context context, Locale locale) {
        String message = messages.computeIfAbsent(locale.toLanguageTag() + ' ' + template,
                ignored -> ResourceBundleUtil.getKeyWithResourceBundleOrFallback(AppConstant.I18N_VALIDATION, locale, template));
        return fill(message, context.getConstraintDescriptor().getAttributes());
    }

    static String fill(String message, Map<String, Object> attributes) {
        String filled = message;
        for (String name : FILLED_ATTRIBUTES) {
            if (attributes.containsKey(name)) filled = filled.replace('{' + name + '}', String.valueOf(attributes.get(name)));
        }
        return filled;
    }

    /** English outside a request, as when configuration mappings are validated at start or in a plain unit test. */
    private Locale requestLocale() {
        ArcContainer container = Arc.container();
        if (container == null || !container.requestContext().isActive() || language.getLanguage() == null) return Locale.ENGLISH;
        return Locale.forLanguageTag(language.getLanguage().tag());
    }
}
```

- Cache the bundle text, not the filled message: two constraints may share a key with different `max`.
- A missing key answers with the key and logs once; it never throws.
- Plain `replace`, no template engine, so a bundle can never evaluate an expression.
- The same interpolator serves `@ConfigMapping` validation at start, so config keys get bundle text too.
- Messages are interpolated when the violation is created, so the request's language must be set before validating. If the request carries a `language` member in its JSON body, that member is the request's language: set it on the language context in the one mapper that reads the body, before validating. The header is the fallback.

## 4. Binding requests

```java
@GET
@Path("/{customerUuid}/order-history")
public OrderHistoryPageVM listCustomerOrderHistory(@Valid @BeanParam CustomerPathDTO customer,
        @Valid @BeanParam OrderHistoryListQueryDTO request) {
    return mapper.toVm(history.getOrderHistory(mapper.toQuery(customer.customerUuid(), request)));
}

@POST
public NoteDetailVM addNote(@Valid @NotNull(message = ValidationKeyConstant.REQUEST_BODY_INVALID) NoteCreateDTO body) { ... }

@GET
public OrderLookupVM getOrderByReference(@QueryParam(AppConstant.PARAM_REFERENCE)
        @NotBlank(message = ValidationKeyConstant.ORDER_REFERENCE_INVALID) String reference) { ... }
```

```java
public record CustomerPathDTO(
        @PathParam(AppConstant.PATH_CUSTOMER_UUID) UUID customerUuid) {}

public record OrderHistoryListQueryDTO(
        @QueryParam(AppConstant.PARAM_STORE_UUID)
        @NotNull(message = ValidationKeyConstant.ORDER_HISTORY_STORE_UUID_INVALID)
        @Pattern(regexp = AppConstant.UUID_REGEX, message = ValidationKeyConstant.ORDER_HISTORY_STORE_UUID_INVALID) String storeUuid,
        @QueryParam(AppConstant.PARAM_CUSTOMER_CODE)
        @NotBlank(message = ValidationKeyConstant.ORDER_HISTORY_CUSTOMER_CODE_INVALID) String customerCode,
        @QueryParam(AppConstant.PARAM_CURSOR)
        @Size(max = AppConstant.MAX_CURSOR_LENGTH, message = ValidationKeyConstant.ORDER_HISTORY_CURSOR_INVALID) String cursor,
        @QueryParam(AppConstant.PARAM_LIMIT)
        @Min(value = 1, message = ValidationKeyConstant.ORDER_HISTORY_LIMIT_INVALID) Integer limit) {}

public record BulkImportDTO(
        List<@Valid @NotNull(message = ValidationKeyConstant.BULK_IMPORT_ROW_INVALID) ItemRow> items) {}
```

- `@Valid` on every `@BeanParam` and body parameter; `@NotNull(message = REQUEST_BODY_INVALID)` on a required body, since a missing body is `null`, not a violation inside it.
- Cascade into lists with `List<@Valid @NotNull(message = ...) T>`.
- Typed fields of a JSON body (`UUID`, `long`, `Instant`, `BigDecimal`): a wrong type becomes 400 `system.bad_request` with `path`, without the value.
- A path, query or matrix parameter that cannot be converted to its Java type is answered as a `NotFoundException` (404) by the Jakarta REST specification (parameter conversion), before validation runs; the project's mapper for `WebApplicationException` may still render its own error body, so test what is returned; a header or cookie is answered 400. A matched path segment is never null, so a `UUID` path id needs no `@NotNull` and no validation key: a malformed id is a 404, like an id that names nothing. A query value that must answer 400 binds as `String` with a format constraint (`@Pattern`), like the enum below; the OpenAPI schema must still declare `format: uuid` for it (`@Schema(format = "uuid")`), so a lint on the contract does not rely on the Java type.
- An enum taken from a query or path param: bind `String` with `@ValidEnumValue`. Quarkus REST answers a failed `@QueryParam` enum conversion with 404, which is wrong for a bad value. A JSON body enum may be typed if a Jackson failure as `system.bad_request` is the contract.
- Normalize (strip) in the record's compact constructor only when the contract says so; validation sees the stored value.
- A limit the contract clamps (page size above maximum) is clamped in the application, not refused.
- A cursor binds as an opaque `String` with a size limit (key `<entity>.cursor.invalid`). Decoding it and looking up its row are the application's: `references/api-design.md`, Lists.
- Name request and response records by their role (`OrderCreateDTO`, `OrderListQueryDTO`, `OrderDetailVM`) and keep a model per role: `references/api-design.md`. A repository's existing names stay.
- A stub, mock or second code path that answers the same route reuses that route's request records and validator. A second hand-written rule list drifts from the contract.
- A body parameter or `@BeanParam` whose type declares constraints but carries no `@Valid` is never checked, and nothing fails. A test over all resources asserts that each such parameter carries `@Valid` (section 9).

## 5. Custom constraints

Composed text (one violation whichever half fails, message can name `{max}`):

```java
@Documented
@NotBlank
@Size
@ReportAsSingleViolation
@Constraint(validatedBy = {})
@Target({ElementType.FIELD, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
public @interface RequiredText {
    String message();
    Class<?>[] groups() default {};
    Class<? extends Payload>[] payload() default {};
    @OverridesAttribute(constraint = Size.class, name = "max")
    int max();
}
```

Enum name (exact, case included; null is valid so `@NotNull` owns absence):

```java
@Documented
@Constraint(validatedBy = EnumValueValidator.class)
@Target({ElementType.FIELD, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
public @interface ValidEnumValue {
    String message();
    Class<?>[] groups() default {};
    Class<? extends Payload>[] payload() default {};
    Class<? extends Enum<?>> enumClass();
}

public class EnumValueValidator implements ConstraintValidator<ValidEnumValue, String> {
    private Set<String> names;

    @Override
    public void initialize(ValidEnumValue constraint) {
        names = Arrays.stream(constraint.enumClass().getEnumConstants()).map(Enum::name).collect(Collectors.toSet());
    }

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        return value == null || names.contains(value);
    }
}
```

- `message()` has no default, so a constraint without a key does not compile.
- Build the allowed set once in `initialize`; do not stream the enum per call.
- Case-insensitive matching only if the contract says so; then map with the same rule (`valueOf(value.toUpperCase(Locale.ROOT))`).
- A validator that is a CDI bean and reads annotation attributes must be `@Dependent`.

## 6. The violation answer

```java
@Provider
public class ConstraintViolationExceptionMapper implements ExceptionMapper<ConstraintViolationException> {
    private final ErrorResponses errors;
    ConstraintViolationExceptionMapper(ErrorResponses errors) { this.errors = errors; }

    @Override
    public Response toResponse(ConstraintViolationException exception) {
        List<ErrorMessage> entries = exception.getConstraintViolations().stream()
                .map(v -> new ErrorMessage(field(v), v.getMessageTemplate(), v.getMessage()))
                .sorted(Comparator.comparing(ErrorMessage::path, Comparator.nullsFirst(Comparator.naturalOrder()))
                        .thenComparing(ErrorMessage::key))
                .toList();
        return errors.of(Response.Status.BAD_REQUEST.getStatusCode(), entries, exception);
    }

    /** items[2].sku; the parameter name when the constraint is on the parameter itself or the path starts with an index. A map key is not written: it is caller data. */
    static String field(ConstraintViolation<?> violation) {
        String parameter = null;
        StringBuilder path = new StringBuilder();
        for (Path.Node node : violation.getPropertyPath()) {
            switch (node.getKind()) {
                case METHOD, CONSTRUCTOR, CROSS_PARAMETER, RETURN_VALUE -> { }
                case PARAMETER -> parameter = node.getName();
                default -> {
                    if (node.isInIterable() && node.getIndex() != null) path.append('[').append(node.getIndex()).append(']');
                    if (node.getKind() == ElementKind.PROPERTY) {
                        if (!path.isEmpty()) path.append('.');
                        path.append(node.getName());
                    }
                }
            }
        }
        if (path.isEmpty()) return parameter;
        return parameter != null && path.charAt(0) == '[' ? parameter + path : path.toString();
    }
}
```

```json
{"errorId": "4bf92f3577b34da6a3ce929d0e0e4736",
 "errors": [{"path": "customerCode", "key": "order_history.customer_code.invalid", "message": "customerCode is required."}]}
```

- `path` is the property path after the method and parameter nodes: property names joined with `.`, a list position written `[i]` from `Path.Node.getIndex()` (`items[2].sku`). When the constraint sits on the parameter itself, `path` is the parameter's own name. For a flat record it is the field name. Never cut `toString()` at the first dot: that keeps the parameter name (`body.name`). Cover it with a nested-list test. A service whose wire is frozen keeps the `path` its consumers already see.
- `key` is the template, which is the bundle key; `message` the interpolated text in the request's language.
- Never `getInvalidValue()`, never `toString()` of the violation.
- Sorted, so the body is stable across runs.
- Logged at WARN with the keys only, through `ErrorResponses`.
- Hibernate ORM's validation mode defaults to `auto`, which behaves as `callback` plus `ddl` when Hibernate Validator is present. An invalid entity at flush then throws `ConstraintViolationException` from the persistence layer, and this mapper would answer it as a 400, as if the caller had erred, although it is a data defect. Set `quarkus.hibernate-orm.validation.mode=none` when migrations own the schema and the schema strategy is `none`: the flush-time check is then off (the aggregates and database constraints guard the data) and caller-input validation stays on REST parameters. `ddl` changes nothing beyond `none` in that setup.
- This mapper replaces Quarkus's built-in violation report for REST parameters. Per the Quarkus validation guide, violations raised anywhere else (service-method validation, return values) are treated as internal errors; keep caller-input validation on REST parameters, and treat any other `ConstraintViolationException` that reaches this mapper as a defect to fix at its source.

## 7. Input that is not a REST parameter

- Vendor answers, Kafka records, files: inject `jakarta.validation.Validator`, call `validator.validate(record)` in the adapter, and decide there (vendor answer → `BadGatewayException` or an "unverified" outcome; Kafka record → bad message, `references/messaging-and-jobs.md`). Log only the property paths.
- Configuration: constraints with keys on the `@ConfigMapping` interface, which Quarkus checks at start (`ConfigValidationException`; needs `quarkus-hibernate-validator`); a violation refuses the start. Worked example: `references/configuration.md`. Never re-check a config value by hand in a start-up observer when a constraint states the rule.
- Do not put `@Valid` on application-service parameters to check caller input.
- Never build a `ValidatorFactory` by hand. Inject the Quarkus-managed `Validator`; a factory created by hand is not supported in native executables.

## 8. Mapping

MapStruct is the default for new services unless the project restricts dependencies; then handwritten mappers with named factory methods, not long positional constructors, and the same rule that mapping lives in one place. MapStruct uses one shared `@MapperConfig` (CDI component model, `unmappedTargetPolicy = ERROR`, constructor injection). A repo that maps by hand keeps it, under the handwritten rules below.

```java
@MapperConfig(componentModel = MappingConstants.ComponentModel.JAKARTA_CDI,
        unmappedTargetPolicy = ReportingPolicy.ERROR, injectionStrategy = InjectionStrategy.CONSTRUCTOR)
public interface CentralMapperConfig {}

@Mapper(config = CentralMapperConfig.class)
public interface OrderVmMapper {
    OrderLookupVM toVm(OrderLookup lookup);
}
```

- Inject mappers with constructor injection; never `Mappers.getMapper`. An architecture rule enforces it, and that every `@Mapper` uses the shared config.
- `unmappedTargetPolicy = ERROR` so a new field cannot be dropped silently (use the target's config if it differs).
- Each mapper sits beside the boundary it serves (`adapter/in/rest/order/OrderRestMapper`, `adapter/out/persistence/order/OrderEntityMapper`); the shared config sits in one common package.
- Conversions that can fail (text → enum) happen after validation has proven the value, or in a tested default method that throws a catalogue error.
- A mapper only maps. It does not validate, apply business leniency or read tracing; leniency lives in the use case, and trace ids come from the one trace helper.
- Generated implementations are build output; never edit them.

Handwritten mappers:
- Never call an all-args constructor with several adjacent same-typed arguments; use a named factory or a builder.
- Every mapper has a round-trip test that fills each field with a distinct value; it stands in for `unmappedTargetPolicy = ERROR`.
- An update (`copyTo(domain, entity)`) lists every mutable field, and its test proves each one is copied.

## 9. Tests

- Bundle tests: every constraint's message template in every validation bundle, same key set in all three, no default `{jakarta...}` template, no key also in the error bundles (`MessageBundlesTest`).
- Orphan test: every `ValidationKeyConstant` is the message of some constraint, so no key is left without a user.
- `@Valid` test over all resources: every `@BeanParam` or body parameter whose type declares constraints carries `@Valid`.
- Body tests per Quarkus version: missing body, a body that is not JSON, malformed JSON and a wrong type. Assert what the service answers; do not assume a framework default.
- Placeholder test: every `{...}` in a bundle text is filled by every constraint using that key; no `${` in any bundle (`ValidationMessagePlaceholdersTest`).
- Validator unit tests through a plain `Validator` built with the service's interpolator (`TestValidator`): null, blank, boundary (`max`, `max + 1`), invalid enum, nested list element.
- Endpoint integration test per new request: 400 with `path`, `key`, localized `message` in each supported language; a wrong JSON type gives `system.bad_request` with `path` and no value; a missing body gives `request.body.invalid`.
- Under a fixed wire contract (section 10): the characterization tests of the wire, written and green on the old code before the change and unchanged after it.

## 10. Fixed wire contracts: one code per field, first invalid field wins

Some consumers fix the answer per field. A typical case is a mobile app that reads one int code per field inside its envelope: the first invalid field in the contract's order wins, a wrong JSON type answers that field's code (not the generic `system.bad_request`), an absent body counts as `{}`, and some members are dropped when malformed instead of refused. Services built for such a contract often implement it by reading a `JsonNode` with `if` chains that throw a field exception (`InvalidFieldException`). That is the pattern being replaced; do not copy it. The design below keeps the same wire with Bean Validation.

### 10.1 Freeze the wire first

Before changing a line, write characterization tests of the route as it answers today, and run them green on the old code. Per field in the contract: absent, JSON `null`, wrong JSON type (text for a number, number for a text, object, array), each boundary (`min`, `min - 1`, `max`, `max + 1`, blank text), an unknown enum name. Then: two invalid fields answer the first one's code; a missing body; a body that is not JSON at all; a body that is not a JSON object (an array, a string); another method, content type or `Accept`; on a route with a path id, an invalid id together with an invalid body (which one answers); unknown members; each lenient member malformed (dropped, call succeeds). Assert the wire the consumer sees (HTTP status and the envelope's `code`, `readableCode`, `success`), not internal types. The same tests must pass unchanged after the change; editing one to make it pass is a wire change and needs the owner's approval.

### 10.2 What arrives in the record

Bind a typed request record. A component whose wrong JSON type must answer its own key is typed `JsonNode`, so binding never fails on it and a constraint decides. A component whose wrong type may be the generic `system.bad_request` can keep a precise Java type.

Checked with a default Jackson `ObjectMapper` of one version (a local run, not a doc; coercion defaults can differ between versions; re-check in the target with the 10.1 tests, since Quarkus configures its own mapper):

| JSON | `JsonNode` component | `String` component |
|---|---|---|
| member absent | Java `null` | `null` |
| `"amount": null` | `NullNode` (`isNull()` is true) | `null` |
| `"amount": "x"` | `TextNode` | `"x"` |
| `"merchantId": 5` | `IntNode` | `"5"` (Jackson coerces the scalar) |
| `"merchantId": {}` | `ObjectNode` | `MismatchedInputException` |
| body `[1]` instead of an object | `MismatchedInputException` | same |

So "absent" has two spellings on a `JsonNode` component: Java `null` and `NullNode`. `@NotNull` sees only the first; an explicit JSON `null` passes it. A `MissingNode` never comes from binding a record (an absent member is Java `null`); it appears only when code builds the record from `node.path(...)`. Handle all three in one helper, and give a required field `@Present` rather than `@NotNull`. A `String` component accepts a JSON number, so a text field whose contract refuses a number must be `JsonNode` too. Quarkus's default `ObjectMapper` ignores unknown members (Quarkus "Writing JSON REST services" guide, "Jackson"), as the old hand parser did.

Why not plain typed fields with `@Valid`? It is the simpler design and the right one when the contract allows it, but under a fixed wire it changes answers the consumer depends on. With a `Long amount` component and default Jackson settings (a local run on one version): `"150000"` and `150000.0` are coerced and accepted; `"abc"` and `true` fail binding before any constraint runs, so they answer the generic `system.bad_request` instead of the field's key; a JSON number for a `String` field is accepted as text. Bean Validation also reports every violation in no fixed order, so "the first invalid field in the contract's order" needs a group sequence either way. Making Jackson strict (no scalar coercion) does not fix it: binding stops at the first type error in document order, before any value rule, and the setting applies to every route. A service with a fixed wire does not set it unless the owner approves the wire change; a new service decides it once in the one customizer (`references/json-and-config.md`, section 3). If the consumer can accept those changes, agree them with its owner, record the decision, and use plain typed records.

### 10.3 Constraints on `JsonNode` (sketch to adapt)

The names and attributes are sketches, not library APIs. Each is null-tolerant: Java `null`, `NullNode` and `MissingNode` are valid, and `@Present` alone refuses them. Each has `message()` with no default, so a field without its key does not compile. The `JsonNode` methods used (`isNull`, `isMissingNode`, `isIntegralNumber`, `canConvertToLong`, `longValue`, `isTextual`, `textValue`) are methods of Jackson's `JsonNode`. Package names and some accessors differ between Jackson major versions; check the project's before copying.

```java
// Sketch. One annotation per rule; all share this shape.
@Documented
@Constraint(validatedBy = WholeNumberValidator.class)
@Target({ElementType.FIELD, ElementType.PARAMETER})   // as RequiredText; record components propagate to both
@Retention(RetentionPolicy.RUNTIME)
public @interface WholeNumber {
    String message();
    Class<?>[] groups() default {};
    Class<? extends Payload>[] payload() default {};
    long min() default Long.MIN_VALUE;
    long max() default Long.MAX_VALUE;
}

final class JsonValues {
    private JsonValues() {}
    /** Absent in every spelling: member missing (Java null), JSON null, or a MissingNode from node.path(...). */
    static boolean absent(JsonNode value) { return value == null || value.isNull() || value.isMissingNode(); }
}

public class PresentValidator implements ConstraintValidator<Present, JsonNode> {
    @Override public boolean isValid(JsonNode value, ConstraintValidatorContext context) { return !JsonValues.absent(value); }
}

public class WholeNumberValidator implements ConstraintValidator<WholeNumber, JsonNode> {
    private long min;
    private long max;

    @Override public void initialize(WholeNumber constraint) { min = constraint.min(); max = constraint.max(); }

    @Override
    public boolean isValid(JsonNode value, ConstraintValidatorContext context) {
        return JsonValues.absent(value) || value.isIntegralNumber() && value.canConvertToLong()
                && value.longValue() >= min && value.longValue() <= max;
    }
}

/** Text, not blank, at most max characters. */
public class TextValidator implements ConstraintValidator<Text, JsonNode> {
    private int max;
    @Override public void initialize(Text constraint) { max = constraint.max(); }
    @Override
    public boolean isValid(JsonNode value, ConstraintValidatorContext context) {
        return JsonValues.absent(value) || value.isTextual() && !value.textValue().isBlank() && value.textValue().length() <= max;
    }
}

/** An exact enum constant name; the set is built once. */
public class EnumNameValidator implements ConstraintValidator<EnumName, JsonNode> {
    private Set<String> names;
    @Override
    public void initialize(EnumName constraint) {
        names = Arrays.stream(constraint.enumClass().getEnumConstants()).map(Enum::name).collect(Collectors.toSet());
    }
    @Override
    public boolean isValid(JsonNode value, ConstraintValidatorContext context) {
        return JsonValues.absent(value) || value.isTextual() && names.contains(value.textValue());
    }
}

/** A UUID in its canonical 8-4-4-4-12 hex form; UUID.fromString alone accepts shorter groups. */
public class UuidTextValidator implements ConstraintValidator<UuidText, JsonNode> {
    private static final Pattern CANONICAL = Pattern.compile("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}");
    @Override
    public boolean isValid(JsonNode value, ConstraintValidatorContext context) {
        return JsonValues.absent(value) || value.isTextual() && CANONICAL.matcher(value.textValue()).matches();
    }
}
```

`@Present`, `@Text(max = …)`, `@EnumName(enumClass = …)` and `@UuidText` follow the `@WholeNumber` annotation shape. Whether a case-insensitive enum, a trimmed text or a leading `+` on a number is accepted is whatever the frozen tests show the old code did.

Three refinements:
- Give a constraint a `String` validator next to its `JsonNode` one, so a path parameter and a body member share one rule and one key.
- Put the member readers (`absent`, `text`, `wholeNumber`) in one helper that the validators, the sequence provider and the mapper all use.
- Add `boolean lenient() default false` where a member of the wrong shape, or blank, must pass and be read as absent, while a non-blank wrong value is still refused.

### 10.4 One group per field, in the contract's order

Bean Validation evaluates constraints in no particular order. A group sequence fixes it: "If at least one constraint fails in a sequenced group, none of the constraints of the following groups in the sequence get validated" (Hibernate Validator reference, 5.3 "Defining group sequences"). Annotating the class itself with `jakarta.validation.GroupSequence` redefines its `Default` group; the sequence lists the class itself, not `Default` (5.4.1 "@GroupSequence"). So: one marker interface per field, each field's constraints in its group, and `@GroupSequence` on the record in the contract's order, ending with the record class.

```java
// Sketch: a quote contract checked in the order amount, merchantId, accountId, paymentMethod.
// An absent or null amount is 0; walletId, referenceId and language are lenient (10.6).
@GroupSequence({QuoteRequest.Amount.class, QuoteRequest.MerchantId.class,
        QuoteRequest.AccountId.class, QuoteRequest.PaymentMethod.class,
        QuoteRequest.class})
public record QuoteRequest(
        @WholeNumber(min = 0, groups = Amount.class, message = ValidationKeyConstant.QUOTE_AMOUNT_INVALID)
        JsonNode amount,
        @Present(groups = MerchantId.class, message = ValidationKeyConstant.QUOTE_MERCHANT_ID_INVALID)
        @Text(max = 32, groups = MerchantId.class, message = ValidationKeyConstant.QUOTE_MERCHANT_ID_INVALID)
        JsonNode merchantId,
        @Present(groups = AccountId.class, message = ValidationKeyConstant.QUOTE_ACCOUNT_ID_INVALID)
        @Text(max = 64, groups = AccountId.class, message = ValidationKeyConstant.QUOTE_ACCOUNT_ID_INVALID)
        JsonNode accountId,
        @Present(groups = PaymentMethod.class, message = ValidationKeyConstant.QUOTE_PAYMENT_METHOD_INVALID)
        @EnumName(enumClass = Method.class, groups = PaymentMethod.class,
                message = ValidationKeyConstant.QUOTE_PAYMENT_METHOD_INVALID)
        JsonNode paymentMethod,
        JsonNode walletId,
        JsonNode referenceId,
        JsonNode language) {

    /** The body the contract assumes when none is sent. */
    public static final QuoteRequest EMPTY = new QuoteRequest(null, null, null, null, null, null, null);

    interface Amount {}
    interface MerchantId {}
    interface AccountId {}
    interface PaymentMethod {}

    /** The payment methods the contract accepts, by exact name. */
    enum Method { CARD, BANK_TRANSFER, WALLET }
}
```

- Every constraint of one field carries that field's one key, and the `@Present`/value pair never fails together (the value constraints accept absence), so the first failing group yields exactly one entry. The violation mapper sorts entries by path, so a group must never hold two fields.
- The `max` values above are placeholders; take each bound from the frozen tests.
- The sequence is local to the class it is declared on and is not propagated to associated objects (5.4.1). A nested record needs its own sequence, and a cascade into it validates only its `Default`.
- A REST parameter is validated in the `Default` group, so `@Valid QuoteRequest body` picks the sequence up. The "two bad fields answer the first one's code" test proves it in the target.

### 10.5 Conditional rules: `@GroupSequenceProvider`

When the sequence depends on the values (a field required only when another has a value, members ignored after an absent one), compute it per object. Hibernate Validator provides `org.hibernate.validator.group.GroupSequenceProvider` (annotation on the class) and `org.hibernate.validator.spi.group.DefaultGroupSequenceProvider<T>` (the interface it names) (reference, 5.4.2 "@GroupSequenceProvider"; packages in 12.1 "Public API"). It is Hibernate Validator specific, not Jakarta Validation. Use it instead of `@GroupSequence` on that record.

```java
// Sketch: walletId is checked only when the payment method is WALLET, after the fields before it.
public class PaymentSequence implements DefaultGroupSequenceProvider<PaymentRequest> {
    @Override
    public List<Class<?>> getValidationGroups(Class<?> klass, PaymentRequest request) {
        List<Class<?>> sequence = new ArrayList<>(List.of(ReferenceId.class, Amount.class, PaymentMethod.class));
        if (request != null && request.paymentMethod() != null && request.paymentMethod().isTextual()
                && Method.WALLET.name().equals(request.paymentMethod().textValue())) {
            sequence.add(WalletId.class);
        }
        sequence.add(PaymentRequest.class);   // the class itself, as with @GroupSequence
        return sequence;
    }
}

@GroupSequenceProvider(PaymentSequence.class)
public record PaymentRequest(/* components with groups = ReferenceId.class, ... */) { ... }
```

- The provider can be called with a `null` object; the reference example guards for it.
- Signature: the reference example overrides `getValidationGroups(Class<?>, T)`. Releases differ in which of `getValidationGroups(Class<?>, T)` and `getValidationGroups(T)` the interface declares and which is a default method; override the one the Hibernate Validator jar the project uses declares (verify with `javap` or its Javadoc).
- "Members after an absent one are ignored": leave the later groups out of the list when the earlier member is absent.
- When a request's required members depend on a type member (`commandType`, `paymentMethod`), use one validation group per type and let the provider add that type's group after the common ones. Each member then answers its own key and path; not `if (x == null) throw new BadRequestException(...)` in each handler.

### 10.6 Lenient members: convert in the mapper

A member the contract drops when malformed (here `walletId`, `referenceId` and `language`) is not validated. It stays `JsonNode` in the record and the mapper converts it after validation, returning `null` for anything it does not accept:

```java
// Sketch: a mapper default method or helper.
static Long positiveWholeNumberOrNull(JsonNode value) {
    return value != null && value.isIntegralNumber() && value.canConvertToLong() && value.longValue() > 0
            ? value.longValue() : null;
}
```

Validated components are converted in the mapper too (`amount == null || amount.isNull() ? 0 : amount.longValue()`), safe because validation has proven them.

### 10.7 Absent body and non-object body

An absent body that the contract treats as `{}` is still Bean Validation: validate `EMPTY` with the injected `jakarta.validation.Validator` and throw `jakarta.validation.ConstraintViolationException(Set)` (a public constructor of the Jakarta Validation API), so the same mapper answers it.

```java
// Sketch: a small bean beside the resources.
@ApplicationScoped
public class RequestValidation {
    private final Validator validator;
    RequestValidation(Validator validator) { this.validator = validator; }

    public <T> T check(T request) {
        Set<ConstraintViolation<T>> violations = validator.validate(request);   // Default group: the record's sequence
        if (!violations.isEmpty()) throw new ConstraintViolationException(violations);
        return request;
    }
}

@POST
public QuoteResponse quote(@Valid QuoteRequest body /* , headers */) {
    var request = body == null ? requests.check(QuoteRequest.EMPTY) : body;
    return mapper.toResponse(quotes.quote(mapper.toQuote(request /* , headers */)));
}
```

- `@Valid` on a `null` parameter validates nothing; that is why the `null` branch calls `check`. What Quarkus REST hands the method for a missing body (Java `null` or a binding error) is not documented in the guides read here; the 10.1 "missing body" row decides it in the target.
- For a frozen wire that reads a non-object body as `{}`: bind the body as `JsonNode`, build the record with a static `of(JsonNode)` factory (`body.get("amount")` is null on an absent member, on a non-object body and on a `null` body), and validate it with the injected `Validator`. This gives one path for every body shape and drops `treeToValue`. Because `of` repeats the member names as strings, cover each member name with a characterization test. Typed records stay the default for every other contract.
- A body that is not a JSON object fails binding (`MismatchedInputException` → `system.bad_request`). If the frozen tests show the old code answered it with the first required field's code (a `JsonNode` `path()` on an array is missing), bind the parameter as `JsonNode` and convert with `isObject() ? objectMapper.treeToValue(body, QuoteRequest.class) : EMPTY` before `check` (sketch; verify `treeToValue` for the project's Jackson major).

### 10.8 From violation to app code

```
constraint key (validation bundle) -> ConstraintViolationExceptionMapper -> platform body {errorId, errors[{path, key, message}]}
                                       -> AppEnvelopeFilter: errors[0].key -> code table -> {success:false, code, readableCode}
```

- Field rules use validation keys `<entity>.<field>.invalid` (field in snake_case) in `ValidationKeyConstant` and the `validation_messages*` bundles. When migrating, keep the key strings the wire already maps (legacy field keys often already have this form, such as `quote.amount.invalid`), move them out of `ErrorsEnum` and the error bundles, and delete `InvalidFieldException` once no throw site is left.
- The filter's code table is keyed by the key string, so one table covers validation keys and catalogue keys (`references/error-handling.md`, section 9).
- No mapper, resource or validator knows an int code.

## Avoid

- Reading a body field by field with `if (!value.isTextual()) throw ...`.
- Checking required members with `if (... == null) throw` in each handler.
- A field rule thrown from code with a catalogue key instead of a constraint with a validation key.
- A hand-written copy of a route's rules for a mock mode.
- A field-validation exception reused for a stored-state conflict.
- Caching the filled message under template and locale.
- Filling bundle messages with a template engine.
- Constraints without a `message` key, or with string-literal keys.
- Logging a violation with its stack at ERROR.
- A hand check of a config value in a start-up observer.
- `@BeanParam` without `@Valid` on a constrained type.
- `Validation.buildDefaultValidatorFactory()` in an adapter.
- `Mappers.getMapper` in a static field, or a positional all-args call with many arguments.

Official: Quarkus validation guide, https://quarkus.io/guides/validation ; Hibernate Validator reference (stable), https://docs.hibernate.org/stable/validator/reference/en-US/html_single/ (sections 5.3, 5.4.1, 5.4.2, 12.1); Quarkus JSON guide, https://quarkus.io/guides/rest-json ("Jackson").
