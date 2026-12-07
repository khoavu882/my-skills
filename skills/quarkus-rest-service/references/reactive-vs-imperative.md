# Imperative and reactive execution

Quarkus REST is built on Vert.x and supports both blocking and non-blocking endpoints. Selecting Quarkus REST does **not** require Hibernate Reactive. Choose endpoint execution and persistence independently, then verify their supported combination for the project's Quarkus/extensions version.

## Identify the actual stack

Inspect the wrapper/build file and dependency catalog/BOM, then follow existing method signatures and tests:

| Concern | Imperative pattern | Reactive pattern |
|---|---|---|
| Persistence | Hibernate ORM over JDBC / JDBC driver | Hibernate Reactive + reactive database client |
| Endpoint/application return | Plain Java types on a blocking execution path | `Uni<T>`/`Multi<T>` or the repository's reactive type |
| Transactions | `@Transactional` at the existing CDI boundary | Use the supported reactive transaction API consistently |

REST annotation presence alone does not identify either model. Do not rewrite a working service just to make all REST methods reactive.

## Imperative path

- Keep blocking JDBC/Hibernate ORM operations on a blocking/worker execution path, not a Vert.x event-loop thread.
- Resources return plain types. A method that returns `Uni` runs on the event loop by default, so blocking JDBC inside it is a defect; an explicit `@Blocking` overrides that. In recent Quarkus releases a `@Transactional` REST method that returns `Uni` is no longer treated as blocking automatically (check the REST guide for the project's version): add `@Blocking` explicitly.
- Use the transaction annotation and boundary already established in the repo; a new service uses the boundaries in `references/lookup-and-query.md` ("Transactions").
- Never hold a database transaction or connection across an outbound call: outbound inputs run before the write, events and cache eviction after commit, and the transaction timeout (`quarkus.transaction-manager.default-transaction-timeout`) is sized to the request budget.
- Use bulk/StatelessSession paths only when supported by the ORM version and justified by measurement; account for pending writes.

## Reactive path

- Keep the request/data path non-blocking through persistence and clients.
- Use `@WithTransaction`, `Panache.withTransaction()`, `@Transactional`, or other supported API only as documented for the exact extension/version. Do not mix Panache transaction annotations with `@Transactional` in the same reactive pipeline; Quarkus docs warn this can fail.
- Offload blocking third-party SDK calls using an approach supported by the project/JDK; do not assume virtual threads are enabled or appropriate. On `@RunOnVirtualThread` methods the request scope and duplicated context carry over, but thread locals are not propagated.
- Preserve the repo's reactive error propagation and test it, including wrapper/aggregate failures if its pipeline produces them.

## Build and test

Use the committed wrapper and repository CI lifecycle:

| Task | Maven | Gradle |
|---|---|---|
| Test | `./mvnw test` | `./gradlew test` |
| Dev mode | `./mvnw quarkus:dev` | `./gradlew --console=plain quarkusDev` |
| Build | `./mvnw install` or CI's `verify` lifecycle | `./gradlew build` or the CI task |

These are common Quarkus commands, not guarantees about project-specific gates. Inspect CI for integration tests, external services, test profiles, coverage, formatting, and static-analysis tasks.

## Official docs

- [Quarkus REST](https://quarkus.io/guides/rest/)
- [Hibernate ORM](https://quarkus.io/guides/hibernate-orm/)
- [Hibernate Reactive with Panache](https://quarkus.io/guides/hibernate-reactive-panache/)
- [Maven tooling](https://quarkus.io/guides/maven-tooling/)
- [Gradle tooling](https://quarkus.io/guides/gradle-tooling/)
