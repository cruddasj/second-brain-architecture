---
title: Recurring freshness audit task
type: system
updated: 2026-12-13
---

# Recurring freshness audit task

This provider-neutral task defines a recurring, read-only review of current knowledge. A scheduler, agent or person may invoke it. No provider, model, hosting service, account, API or scheduling product is part of the definition.

This task is separate from [knowledge compaction](knowledge-compaction-task.md). Freshness auditing finds claims that may no longer be true; compaction reduces repeated descriptions of settled history. One must not be treated as authority to perform the other.

## Authority and cadence

- Run periodically at a cadence selected outside Core. Weekly is the recommended starting point while the repository changes frequently.
- Scheduling configuration belongs in the relevant optional plugin or external system, never in Core.
- A run authorises reading and reporting only.
- It does not authorise correcting knowledge, changing current state, adding events, moving records, changing themes, archiving, forgetting or rewriting history.
- Any proposed correction requires a separate explicit instruction and the normal Core transaction workflow.

## Required inputs

- the latest canonical default-branch copy of the repository;
- the [Core contract](../CONTRACT.md), [operating rules](operating-rules.md) and [freshness policy](freshness-policy.md);
- `2.core/memory/core.md` as the first always-loaded surface;
- the current Core index and relevant authoritative records; and
- the read-only deterministic scanner at `2.core/scripts/audit_freshness.py`.

## Procedure

1. Confirm that the audit is using the latest canonical default branch and record the run date.
2. Read `2.core/memory/core.md` completely and list every current-sounding claim.
3. Install the [Core Python dependencies](../scripts/requirements.txt) if needed. Run the deterministic scanner against Core. Use JSON output when another process will consume the results:

   ```bash
   python 2.core/scripts/audit_freshness.py 2.core --always-loaded memory/core.md --json
   ```

   For a first pass on large reports, `--locations` returns counts, candidate
   locations and coverage warnings. Inspect the full evidence and use the
   detailed report for classifications, dates and decision reviews.

4. Add one or more `--subject "Subject name"` arguments when a claim contains monetary or percentage values that should be compared across matching lines.
5. Treat duplicate keys, old confirmation dates and differing comparable values as review candidates, not conclusions.
6. For each always-loaded claim, search the current repository for the freshest relevant evidence and classify it as:
   - **Confirmed:** current evidence agrees;
   - **Contradicted:** newer or stronger evidence disagrees; or
   - **Unsupported:** no saved evidence supports it.
7. Inspect scanner candidates and a practical sample of detailed pages for lifecycle conflicts, copied mutable state and facts that were recorded as events but never promoted to current state.
8. Flag `1.plugins/portability-markers.json` for human review when the active AI-product or coding-agent landscape appears to have changed materially since the register was last reviewed. Report only; do not edit the marker file during this audit.
9. Report the most damaging contradiction first, followed by other contradictions, unsupported claims, stale-confirmation candidates and coverage limits.
10. Propose at most one focused correction location for each distinct issue. Do not edit it during the audit.
11. If no issue is found, report the scope checked and the scanner's coverage warnings. Never describe an empty scan as proof that the repository is fresh.

## Decision reviews

On each run, inspect `decision_reviews` in the JSON report or the corresponding
text results. The scanner checks live `type: decision` records under
`2.core/knowledge/`. It uses the audit date (`--as-of` for a reproducible run).
Report overdue reviews first, then those due today and those due in the next
30 calendar days inclusive. Flag missing, ambiguous or invalid dates separately.
An explicit `- Review on: None` closes the schedule. See the
[outcome procedure](theme-and-decision-policy.md#outcome-review).

Read each candidate's current status, plan and latest review events. Check
for a completed or superseded decision with an outdated plan before calling
it overdue. Give the record link, question, due date, days remaining or late,
original aims, measures and evidence still needed. Ask whether to review,
reschedule or close as appropriate. Never infer an outcome, change a date or
create a reminder during the audit.

## Scanner interpretation

The scanner performs only repeatable checks that do not require semantic judgement:

- inventorying structured state entries;
- locating duplicate state keys and distinguishing identical from differing summaries;
- finding upcoming, due and overdue decision reviews and incomplete schedules;
- identifying invalid or old `Last confirmed` dates;
- listing state claims in nominated always-loaded files; and
- finding differing monetary or percentage values on lines matching an explicitly supplied subject.

Different values can describe different events, periods or measures. The scanner therefore reports candidates and exits successfully when it finds them. An agent or person must decide whether they are actual contradictions.

## Required report

Every run reports:

1. run date, canonical branch status and paths inspected;
2. deterministic scanner summary and coverage warnings;
3. confirmed, contradicted and unsupported always-loaded claims;
4. other candidate conflicts, ordered by likely effect on future answers;
5. decision reviews and schedule issues, or an explicit statement that none were found;
6. any proposed focused corrections and the evidence for each; and
7. a clear statement that no repository write was made.

Return audit status in the invocation report; do not copy it into always-loaded memory. If retained, the invoking system owns that report and its run metadata outside Core.

Do not append an Activity Log entry for a report-only run because Core did not change. If the user later authorises a correction, that correction receives its own transaction ID, validation, Activity Log entry and canonical commit.
