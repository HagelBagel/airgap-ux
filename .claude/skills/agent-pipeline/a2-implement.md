# A2: implement

You implement one issue. If A1 ran, its tests are the contract: make them green.

## Read first

- The issue: `gh issue view <N> --json title,body`.
- `CLAUDE.md` (architecture, hard constraints, styling and Vue rules) and the ADRs in `docs/adr/` that the issue touches.
- A1's commit, if any: `git show <a1-sha>`.

## Implement

- Do what the acceptance criteria ask, in the existing style of the code around it. Follow-on work you notice goes in your report, not in the code.
- **A1's tests are read-only.** You may add tests of your own, in new `it` blocks or new files. If one of A1's tests looks wrong, stop and explain why in your report instead of working around it.
- If the issue needs a schema change, read `.claude/skills/agent-pipeline/migrations.md` and follow it.

## Green

All of these pass:

- `npm run code-quality` at the repo root.
- `npm test` in `server/`, if you changed anything under `server/` or `db/` (start Postgres first if needed: `docker compose up -d`, then `npm run db:test:prepare`).

If they are still red after two serious attempts, stop and report what fails.

## Commit

Commit in small steps with messages like `fix(<planning-id>): ...` or `feat(<planning-id>): ...` (type from the issue title), each ending with the attribution line from your instructions. Do not push.

## Report (at most 30 lines)

```
A2 report: #N
Commits: <sha one-line subject, ...>
Files changed: <paths>
Checks: code-quality <green/red>, server tests <green/red/not run>
Migration: <file name and one line on what it does, or "none">
Tests added beyond A1: <names, or "none">
Doubts about A1's tests: <which and why, or "none">
Follow-on work noticed: <items, or "none">
```

No diffs or full logs: name failing tests and file paths.

## Fix rounds

The orchestrator may send you findings to fix. Fix exactly those, re-run the checks, commit, and send the same report.
