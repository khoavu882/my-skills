# Writing checks that teach

A check is read most often by someone (or some agent) who just broke it and wants to move on. The message is the only documentation most of them will read.

## 1. The message names the fix

Each message answers, in this order:
1. **What is wrong here**, in the terms of the code: "`LegacyMoney.format` called".
2. **What to use instead**: an exact file, type, function or import path: "use `MoneyFormatter.format` in `payments.money`".
3. **Why**, in one clause: "it rounds per currency".
4. **Where to read more**, if anything: the rule-table row or a doc anchor.

| Weak | Teaching |
|---|---|
| `Forbidden import.` | `orders/internal is private to orders. Import OrderQueries from src/orders instead.` |
| `Do not use Date.now().` | `Use clock.now() from src/shared/clock so tests can control time.` |
| `Architecture violation.` | `payments must not call inventory's repository. Call InventoryApi.reserve(...) instead.` |

Tools give you a place for this text: a `message` on Semgrep rules (its docs ask for why it matched and how to remediate), `message` on ESLint's `no-restricted-imports` and `no-restricted-syntax` entries and `messageId` texts in custom rules, `message` on Checkstyle's `RegexpSinglelineJava`, `.because(...)` on ArchUnit rules (the guide recommends documenting the reason for rules that are not common knowledge), `comment` on dependency-cruiser rules, and `broken_contract_guidance` on import-linter contracts. When a tool has no message slot (Checkstyle `IllegalImport`), pick a different check for the same pattern or wrap it so the output adds the replacement.

## 2. Autofix and suggestions

- **Autofix** when the replacement is mechanical and always safe: a renamed function with the same signature, a moved import. A fix that calls a name the file does not import yet is not safe unless the fix adds the import too. ESLint rules supply `fix` (and must declare `meta.fixable`); Semgrep rules take `fix:` with metavariables, previewed with `--autofix --dryrun`; Error Prone can write or apply suggested fixes for named checks (`-XepPatchChecks`, `-XepPatchLocation`).
- **Suggestion** when a human must choose between several correct fixes: ESLint `suggest` entries (rule declares `meta.hasSuggestions`). Suggestions are not applied by a plain fix run.
- **Neither** when the fix needs a design decision. Then the message points to the decision record.

## 3. Ratchets and baselines

Use a ratchet when the pattern already occurs many times and fixing all of it is out of scope. Record today's occurrences in a committed file; fail only when a change adds more; let the count only go down.

| Tool | How it records | New occurrence | Fixed occurrence |
|---|---|---|---|
| ESLint bulk suppressions | `eslint --suppress-all` or `--suppress-rule <rule>` writes `eslint-suppressions.json` in the project root (commit it); only rules set to `"error"` are suppressed | reported as usual | ESLint exits non-zero about unused suppressions until `eslint --prune-suppressions` is run (or `--pass-on-unpruned-suppressions` is passed) |
| ArchUnit `FreezingArchRule.freeze(rule)` | a violation store (plain text files) written on the first run | reported | removed from the store automatically; line numbers are ignored by default, so moved code is not "new" |
| dependency-cruiser | `--baseline` writes a known-violations file | reported | `--ignore-known` lowers known violations to `ignore`; rebuild the baseline to shrink it |
| Betterer | results file `.betterer.results` committed with the code; `regexp(...)` and `eslint(...)` tests remove a pattern gradually | `betterer` fails when results get worse (and rewrites the results file when they get better) | `betterer ci` fails on any difference from the committed results, so improvements must be committed too |
| PHPStan / Psalm / detekt / Android lint | `--generate-baseline`, `--set-baseline`, a detekt or lint baseline file | reported | PHPStan records a per-file `count`; Psalm `--update-baseline` removes fixed issues and never adds new ones |
| Quality gate on new code (for example SonarQube) | the server compares against a "new code" definition (previous version, number of days, reference branch) | the default gate fails on new issues | old issues do not block the gate |

