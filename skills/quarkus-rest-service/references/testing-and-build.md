# Testing and build gates

What a Quarkus service tests, how the test source sets are named, and what the build keeps. The repo's own task names and gates win; this is the default for a new service. Per-error test lists live in `references/error-handling.md` (section 12) and `references/validation-and-mapstruct.md`.

## Contents

- Test source sets
- Required test kinds
- Architecture tests
- Test data and profiles
- Build and CI gates
- Repositories and credentials

## Test source sets

| Source set | Holds | Runs |
|---|---|---|
| `test` | unit and architecture tests, no container | on every build |
| `intTest` | `@QuarkusTest` against local services | the repo's integration task |
| `e2eTest` | tests against a running stack | the repo's end-to-end task |

A task does what its name and README say. Give each kind of test its own task and its own resources: a task described as running on mocks must not stop shared containers or write to a shared local database.

Do not name a custom source set `integrationTest`. The Quarkus Gradle plugin creates `src/integrationTest` and the `quarkusIntTest` task for `@QuarkusIntegrationTest`, which tests the built artifact and does not work in the same phase as `@QuarkusTest`.

## Required test kinds

- **Refused start.** One test per required setting, on the packaged application: non-zero exit, the setting's name in the log.
- **Stub-server matrix** for every outbound adapter: error status, an answer slower than the deadline, a refused connection, an unreadable body, an interrupt, each success status the contract rejects. Faults are injected at HTTP level, not by a mock that throws.
- **Concurrent claim** for every `SKIP LOCKED` query: one transaction holds the row, and a second claim returns at once without it.
- **Races on a real database**, in pairs that can really meet: two writers of the same row, such as a reserve that replaces a hold and the confirm of the old hold. Hold one transaction open, run the other, and assert the outcome of each order. A mock cannot show a race.
- **Temporary code** (a flag, a compatibility shim, a migration helper) has a removal list in the repository, and a test fails when something on the list is still present after its date or condition. A list in a document alone goes out of date.
- **Statement count and plan** for each hot read (`references/lookup-and-query.md`).
- **Stored-contract drift:** a test that fails when a stored JSON shape or enum value changes.
- **Bodies:** missing, not JSON, malformed, wrong type, and an unknown route, method or media type, per version of Quarkus in use. Assert what the service answers; do not assume a framework default.

## Architecture tests

A new service starts with an ArchUnit suite; an existing one extends its own. Starter rules:

- the domain depends only on the domain, `java..` and `lombok..` (an allow-list);
- feature packages are free of cycles (`slices().matching("..<base>.(*)..").should().beFreeOfCycles()`);
- the application imports no REST, JSON, persistence or broker API, and no `jakarta.ws.rs`, checked through indirect paths as well: a rule on direct dependencies alone passes an application class that reaches a framework type through a helper in `common` (`noClasses().that().resideInAPackage("..application..").should().transitivelyDependOnClassesThat().resideInAnyPackage("jakarta.ws.rs..", ...)` is one way; check its coverage in the project's ArchUnit version, and prove the rule fails on a bad class);
- inbound adapters use only `port.in`, outbound adapters only `port.out`, and adapters do not depend on each other (a transitive form of this rule also fails on a correct layout when an inbound adapter reaches an outbound one only through a `config/bean` producer, so keep this one on direct dependencies, or exclude `config` by hand and prove the rule on a bad class);
- no field injection;
- producers only in `config/bean`, `@ConfigMapping` only in `config/properties`;
- entities define no equality or text and map no association;
- queries are built only in the query interfaces;
- read ports return records, read queries neither write nor lock, and writes never use the reader;
- stored JSON shapes hold no domain types; only the JSON codecs hold an `ObjectMapper`, and nothing builds one; `config` imports no adapter except a `*AdapterSelection` producer (`references/json-and-config.md`);
- mappers are injected and use the shared config;
- consumers and jobs open no transaction;
- every class in `application.exception` is a `ServiceException`;
- an exemption never names a package that does not exist.

## Test data and profiles

- Each test creates its own uniquely keyed rows. `@TestTransaction` rolls back a test method's changes and suits persistence-level tests.
- Tests run on the production database engine and major version (Dev Services or the local stack), never an in-memory substitute.
- Pin the test JVM's default locale, or set the supported and default locales in config, so bundle and validation tests do not depend on the build machine.
- Keep few test profiles. Quarkus restarts whenever the profile changes between tests; it orders classes to group them, so group each profile's tests together.
- Test javadoc and names carry no design or ticket ids.
- Tests that need a developer's live broker or cache do not belong to the unit task.

## Build and CI gates

- Pin versions in a version catalog and put the gates in one convention plugin.
- Measure coverage through the Quarkus JaCoCo extension (`quarkus-jacoco`), so that augmented classes count; tests that are not `@QuarkusTest` need the extra JaCoCo configuration from the coverage guide.
- Exclude generated mapper and metamodel classes from coverage and static analysis by pattern (`quarkus.jacoco.excludes` for the report). Each static-analysis exclusion names one pattern and one class, with a reason.
- A coverage floor has no default and only rises.
- Pin the wrapper checksum.
- Declare no extension that nothing uses.
- When CI is an opaque remote include, the README lists the gate tasks so a reviewer can see them in the repo.
- Follow the repo's formatter; never reformat a legacy repo in a feature diff.

## Repositories and credentials

Pin the group of an internal library to the internal repository with `exclusiveContent`, so no public repository can serve it. Never resolve from the local Maven repository in CI or shared builds: a developer's local publish sits behind an opt-in property, not first in the list.

```groovy
repositories {
    mavenCentral()
    exclusiveContent {
        forRepository { maven { name = 'internal'; url = 'https://artifacts.example.com/internal'; credentials(PasswordCredentials) } }   // reads internalUsername and internalPassword from Gradle properties
        filter { includeGroup 'com.example.platform' }                                                               // and the other internal groups
    }
}
```

- Reach the internal repository over HTTPS, never with `allowInsecureProtocol`.
- Take credentials from Gradle properties or the environment; never commit them.

## Avoid

- An architecture-rule exemption for a package that does not exist.
- One test profile per class.
- `mavenLocal()` in a shared or CI build.
- An `http` repository with Basic credentials.
- An include-only CI file with no documented gate list.
- Lowering a threshold to make a build pass.
