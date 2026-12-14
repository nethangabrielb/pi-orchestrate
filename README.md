# pi-orchestrate

Plan with one model. Delegate edits and checks to another. The orchestrator stays in your Pi session and receives a summary of the executor's work, including Git status and a limited unstaged diff.

## Install

Use Pi with virtual model support (tested against Pi 1.10.0), Node.js 22.19+ and `pi` on your PATH. Choose **one** source. Disable any standalone copy of `orchestrate.ts` before loading the package to avoid duplicate registrations.

```sh
# From a local checkout, for one session
pi -e ./pi-orchestrate

# From npm after publication
pi install npm:@nethangabrielb/pi-orchestrate

# From GitHub after the repository is public
pi install git:github.com/nethangabrielb/pi-orchestrate
```

## First run

1. Start Pi or run `/reload`. Use `/login` if you have no available chat models.
2. Run `/orchestrate` and select both models. The built-in defaults may not be available to your account. You can choose the same model twice and set thinking levels separately. Each change saves immediately to `~/.pi/agent/orchestrate.json`.
3. Run `/orchestrate on`, then `/orchestrate status` to confirm the active pair.
4. Try a small task in a disposable checkout: `Delegate a review of README.md. Do not edit files. Report any broken relative links.`
5. Switch back to a regular model with `/model` to restore your previous tools.

If the configuration is malformed, repair it and run `/reload`, or use `/orchestrate` to replace it and reselect both models.

## What the executor can access

The child runs `pi --no-session` in the **same working directory**, with your environment and normal Pi permissions. A separate process is not a sandbox or a Git worktree. File lists and verification commands are instructions, not enforced access controls. The orchestrator also has shell access.

Both models can incur usage charges. The executor's output and Git diff can expose existing edits to the orchestrator's provider. Filename filters are not secret detection. Use trusted projects and review changes locally, including untracked files. Cancellation or the ten-minute timeout does not roll back edits.

## Development

From the repository root, run `npm install`, then `npm run check`. Tests require `tar` and use Pi's loader against an unpacked npm archive in a temporary home. They do not send model requests. Inspect release contents with `npm pack --dry-run`.

For releases, confirm the GitHub URL and npm scope ownership first. Configure npm trusted publishing for `nethangabrielb/pi-orchestrate` and `publish.yml` before using automation. If the package needs an initial manual publish, use `npm publish --access public` once, then enable the trusted publisher for subsequent versions. Publishing a stable GitHub release tagged `v<package version>` triggers the workflow; do not republish an existing version.
