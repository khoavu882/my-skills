# Harness packaging formats

Checked on 2026-12-07 against the vendor docs below and the installed CLIs (Claude Code 2.1.332,
codex-cli 0.172.0, agy 1.5.22). Formats change; re-check the linked page before relying on a detail.

All three harnesses read the same skill format: a directory `<name>/SKILL.md` with YAML frontmatter
(`name`, `description`), optional `scripts/`, `references/`, `assets/` ([Agent Skills specification](https://agentskills.io/specification)).
This repository keeps one copy under `skills/<name>/`; no manifest lists skills one by one.

## Claude Code

| Item | Value |
| --- | --- |
| Plugin manifest | `.claude-plugin/plugin.json`; only `name` is required. Skills default to `skills/<name>/SKILL.md` at the plugin root, so no `skills` key is set. |
| Marketplace | `.claude-plugin/marketplace.json` with `name`, `owner`, `plugins[]`; each entry needs `name` and `source`. Here `source` is `"./"`, the repository root. |
| Entry name = manifest name | Required to be equal (otherwise installs by name fail). |
| Install | `claude plugin marketplace add khoavu882/my-skills`, then `claude plugin install my-skills@khoavu882-skills` |
| Validate | `claude plugin validate .` (checks the manifest, the marketplace entries and the skills) |
| Sources | [Create a marketplace](https://code.claude.com/docs/en/plugin-marketplaces), [Plugin manifest reference](https://code.claude.com/docs/en/plugins-reference) |

## OpenAI Codex CLI

| Item | Value |
| --- | --- |
| Plugin manifest | `.codex-plugin/plugin.json` (compatibility manifest) with `"skills": "./skills/"` and an `interface` block for the listing. The page names a root `plugin.json` ([Agent Plugins](https://agent-plugins.org/specification)) as the portable entry point for new packages and keeps `.codex-plugin/plugin.json` supported as a fallback; this repo uses the fallback because the repositories in the table below ship it and it needs no extra root file. |
| Marketplace | `$REPO_ROOT/.agents/plugins/marketplace.json`: `name`, `interface.displayName`, `plugins[]` with `source: {source: "local", path: "./"}`, `policy.installation`, `policy.authentication`, `category`. `.claude-plugin/marketplace.json` is documented as legacy-compatible; the dedicated file is used so each harness has its own. |
| Install | `codex plugin marketplace add khoavu882/my-skills`, then `codex plugin add my-skills@khoavu882-skills` (or `/plugins` in the TUI); start a new session |
| Direct skills | Without a plugin, Codex scans `.agents/skills` from the working directory up to the repo root and `$HOME/.agents/skills`. Plugins are the documented way to distribute beyond one repository. |
| Validate | No validator command exists in `codex plugin`. Check by adding the marketplace to a throwaway `CODEX_HOME` and running `codex plugin list` / `codex plugin add`. |
| Sources | [Build plugins](https://developers.openai.com/codex/plugins/build), [Plugins](https://learn.chatgpt.com/docs/plugins), [Build skills](https://learn.chatgpt.com/docs/build-skills) |

## Google Antigravity (`agy`)

| Item | Value |
| --- | --- |
| Plugin manifest | `.antigravity-plugin/plugin.json` (takes precedence over a root `plugin.json`). Schema is closed (`additionalProperties: false`); `name` (kebab-case) is required, `skills` (extra directories) is optional. The marketplace listing additionally needs `displayName`, `description`, `version`, `logo`, `author`; this repo sets all but `logo`. Skills default to `skills/<name>/SKILL.md`, and the frontmatter `name` must equal the directory. |
| Marketplace | Antigravity publishes through its own catalogues (`antigravity-plugins-official`, `antigravity-plugins-partners`) by partner intake. No `marketplace.json` for a self-hosted repo is documented, so none is added. |
| Install | `agy plugin install https://github.com/khoavu882/my-skills` (GitHub URL) or `agy plugin install ./my-skills` (local directory) |
| Validate | `agy plugin validate --strict .` |
| Sources | [Build plugins](https://antigravity.google/docs/build-plugins/), [Plugins (CLI)](https://antigravity.google/docs/plugins?tab=cli) |

## Verified here

- `claude plugin validate .` passes for the plugin and for the marketplace; a marketplace added from the local directory into a throwaway `CLAUDE_CONFIG_DIR` installs `my-skills@khoavu882-skills` 0.1.0 and lists the skill.
- `agy plugin validate --strict .` passes (one note: no `logo`).
- `codex plugin marketplace add <this directory>` with a throwaway `CODEX_HOME` finds `.agents/plugins/marketplace.json`, and `codex plugin add my-skills@khoavu882-skills` installs version 0.1.0.
- Not verified: installing from the GitHub URL in each harness (needs the repository pushed), and `agy plugin install` (it writes to the user's Antigravity configuration).

## Learned from

| Repo or doc | What they do | Adopted? |
| --- | --- | --- |
| [Agent Skills specification](https://agentskills.io/specification) | `SKILL.md` frontmatter: `name` (1-64 chars, `a-z0-9-`, equals the directory), `description` (1-1024), optional `license`, `compatibility`, `metadata`, `allowed-tools`; body under 500 lines; `scripts/`, `references/`, `assets/`; `skills-ref validate`. | Yes: the frontmatter rules are enforced by `scripts/validate.mjs`. `skills-ref` is not used; the script has no dependencies. |
| [anthropics/skills](https://github.com/anthropics/skills) (clone read at commit b29e7cf, 2026-07-24) | Skills under `skills/<name>/`; `spec/` only points to agentskills.io; `template/SKILL.md` has `name` and `description`; one `.claude-plugin/marketplace.json` whose entries use `source: "./"`, `strict: false` and an explicit `skills` list; no `plugin.json`, no CI. | Partly: `skills/<name>/` and the minimal template. No: the explicit per-skill list (extra edit per new skill; the default `skills/` scan already finds every skill) and `strict: false`. |
| [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | `.claude-plugin/{plugin,marketplace}.json`, `.codex-plugin/plugin.json`, `.agents/plugins/marketplace.json`, a root `plugin.json` (Agent Plugins), root `skills/`; same version string in every manifest (0.6.19); a workflow runs `validate-skills.js` and `validate-versions.js`. | Yes: manifest names and locations, root `skills/`, version lockstep and the validation workflow (as one script). No: the root `plugin.json` (a fifth manifest to keep in sync; Codex still supports the `.codex-plugin` fallback and `agy` reads `.antigravity-plugin`), and `source: {github}` in the Claude marketplace (`"./"` also works for a local add). |
| [mvanhorn/last30days-skill](https://github.com/mvanhorn/last30days-skill) | Same Claude and Codex trio with `skills: "./skills/"` in the Codex manifest, marketplace `source: "./"`, a `CHANGELOG.md`, a changelog-guard workflow and release workflows; also a `.grok-plugin` directory. | Yes: `source: "./"`, `CHANGELOG.md` with a heading per version (checked by the script). No: release, guard and security workflows (more than a skills repo needs) and the Grok manifests (not a target). |
| [openai/plugins](https://github.com/openai/plugins) | `.agents/plugins/marketplace.json` at the root; each plugin has `.codex-plugin/plugin.json`. | Yes: the Codex marketplace location. |
| [openai/skills](https://github.com/openai/skills) | Marked deprecated in its README in favour of openai/plugins; skills under `skills/.curated`, installed by `$skill-installer`. | No: deprecated, and it does not use a plugin manifest. |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) (tree listing only) | Skill content placed under `.agents/skills/<name>/` in the repository. | No: a per-harness copy of the skill; this repo keeps one copy. |
| [garrytan/gstack](https://github.com/garrytan/gstack) (tree listing only) | `.claude-plugin/marketplace.json` and a large set of CI workflows (evals, audits, qualification). | No: far beyond a skills repository's needs. |
| [khoavu882/do-flow](https://github.com/khoavu882/do-flow) (the author's own package) | Per-harness manifest directories: `.claude-plugin`, `.codex-plugin`, `.antigravity-plugin`, `.plugin`; skills referenced from each manifest by path. | Yes for the manifest directory names, which the docs confirm. No for the Codex marketplace inside `.codex-plugin/`: the Codex docs and CLI use `.agents/plugins/marketplace.json`. |
