# Mining recurring mistakes

Goal: a short list of mistake classes, each with at least two located occurrences, ranked by how often they recur and what they cost. Evidence first; opinions about what "people always do" are leads, not occurrences.

## Where to look

| Source | What to pull | Example commands (adapt to the repository) |
|---|---|---|
| Reverts and fix-ups | commits that undo or patch a recent change | `git log --oneline -i --grep='revert' --since='6 months ago'`; `git log --oneline -i --grep='fix' --since='3 months ago'` |
| A pattern's history | when a banned call or import was added and removed again | `git log -S 'legacy_format_money(' --oneline` (commits that changed the number of occurrences) |
| Review comments | the same correction written on several pull requests | the code host's CLI or API; search comment text for "use X instead", "we don't", "again" |
| Agent and contributor instruction files | rules written after a mistake (`AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, nested per-package files) | each rule is a candidate class; ask whether it was broken since it was written |
| Code comments that explain a workaround | "do not call X here", "must stay in sync with", "keep this list in the same order as" | `grep -rnE 'do not|must stay in sync|keep in sync|same order as' src/` |
| Incidents and bug reports | root causes that name a code pattern | issue titles and postmortem action items |
| Agent sessions | the same correction given to an agent more than once | session notes or transcripts the team keeps, if any |

Read only what the user can share. Do not mine private notes, chat history or personal files unless the user points to them.

## Grouping

- **One class = one wrong thing + one right replacement.** "Calls `LegacyMoney.format` instead of `MoneyFormatter.format`" is a class. "Money bugs" is a theme; split it.
- **Name the class by the code**, not by the person or the incident.
- **Merge** occurrences that the same check would catch. **Split** a class when two different checks are needed.
- **Hand-synced lists** ("add the event here and in three other places") are one class each; their fix is usually level 1 (one source of truth).

## Threshold and ranking

- A class counts at **two occurrences**. One occurrence is a one-off: fix it, do not build a check, note it so a second occurrence is recognised.
- **High cost overrides the count.** One leaked secret or one loss of data justifies proposing a check now. For a leaked credential, revoke or rotate it first: removing it in a later commit leaves it in the earlier ones, so the cleanup alone does not make it safe.
- A rule already written down that is broken again counts as a **repeat** at once: the docs level has failed for it. Move it up a level.
- Rank by recurrence first, then cost (money, data, security, outage time, review time), then cheapness of the fix. Present the top few; a long list of checks proposed at once is rarely approved and rarely maintained.

## What not to count

- Style preferences that a formatter already handles: configure the formatter instead.
- Mistakes in code that is about to be deleted.
- Judgement calls (is this name clear, is this split right). Keep them for the docs level with an example.
- A "mistake" that was a deliberate, approved exception. Check for a reason comment before counting it.

## When asked to "enforce everything at once"

Push back. Ask for (or collect) the evidence, rank by frequency and cost, propose the top classes with their levels, and wait for approval. Each check carries upkeep and false positives; a check nobody maintains is turned off within months and teaches that checks can be ignored.

## Disagreement noted

One agent-tool doc suggests adding a line to the agent instruction file when the agent makes the same mistake a second time. This skill takes a different default: at the second occurrence, go to the highest level that can enforce the rule, and use the instruction file only for judgement calls, because instruction files are context and not enforcement (the same doc says so).

## Sources

- https://code.claude.com/docs/en/memory (Claude Code memory docs: instruction files are context, not enforced; when to add a rule; undated)
- https://agents.md/ (AGENTS.md convention; undated)
- https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository (GitHub Docs, Removing sensitive data from a repository: revoke or rotate a committed secret first; undated)
