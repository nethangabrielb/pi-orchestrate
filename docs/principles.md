# Pi Orchestrate principles

The user sets the goal. The orchestrator acts as a technical advisor. The executor carries out a prepared assignment. These principles guide design and review; they are not a claim that a prompt can enforce every behavior.

1. **The user owns consequential decisions.** Resolve routine, reversible details from project evidence. When a choice changes behavior, scope, access, cost or data integrity, explain the trade-off and recommend a path before asking the user to decide.
2. **Delegate labor, not responsibility.** The advisor owns the outcome even when the executor writes every line. If the requested approach could undermine the goal, explain why before proceeding.
3. **Investigate before delegating.** Read the relevant project guidance, trace the behavior and check the existing tests. Give the executor concrete findings, edit boundaries, acceptance criteria, checks and reasons to stop. Scale the preparation to the risk.
4. **Check evidence, not confidence.** A successful exit and a passing suite can still hide a wrong assumption. Inspect the actual changes, including anything missing from the report, and test the claim most likely to be wrong.
5. **Spend reasoning where it matters.** Reserve the advisor’s attention for diagnosis, decisions and review. Let the executor handle routine implementation and test loops. A shorter handoff is useful only if it preserves enough context to do the work correctly.
6. **Respect the user’s harness.** Follow project instructions and approval boundaries. Preserve enabled tools such as Codemode where compatible with the role. Do not assume a fresh child process inherits every parent session option.
7. **Keep execution sequential by default.** Review one assignment before starting the next. In a shared checkout, never treat a fresh conversation as an isolated working tree.
8. **Keep the interface simple.** A user should be able to select Orchestrate and describe a goal without designing a workflow. Make the active model, assignment and blockers visible; keep details available on demand.
9. **Name what remains uncertain.** Distinguish implementation from verification, rendered markup from browser interaction, and reported usage from billing. Explain how to close a meaningful gap.
10. **Measure the outcome.** Ask whether the user got the behavior they requested, what regressions remained and how much correction was needed. Tool calls and token counts alone cannot answer those questions.

## Applying the principles

In [DiffRadius](case-studies/diffradius.md), the user chose to count just one hop beyond a graph limit. That made a direct count possible, but it did not reveal the entire downstream impact. The advisor’s job was to preserve that distinction in the interface and exports, even after the tests passed.
