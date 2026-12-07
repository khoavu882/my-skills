# Sources

All pages were opened and read on the date the skill was written. "undated" = the page shows no publication date (living docs). OLD = published before 2022; used only for concepts that do not date, never for tool syntax.

## Architecture rules and fitness functions

| URL | Title | Date | OLD | Supports |
|---|---|---|---|---|
| https://www.archunit.org/userguide/html/000_Index.html | ArchUnit User Guide | undated | no | package and layer rules, `because`, `FreezingArchRule`, store creation in CI |
| https://github.com/TNG/ArchUnit/blob/main/archunit/src/main/java/com/tngtech/archunit/lang/syntax/elements/ClassesThat.java | ArchUnit source, ClassesThat | undated | no | `resideOutsideOfPackage` predicate |
| https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md | dependency-cruiser rules reference | undated | no | forbidden rules, severity default `warn` |
| https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-tutorial.md | dependency-cruiser rules tutorial | undated | no | rule `comment` naming the alternative |
| https://github.com/sverweij/dependency-cruiser/blob/main/doc/cli.md | dependency-cruiser CLI | undated | no | `--baseline`, `--ignore-known` |
| https://github.com/sverweij/dependency-cruiser/blob/main/doc/faq.md | dependency-cruiser FAQ | undated | no | CommonJS and dynamic imports with literal paths are detected |
| https://github.com/import-linter/import-linter/blob/main/docs/contract_types/protected.md | import-linter, Protected contract | undated | no | `protected_modules`, `allowed_importers`, descendants, direct imports only |
| https://github.com/import-linter/import-linter/blob/main/docs/contract_types/index.md | import-linter, Contract types | undated | no | `broken_contract_guidance` shown below the built-in message; `ignore_imports` |
| https://github.com/import-linter/import-linter/blob/main/docs/contract_types/forbidden.md | import-linter, Forbidden contract | undated | no | forbidden contract blocks only the listed source modules |
| https://github.com/import-linter/import-linter/blob/main/docs/contract_types/layers.md | import-linter, Layers contract | undated | no | layers contract |
| https://docs.oracle.com/javase/specs/jls/se21/html/jls-6.html | Java Language Specification SE 21, 6.6.1 | undated | no | package access is limited to the exact package; public classes in non-exported packages are not accessible from other modules |
| https://docs.gradle.org/current/userguide/java_library_plugin.html | Gradle, Java Library plugin | undated | no | `implementation` dependencies do not leak into consumers' compile classpath; no way to declare which packages are the public API |
| https://www.thoughtworks.com/insights/articles/fitness-function-driven-development | Fitness function-driven development | 2019-01-11 | no | fitness functions measure closeness to an architectural aim (context for the sibling link) |

## Lint and static analysis

| URL | Title | Date | OLD | Supports |
|---|---|---|---|---|
| https://eslint.org/docs/latest/extend/custom-rules | ESLint, Custom Rules | undated | no | `context.report`, `messageId`, `fix`, `suggest`, `meta.fixable`, `meta.hasSuggestions` |
| https://eslint.org/docs/latest/rules/no-restricted-imports | ESLint, no-restricted-imports | undated | no | `paths`/`patterns` with `message`; message appended to default |
| https://eslint.org/docs/latest/rules/no-restricted-syntax | ESLint, no-restricted-syntax | undated | no | selector + `message` |
| https://eslint.org/docs/latest/extend/selectors | ESLint, Selectors | undated | no | nested attribute selectors |
| https://eslint.org/docs/latest/use/configure/rules | ESLint, Configure Rules | undated | no | severities; `--` descriptions in disable comments |
| https://eslint.org/docs/latest/use/configure/configuration-files | ESLint, Configuration Files | undated | no | `linterOptions.reportUnusedDisableDirectives`; `ignores` next to other keys applies to that object only |
| https://docs.semgrep.dev/writing-rules/rule-syntax | Semgrep, Rule syntax | undated | no | required keys, severities, message should say why and how to remediate |
| https://docs.semgrep.dev/writing-rules/autofix | Semgrep, Autofix | undated | no | `fix:`, `--autofix --dryrun` |
| https://docs.semgrep.dev/writing-rules/pattern-syntax | Semgrep, Pattern syntax | undated | no | `(...)` matches zero or more arguments; `($X)` matches a single one |
| https://checkstyle.org/checks/regexp/regexpsinglelinejava.html | Checkstyle, RegexpSinglelineJava | undated | no | `format`, `ignoreComments`, `message` |
| https://checkstyle.org/checks/imports/illegalimport.html | Checkstyle, IllegalImport | undated | no | bans by package or class; no message property |
| https://raw.githubusercontent.com/google/error-prone/master/check_api/src/main/java/com/google/errorprone/bugpatterns/BugChecker.java | Error Prone, BugChecker.java | undated | no | custom checks extend `BugChecker`; description with message and fix |
| https://errorprone.info/docs/patching | Error Prone, Patching | undated | no | `-XepPatchChecks`, `-XepPatchLocation` |

