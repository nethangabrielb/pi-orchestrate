# Pi Orchestrate roadmap

**v0.2.1 is prepared. Next: v0.2.2, real-world evidence and documentation.** Later milestones describe priorities, not release dates. See the [changelog](CHANGELOG.md) for release notes and the [product principles](docs/principles.md) for how we make decisions.

The user owns the goal and consequential decisions. The orchestrator investigates firsthand, recommends an approach, prepares the assignment and reviews the result. The executor implements and verifies that assignment. We want to reduce premium-model usage without giving up the judgment users chose that model for.

## v0.2.0 · Shipped

The advisor prepares one assignment at a time, including scope, acceptance criteria, checks and reasons to stop. The executor reports an outcome and evidence. A clean process exit alone no longer means the work is complete. Orchestrate preserves enabled Codemode and no longer imposes a ten-minute execution deadline.

## v0.2.1 · Discoverability (prepared)

- Rewrite the npm description around the split between reasoning and implementation.
- Expand relevant npm keywords.
- Lead the README with the reason to pair two models.
- Compare sequential delegation with conventional parallel worker orchestration.

No runtime or configuration changes in this patch.

## v0.2.2 · Real-world evidence and documentation

- Publish the [DiffRadius case study](docs/case-studies/diffradius.md) and add the [prepared excerpt](docs/releases/0.2.2-readme.md) to the README after v0.2.1 ships.
- Walk through the orchestration lifecycle, including when the user decides, when the executor stops and how the advisor verifies results.
- Explain cumulative usage, cached input, provider cost estimates and what a single session cannot establish.

- Redesign the Pi Gallery preview to show the full advisor and executor workflow.
- Add realistic model pairings and explain how to choose thinking levels.
- Add a short demonstration video to the gallery.

Keep the dedicated documentation site and reproducible cost comparison on the v0.2.2 documentation plan. Publish benchmark claims only after comparing equivalent runs from the same revision, including retries and correctness checks. If evidence is missing, defer the claims.

## Reliability and harness compatibility · Unscheduled

Use the published package on real projects before deciding what ships. The items below are questions to investigate, not confirmed defects. Prioritize failures that lose work, misreport success or prevent users from getting started.

| Investigate | What a good fix looks like |
| --- | --- |
| Executor reports | Accept harmless formatting variations without treating missing evidence, contradictory outcomes or failed processes as success. Show how to recover without blindly rerunning edits. |
| Model selection | Identify the affected role and exact provider/model ID. Tell users when to check authentication versus reselect a model. Never silently switch providers. |
| Harness compatibility | Check both roles with Codemode enabled and disabled, project instructions and skills. Distinguish settings inherited by a fresh Pi process from flags applied only to the parent. |
| Git review | Make pre-existing edits, untracked files and truncated reports clear. Never attribute the entire working tree to the executor. |
| Repeated work and progress | Distinguish duplicate reads from continuation reads before optimizing. Keep useful progress visible without dumping logs or hiding blockers. |

**Patch boundary:** reproduce each issue, add a regression test and preserve existing configuration and assignment contracts. Move changes that require a new workflow or public contract to a minor release.

## v0.3.0 · Context-efficient corrections (planned)

In [DiffRadius](docs/case-studies/diffradius.md), one correction took 12 minutes and accounted for 1.78 million reported tokens. Both Git reports were truncated. We do not know how much of that work was avoidable.

- Measure repeated investigation separately from necessary rereads, verification and cached input.
- Compare a fresh assignment with a compact handoff containing prior decisions, relevant changes and outstanding checks. Consider retaining a session only if simpler handoffs fall short.
- Recheck the working tree, permissions and requirements before reusing context. Discard stale assumptions and start fresh when necessary.
- Identify missing evidence when a diff is truncated, mixed with earlier edits or missing new files. Help the advisor inspect the relevant changes directly.

**Release test:** repeat a correction with and without an intervening user edit. Compare elapsed time, usage and acceptance checks. Preserve the user’s work and reject a stale handoff even if it would be faster.

## v0.4.0 · Usage transparency (planned)

- Show advisor and executor usage separately, including cached and uncached input where available.
- Report assignment duration, corrections, per-assignment cost estimates and session totals without counting the same usage twice.
- Label estimates separately from billing. Show missing data as unavailable and avoid combining incompatible figures.

**Release test:** reconcile the summary against recorded usage for multiple assignments, including a cancelled run and a provider that omits cost data. Keep details available without filling the terminal on every turn.

## v0.5.0 · Supervision and intervention (proposed)

- Let the user redirect an assignment at a safe checkpoint. Distinguish a stop request from a confirmed stop.
- Preserve partial edits, inspect current state and confirm which requirements changed before resuming.
- Return control when assumptions break instead of silently expanding the task.

**Release test:** interrupt a multi-file assignment after a partial edit, change one requirement and finish the corrected task. No overlapping executors, lost user edits or claims that skipped checks passed.

## v1.0.0 · Stable daily use

Target a stable release when real projects and automated checks demonstrate reliable delegation, cancellation, recovery and review across supported Pi versions and model providers. Document configuration compatibility, known limitations and how to recover when an assignment fails.

## How we decide what ships

Use representative tasks: a small edit, a cross-package feature, a misleading assumption, a failed check and a correction in a working tree with unrelated edits. Ask whether the advisor understood the goal, consulted the user at the right time and caught incomplete work. Compare the result with the previous release, not just the number of tool calls.

Keep the default experience sequential and native to Pi. Parallel workers, automatic model switching, mandatory planning files and a separate dashboard are out of scope for these milestones. Revisit them only if user feedback points to a problem the simpler workflow cannot solve.
