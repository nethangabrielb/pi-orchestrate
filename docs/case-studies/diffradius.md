# DiffRadius: what the advisor caught after 100 tests passed

A reviewer could see **10 of 10 files visible** in DiffRadius and still miss affected files. The count described the graph on screen, not every file that might depend on the change. One Pi Orchestrate session addressed that gap with two sequential assignments and one user decision.

This is a record of a single development session on December 17, 2026. It summarizes the parent session’s assignments, tool results and reported usage. It is not a controlled benchmark or an independent audit of the finished feature.

## Two limits, two different actions

DiffRadius traces which files import a changed file, then follows their importers to show how far a change might reach. The advisor inspected traversal, the graph view, cycle detection and PR exports before delegating. It found two reasons a file might be missing:

| Why a file is missing | What the reviewer can do |
| --- | --- |
| The graph already contains it, but the view hides it. | Increase the display depth to reveal it immediately. |
| Traversal stopped at the analysis limit. | Run a deeper analysis. Changing the display alone cannot reveal it. |

The distinction also matters outside the canvas. PR exports describe the computed graph, not the reviewer’s temporary filter. Cycle detection examines full snapshots, so a cycle can name files outside the displayed graph.

## The user chose how far to look

The user chose to count distinct importers **one hop beyond the analysis limit**, without adding those files to the graph or traversing all downstream paths.

For example, suppose two files at the limit both have the same unseen importer, and that importer has another consumer. Each boundary file has **one** omitted direct importer. Across the graph, the next hop contains **one distinct** importer, not two. The total omitted impact is **at least one** because the analysis did not follow the next link. Reaching the configured limit alone is not evidence that anything is missing.

## The first assignment and the correction

The advisor, GPT-6.3 Astra on High, prepared an assignment for DeepSeek V4.1 Flash on High. It supplied project findings, the agreed one-hop rule, allowed paths, acceptance criteria, checks and stop conditions. The executor implemented the count, interface notices and export annotations.

The first pass reported 100 passing tests. The advisor inspected the working tree rather than relying on the returned Git report, which was truncated. It then requested a narrower correction:

- Use exact wording for a file’s omitted direct importers and a lower bound for total downstream impact.
- Add a regression for a cycle that crosses the analysis limit.
- Address keyboard focus when revealing files hidden by the view.

The second Git report was also truncated. The advisor inspected the changes again and ran its own checks. The important result was not the number of handoffs: the user’s decision about traversal depth survived implementation and review.

## What was verified

| Check recorded in the advisor session | Result |
| --- | --- |
| `pnpm typecheck`, `pnpm lint`, `pnpm build`, `git diff --check` | All exited successfully |
| `pnpm test` | 100 tests passed across 9 test files |
| Synthetic comparisons against exhaustive traversal | 2,000 passed |
| Counting 50,000 omitted importers in isolation | 3.39 ms median across 15 samples |

The timing covers counting only, not repository scanning, graph construction or rendering. The two sets of 100 passing tests are not 200 distinct tests.

**Code-complete (unobserved in browser).** Server-rendered markup was checked, but the session did not establish visual layout or live keyboard behavior. A browser check should reveal hidden files using the keyboard, confirm where focus lands and inspect the notices at narrow widths.

## Reported usage and elapsed time

The session lasted **37 minutes 2 seconds** from the user request to the final response. The two executor calls occupied about 33 minutes of that time. The remaining time includes user interaction and overhead, not just advisor computation.

| Role | Reported tokens | Reported cost estimate (USD) | Executor elapsed time |
| --- | ---: | ---: | ---: |
| Advisor, all turns | 733,177 | $1.1587 | Not applicable |
| Executor, initial assignment | 3,932,339 | $0.0848 | 20m 56s |
| Executor, correction | 1,778,707 | $0.0536 | 12m 05s |
| **Combined** | **6,444,223** | **$1.2971** | **33m 01s** |

The executor accounted for **88.6% of reported tokens** and **10.7% of reported cost**. These are shares of this run, not percentages saved. The calculation adds the advisor’s recorded usage to the two child summaries once each. Costs are rounded, and provider estimates may differ from actual charges or subscription usage.

The advisor’s total included 64,154 uncached input tokens, 662,611 cached input tokens and 6,412 output tokens. Cumulative usage counts context processed across turns, not unique text or the size of one prompt. The child summaries did not provide a comparable cache breakdown.

## What to investigate next

The correction consumed about 45% as many reported tokens as the first assignment. A fresh executor may have repeated some investigation, but the parent transcript cannot separate avoidable rereads from necessary checks. Compare a fresh brief with a compact correction handoff on the same starting revision before changing session reuse.

There was no advisor-only or executor-only baseline. To evaluate savings, repeat the same task from identical snapshots with the same acceptance checks. Record corrections, failures, elapsed time and billing alongside usage. A cheaper run that misses the user’s requirement is not an equivalent result.
