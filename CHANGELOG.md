# Changelog

All notable changes are listed here. The version is the same in every manifest
(`.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`,
`.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json`); `node scripts/validate.mjs`
fails when they differ or when the current version has no heading below.

## 0.2.0

- `quarkus-rest-service`: new references for configuration, messaging and jobs, cache, outbound clients, and testing and build.
- Added domain model, entity, transaction, replica-read, claim, paging and schema rules (`class-structure.md`, `lookup-and-query.md`, `reactive-vs-imperative.md`).
- Corrected the violation `path` rule (list positions), the config validation rule, the missing-message-key logging, and the log level of retryable 502 and 503 answers; added a 401 kind, MapStruct as the default for new services, and an Avoid list per reference.
- Added eval cases for each new area.

## 0.1.0

- First release: plugin packaging for Claude Code, Codex CLI and Antigravity.
- Added the `quarkus-rest-service` skill.
