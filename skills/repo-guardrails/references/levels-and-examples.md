# Levels and worked examples

Each level below has: what it prevents, how to tell it fits, and examples. Examples use a neutral shop domain (`orders`, `payments`, `inventory`). Tool syntax matches the tool's official docs at the time of writing; check the version the repository pins before copying, because option names move.

## Level 1: architecture (the wrong thing cannot be expressed)

Fits when the mistake exists because the code offers it: two ways to do one task, a mutable value with several writers, an internal type that is public, a list that must be kept in sync by hand.

Moves that remove the mistake:
- **One owner per piece of state.** If both `OrderService` and `CheckoutController` set `order.status`, make the status change a method on the order that only its owner calls; delete the other writer.
- **One supported way per task.** If there are two HTTP clients, two money formatters or two retry helpers, pick one, migrate callers, delete the other. Old code that stays is old code that gets copied.
- **Hide internals.** Do not export what callers must not use: a module that is not re-exported from the package entry point or `exports` map (JS/TS); a leading underscore plus no re-export (Python, convention only, so pair it with a level-2b check). In Java, package-private hides a class only outside its exact package, so it cannot hide `orders.internal` from `orders.api`. Use a unit the compiler enforces instead: a Java module whose `module-info.java` exports only the API package, or two build modules. With Gradle, put the internals in their own module (`orders-internal`), let the API module depend on it through `implementation` (not `api`), and give no other module a dependency on `orders-internal`; an `implementation` dependency does not reach consumers' compile classpath, so `payments` sees `orders.api` and fails to compile against `orders.internal`. One build module cannot do this alone: Gradle does not let you declare which of its packages are public. Where neither fits, go to level 2b.
- **One source of truth.** A list of event names kept in three files becomes one definition that the others are generated or derived from.
- **Delete dead code** that shows the wrong way; agents and people copy what they find nearby.

Why a level-1 move can fail: the change is too large for now, another team owns the code, or the language cannot hide the thing. Then go to level 2.

## Level 2a: types (the bad state cannot be written)

Fits when the mistake is a value or state that the type system can rule out:
- An amount and a quantity both typed as a plain number get swapped: give each its own type (`Money`, `Quantity`).
- An order can be "shipped" without a tracking number: model each state as its own variant that carries exactly its data, so a shipped order without tracking does not compile.
- Ids of different entities mixed up: one id type per entity.
- A guarded field set from anywhere: no public setter, construction through a factory that validates.

Why it can fail: the language is dynamically typed or the value crosses a boundary (JSON, database) where types are erased. Validate at that boundary and add a level-2b check for the places that bypass it.

## Level 2b: lint, architecture test, dependency rule, CI check

Fits when the mistake is visible in source or config. The error message names the replacement (see `writing-checks-that-teach.md`).

### JVM: architecture test (ArchUnit)

Keep `orders.internal` private to `orders`:

```java
@ArchTest
static final ArchRule ordersInternalStaysInside =
    noClasses().that().resideOutsideOfPackage("..orders..")
        .should().dependOnClassesThat().resideInAPackage("..orders.internal..");
```

The guide shows the package-dependency form `noClasses().that().resideInAPackage(..).should().dependOnClassesThat().resideInAPackage(..)` and layer checks with `layeredArchitecture()`. A rule can carry `.because("...")` so the failure explains itself; put the replacement there ("use `orders.api.OrderQueries`"). `resideOutsideOfPackage` is part of the `ClassesThat` API; check it against the ArchUnit version in use.

### JVM: text pattern (Checkstyle)

Ban a deprecated helper with a message that names its replacement:

```xml
<module name="TreeWalker">
  <module name="RegexpSinglelineJava">
    <property name="format" value="LegacyMoney\.format\("/>
    <property name="ignoreComments" value="true"/>
    <property name="message" value="LegacyMoney.format is retired; use MoneyFormatter.format (payments.money)."/>
  </module>
</module>
```

`IllegalImport` bans packages or classes by name but has no custom message property, so prefer `RegexpSinglelineJava` or an architecture test when the message matters. Error Prone is the option when the check needs types rather than text: a custom check extends `BugChecker`, and a description can carry a message and a suggested fix.

### JS/TS: restricted imports and syntax (ESLint core rules)

```js
// eslint.config.js
const legacyMoney = { name: "legacy-money", message: "Use formatMoney from src/payments/money instead." };

export default [
  {
    rules: {
      "no-restricted-imports": ["error", {
        paths: [legacyMoney],
        patterns: [{ group: ["**/orders/internal", "**/orders/internal/**"], message: "Import from src/orders (its public entry) instead." }]
      }],
      "no-restricted-syntax": ["error", {
        selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
        message: "Use clock.now() from src/shared/clock so tests can control time."
      }]
    }
  },
  {
    // the owner may import its own internals; a later object replaces the rule's options, so repeat the paths ban
    files: ["src/orders/**"],
    rules: { "no-restricted-imports": ["error", { paths: [legacyMoney] }] }
  }
];
```

