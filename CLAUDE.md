# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

AirGap UX: a Vue 3 app for UX researchers. Researchers sign in, upload interview transcripts (text), tag them, link insights to quotes, and run Jobs-to-be-Done analysis with a small LLM in the browser. Outcomes are scored with the opportunity score formula. Product context: `notes/project-brief.md`; story backlog: `notes/epics/user-stories.md`.

**Direction (2026-10-26):** the app is moving from local-first and air-gapped to **hosted first with our own API and Postgres in the EU**. Read `docs/adr/` before designing anything:
- `0001`: hosted first, own API + EU Postgres (supersedes the vault ADR `notes/epics/adr.md`)
- `0002`: audio/video transcription deferred; the code is archived at tag `archive/audio-transcription` and removed from `main`
- `0003`: AI analysis runs in the browser behind an `AnalysisProvider` interface; a server-side provider may come later
- `0004`: data model. Transcripts never change after upload; quotes are excerpts (segment + offsets) shared by tags, insights and job-card ratings; scores are computed from ratings. Claude writes migrations (rules in `.claude/skills/agent-pipeline/migrations.md`) and the owner reviews them in the PR; if the owner says he will write one himself, review it instead

The Architecture section below describes the code **as it is today**, including the vault parts that are on their way out. Don't build new features on them.

## Commands

```bash
npm run dev            # Vite dev server
npm run build          # vue-tsc -b && vite build
npm test               # vitest run (all *.spec.ts)
npx vitest run src/components/VaultSelector.spec.ts   # single test file
npx vitest run -t "test name"                          # single test by name
npm run type-check     # vue-tsc -b (follows the app and node project references)
npm run lint-check     # eslint src/ --max-warnings 0
npm run code-quality   # type-check + lint + test (run before committing)
```

- ESLint (`eslint.config.js`, flat config) **ignores all `.vue` files**; only `vue-tsc` checks SFCs. Browser globals must be listed explicitly in `eslint.config.js` (`no-undef` is off, but add new globals there when introducing them).
- Tests use **jsdom** with Vitest globals (configured in `vite.config.ts`). `.github/prompts/system.prompt.md` names Vitest Browser Mode as the target, but do not switch environments without discussing it first.
- Local settings live in `.env`, which is gitignored; `.env.example` is the committed template. Add new settings to both.
- `VITE_MOCK_MODE=true` (in `.env`) makes the worker return canned data instantly with no model download or GPU; read via `src/featureFlags.ts` (`MOCK_MODE`). Default is real inference.

## Architecture

**Main thread ↔ worker bridge.** All transformers.js inference runs in `src/workers/ai.worker.ts`. The main thread reaches it only through the `AnalysisProvider` interface (`src/services/ai/analysisProvider.ts`, ADR 0003): `analyze(segments, onProgress)` returns the job cards and `usedFallback`, `cancel()` stops the run. One run at a time: a second `analyze` while one is pending or running is refused with an "already running" error and the first run is unaffected. `WorkerAnalysisProvider` (`src/services/ai/workerAnalysisProvider.ts`) is the only code that creates the worker (lazily, once, reused) and posts typed messages; it sends `LOAD_MODELS`, then `RUN_JTBD_ANALYSIS` after `MODELS_READY`. The message contract lives in `src/workers/messages.ts`: inbound `LOAD_MODELS` / `RUN_JTBD_ANALYSIS`, outbound `PROGRESS` / `MODELS_READY` / `ANALYSIS_COMPLETE` / `ERROR`. Every message carries `mockMode`. The worker must never import Vue or Pinia; when you add a message, update `messages.ts` and handle it in the provider. `src/stores/useResearchStore.ts` (the main Pinia store) holds the state and calls the provider; tests swap in a fake with `setAnalysisProviderFactory`. The entry point is `analyzeSegments(segments, projectName)`, which resolves when the run ends (failures go to `store.error`) and rejects only for a refused call. Switching Project, resetting or signing out cancels the run. Mock transcript and job cards live in `src/services/ai/mockData.ts`. Uploaded transcripts come from `src/stores/useTranscriptsStore.ts` (through `src/services/api/transcriptsApi.ts`); the dashboard passes the selected one's segments to `analyzeSegments`. In Mock Mode it also offers "Analyse sample transcript".

**Models.** `onnx-community/Qwen2.5-0.5B-Instruct`, cached in the browser Cache API after the first load. Model IDs are duplicated in the worker and in `src/services/ai/transformersRuntime.ts` (`MODEL_IDS`); keep both in sync. `configureTransformersRuntime()` runs in `main.ts` before anything else. The worker throttles `PROGRESS` posts (3% threshold). Analysis falls back to deterministic extraction when the LLM output isn't valid JSON (`usedFallback`).

