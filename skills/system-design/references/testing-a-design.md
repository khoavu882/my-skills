# Testing a design

Contents: 1. How sure is each fact · 2. Find the load-bearing facts · 3. What text search misses · 4. Failure-first questions · 5. Moving traffic and flags · 6. Threat questions · 7. Budget checks · 8. Turning rules into checks · 9. Reporting · Sources

A design document's own statements sit at "claimed" until someone cites a source for them. A few facts carry the design; bring those to the bar its class sets ("cited" or higher for costly, "tested" or higher for irreversible, §1), each with the cheapest test that could prove it wrong.

## 1. How sure is each fact

Rate every load-bearing fact on this ladder and write the rung next to it.

| Rung | Meaning | Before code exists, this looks like |
|---|---|---|
| Claimed | someone believes it; nothing checkable backs it | a ticket, a meeting note, memory, a confident summary |
| Cited | a reader can open the source and see it | a file and line, a schema, a config value, a contract document, a log query with its result |
| Argued | it follows from premises, and each premise is named and cited | "only one writer exists because every write goes through X (cited)" |
| Tested | a check exercised the real component, and its outcome would have differed had the fact been false | a query on real data, a script against the real component, a spike, a contract test |
| Observed | seen in a running environment shaped like production | a canary, a staging run with production-shaped data, a replayed trace |

Costly decisions need their load-bearing facts at "cited" or higher; irreversible ones at "tested" or higher. Reversible decisions need only informal reasoning, which sits below "argued" (its premises are not cited). A fact that stays "claimed" is listed as an assumption with an owner.

## 2. Find the load-bearing facts

1. Finish the line "the design holds only if ___". Whatever fills the blank is load-bearing; usually one or two facts.
2. For each, ask what would show it false, and find the cheapest check that would: a count query is cheaper than a prototype, a prototype is cheaper than a release.
3. Run that check before polishing anything else. If the fact falls, the design changes; polishing first is waste.
4. Do not spread effort evenly across a long risk list. Spend it on the facts the design rests on; many minor risks checked lightly are worth less.

Examples: "no consumer reads the field we are renaming"; "the rule can tolerate a two-second delay"; "one order never has more than a few hundred lines"; "the old path writes nothing the new path does not also write".

## 3. What text search misses

A name search shows who calls the code directly; most breakage sits elsewhere. This list is the skill's own checklist. Check each:

| Place | What to check |
|---|---|
| Wire formats | serialized field names, enum values as strings or numbers, nulls vs absent fields, date and number formats, status or error codes clients branch on |
| Stored data | columns and documents already written in older shapes; defaults for old rows; caches and search indexes holding old shapes |
| Consumers elsewhere | services in other repositories or languages, mobile or desktop clients that update slowly, partners, data pipelines and exports |
| Flags and configuration | defaults per environment, values only set at deploy time, flags read in more than one place |
| Downstream hops | what the services you call do next: their retries, their timeouts, their own consumers |
| Library and framework behaviour | what the library actually does on null, timeout, retry or duplicate, read from its documentation or source, not assumed |
| Timing | ordering between messages, clock and time-zone use, jobs that run on a schedule against the same data |

## 4. Failure-first questions

For each critical flow, list components and dependencies, then for each failure mode: likelihood, effect, mitigation, detection. Very unlikely modes need no mitigation beyond redundancy; say which ones you set aside.

- Which dependencies are strong (the flow fails without them) and which weak (a feature degrades)? Does each weak one actually degrade, or does it fail the flow by accident?
- What happens when a dependency is slow rather than down? Where are the timeouts, and are they shorter than the caller's?
- What if a message arrives twice, late, or before the one it depends on?
- What if the process dies between two writes? Which write is first, and what repairs the second?
- During rollout, old and new code run at once: can each read what the other writes? Can you roll back after new-shape data has been written?
- Who notices a failure, how fast, and from which signal?
- Replacing one large resource with several small ones limits the blast of one failure; is that available here?

## 5. Moving traffic and flags

When traffic moves from an old path to a new one behind flags, the design is the table of states, not the happy path. This checklist is the skill's own synthesis; the sources only support flags and canaries as ways to keep a choice reversible (`options-and-decision-records.md` §1).

