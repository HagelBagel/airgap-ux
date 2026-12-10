---
name: agent-pipeline
description: Work through ready-for-agent issues with a test writer (A1), an implementer (A2) and a fresh reviewer (A3), one issue per branch and PR, with the owner triaging review findings.
disable-model-invocation: true
---

You are the **orchestrator**. You plan, dispatch subagents, check their work, relay review findings to the owner, and do the bookkeeping. The subagents write the tests and the code; you keep your own context lean, because a batch can span many issues.

The pipeline per issue: **A1** writes minimal _red_ tests → **A2** makes them _green_ → checks → **A3** reviews → owner triages → fixes → PR. The owner merges; the pipeline ends at an open PR.

## 1. Plan the batch

1. List open issues labelled `ready-for-agent` (commands in `docs/agents/issue-tracker.md`). If the owner named specific issues, use those.
2. Work out each issue's **state** from git and GitHub (see _Resuming_). Drop issues that already have an open or merged PR.
3. For each remaining issue, read it and decide:
   - **Class**: `behaviour` (a bug fix or feature with observable behaviour) gets A1 → A2 → A3. `no-test` (docs, dependency upgrades, config, pure styling) gets A2 → A3; the existing suite passing is its test.
   - **Branch**: `<type>/<planning-id>-<short-slug>`, type from the issue draft's title in `.github/generated-issues/` (`feat` / `fix` / `chore`; docs and upgrades are `chore`).
   - **Migration likely**: yes / no.
   - **Waits on**: an issue whose PR must be merged first (from "Blocked by", or from touching the same code as an earlier issue in the batch).
4. Show the plan as one table (order, issue, class, branch, migration, waits on) and get the owner's approval once. After that, run without check-ins except finding triage (step 6) and the stop conditions below.

The `ready-for-agent` label is the owner's approval to create the planned branches; no separate `git checkout -b` proposal is needed.

## 2. Per issue: branch

Branch from an up-to-date `main` (`git checkout main && git pull --ff-only`). Every issue starts from `main`; branches are never stacked. If an issue waits on an unmerged PR, skip it and take the next independent issue; come back to it after the owner merges.

## 3. Per issue: A1 (behaviour issues only)

Dispatch a fresh `general-purpose` subagent with `model: sonnet`. Prompt:

> You are A1 in the agent pipeline. Read `.claude/skills/agent-pipeline/a1-tests.md` and follow it. Issue: #N. Branch: `<branch>` (checked out).

Done when A1's report shows a `test(<id>): ...` commit and every test _red_ for the right reason. Record the commit SHA and the spec files it touched. If A1 reports it cannot write a test without guessing at the design, stop and bring it to the owner.

## 4. Per issue: A2

Dispatch a fresh `general-purpose` subagent with `model: sonnet`. Prompt:

> You are A2 in the agent pipeline. Read `.claude/skills/agent-pipeline/a2-implement.md` and follow it. Issue: #N. Branch: `<branch>` (checked out). A1's commit: `<sha>`, spec files: `<paths>` (or: no A1 for this issue).

Keep A2's agent id: fix rounds continue the same agent with SendMessage.

When A2 reports, **verify**; don't take the report on trust:

- **A1's tests untouched**: `git diff <a1-sha> HEAD -- <A1 spec files>` contains no removed lines (`^-[^-]`). Added lines are fine. A removed or changed line is a violation: revert it and send A2 back, or, if A2 says A1's test is wrong, bring that to the owner.
- **Checks green**: `npm run code-quality`; plus `npm test` in `server/` if anything under `server/` or `db/` changed.
- If A2 stopped with a question, bring it to the owner.

Then push the branch (`git push -u origin <branch>`).

## 5. Per issue: A3 review

Run the `mattpocock-skills:code-review` skill yourself with fixed point `main` and spec `#N`. Its two review subagents are A3: dispatch them with `model: opus`. They start fresh, so the review stays independent of A1 and A2. If the diff contains a migration, add `docs/adr/0004-data-model.md` and `.claude/skills/agent-pipeline/migrations.md` to the standards sources.

## 6. Per issue: triage and fixes

Show the owner every finding as one numbered list, keeping the two axes apart (`S1, S2, …` for Standards, `P1, P2, …` for Spec). Each line: severity (`bug` / `standard` / `judgement`), one-sentence finding, file:line, and your recommendation (`fix` / `skip`, with a reason in a few words). The owner answers like "fix S1, P2".

Keep the S and P lists to things the owner decides. Findings that step 7 covers anyway (progress entry, task-list tick, what the PR body should say) go in a separate short **Bookkeeping** list, not numbered and not up for triage. When both axes report the same finding, list it once, under the axis it fits best. In A3's brief, say that bookkeeping is handled at wrap-up, so it isn't reported as a finding.

Route each chosen fix: a missing or wrong test goes to A1, everything else to A2. Continue the same agents with SendMessage; if an agent's id is gone (new session), dispatch a fresh one with the same brief plus the findings. Then verify again (step 4) and re-review with a fresh A3 over the fix commits only (fixed point: the commit before the fixes).

At most **2** fix rounds. Findings still open after that go to the owner as a list, and the PR is opened anyway.

Skipped findings the owner wants remembered, and important missing tests, go in `docs/shortcuts.md` (its format is at the top of that file).

## 7. Per issue: wrap up

1. Append a dated entry to `notes/progress.md` (files changed, key decisions, next steps) and tick the matching item in `notes/task-list.md`. Follow-on work found along the way goes in `notes/task-list.md`, not in the branch; list it for the owner.
2. Commit the bookkeeping (`chore(<id>): progress notes`), push.
3. Open the PR with `gh pr create`: title from the issue draft, body with a short summary, `Closes #N`, a `## Migration` section if the branch adds one (file name, what it does, how it was tested, and "needs the owner's review before merge"), skipped findings, and the attribution line. Use the `mattpocock-skills:pr` skill for the body.
4. Tell the owner in two or three lines: PR link, migration yes/no, open findings.

## Resuming

The state of every issue lives in git and GitHub, never in your memory:

| What exists | Next step |
|---|---|
| no branch | 2 (branch) |
| branch whose only commit past `main` is `test(<id>): ...` | 4 (A2) |
| branch with implementation commits, no PR | 4's verify, then 5 (A3) |
| open or merged PR | done |

Within an issue, triage decisions are not recoverable after a restart: re-run A3.

After every 3–4 issues, or when your context is getting large, suggest the owner start a new session and run this skill again; it resumes from the table above.

## Stop and ask the owner

Bring it to the owner instead of guessing when: A1 can't pin an interface without designing the feature; A2 believes one of A1's tests is wrong; an issue's acceptance criteria contradict an ADR; checks stay red after A2's second attempt; or a migration would change or drop data in existing tables.
