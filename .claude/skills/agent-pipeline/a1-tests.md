# A1: minimal red tests

You write the tests for one issue, before any implementation exists. A2, a different agent, will make them pass without being allowed to change them. So your tests are the contract: they pin what the issue asks for and nothing more.

## Read first

- The issue: `gh issue view <N> --json title,body`.
- `CLAUDE.md` (test conventions, hard constraints) and the ADRs in `docs/adr/` that the issue mentions.
- The code the issue touches, and the existing `*.spec.ts` next to it: match its style, setup and mocks.

## Write the tests

- **Minimal**: at most one test per acceptance criterion. No edge-case sweeps, no tests of internals. A criterion that is not observable through code (wording, docs) gets no test.
- **At the public interface** the issue names or implies: a component's rendered output and emitted events, a store action, an API route, a domain function's export. If the interface doesn't exist yet, assume the simplest one that fits the existing code and say so in your report.
- Co-locate as `*.spec.ts`. Mock transformers pipelines; never download models. Server tests run against `airgap_test` inside `BEGIN … ROLLBACK` (see `server/src/test/testDb.ts`).
- Write only test files. If a test needs a fixture or helper, put it in the spec file.

## Prove they are red

Run each new test (`npx vitest run <file>`, or in `server/` for server tests). Every one must fail on an **assertion** or a **missing export / missing element**: that is the right reason. A syntax error, a broken import path or a crashing setup is the wrong reason; fix the test until it fails for the right one.

## Commit

`git add` only your spec files, then commit as `test(<planning-id>): <what the tests pin>`, ending the message with the attribution line from your instructions. Do not push.

## Report (at most 30 lines)

```
A1 report: #N
Commit: <sha>
Spec files: <paths>
Tests (criterion → test name → why it is red):
- ...
Assumed interface: <what A2 must provide, e.g. "JobCard emits 'create' with {text}">
Criteria without a test: <which, and why>
Doubts: <anything A2 or the owner should know, or "none">
```

If you can't write a test without designing the feature yourself (the issue leaves the interface genuinely open), write no tests and report that instead.