The custom message of `no-restricted-imports` is appended to the rule's default text. The two patterns catch the folder's index (`../orders/internal`) and any file below it, including alias paths such as `@/orders/internal/repo`. The second object lets the owner (`src/orders/**`) import its own internals. For a file matched by both objects, the later object's `no-restricted-imports` options replace the earlier ones rather than merge, so the override repeats the `legacy-money` ban; `no-restricted-syntax` is untouched and applies everywhere. `src/orders-archive` does not match the override and stays checked. The rule sees static `import` and `export ... from` only, not `require()` or dynamic `import()`; for CommonJS or lazy-loaded code use the dependency-cruiser rule below, which also follows `require()` and dynamic imports with literal paths. For a check that needs logic, write a custom rule; it reports through `context.report` with a `messageId`, and can offer `fix` (needs `meta.fixable`) or `suggest` (needs `meta.hasSuggestions`).

### JS/TS: dependency rules across the tree (dependency-cruiser)

```json
{
  "forbidden": [
    {
      "name": "orders-internal-is-private",
      "comment": "orders/internal is private to orders. Import from src/orders/index.ts instead.",
      "severity": "error",
      "from": { "pathNot": "^src/orders/" },
      "to": { "path": "^src/orders/internal/" }
    }
  ]
}
```

Only `error` severity makes the error reporters exit non-zero; the default severity is `warn`.

### Python: import contracts (import-linter)

```ini
[importlinter]
root_package = shop

[importlinter:contract:orders-internal-private]
name = Only orders may import orders.internal
type = protected
protected_modules =
    shop.orders.internal
allowed_importers =
    shop.orders
broken_contract_guidance =
    orders.internal is private to orders. Import from shop.orders.api instead.
ignore_imports =
    # guardrail-exception: reporting has no orders API yet; expires 2027-03-31; approved by orders-owners
    shop.reporting.views -> shop.orders.internal.models
```

A `protected` contract allows only the listed importers (and, by default, their descendants), so a new `shop.shipping` is caught too; a `forbidden` contract would block only the source modules it names. It checks direct imports. `broken_contract_guidance` is printed below the built-in message. A `layers` contract enforces that higher layers may import lower ones and not the reverse. Each `ignore_imports` entry is an exception: put its reason, expiry and approver on a whole comment line directly above it, as shown. In an INI file, Python's `configparser` (which import-linter uses) keeps a trailing `# ...` as part of the entry text but drops a whole comment line; see `writing-checks-that-teach.md`.

### Any language: a rule with a teaching message (Semgrep)

```yaml
rules:
  - id: no-legacy-money-format
    languages: [python]
    severity: MEDIUM
    message: legacy_format_money is retired. Use payments.money.format_money, which rounds per currency.
    pattern: legacy_format_money(...)
```

A rule needs `id`, `message`, `severity`, `languages` and one of `pattern`, `patterns`, `pattern-either`, `pattern-regex`; the docs ask the message to say why it matched and how to fix it. `(...)` matches any number of arguments; `($X)` would match one-argument calls only. There is no `fix:` here on purpose: the replacement needs an import the rule cannot add, so an autofix would leave an undefined name. Add `fix:` only when the replacement needs nothing else, and preview it with `--autofix --dryrun`.

### No tooling: a CI script

When the repository has no linter or architecture-test library, a short script in the existing CI job is the cheapest working check. It must print the file, the line and the replacement, exit non-zero on a new occurrence, and fail loudly (not pass) when it cannot look. This one is also a ratchet: a committed file holds the number of calls still allowed.

```sh
#!/bin/sh
# check-legacy-money.sh: same command locally and in CI. Fails when a change adds a call.
baseline=scripts/legacy-money.baseline   # committed count of calls still allowed
[ -d src ] || { echo "check-legacy-money: no src/ here; run from the repository root"; exit 2; }
allowed=$(cat "$baseline") || exit 2
case $allowed in ''|*[!0-9]*) echo "check-legacy-money: $baseline must hold a number"; exit 2 ;; esac
hits=$(grep -rnE --include='*.py' '(^|[^A-Za-z0-9_])legacy_format_money\(' src \
  | grep -v '^src/payments/legacy_money\.py:' \
  | grep -vE '^[^:]+:[0-9]+:[[:space:]]*#')
count=$(printf '%s' "$hits" | grep -c .)
if [ "$count" -gt "$allowed" ]; then
  printf '%s\n' "$hits"
  echo "legacy_format_money is retired: use payments.money.format_money instead ($count calls, $allowed allowed)."
  exit 1
fi
if [ "$count" -lt "$allowed" ]; then
  echo "Calls fell to $count: write $count into $baseline in this change."
  exit 1
fi
```

It skips the module that defines the helper (`src/payments/legacy_money.py`) and whole-line comments, and counts `module.legacy_format_money(` calls too. Start the baseline at today's count; with a baseline of `0` it is a plain ban. Prove it red by adding one call to a scratch copy, and green on the current tree.

