---
name: repo-guardrails
description: "Turn mistakes that keep coming back in a repository into checks that make the next change fail fast: architecture rules, types, lint or CI checks whose message names the fix, ratchets that stop a pattern from growing, behaviour tests, and agent or contributor docs only for judgement calls. Use when the same bug, review comment, revert or agent slip has happened more than once; when a rule written in AGENTS.md, CLAUDE.md, a contributing guide or a code comment keeps being broken; when a deprecated helper, an internal package or a banned pattern keeps spreading; or when someone asks to stop agents or people from repeating a mistake, add a guardrail, a lint rule, an architecture test, a baseline or a ratchet. The skill gathers evidence, groups mistakes into classes, picks the highest enforcement level that works, proves each check red on a real past mistake, and proposes before changing the repository. Use it even if the user does not name the approach."
---

# Repo guardrails

When the same mistake keeps coming back, change the repository so the next change cannot make it, or fails with a message that says what to do instead. A written rule that nothing checks is a wish: prefer the level where the wrong thing cannot be written, then the level where it fails the build, and write prose only for what no machine can judge.

## When to use, when not

Use it when a class of mistake has happened at least twice (two commits, reverts, review comments, incidents or agent sessions), once when it leaked a secret or lost data, or when a rule already written down was broken again.

Do not build a check for:
- **A one-off, low-cost mistake.** Fix it, mention it in review, move on. Come back if it happens again. One leaked secret or one data loss is not low cost: propose a check at once, and rotate a leaked credential first (deleting it in a later commit leaves it in the earlier ones).
- **A judgement call** that no tool can decide (tone of a name, whether an abstraction is worth it). Put it in the docs level with an example.
- **A repository nobody maintains** or one about to be retired. A check costs upkeep; spend it where code still changes.

## Workflow

1. **Collect evidence.** Read recent history, reverts, fix-ups, review comments, issue titles, the repository's agent and contributor instruction files, and comments that explain a workaround. Note each mistake with a locator (commit, file and line, review link). See `references/mining-mistakes.md`.
2. **Group into classes.** One class = one wrong thing with one right replacement ("imports `orders.internal` from outside `orders`", not "bad imports"). A class counts once it has two occurrences. Rank classes by how often they recur and what they cost, and carry only the top few forward. Asked to enforce every past mistake at once, push back: each check costs upkeep and false positives, so propose the top few with evidence.
3. **Pick the level per class** from the table below: the highest one that works. Write down why each higher level does not work for this class.
4. **Design the check so it teaches.** The error names the file, type or function to use instead, and where the rule is explained. See `references/writing-checks-that-teach.md`.
5. **Prove it red, then green.** Run the new check against the commit (or a minimal copy of the code) that held a real past mistake: it must fail with the intended message. Then run it on the fixed code: it must pass. A check that never failed on a real mistake is unproven.
6. **Ratchet when the pattern is common.** If fixing every existing occurrence is out of scope, record today's occurrences in a committed baseline and fail only when a change adds more. Lower the baseline in the same change that removes an occurrence.
7. **One command, local and CI.** The check runs through the repository's existing entry point (its lint, test or verify task), so developers, agents and CI run the same thing.
8. **Record it** in the rule table (`references/rule-table.md`): rule, level, what enforces it, proof, owner.
9. **Propose, then wait.** Report the classes and the plan (output contract below). Without approval, change nothing, except at most one small, obviously safe check: one rule that passes on the current code (existing hits counted in a baseline), adds no dependency, and runs in the CI command the repository already has. Its baseline file and rule-table row are part of that check. Follow the repository's own branch, commit and review conventions.

## Levels, highest first

| Level | Makes the mistake | Use when | Typical form |
|---|---|---|---|
| 1. Architecture | impossible to express | the wrong thing exists only because the code allows two ways, a shared mutable owner, a public internal, or a hand-synced list | one owner per piece of state, one supported way per task, internals not exported, one generated source of truth, old way and dead code deleted |
| 2a. Types | impossible to write | a bad value or state can be ruled out by the type system | constructors that validate, closed sets of variants, distinct types for ids and amounts, no public setter on guarded state |
| 2b. Lint, architecture test, CI check | fail the build with a fix-naming message | the pattern is detectable in source or config | a lint rule, an architecture test, a dependency rule, a plain CI script; with a ratchet when the pattern is common |
| 3. Behaviour tests | fail a test | the mistake is a wrong result, not a wrong shape | a test of observable behaviour; delete or fix tests that pass when behaviour breaks or fail when only internals change |
| 4. Docs and agent rules | visible, not enforced | it is a judgement call | one short rule with a good and a bad example in the instruction file or contributing guide |

Nothing fails when a level-4 rule is skipped, so it is the last resort, never the fix for a class that a machine can detect. Worked examples per level and ecosystem: `references/levels-and-examples.md`.

**Repeat rule.** When a rule already exists at some level and the mistake recurs, propose moving it up at least one level; the approved change that adds the higher-level check also removes or shortens the lower-level text it replaces. When a mistake can no longer happen (the old way is gone), drop the rule and its check.

**No tooling yet?** Start with the cheapest level that works: usually a short script in the CI job that searches for the pattern and prints the replacement, wired into the same command developers run. Adopt a real linter or architecture-test library when the script grows past a handful of patterns.

**Exceptions** for a single place live on the offending line, never as a silent disable: a reason, an expiry date and an approver. An expired or incomplete exception fails the check. A ratchet baseline is different: the tool generates it and it has no room for those fields, so treat it as counted debt with its count and owner in the rule table, and review any growth like a new exception. See `references/writing-checks-that-teach.md`.

For architecture fitness functions as part of system design (quality attributes, measuring a design over time), see the sibling skill `system-design`; this skill only covers turning recurring mistakes into checks.

## Output contract

Before changing the repository, report:

1. **Classes**, most frequent first: the top few in full, the rest by name only. Each: one-line name, occurrences with locators (at least two), cost when it happens.
2. **Level chosen** per class and **why each higher level does not work** (one line each).
3. **Check design**: the rule, the exact error message (naming the replacement), where it runs (the existing command), ratchet or not and the baseline count.
4. **Proof**: the command and the past commit or fixture it fails on (red), and the result on fixed code (green). Mark "not yet run" when it was not run.
5. **Exceptions** proposed, each with reason, expiry and approver.
6. **Rule-table rows** to add, change or drop.
7. **Left at the docs level** and why; **not acted on** (one-offs, unmaintained areas).
8. **Approval request**: what will change if approved. At most one small, obviously safe check (step 9) may already be in place, and the report says which.

Never claim a rule is or is not already enforced without having run the check or read the enforcing code.

## References

- `references/levels-and-examples.md`: each level with worked examples in JVM, JS/TS and Python, plus a tool-free CI script; open it when choosing the level or writing the check.
- `references/writing-checks-that-teach.md`: message design, autofix and suggestions, ratchets and baselines, exceptions with expiry, red-before-green; open it when writing a check.
- `references/mining-mistakes.md`: where to look, how to group, thresholds, what not to count; open it at the start.
- `references/rule-table.md`: the table format and how to keep it current; open it when recording or retiring a rule.
- `references/sources.md`: every source behind the references.
