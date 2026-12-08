# Configuration: one typed API, defaults in code

Applies to a new service, and to new keys in an existing one. A repo that already configures differently keeps its own way unless the task is to move it. Check key names and defaults against the config reference of the project's Quarkus version (`references/official-quarkus.md`).

## Contents

- Where defaults live
- Profiles and secrets
- Validated mappings
- One config API
- Fail at start
- Build-time keys
- Third-party clients

## Where defaults live

- Every application default is written once, with `@WithDefault` on the `@ConfigMapping` interface. `application.yml` holds framework keys, expressions and per-profile overrides, never a second copy of an application default.
- An environment variable overrides a key through the standard name mapping (`ORDERS_CACHE_TTL` for `orders.cache.ttl`), so `${ORDERS_CACHE_TTL:PT5M}` adds nothing. A quoted or dynamic segment (the name of a named datasource) cannot be written as an environment variable name alone; give its dotted name in another config source.

## Profiles and secrets

- One `application.yml` with `%dev`, `%test` and `%prod` sections.
- In `%prod`, values that differ per environment (URLs, hosts, credentials) are `${VAR}` with no default, so a missing variable fails the start.
- Never commit a credential in a prod profile, not even a placeholder. `%test` may hold throwaway local credentials.
- A secret comes from the environment or a secret store. A mapping member that holds one is typed `Secret<T>`: its name stays out of `Config#getPropertyNames()`, its name and value stay out of the mapping's `toString`, and the programmatic `Config` API throws a `SecurityException` on it. Check that the project's Quarkus version has `Secret<T>`. A mapping that holds sensitive values declares no `toString` of its own.
- No production host is baked in as a default.

## Validated mappings

A rule that one key can express is a constraint on the mapping. Quarkus checks it at start and fails with `ConfigValidationException`; the `quarkus-hibernate-validator` extension must be present.

```java
@ConfigMapping(prefix = "orders.cache")
public interface OrderCacheConfig {
    @WithDefault("PT5M")
    @DurationMin(seconds = 1, message = ValidationKeyConstant.ORDERS_CACHE_TTL_INVALID)
    Duration ttl();

    @WithDefault("10")
    @Positive(message = ValidationKeyConstant.ORDERS_CACHE_MAX_RETRIES_INVALID)
    int maxRetries();
}
```

- A start-up bean (`@Startup`, a start observer) checks only rules that span several keys or depend on external state. It never re-checks one key by hand.
- A required key is not `Optional`: an `Optional` member accepts an absent key, so a missing key never fails it.
- A numeric or duration key that is passed on to an SDK has bounds (`@Min`/`@Max`/`@DurationMin`), so an operator typo cannot disable a timeout.

## One config API

- `@ConfigMapping` interfaces in `config/properties` are the only way the application reads configuration.
- No static `ConfigProvider.getConfig()` and no `@ConfigProperty` beside them.
- Jackson keys and the one customizer, and the rule that `config` never imports an adapter: `references/json-and-config.md`.

## Fail at start

- Required config is checked at start, not in the constructor of a lazy bean: otherwise the application starts and the first request fails.
- Each required setting has a refused-start test (`references/testing-and-build.md`).

## Build-time keys

Some properties are fixed at build time (`quarkus.otel.traces.sampler` is one; its `.arg` is a runtime property). An environment override of a build-time property in the pod has no effect. Check the config reference's build-time marker before documenting a key as an environment override.

## Third-party clients

A third-party client (`HttpClient`, a feature-flag SDK) is built once in a producer in `config/bean`, with a disposer, and adapters receive it. When config chooses between two adapters for one port, one producer returns the chosen one as the port type, so the choice is made in one place and adapters do not read the setting. That producer is a class named `*AdapterSelection` in `config/bean`, the only `config` class that may import adapters (`references/json-and-config.md`, section 5). When the adapter classes are beans themselves, mark each `@Typed(Impl.class)` (`jakarta.enterprise.inject.Typed`): it restricts the bean's types to the listed class plus `Object`, so the adapters are no candidates for the port type and injecting the port is not ambiguous.

## Avoid

- The same default in `@WithDefault` and in `${ENV:default}`.
- Literal placeholder credentials in a prod profile.
- Hand `if` checks for single-key rules.
- An unbounded interval key passed to an SDK.
- `ConfigProvider.getConfig()` beside `@ConfigMapping`.
- `Optional` for a required key.
- A default production host in the mapping.
