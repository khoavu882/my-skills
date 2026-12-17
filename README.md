# my-skills

A collection of [Agent Skills](https://agentskills.io/specification) that installs as a plugin in
three harnesses: Claude Code, OpenAI Codex CLI and Google Antigravity (`agy`). Each skill lives
once under `skills/<name>/`; every harness manifest points at that directory.

## Install

### Claude Code

```bash
claude plugin marketplace add khoavu882/my-skills
claude plugin install my-skills@khoavu882-skills
```

Inside a session the same steps are `/plugin marketplace add khoavu882/my-skills` and
`/plugin install my-skills@khoavu882-skills`. Skills are namespaced by the plugin, for example
`/my-skills:quarkus-rest-service`.

### Codex CLI

```bash
codex plugin marketplace add khoavu882/my-skills
codex plugin add my-skills@khoavu882-skills
```

Start a new session afterwards. The plugin can also be installed from the `/plugins` browser.

### Antigravity (`agy`)

```bash
agy plugin install https://github.com/khoavu882/my-skills
```

For a local checkout use `agy plugin install ./my-skills`. Check a checkout with
`agy plugin validate --strict ./my-skills`.

## Skills

| Skill | What it does |
| --- | --- |
| [`skills/quarkus-rest-service`](skills/quarkus-rest-service/SKILL.md) | Build, change or review Quarkus REST services: resources and use cases, entities and transactions, find/get/validate lookups, the error catalogue and exception mappers, message bundles, Bean Validation, MapStruct mapping, Kafka/outbox and jobs, cache, configuration, outbound clients, API design (resource ids, requests and responses, lists and cursors, idempotency, versioning, events), legacy envelopes and tests. |
| [`skills/system-design`](skills/system-design/SKILL.md) | Design or review the shape of a system or a change to one: pick the starting point (domain, data, contract, use case, state, events, load, failure) apart from the architecture style, split a domain into bounded contexts and aggregates when the domain is the hard part, compare options with trade-offs, test the facts the design stands on and record the decision. |
| [`skills/system-diagrams`](skills/system-diagrams/SKILL.md) | Choose, draw and check software system diagrams as code (PlantUML, Mermaid, Structurizr DSL, D2): system context, container, component, sequence, state, data, deployment, context map, event flow, topic map, architecture delta and dependency graph, one diagram per question at one level. |
| [`skills/repo-guardrails`](skills/repo-guardrails/SKILL.md) | Turn mistakes that keep coming back in a repository into checks that make the next change fail fast: architecture rules, types, lint or CI checks whose message names the fix, ratchets and behaviour tests, with agent or contributor docs only for judgement calls. |
| [`skills/web-ui`](skills/web-ui/SKILL.md) | Build, change or review web user interfaces in the framework the repository already uses (React, Vue, Svelte, Angular, web components or plain HTML): screens, forms, multi-step wizards, tables and lists, data fetching and view states, optimistic updates, design tokens and layout, motion, accessibility, performance, browser security and UI tests. |

## Layout

```
skills/<name>/            one canonical copy of each skill (SKILL.md, references/, evals/)
.claude-plugin/           Claude Code plugin.json and marketplace.json
.codex-plugin/            Codex plugin.json
.agents/plugins/          Codex marketplace.json
.antigravity-plugin/      Antigravity plugin.json
scripts/validate.mjs      manifest, version and frontmatter checks (also run in CI)
docs/HARNESSES.md         the format each harness uses, with sources
```

## Add a skill

1. Create `skills/<name>/SKILL.md`. The directory name is the skill name: lowercase letters, digits
   and single hyphens, at most 64 characters. Frontmatter needs `name` (equal to the directory) and
   `description` (1-1024 characters, say what it does and when to use it). Keep `SKILL.md` under 500
   lines and put detail in `references/`; put test prompts in `evals/evals.json` with a matching
   `skill_name`.
2. Add a row to the table above, linking `skills/<name>`.
3. Add a `CHANGELOG.md` entry and raise `version` in all four manifests to the same value. A new
   skill is a minor bump.
4. Run `node scripts/validate.mjs`. With the CLIs installed, also run
   `claude plugin validate .` and `agy plugin validate --strict .`.
5. Keep skills generic: no company, project, ticket or person names, internal hosts, local paths or
   secrets.

No manifest lists individual skills, so nothing else changes.

## License

[MIT](LICENSE)