| Check | Question |
|---|---|
| Every state | For each combination of flag values, which path runs, and is it a supported state? Check that turning every flag off really restores the old behaviour. |
| Change during a request | A request starts on one path and a flag changes before it finishes (or before its callback, retry or scheduled follow-up arrives). Which path finishes it? |
| Shared data | Does the new path write anything the old path cannot read, or vice versa? Is the unique key the same on both paths, so a retry cannot run twice across them? |
| Old behaviour kept | With the new path off, is the old path's output unchanged in every field clients parse? |
| Blast radius | Which users, amounts and consumers does each step of the rollout expose? Can the first step be a small, chosen group? |
| Reversal | How long does turning it off take, and what is left behind (rows, messages, in-flight work) that needs cleanup? |
| Evidence | Which signal shows the new path is healthy, compared with which baseline from the old path? |

A cheap proof: a table-driven test over the flag combinations, plus one run in a production-like environment that changes a flag while a request is in flight.

## 6. Threat questions

Ask four questions, and repeat them as the design changes: what are we building, what can go wrong, what will we do about it, did we do a good enough job.

At each trust boundary (client to service, service to service, service to store, service to third party), walk the categories:

| Category | Question |
|---|---|
| Spoofing | Can a caller pretend to be another user or service? |
| Tampering | Can data be changed in transit or at rest without detection? |
| Repudiation | Can someone deny an action because nothing recorded it? |
| Information disclosure | Can data reach someone not entitled to it, including through logs and errors? |
| Denial of service | Can one caller exhaust a shared resource? |
| Elevation of privilege | Can a caller do what their role does not allow? |

Avoid relying on one expert to find every threat, admiring the problem without deciding mitigations, fixating on one threat class, and waiting for a perfect model of the system before starting.

## 7. Budget checks

- Estimate each option's cost per request from figures measured in your own components, not only from published latency tables.
- Set objectives from what users care about, below 100%, with an error budget and a written policy for when it is spent.
- Plan capacity for the predicted peak (launch, campaign, seasonal), name the first limit reached, and remember both over- and under-provisioning cost something.
- Cost-optimised is not the cheapest: name the quality traded for cost and who accepted it.

## 8. Turning rules into checks

Rules that can be checked mechanically (layer and module dependencies, no cycles, latency budgets, contract compatibility) become automated checks that run with the tests: architecture tests for dependency rules, consumer-driven contract tests for known internal consumers, schema compatibility checks for events. Contract tests do not prove side effects, load or business behaviour; say what each check does not cover.

## 9. Reporting

- **Risks**: each with likelihood, effect, mitigation, detection, and the rung of the fact behind it.
- **Ruled out**: concerns a check showed do not apply, each with that check, in their own list, so the reader knows what needs no more attention.
- **Open assumptions**: load-bearing facts no check has settled, each with the check that would decide it. A check whose result could go either way leaves the fact open; never count it as confirming.
- When every planned check ran and none turned up a problem, report that result and name the checks, so the reader knows the coverage.
- Before code exists, a challenge to the design must be a concrete scenario (inputs, order of events, expected vs actual) that can be traced through the design; a vague worry is a question, not a finding.

## Sources

- https://learn.microsoft.com/en-us/azure/well-architected/reliability/failure-mode-analysis — Architecture strategies for performing failure mode analysis — 2026-09-11
- https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/design-principles.html — Design principles, Reliability Pillar — undated (historical)
- https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html — AWS Well-Architected Framework — 2026-11-16
- https://www.threatmodelingmanifesto.org/ — Threat Modeling Manifesto — undated
- https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats — Threats, Microsoft Threat Modeling Tool — updated 2026-03-04
- https://highscalability.com/google-pro-tip-use-back-of-the-envelope-calculations-to-choo/ — Use Back-Of-The-Envelope-Calculations To Choose The Best Design — 2011-01-26 — OLD
- https://sre.google/sre-book/service-level-objectives/ — Service Level Objectives — undated (2017 footer) — OLD
- https://sre.google/workbook/implementing-slos/ — Implementing SLOs — undated
- https://learn.microsoft.com/en-us/azure/well-architected/performance-efficiency/capacity-planning — Architecture strategies for capacity planning — 2025-10-30
- https://learn.microsoft.com/en-us/azure/well-architected/cost-optimization/principles — Cost Optimization design principles — 2025-05-27
- https://www.thoughtworks.com/radar/techniques/architectural-fitness-function — Architectural fitness function — 2017-11-30, updated 2018-05-15 — OLD
- https://www.archunit.org/ — Unit test your Java architecture — undated
- https://docs.pact.io/getting_started/what_is_pact_good_for — When to use Pact — undated
- https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html — Schema Evolution and Compatibility — 2026-11-09
- https://www.sei.cmu.edu/library/architecture-tradeoff-analysis-method-collection/ — Architecture Tradeoff Analysis Method Collection (risks and non-risks) — 2018-02-14 — OLD
