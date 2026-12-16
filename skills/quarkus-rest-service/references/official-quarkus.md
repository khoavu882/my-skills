# Official Quarkus references and Agent MCP

Use documentation matching the project's Quarkus version. `main`/latest docs can describe APIs absent from older BOMs. The target build file/BOM is the version source of truth.

## Quarkus Agent MCP

If the session has a Quarkus Agent MCP server configured (for example `quarkus-agent`, run with `jbang quarkus-agent-mcp@quarkusio`), use it for version-aware Quarkus documentation search and project/dev lifecycle tasks. The server can provide project creation, app lifecycle/logs/health, Dev MCP proxy tools, documentation RAG, and extension skills. Confirm availability before claiming a tool call was made. If unavailable, use the official versioned guides below.

The Agent MCP installation/setup and capabilities are documented at https://quarkus.io/guides/agent-mcp/ . Do not change MCP configuration or install plugins without a task that needs it.

## Official guides

- [Getting started](https://quarkus.io/guides/getting-started/) — examples for Maven and Gradle wrappers, dev mode, tests, and packaging.
- [Maven tooling](https://quarkus.io/guides/maven-tooling/)
- [Gradle tooling](https://quarkus.io/guides/gradle-tooling/)
- [Quarkus REST](https://quarkus.io/guides/rest/) — blocking/non-blocking endpoints and exception mapping.
- [Hibernate ORM](https://quarkus.io/guides/hibernate-orm/)
- [Hibernate Reactive with Panache](https://quarkus.io/guides/hibernate-reactive-panache/) — distinct from Hibernate ORM; reactive REST does not require reactive persistence.
- [Validation](https://quarkus.io/guides/validation/) — `@Valid`, method/REST validation, and custom constraints.
- [Writing JSON REST services](https://quarkus.io/guides/rest-json/) — the Jackson `ObjectMapper` defaults Quarkus sets (unknown properties ignored) and how to customize them.
- [Hibernate Validator reference](https://docs.hibernate.org/stable/validator/reference/en-US/html_single/) — group sequences, `@GroupSequenceProvider`, custom constraints.
- [Jakarta RESTful Web Services](https://jakarta.ee/specifications/restful-ws/) — specification and Javadoc, in the version the project uses: request matching, filter priorities, exception mappers.
- [Configuration](https://quarkus.io/guides/config-reference/) — SmallRye/Quarkus config and environment mapping.

## Verified command shapes

Quarkus getting-started docs list these common wrapper commands:

```bash
./mvnw quarkus:dev
./mvnw test
./mvnw install

./gradlew --console=plain quarkusDev
./gradlew test
./gradlew build
```

Project CI may have extra test source sets, integration services, formatting, coverage, and static analysis. Inspect the project before calling a command the required verification gate.

## Quarkus version guidance

Do not hard-code one Quarkus LTS/version into this reusable skill. Read the project's BOM/plugin constraints and official docs for that version; do not upgrade the platform as part of an unrelated feature. Keep Quarkus plugin/platform versions aligned where the build convention requires it.
