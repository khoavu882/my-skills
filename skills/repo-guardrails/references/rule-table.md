# The rule table

One table pairs every recurring-mistake rule with what enforces it. It makes unenforced rules visible, so they can be moved up a level or dropped. Keep it in the repository next to the checks (for example `docs/guardrails.md`, or a section of the contributing guide); follow the repository's own docs layout.

## Format

| Rule | Level | Enforced by | Message names | Proof (red on) | Baseline | Exceptions | Owner | Last reviewed |
|---|---|---|---|---|---|---|---|---|
| Only `orders` imports `orders.internal` | 2b architecture test | `OrdersArchitectureTest.ordersInternalStaysInside` (runs in `./gradlew check`) | `OrderQueries` in `orders.api` | commit `abc1234`, fixture `ArchFixtures.LeakyImport` | none | none | orders team | 2026-06-30 |
| No `legacy_format_money` | 2b lint, ratchet | Semgrep `no-legacy-money-format` (runs in `make lint`) | `payments.money.format_money` | commit `def5678` | 14 (was 31) | 1, expires 2026-09-30, approved by payments team | payments team | 2026-06-30 |
| An order's status changes only through `Order.transition` | 1 architecture | no setter on `status`; old `OrderStatusUpdater` deleted | n/a (cannot be written) | n/a | n/a | n/a | orders team | 2026-06-30 |
| Names of public API fields read as nouns | 4 docs | `CONTRIBUTING.md#naming` (judgement call) | n/a | n/a | n/a | n/a | API reviewers | 2026-06-30 |

Column rules:
- **Enforced by** names the exact check and the command that runs it. "Reviewers" is not enforcement; it is level 4.
- **Proof** points to the real past mistake the check failed on. "Not yet run" is allowed in a proposal, never in a merged row.
- **Baseline** shows the current count and the count when the ratchet started, so progress is visible. A baseline is counted debt, not a set of exceptions; this row, not the generated file, is where its owner and trend are tracked.
- **Exceptions** counts open exceptions and the nearest expiry.
- Dates and names in the example rows are illustrative.

## Upkeep

- **Add a row** in the same change that adds the check. The row, the check's baseline file and its wiring into the existing CI command are part of that one check, including the single small, obviously safe check that may go in before approval. A check without a row is hard to retire; a row without a check is a level-4 rule and says so.
- **Repeat at the same level:** when a mistake recurs although its row exists, propose moving the rule up at least one level; the approved change that adds the higher-level check also updates the row and removes the lower-level text it replaces (for example, delete the instruction-file line once the lint exists, or shorten it to a pointer).
- **Retire:** when the mistake can no longer happen (the old API is deleted, the type makes it unwritable), drop the check and the row. A check that guards something impossible only costs build time and confuses readers.
- **Baseline at zero:** delete the baseline and turn the ratchet into a plain rule.
- **Expired exceptions:** the check fails; the owner either fixes the code or renews with the approver and a new date.
- **Review** the table when the team reviews its tooling, or at least when a row's owner changes. Look for: rows at level 4 that a tool could now enforce, baselines that stopped falling, checks with many exceptions (the rule or the replacement is wrong), and checks nobody can explain.

## Sources

This format is a convention of this skill, not taken from a source. The ideas it records (messages that name the fix, baselines, exceptions with expiry) are sourced in `writing-checks-that-teach.md`.
