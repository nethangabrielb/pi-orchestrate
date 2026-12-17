# Pi Orchestrate: better decisions before more workers

Research snapshot: 2026-12-17. Pi baseline: e0a0197. This is a design proposal, not an implemented feature or benchmark.

## What the current extension actually does

- [Defaults and instructions](../src/orchestrate.ts#L12-L26): the shipped planner is medium effort, executor high. These are configurable, not evidence of anyone’s active settings. The planner is told to plan clearly, scope edits, review the diff and diagnose repeated failures. It need not state uncertainties, dependencies, proof of success or when to stop the executor.
- [Execution](../src/orchestrate.ts#L165-L221): the child gets a fresh, non-persistent session. Events feed progress; the tool waits for process close. Seeing progress is not the same as the planner getting a turn to change course. A clean exit with a normal, nonempty reply can count as success even if the reply says “blocked.” The ten-minute limit was unrelated to any of these decisions.
- [Tool contract](../src/orchestrate.ts#L331-L377): sequential calls, one brief, optional files and verification commands. Each child works in the caller’s directory. Scope is an instruction, not a filesystem boundary. The clipped unstaged diff can include old edits and omit new untracked file contents. Simply switching calls to parallel would also mix workers’ changes and test results.

## What to borrow from Google

[Orchestrator](https://antigravity.google/docs/models/#orchestrator) coordinates two roles **within one conversation**. A read-only planner explores, resolves ambiguity and specifies when the plan should change. Questions stay with the planner; settled follow-ups get short plans. The executor searches, edits, builds and tests. An unexpected interface, unresolved design decision or repeated failed verification returns control to the planner. Longer jobs and new user messages trigger progress review. This is not a promise of simultaneous workers. Google describes the behavior, not a reproducible internal scheduling algorithm.

Other capabilities solve different problems:

| Problem | Google pattern | Pi adaptation |
| --- | --- | --- |
| One difficult, coupled bug | [Boost](https://antigravity.google/docs/boost/): investigate, challenge, fix and recheck | Seek contradicting evidence before trying a second patch. |
| Broad independent work | [Swarm](https://antigravity.google/docs/swarm/): named owners, public briefs, shared board, usually one verifier per 2–4 workers | Show ownership and blockers. Start with two concurrent investigations, not unrestricted writers. |
| Context and write isolation | [Custom subagents](https://antigravity.google/docs/subagents/): fresh context, selectable workspace including Git worktrees | Send only relevant facts and contracts. Do not assume a fresh session isolates files. |
| Repeatable pipelines | [Dynamic Workflows](https://antigravity.google/docs/dynamic-workflows/): parallel phases and sequential pipelines, persistent reviewers | Track dependencies explicitly. Start ready work without waiting for unrelated branches. |
| Multi-milestone work | [Teamwork overview](https://antigravity.google/docs/subagents/#multi-agent-orchestrators): scope first, audit milestones | Keep decisions and evidence across milestones. Defer a full team framework. |

## What people report

Purposive sample of public Google AI Developers Forum threads, not a poll. Reports are perceptions, not verified traces, billing measurements or current product guarantees. Reddit threads were not readable directly and are excluded.

- **Quality versus evidence.** A [launch-thread participant](https://discuss.ai.google.dev/t/gemini-4-neon-and-orchestrator-neon-are-now-available-in-google-antigravity/202301) praised reliability; another asked for a comparison against the planner alone. A [control request](https://discuss.ai.google.dev/t/more-direct-control-over-orchestrator/211922) reports better answers but asks to specify worker count, roles and context to anticipate cost.
- **Delegation versus visibility.** An [Argon user](https://discuss.ai.google.dev/t/argon-as-orchestrator-is-amazing-but/201337) wanted cheaper work delegated at task-appropriate effort. A [devcontainer user](https://discuss.ai.google.dev/t/orchestrator-not-eager-to-dispatch-work-to-subagents/203532) initially thought the planner did everything, then reported that a model-assisted transcript review suggested a handoff had happened. That is not independent proof of routing. Make handoffs observable rather than measuring intelligence by visible worker count.
- **Verification deserves its own routing.** A [version-specific report](https://discuss.ai.google.dev/t/antigravity-2-34-0-agy-1-5-13-orchestrator-modes-downgrade-verification-subagents-to-hydrogen-and-exclude-gemini-4-neon-from-executor-model/203336) describes reviewers inheriting an unintended model. Current [model docs](https://antigravity.google/docs/models/#orchestrator) list Neon as an eligible executor on some plans, so do not generalize the old restriction. Show actual model and effort per role, not just requested settings.
- **Control while running.** A [feature request](https://discuss.ai.google.dev/t/feature-request-first-class-subagent-controls-live-model-effort-visibility-user-invoked-background-subagents-and-self-refining-agent-profiles/203268) asks for visible effort and user-launched background work. A [Swarm report](https://discuss.ai.google.dev/t/bug-status-pill-persistently-displays-waiting-for-subagent-when-swarm-workers-are-parked-in-idle-state/202189) describes a waiting indicator after completion. Distinguish idle, blocked, cancelled, finished and verified. Google’s [changelog](https://antigravity.google/docs/changelog/) also documents live subagent controls.
- **Adjacent Pi evidence.** A [Pi user](https://discuss.ai.google.dev/t/neon-as-orchestrator/204910) wanted cheaper monitoring. This is not an Antigravity benchmark. Use event-driven updates rather than repeated model calls to ask if a job is done.

## Example: “Let me cancel one executor without stopping the others”

Illustrative future run, not observed output. Assume independent background jobs exist. Define success before editing: cancel A, B finishes exactly once, no orphan, no late success for A, and whole-run cancellation still stops both.

1. **Planner:** identify the hard question: who owns cancellation, and what if completion races a click? Define the terminal-state rule: the first accepted terminal transition wins. A late cancel of a finished job is a no-op.
2. **Parallel, read-only:** one worker traces child shutdown and cleanup; another traces the UI’s job identity and designs a deterministic two-child test. The planner maps dependencies and decides what evidence would disprove the design.
3. **Checkpoint:** suppose the first worker discovers only a run-wide signal. Stop the proposed UI-only fix. Revise the contract to give each job its own cancellation handle and propagate parent abort to every live child. No worker should guess at shared semantics.
4. **One writer:** reproduce the failure, implement the contract and wire the UI. Keep this coupled edit together. If test and UI changes later become independent, separate them only on isolated snapshots.
5. **Fresh verifier:** exercise cancellation before start, during work, simultaneous completion, repeated cancel and parent abort. Check both process cleanup and displayed state. If B stops, reopen only the signal-ownership task. Run the combined suite before claiming completion. Report unobserved UI separately.

## Delivery order and evaluation

1. **Improve judgment first.** Keep simple tasks fast. For risky work produce a short visible contract: outcome, assumptions, independent work, replan triggers and evidence. Try high planner effort on hard tasks, not globally. Give the executor explicit stop conditions and return a validated outcome: completed, blocked, needs decision, failed or cancelled. Keep process exit separate from acceptance. Start with bounded milestone calls; genuine mid-flight intervention needs a control channel, not a prompt alone.
2. **Parallelize learning.** Add a bounded batch of two independent readers with enforced read-only capabilities, not merely a “do not edit” prompt. If isolation is unavailable, stay serial. Return findings as they arrive. Expose role, actual model/effort, purpose, status, usage when available and cancel. Ask before exceeding a user-set budget. No automatic wall-clock cutoff.
3. **Parallelize writes last.** Require isolated workspaces from a known baseline, explicit ownership and a single integration owner. Preserve dirty work; serialize if the baseline cannot be reproduced safely. Isolate test resources too. Stop on conflicts, review new files and run checks on the combined result. Never treat two green branches as a green integration.

Compare the current release, higher effort alone, checkpointed serial execution, and checkpointed execution with two readers. Use the same model pair, inputs and starting snapshots; repeat each at least three times. Include a typo, a coupled race, two independent changes, a misleading interface, a blocked child exiting normally and a dirty tree. Score unseen acceptance checks, regressions, unrelated edits, human corrections, elapsed time and combined usage. Reject variants that lose work or misreport success. Prefer parallelism only where it improves quality or latency enough to justify its cost. No performance gains are assumed.