Wire it into the existing verify task (for example a `check` target in the Makefile or a script in `package.json`) so nobody has to remember it. Move to a real tool when the script holds more than a handful of patterns or needs to understand syntax.

## Level 3: behaviour tests

Fits when the mistake is a wrong result rather than a wrong shape: a refund that double-counts, a stock reservation that leaks.

- Test through the public entry point and assert on the outcome (state, response, emitted event), not on which internal method was called. A test that checks interactions breaks when internals change and can still pass when the result is wrong.
- Sources differ on mocks: the classical style prefers real collaborators and state checks, the mockist style isolates each unit with doubles. Default here: real objects where they are fast and deterministic, doubles at slow or external boundaries, because tests coupled to internal calls are more likely to break when the implementation changes.
- Find tests that pass when behaviour breaks with mutation testing: the tool changes the code (flips a condition, removes a call, returns empty) and reruns the tests; a surviving change points to a missing or weak assertion. Line coverage alone does not show this.
  - JVM: PIT. `mutationThreshold` fails the build when the mutation score drops below a percentage; `withHistory` enables incremental analysis.
  - JS/TS: StrykerJS. `"thresholds": { "high": 80, "low": 60, "break": 50 }`: only `break` fails the run (exit code 1); all three values are given together; `"incremental": true` re-tests only what changed.
- Start mutation testing on the changed code or one module, not the whole repository; equivalent mutants (changes that do not alter behaviour) make 100 percent unreachable.
- Delete a test that cannot fail, or rewrite it to assert the behaviour; a red test that guards nothing teaches people to ignore red.

## Level 4: docs and agent rules

Fits only for judgement calls: naming tone, when an abstraction pays off, how much to split a change. Write one short rule with one good and one bad example in the file the repository already uses (`AGENTS.md`, `CLAUDE.md`, a contributing guide). Agent instruction files are context the agent reads, not enforcement; for anything detectable, use a higher level and keep the docs line only as a pointer to it.

## Sources

- https://www.archunit.org/userguide/html/000_Index.html (ArchUnit User Guide; undated)
- https://github.com/TNG/ArchUnit/blob/main/archunit/src/main/java/com/tngtech/archunit/lang/syntax/elements/ClassesThat.java (ArchUnit source, ClassesThat; undated)
- https://checkstyle.org/checks/regexp/regexpsinglelinejava.html (Checkstyle RegexpSinglelineJava; undated)
- https://checkstyle.org/checks/imports/illegalimport.html (Checkstyle IllegalImport; undated)
- https://raw.githubusercontent.com/google/error-prone/master/check_api/src/main/java/com/google/errorprone/bugpatterns/BugChecker.java (Error Prone BugChecker source; undated)
- https://eslint.org/docs/latest/rules/no-restricted-imports (ESLint; undated)
- https://eslint.org/docs/latest/rules/no-restricted-syntax (ESLint; undated)
- https://eslint.org/docs/latest/extend/custom-rules (ESLint custom rules; undated)
- https://eslint.org/docs/latest/extend/selectors (ESLint selectors, nested attributes; undated)
- https://eslint.org/docs/latest/use/configure/configuration-files (ESLint configuration files, non-global `ignores`; undated)
- https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md and .../rules-tutorial.md (dependency-cruiser; undated)
- https://github.com/sverweij/dependency-cruiser/blob/main/doc/faq.md (dependency-cruiser FAQ: CommonJS and dynamic imports; undated)
- https://github.com/import-linter/import-linter/blob/main/docs/contract_types/protected.md, .../index.md, .../forbidden.md and .../layers.md (import-linter; undated)
- https://docs.oracle.com/javase/specs/jls/se21/html/jls-6.html (Java Language Specification SE 21, 6.6.1 Determining Accessibility; undated)
- https://docs.gradle.org/current/userguide/java_library_plugin.html (Gradle, Java Library plugin, API and implementation separation, no public-package declaration; undated)
- https://docs.semgrep.dev/writing-rules/rule-syntax, https://docs.semgrep.dev/writing-rules/pattern-syntax and https://docs.semgrep.dev/writing-rules/autofix (Semgrep; undated)
- https://pitest.org/quickstart/maven/ and https://pitest.org/quickstart/basic_concepts/ (PIT; undated)
- https://stryker-mutator.io/docs/stryker-js/configuration/ and .../incremental/ (StrykerJS; undated)
- https://abseil.io/resources/swe-book/html/ch12.html (Software Engineering at Google, ch. 12 Unit Testing; undated)
- https://martinfowler.com/articles/mocksArentStubs.html (Mocks Aren't Stubs, Martin Fowler; 2007-01-02; OLD, concept only)
- https://testdesiderata.com/ (Test Desiderata: behavioral, structure-insensitive; undated)
- https://martinfowler.com/bliki/TestCoverage.html (Test Coverage, Martin Fowler; 2012-04-17; OLD, concept only)
- https://code.claude.com/docs/en/memory (Claude Code memory docs; undated)
- https://agents.md/ (AGENTS.md; undated)
