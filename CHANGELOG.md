# Changelog

## 0.2.1

- Update the npm description and keywords to make multi-model delegation easier to find.
- Explain when to use Pi Orchestrate instead of parallel workers. No runtime or configuration changes.

## 0.2.0

- Preserve Codemode when already enabled, encourage it for multi-step work in both roles and block overlapping executor calls within a session.

- Give the orchestrator responsibility for firsthand investigation, clarifying consequential choices with the user, preparing assignments and reviewing the actual result.
- Require a prepared `execute_task` brief. Custom callers must now provide `task`, `context`, `files`, `acceptance`, `verify` and `stopIf`. An empty file list requests read-only work.
- Distinguish completed, blocked, needs-decision, failed, cancelled and unconfirmed outcomes. A clean process exit alone no longer counts as a successful assignment.
- Keep the existing model pair, thinking preferences, commands and sequential execution. No configuration migration is needed.

- Let `execute_task` run until the executor finishes instead of cancelling the child process after ten minutes. Cancelling the run still stops it.

## 0.1.2

- Clarify the npm and Pi Gallery description to highlight live progress and Git diff review. No runtime changes.

## 0.1.1

- Follow setup, delegation, verification, and review in an illustrated terminal walkthrough.
- Find the extension through a Pi Gallery badge and preview image.
- Expand the quick start, configuration guide, example task, and troubleshooting reference.

No changes to extension behavior or saved preferences.

## 0.1.0

- Configure separate orchestrator and executor models and thinking levels with `/orchestrate`.
- Delegate work to a child Pi process and review progress, usage, Git status and a bounded diff.