**Default taken here:** the baseline shrinks in the same change that fixes an occurrence, and CI never creates or grows a baseline. Tools differ (ArchUnit shrinks by itself; ESLint and Betterer fail until the smaller file is committed); either is fine as long as growth needs a reviewed commit. For ArchUnit, keep `freeze.store.default.allowStoreCreation` at its default `false` in CI; the guide says a CI build should work on an existing store, not create one.

Ratchet hygiene:
- One baseline per tool, committed next to the config, reviewed like code. A baseline is counted debt, not a list of exceptions: the tool generates it and it has no place for a reason, expiry or approver. Its count, owner and trend live in the rule table. A diff that grows it needs the same review approval as a new exception, with the reason in the review or commit message.
- Track the count over time in the rule table. A count that does not fall for months means the replacement is too hard to use; fix that, not the check.
- When the count reaches zero, delete the baseline and make the rule a plain failure.

## 4. Exceptions with reason, expiry and approver

An exception is a dated loan, not a permanent pass. It covers one place, sits on the offending line (or on a comment line directly above its entry in a hand-written exception list such as import-linter `ignore_imports`) and carries three things: why, until when, who agreed. Generated baselines are not exceptions (section 3).

Where tools support it:
- ESLint: text after `--` in a disable comment is a description: `// eslint-disable-next-line no-restricted-imports -- reason; expires 2027-03-31; approved by payments-owners`. The `@eslint-community/eslint-comments/require-description` rule makes the description mandatory; `linterOptions.reportUnusedDisableDirectives: "error"` turns stale disables into failures.
- StrykerJS: `// Stryker disable next-line EqualityOperator: <reason>` records why a mutant is accepted (for example an equivalent mutant).
- Expiry built into the format: OWASP dependency-check `<suppress until="YYYY-MM-DDZ">` with a `<notes>` reason; Trivy `.trivyignore` lines take `exp:YYYY-MM-DD`.
- The suppression formats of most code linters (Checkstyle suppressions, Semgrep `nosemgrep`, import-linter `ignore_imports`) document no expiry field. Put the same three fields in a comment on the same line as the marker, and add a CI step that fails on any suppression without them, on a date that does not exist, and on a past date:

```sh
#!/bin/sh
# check-exceptions.sh: every suppression carries "expires YYYY-MM-DD" and
# "approved by <role>" on the same line; it is valid up to and including that day.
MARKERS='eslint-disable|nosemgrep|NOSONAR|noqa|CHECKSTYLE:OFF|@SuppressWarnings|guardrail-exception:'
root=$(git rev-parse --show-toplevel 2>/dev/null) \
  || { echo "check-exceptions: run inside the repository checkout"; exit 2; }
cd "$root" || exit 2
# tracked files plus new files not yet added (not ignored ones): a local run sees what CI will see
git ls-files -z --cached --others --exclude-standard -- . ':!:*.md' ':!:scripts/check-exceptions.sh' \
  | xargs -0 grep -snE "$MARKERS" /dev/null \
  | awk -v today="$(date +%Y-%m-%d)" '
    function valid(d,   y, m, n, last) {
      y = substr(d, 1, 4) + 0; m = substr(d, 6, 2) + 0; n = substr(d, 9, 2) + 0
      last = 31
      if (m == 4 || m == 6 || m == 9 || m == 11) last = 30
      if (m == 2) last = ((y % 4 == 0 && y % 100 != 0) || y % 400 == 0) ? 29 : 28
      return m >= 1 && m <= 12 && n >= 1 && n <= last
    }
    {
      if (!match($0, /expires [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]([^0-9]|$)/) \
          || $0 !~ /approved by [^ ]/) {
        print $0; print "  needs \"expires YYYY-MM-DD\" and \"approved by <role>\""; bad = 1; next
      }
      d = substr($0, RSTART + 8, 10)
      if (!valid(d)) { print $0; print "  " d " is not a date"; bad = 1 }
      else if (d < today) {
        print $0; print "  expired " d ": fix the code, or renew with the approver"; bad = 1
      }
    }
    END { exit bad }'
```

