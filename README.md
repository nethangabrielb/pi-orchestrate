# Pi Orchestrate

**Premium reasoning. Economical execution.**

[![npm version](https://img.shields.io/npm/v/%40nethangabrielb%2Fpi-orchestrate?color=cb3837&logo=npm)](https://www.npmjs.com/package/@nethangabrielb/pi-orchestrate)
[![Pi Gallery](https://img.shields.io/badge/Pi-Gallery-6554c0)](https://pi.dev/packages/@nethangabrielb/pi-orchestrate)
[![Package checks](https://github.com/nethangabrielb/pi-orchestrate/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/nethangabrielb/pi-orchestrate/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/nethangabrielb/pi-orchestrate/blob/main/LICENSE)

Use your strongest model to understand the problem and review the solution. Delegate edits and tests to a lower-cost model without switching models or copying context between chats.

Select **Orchestrate** in [Pi](https://pi.dev/) and describe the outcome you want. The orchestrator inspects your project, asks you about consequential decisions and prepares a focused assignment. The executor reports what changed and which checks ran. Back in your session, the orchestrator reviews the evidence against your original request.

```sh
pi install npm:@nethangabrielb/pi-orchestrate
```

[Quick start](#quick-start) · [Example task](#example-task) · [Commands](#commands) · [How it works](#how-it-works) · [Troubleshooting](#troubleshooting)

https://github.com/user-attachments/assets/13efcf06-3691-4f53-819e-fa0dd17de373

## Pi Orchestrate or parallel workers?

Choose **Pi Orchestrate** when you want one model to guide a change from investigation through review. Choose **parallel workers** when you have independent tasks that can run at the same time.

| | Pi Orchestrate | Typical parallel worker setup |
| --- | --- | --- |
| What you configure | An orchestrator and an executor, each with its own model and thinking level | Worker roles, tools and models for different tasks |
| How work runs | One prepared assignment at a time in your working directory | Multiple workers can investigate or implement separate tasks concurrently |
| How results come back | The orchestrator reviews the executor’s report, checks and Git diff before deciding what comes next | The parent gathers results from workers and reconciles their findings or changes |

Both models consume usage. Whether the pairing saves money depends on your providers, the task and how many corrections it needs.

## Quick start

**Requirements:** Node.js 22.19+, `pi` on your `PATH`, and a Pi version with virtual model support. Tested with Pi 1.10.0.

<details>
<summary>Try without installing, install from GitHub, or load a local checkout</summary>

Choose **one** source. If you already have a standalone `orchestrate.ts` extension, disable it before loading the package.

**Try the npm package for one session**

```sh
pi -e npm:@nethangabrielb/pi-orchestrate
```

**Install from GitHub**

```sh
pi install git:github.com/nethangabrielb/pi-orchestrate
```

**Try a local checkout** (from its parent directory)

```sh
pi -e ./pi-orchestrate
```

</details>

### 1. Choose your models

Start Pi or run `/reload` in an open session. Enter `/orchestrate` to open the configuration menu. If no models appear, use `/login` first.

| Role | What it does | What to prioritize |
| --- | --- | --- |
| **Orchestrator** | Investigates the project, prepares assignments and reviews changes against your goal | Reasoning and review quality |
| **Executor** | Edits files, runs checks, and reports what changed | Coding ability, speed, and cost per iteration |

Choose **Set Orchestrator Model**, then **Set Executor Model**. You can use the same model for both roles and set different thinking levels.

**Picker controls:** type to filter · ↑ / ↓ to move · Enter to select · Esc to cancel

### 2. Activate Orchestrate

Run these commands one at a time inside Pi:

```text
/orchestrate on
/orchestrate status
```

Look for **Active** followed by your orchestrator and executor. **Configured** means the pair is saved but your session is still using a regular model.

### 3. Try a read-only task

In a trusted checkout, send this as a normal message:

> Delegate a review of README.md. Check whether its relative links point to existing files. Don’t edit anything. Report broken links and suggest fixes.

Watch for the **Executor** entry. Expand it to see the activity history and full returned report. When you’re done, choose a regular model with `/model` to restore your previous tools.

## Example task

Describe the behavior you need and any constraints. You don’t need to identify the files or design the fix. For example:

```text
Fix parseDate accepting February 30. Keep February 29 valid in leap
years and preserve the public API. Add a regression test. Ask me
before changing how invalid dates are reported.
```

The orchestrator should inspect the parser, callers and tests first. If the error behavior is unclear, it should explain the trade-off and ask you rather than letting the executor choose. After the executor reports back, the orchestrator should check the diff and test evidence against both date cases.

Questions and planning requests normally stay with the orchestrator. You don’t need to call `execute_task` yourself.

## Commands

| Inside Pi | Result |
| --- | --- |
| `/orchestrate` | Choose models and thinking levels. Each selection saves immediately. |
| `/orchestrate on` | Switch to the Orchestrate virtual model. |
| `/orchestrate status` | Show the current pair, thinking levels, and activation state. |
| `/model` | Select a regular model to leave Orchestrate mode. |

<details>
<summary><strong>Configuration file and default models</strong></summary>

Preferences live in `~/.pi/agent/orchestrate.json` and apply across projects. If the file doesn’t exist, the extension starts with these defaults:

```json
{
  "orchestrator": {
    "provider": "openai-codex",
    "id": "gpt-6.3-astra",
    "thinkingLevel": "medium"
  },
  "executor": {
    "provider": "deepseek",
    "id": "deepseek-v4.1-flash",
    "thinkingLevel": "high"
  }
}
```

These providers are **not required**. The picker lists available, authenticated chat models and excludes virtual models. Select a model first to see which thinking levels it supports.

If you edit the file manually, run `/reload` to apply the changes.

</details>

## How it works

```text
Your Pi session                         Child Pi process
┌────────────────────┐                  ┌────────────────────┐
│    Orchestrator    │ ── task ───────▶ │      Executor      │
│ Plan and review    │ ◀── progress ─── │ Edit and run tests │
└────────────────────┘ ◀── report ───── └────────────────────┘
             Same working directory and files
```

The orchestrator uses `read`, `bash` and `execute_task`. It keeps `codemode` if it was active when you switched to Orchestrate. Both roles are instructed to prefer Codemode for multi-step work when available. The child uses its own Pi startup settings, so enable Codemode in Pi’s default tools for both roles rather than only passing a flag to the parent. Codemode can reach tools your harness exposes to scripts, including MCP tools. Keep advisor investigations read-only.

Delegated tasks run sequentially. Each starts a fresh `pi --no-session` process that receives the task brief rather than your full chat history.

Each assignment includes the intended outcome and approach, findings from the orchestrator’s investigation, allowed edit paths, acceptance criteria, checks and when to stop. An empty path list requests read-only work. The executor is instructed to report back rather than expand scope, make unresolved design decisions or keep retrying the same failing check.

The extension checks that the brief is populated. It cannot prove the orchestrator read the right files or that an executor’s claims are true. Progress updates are informational: the orchestrator reviews the report when the child returns, not continuously while it runs.

| What you see | What it tells you |
| --- | --- |
| **Live progress** | Executor model, thinking level, elapsed time, tool calls, and current activity |
| **Executor report** | Assignment outcome, exit status, summary, evidence and usage or cost when reported |
| **Git report** | Before and after status plus a size-limited unstaged diff when Git is available |

**Success means the executor reported completion with evidence.** The orchestrator still needs to inspect the result. Blocked work, unresolved decisions and failed checks return control for reassessment. If a report is missing or malformed, the result is **unconfirmed**. Inspect partial changes before retrying, including after cancellation.

> **Important: the executor is not sandboxed.** It inherits your environment and works in the same directory, not a separate Git worktree. File limits and verification commands are instructions to the model, not enforced permissions.

- **Review local changes.** The diff can include earlier edits and omit untracked file contents. Check `git status` and `git diff` before committing.
- **Protect private data.** Executor output and diffs can reach the orchestrator’s provider. Filename filters cannot detect every secret.
- **Plan for interruptions.** Cancellation stops the run without rolling back edits. Long tasks keep running until the executor finishes or you cancel. Inspect the working tree before retrying.
- **Account for both models.** Both roles can incur provider charges. The executor’s usage summary is not the total session cost.

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| `/orchestrate` is missing | Run `/reload`. Check `pi list` in your shell if you installed the package permanently. |
| No models appear, or a default is unavailable | Run `/login`, then choose both models in `/orchestrate`. |
| Status says **Configured** | Run `/orchestrate on` and check status again. |
| Pi reports duplicate registrations | Keep only one copy: npm, GitHub, or the standalone extension. |
| Pi cannot read the configuration | Repair the JSON and run `/reload`, or use `/orchestrate` to replace it and reselect both models. |
| The executor cannot start `pi` | Run `pi --version` in the shell that launches Pi. Make sure the executable is on `PATH`. |

## Development

From the repository root, with Node.js, npm, and `tar` available:

```sh
npm ci
npm run check
npm pack --dry-run
```

`npm run check` runs TypeScript and tests the unpacked npm archive with Pi’s loader in a temporary home. The tests cover package contents, activation, assignment validation, executor reports, long runs, cancellation and recursive delegation. They use a local stand-in for the executor and send no model requests.

<details>
<summary>Release checklist for maintainers</summary>

1. Configure npm trusted publishing for `nethangabrielb/pi-orchestrate` with workflow filename `publish.yml` and allow direct publishing.
2. Update the version in `package.json` and `package-lock.json`, then add the release notes to `CHANGELOG.md`.
3. Run the checks above and inspect the package contents. Confirm the version has not already been published.
4. Publish a stable GitHub release tagged `v<package version>`. The release workflow checks the package and tag before publishing to npm.

</details>

[Changelog](https://github.com/nethangabrielb/pi-orchestrate/blob/main/CHANGELOG.md) · [Report an issue](https://github.com/nethangabrielb/pi-orchestrate/issues) · [MIT license](https://github.com/nethangabrielb/pi-orchestrate/blob/main/LICENSE)
