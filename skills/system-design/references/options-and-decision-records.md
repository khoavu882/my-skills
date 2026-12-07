# Options and decision records

Contents: 1. Classify the decision · 2. Generate options that really differ · 3. Rubric and trade-off table · 4. Choosing · 5. Decision record · 6. Design document and review · 7. Anti-patterns · Sources

## 1. Classify the decision

Most decisions can be changed later; a few cannot. Classify first; the class, not the strength of the argument, sets how much evidence and how many options the decision needs.

| Class | Test | Typical examples | Evidence | Options | Record |
|---|---|---|---|---|---|
| Reversible | undoing it costs a refactor inside one team's code | module layout, internal names, a rebuildable read model, a flag default | informal reasoning; one cheap check | one, with the alternative named | a line in the design note |
| Costly | undoing it needs a migration, a coordinated release, or other teams' work | a service split, a public API or message shape, a stored schema, a style | load-bearing facts at "cited" or higher (`testing-a-design.md` §1) | at least two, with trade-offs | a decision record |
| Irreversible | undoing it is impossible or loses data, money or trust | data deleted or reshaped in place, a contract external parties build on, financial or legal records | load-bearing facts at "tested" or higher | at least two, plus a way back or a stated reason there is none | a decision record with confidence and revisit trigger |

Prefer making a decision reversible over arguing it harder: a feature flag, a canary or a small experiment can move a choice down one class.

## 2. Generate options that really differ

- Give each option a different starting point or a different binding constraint: "domain-first, one context per capability" vs "access-pattern-first, one store per read shape" vs "deadline-first, one modular service". Options produced from the same frame tend to be variations of one idea.
- State the question, the drivers (the constraints and qualities that matter) and the options before arguing for any of them.
- Include the coarse option (fewer parts, one store) unless a constraint rules it out, and say which constraint.
- Do not invent a weak alternative to make the favourite look good.
- Two attempts that agree because they share a prompt, model, author or assumption are one piece of evidence, not two. Agreement between attempts that started from different points or constraints counts for more.
- Name what each option makes hard later, not only what it makes easy now.

## 3. Rubric and trade-off table

Write the rubric before scoring: a few criteria taken from the frame, each one an option can be scored on (for example: keeps the eligibility rule consistent under concurrent requests; one team can ship it; adds no new store; p99 under the stated budget; can be reversed in one release). Weights come from the owner; state the weights you assumed.

| Option | Starting point or binding constraint | Gains | Costs | Cost to reverse | Criterion 1 | Criterion 2 | Criterion 3 |
|---|---|---|---|---|---|---|---|
| A | | | | | | | |
| B | | | | | | | |

Every row shows costs as well as gains. A criterion no option can meet is a finding: it may mean the frame is wrong.

## 4. Choosing

- When evidence is thin, prefer the coarser and more reversible option, and name the trigger that would make you split or change it (a measured load, a second team, a second consumer).
- When a choice is contested and costly, raise the evidence on its load-bearing facts before deciding (`testing-a-design.md`), not after.
- Record the confidence of the decision: a low-confidence choice gets an earlier revisit.
- Keep three things apart: what is proposed, who accepted it and for what scope, and what evidence shows it works. A proposal becomes a decision only when its owner accepts it.

## 5. Decision record

Write a record only for decisions that affect structure, key qualities, or are hard to reverse. Write it when the decision is made; written months later, the context is gone. One decision per record. Keep it short; small records get updated, long ones do not. Keep records with the code, in the repository's own format and numbering if it has one.

```
# <number>. <decision as a short phrase>
Status: proposed | accepted | rejected | superseded by <number>
Date: <date>   Deciders: <roles>   Confidence: low | medium | high

## Context
The forces and constraints, in a few lines. The decision class and why.

## Options considered
- A: <one line>. Gains / costs.
- B: <one line>. Gains / costs.

## Decision
The chosen option and the reason, tied to the drivers.

## Consequences
What becomes easier, what becomes harder, what must now be built or watched.

## Revisit when
The measure or event that would reopen this.
```

Lifecycle: proposed, then accepted or rejected (a rejected record keeps the reason so the topic is not reopened without news). An accepted record is not edited; a changed decision gets a new record that supersedes and links the old one.

## 6. Design document and review

- A design document is where trade-offs are written: alternatives considered and non-goals (things that could be goals but are not), not an implementation manual.
- Review early and as advice. Whoever decides seeks advice from those affected; a late approval gate tends to become box-ticking. Reviewers read the document before discussing it.
- Rules that can be checked (dependency directions, module boundaries, latency budgets) become automated checks that run with the tests, so the design is held by more than the document.

## 7. Anti-patterns

| Anti-pattern | Sign |
|---|---|
| Only pros | the record lists no cost for the chosen option |
| One option | the alternative was never written, or written only to lose |
| Mega-record | several decisions in one record |
| Written after the fact | the record explains code that already shipped, with the context lost |
| Policy in disguise | a record that sets a general rule instead of deciding one question |
| Approval theatre | sign-off without reading; reviewers as a queue |
| Choice delegated to a tool | the trade-off picked by an assistant without the owner weighing it |

## Sources

- https://fortune.com/2017/05/11/jeff-bezos-shareholder-letter/ — article quoting a shareholder letter on one-way and two-way doors — 2017-05-11 — OLD (secondary)
- https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html — AWS Well-Architected Framework — 2026-11-16
- https://learn.microsoft.com/en-us/azure/well-architected/architect-role/architecture-decision-record — Maintain an architecture decision record — 2026-04-10
- https://ozimmer.ch/practices/2023/04/03/ADRCreation.html — How to create Architectural Decision Records (ADRs) and how not to — 2023-04-03, updated 2026-09-03
- https://jopr.org/blog/detail/10-adr-antipatterns — 10 ADR Anti-Patterns and ADR Best Practices — 2026-06-21
- https://adr.github.io/madr/ — About MADR — 2024-09-17 (4.0.0)
- https://adr.github.io/ — Architectural Decision Records — undated
- https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions — Documenting Architecture Decisions — 2011-11-15 — OLD
- https://martinfowler.com/bliki/ArchitectureDecisionRecord.html — Architecture Decision Record — 2026-03-24
- https://docs.aws.amazon.com/prescriptive-guidance/latest/architectural-decision-records/adr-process.html — Architectural decision record process — undated
- https://www.thoughtworks.com/radar/techniques/lightweight-architecture-decision-records — Lightweight Architecture Decision Records — 2018-05 — OLD
- https://www.industrialempathy.com/posts/design-docs-at-google/ — Design Docs at Google — 2020-07-06 — OLD
- https://blog.pragmaticengineer.com/rfcs-and-design-docs/ — Companies Using RFCs or Design Docs — 2022-06-21, updated 2024-02-07
- https://josvisser.substack.com/p/never-approve-design-docs — Never approve design docs — 2024-04-03
- https://www.thoughtworks.com/radar/techniques/architecture-advice-process — Architecture advice process — 2025-04-02
- https://www.thoughtworks.com/radar/techniques/architectural-fitness-function — Architectural fitness function — 2017-11-30, updated 2018-05-15 — OLD
- https://www.archunit.org/ — Unit test your Java architecture — undated
- https://github.com/ddd-crew/bounded-context-canvas — Bounded Context Canvas (assumptions, verification metrics, open questions) — undated