It runs from the repository root wherever it is started, and scans every tracked file plus new files not yet added (files the repository ignores are skipped), except Markdown and itself, so docs that mention a marker do not trip it. Set `MARKERS` to the markers the repository's tools use. An entry in a list with no marker word (an import-linter `ignore_imports` line) gets a whole comment line directly above it that starts with `guardrail-exception:` and carries the three fields; a trailing comment is not safe there, because in an INI file it becomes part of the entry. The tag is distinctive so that ordinary code (`except ValueError as exception:`) does not match. On first adoption every existing suppression without the fields fails: add them, or start `MARKERS` with only the markers that are already clean, so the check passes on the current code. The format is strict on purpose: `Expires`, `expires:` or `31/01/2026` fail as malformed rather than pass unread. Shell is only a fallback; prefer the tool's own field where it exists. Keep the approver a role or team the repository already uses for review, not a person who may leave.

## 5. Prove it red before green

A check that has never failed on a real mistake is a guess.
1. Take a real past occurrence: the commit that introduced it, the reverted change, or the exact lines from the review comment.
2. Run the new check on that code (a temporary checkout of that commit, or a fixture file holding the same lines). It must fail, with the intended message, at the intended line.
3. Run it on the fixed code. It must pass.
4. Keep the fixture as a test of the check when the tool supports it (Semgrep rule files can mark expected matches with `ruleid:` and expected non-matches with `ok:` comments; most linters have a rule-test harness).
5. Run the check through the same command CI runs. A check that only runs in one place drifts.

Also try one false-positive case: the legitimate use the check must not flag (the replacement module itself, generated code, tests that exercise the old path on purpose).

## Sources

- https://docs.semgrep.dev/writing-rules/rule-syntax (Semgrep rule syntax; undated)
- https://docs.semgrep.dev/writing-rules/autofix (Semgrep autofix; undated)
- https://eslint.org/docs/latest/extend/custom-rules (ESLint custom rules; undated)
- https://eslint.org/docs/latest/rules/no-restricted-imports (ESLint; undated)
- https://eslint.org/docs/latest/use/suppressions (ESLint bulk suppressions; undated)
- https://eslint.org/docs/latest/use/configure/rules (ESLint inline descriptions; undated)
- https://eslint.org/docs/latest/use/configure/configuration-files (ESLint linterOptions; undated)
- https://eslint-community.github.io/eslint-plugin-eslint-comments/rules/require-description.html (eslint-comments require-description; undated)
- https://errorprone.info/docs/patching (Error Prone patching; undated)
- https://www.archunit.org/userguide/html/000_Index.html (ArchUnit guide: because, freezing; undated)
- https://github.com/sverweij/dependency-cruiser/blob/main/doc/cli.md (dependency-cruiser CLI, baseline; undated)
- https://github.com/import-linter/import-linter/blob/main/docs/contract_types/index.md (import-linter shared options: `broken_contract_guidance`, `ignore_imports`; undated)
- https://phenomnomnominal.github.io/betterer/docs/running-betterer, .../regexp-test, .../results-file (Betterer; undated)
- https://phpstan.org/user-guide/baseline (PHPStan baseline; undated)
- https://psalm.dev/docs/running_psalm/dealing_with_code_issues/ (Psalm baseline; undated)
- https://detekt.dev/docs/introduction/baseline/ (detekt baseline; undated)
- https://developer.android.com/studio/write/lint (Android lint baseline; undated)
- https://docs.sonarsource.com/sonarqube-server/user-guide/about-new-code/ (SonarQube new code; undated)
- https://docs.sonarsource.com/sonarqube-server/quality-standards-administration/managing-quality-gates/introduction-to-quality-gates (SonarQube quality gates; undated)
- https://stryker-mutator.io/docs/stryker-js/disable-mutants/ (StrykerJS disable comments; undated)
- https://jeremylong.github.io/DependencyCheck/general/suppression.html (OWASP dependency-check suppression; undated)
- https://trivy.dev/latest/docs/configuration/filtering/ (Trivy filtering; undated)