**Domain logic** (`src/domain/opportunity/`) is pure and framework-free: `opportunityScore.ts` implements `Importance + max(Importance − Satisfaction, 0)` (required test cases: I=1,S=10 → 1; I=10,S=1 → 19). `variance.ts` averages multi-speaker outcomes and flags "tension" when Satisfaction differs by more than 3 between speakers. Shared types are in `src/domain/types.ts`.

**Routing / vault.** Hash-history router (`src/router/index.ts`). `/` is `HomeView` (vault selection); `/dashboard` has `meta.requiresVault` and redirects to `/` unless `useVaultStore().activeVault` is set. The vault uses the File System Access API (`showDirectoryPicker({ mode: 'readwrite' })`).

**Placeholders.** `src/stores/processing.ts`, `src/stores/researchProject.ts`, `src/services/storage/indexedDb.ts`, and `src/services/storage/repositories.ts` are empty scaffold files. IndexedDB persistence (`idb`) is not wired up yet.

## Hard constraints

From `.github/prompts/system.prompt.md` and `docs/adr/`. Where that older prompt file still says "air-gapped" or "no cloud", the ADRs win.

- **Privacy / personal data:** data is stored only in our own API and Postgres, hosted in the EU. No third-party analytics, trackers or cloud AI APIs. Collect only what a feature needs, document new personal data before shipping it, and make sure a user's or project's data can actually be deleted.
- **AI work** runs in the browser in Web Workers, behind the `AnalysisProvider` interface (ADR 0003). Transcript text is never sent to a model provider. Load models with `dtype: 'fp16'` or quantized, and show progress state during download/warm-up.
- **Vue:** Composition API with `<script setup lang="ts">` only. **Pinia** setup-style stores (`defineStore('id', () => {...})`) for shared state.
- **Styling:** scoped CSS only, using native CSS nesting and custom properties (tokens in `src/styles/tokens.css`), with BEM / component-first class names. **No Tailwind** or other utility frameworks.
- **Job-card scores** must always carry Evidence (quotes linked to transcript segments) so a human can verify them.
- **Tests:** co-locate them as `*.spec.ts`. Mock transformers pipelines; never download real models in tests. Test worker communication with `postMessage` mocks.

## Workflow conventions

- Branches: `<type>/<planning-id>-<short-slug>` (e.g. `feat/lpm-001-select-vault-action`; types `feat` / `fix` / `chore`). Branch from a clean, up-to-date `main`. Propose the `git checkout -b` command for approval before running it, except for `ready-for-agent` issues run through `/agent-pipeline`, where the label is the approval.
- Commits: `feat(lpm-001-a): ...`. PRs target `main`, and the body references the issue (`Closes #N`). Issue drafts live in `.github/generated-issues/`.
- Before implementing, read the issue's acceptance criteria and the relevant ADRs in `docs/adr/`.
- **Who codes (from 2026-12-11):** Claude writes all code, tests and migrations by default; issues are labelled `ready-for-agent` and the owner (Christian) reviews and merges the PR. `ready-for-human` is only for work that isn't code (decisions that need accounts, contracts or money, such as the hosting choice) or for a task he explicitly says he will code himself.
- **Tasks the owner codes himself** (only when he says so): he writes the code, Claude reviews and advises; don't write it for him unless he asks. Each task must fit one 1–2 hour sitting and end with commit, push and (preferably) merge, so no sitting starts with "where was I". If an issue doesn't fit, propose splitting or re-scoping it before he starts. He codes the functionality first and writes the tests after, so don't push test-first on his tasks. Until he finishes the testing learning module (mid-January 2027) his tests stay rudimentary, possibly just a scaffold: a merge needs the existing suite to pass, not full coverage of the new code. Point out important missing tests in review and log them in `docs/shortcuts.md`.
- After implementing a feature, append a dated entry to `notes/progress.md` (files changed, key decisions, next steps) and tick the matching item in `notes/task-list.md`.
- Don't implement follow-on work you discover along the way on the same branch. Add it to `notes/task-list.md` and raise it with the user.

## Agent skills

### Agent pipeline

`ready-for-agent` issues are worked through with `/agent-pipeline` (`.claude/skills/agent-pipeline/`): A1 writes minimal failing tests, A2 implements, A3 reviews, and the owner triages the findings and merges the PR. This is the default route for code work.

### Issue tracker

GitHub Issues on `HagelBagel/airgap-ux` via `gh`; drafts go in `.github/generated-issues/` first. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `GLOSSARY.md` + `docs/adr/` (the legacy vault ADR at `notes/epics/adr.md` is superseded by ADR 0001). See `docs/agents/domain.md`.