## Ratchets and baselines

| URL | Title | Date | OLD | Supports |
|---|---|---|---|---|
| https://eslint.org/docs/latest/use/suppressions | ESLint, Bulk Suppressions | undated | no | `--suppress-all`, `--suppress-rule`, `eslint-suppressions.json`, error rules only, prune |
| https://phenomnomnominal.github.io/betterer/docs/running-betterer | Betterer, Running | undated | no | fails when worse; `betterer ci` fails on any difference |
| https://phenomnomnominal.github.io/betterer/docs/results-file | Betterer, Results file | undated | no | results file committed with the code |
| https://phenomnomnominal.github.io/betterer/docs/regexp-test | Betterer, RegExp test | undated | no | remove a pattern gradually |
| https://phpstan.org/user-guide/baseline | PHPStan, Baseline | undated | no | `--generate-baseline`, per-file `count` |
| https://psalm.dev/docs/running_psalm/dealing_with_code_issues/ | Psalm, Dealing with code issues | undated | no | `--update-baseline` removes fixed issues, never adds |
| https://detekt.dev/docs/introduction/baseline/ | detekt, Baseline | undated | no | only new findings reported |
| https://developer.android.com/studio/write/lint | Android lint | undated | no | baseline so only new issues are reported |
| https://docs.sonarsource.com/sonarqube-server/user-guide/about-new-code/ | SonarQube, About new code | undated | no | new code definitions |
| https://docs.sonarsource.com/sonarqube-server/quality-standards-administration/managing-quality-gates/introduction-to-quality-gates | SonarQube, Quality gates | undated | no | default gate conditions on new code |

## Test quality

| URL | Title | Date | OLD | Supports |
|---|---|---|---|---|
| https://pitest.org/quickstart/basic_concepts/ | PIT, Basic concepts | undated | no | a good test suite fails when a mutant is present |
| https://pitest.org/quickstart/maven/ | PIT, Maven quick start | undated | no | `mutationThreshold`, `withHistory` |
| https://stryker-mutator.io/docs/stryker-js/configuration/ | StrykerJS, Configuration | undated | no | `thresholds` with `break` (exit code 1), all-or-nothing, `incremental` |
| https://stryker-mutator.io/docs/stryker-js/incremental/ | StrykerJS, Incremental | undated | no | re-test only changed code |
| https://stryker-mutator.io/docs/stryker-js/disable-mutants/ | StrykerJS, Disable mutants | undated | no | disable comment with a reason; equivalent mutants |
| https://abseil.io/resources/swe-book/html/ch12.html | Software Engineering at Google, ch. 12 | undated | no | brittle tests; test via public APIs; state over interactions |
| https://martinfowler.com/articles/mocksArentStubs.html | Mocks Aren't Stubs (Martin Fowler) | 2007-01-02 | yes | classical vs mockist styles; coupling to implementation (concept) |
| https://testdesiderata.com/ | Test Desiderata | undated | no | behavioral and structure-insensitive tests |
| https://martinfowler.com/bliki/TestCoverage.html | Test Coverage (Martin Fowler) | 2012-04-17 | yes | coverage is not a measure of test quality (concept) |

## Exceptions and instruction files

| URL | Title | Date | OLD | Supports |
|---|---|---|---|---|
| https://eslint-community.github.io/eslint-plugin-eslint-comments/rules/require-description.html | eslint-comments, require-description | undated | no | descriptions required on directive comments |
| https://jeremylong.github.io/DependencyCheck/general/suppression.html | OWASP dependency-check, Suppression | undated | no | `until` expiry, `<notes>` reason |
| https://trivy.dev/latest/docs/configuration/filtering/ | Trivy, Filtering | undated | no | `.trivyignore` `exp:` dates |
| https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository | GitHub Docs, Removing sensitive data from a repository | undated | no | revoke or rotate a committed secret first |
| https://agents.md/ | AGENTS.md | undated | no | instruction-file convention; nearest file wins |
| https://code.claude.com/docs/en/memory | Claude Code, memory | undated | no | instruction files are context, not enforced configuration; add a rule after a repeated mistake |
