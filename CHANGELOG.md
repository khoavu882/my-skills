# Changelog

All notable changes are listed here. The version is the same in every manifest
(`.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`,
`.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json`); `node scripts/validate.mjs`
fails when they differ or when the current version has no heading below.

## 0.4.0

- Added the `web-ui` skill: build, change or review web user interfaces in the framework the repository already uses (view states, state placement, words on screen, a done checklist), with references for data, forms, visual and motion, accessibility, performance, testing, security, React, Vue, Svelte and Angular, and eval cases.

## 0.3.4

- `quarkus-rest-service`: added an API design reference (public ids and naming, request and response models, partial update, lists with an opaque cursor, idempotency keys, state-changing actions, errors and validation keys, events, versioning and contract checks, UUID v7 from one generator); merged lessons into the existing references (checks before the resource, error and log levels, stored data that breaks domain rules, tests and structure rules, renames); removed version numbers from the existing text in favour of "check the project's version"; added an eval case and adjusted three; the schema-version header rises only for a breaking change, together with the event's version.

## 0.3.3

- `quarkus-rest-service`: added outbound-client guidance (the default mapper and a status check for narrow contracts, mapper chain and priority, connection settings, connect plus read timeout versus a whole-call deadline, fault-tolerance defaults, blocking versus Uni, byte-identical bodies, span and metric URL check, startup with a missing URL, programmatic client, client testing options, traffic logging, when the JDK client fits); the skill text no longer pins a specific Quarkus version and tells the reader to check the project's own version; added an eval case.

## 0.3.2

- `quarkus-rest-service`: added a reference on one ObjectMapper and one Instant format, JSON columns, golden tests on the production mapper, config that never imports adapters, and when to rely on the OpenTelemetry extension versus a hand-written trace context; added an eval case.

## 0.3.1

- `system-diagrams`: added the architecture delta and dependency graph types (with a worked delta example), a plan line before drawing, a draw-or-not test, a "Left out:" line and a text alternative in the output, a rule to split before cutting and a cutting order for crowded diagrams, a rule for redrawing from an existing diagram, state-machine and event-model naming guidance, notes on text alternatives and dark mode per tool, and three eval cases.

## 0.3.0

- Added the `system-design` skill: pick the starting point apart from the architecture style, split a domain into bounded contexts, compare options, test the facts a design stands on and record the decision.
- Added the `system-diagrams` skill: choose, draw and check system diagrams as code (PlantUML, Mermaid, Structurizr DSL, D2).
- Added the `repo-guardrails` skill: turn repeated mistakes into checks that fail fast, proven on a real past mistake.
- `quarkus-rest-service`: a documentation fix round after a trial (transaction, self-call, violation path, request context, client status and validation wording; added driver, logging and CDI notes).

## 0.2.0

- `quarkus-rest-service`: new references for configuration, messaging and jobs, cache, outbound clients, and testing and build.
- Added domain model, entity, transaction, replica-read, claim, paging and schema rules (`class-structure.md`, `lookup-and-query.md`, `reactive-vs-imperative.md`).
- Corrected the violation `path` rule (list positions), the config validation rule, the missing-message-key logging, and the log level of retryable 502 and 503 answers; added a 401 kind, MapStruct as the default for new services, and an Avoid list per reference.
- Added eval cases for each new area.

## 0.1.0

- First release: plugin packaging for Claude Code, Codex CLI and Antigravity.
- Added the `quarkus-rest-service` skill.
