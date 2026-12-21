# Project Progress — Sovereign JTBD

---

## 2026-04-28 — Initial Setup Session

### What was done

#### Documentation
- Created `.github/prompts/system.prompt.md` — project-level system prompt with Vue 3 + WebGPU + Strategyn/ODI constraints.
- Created `notes/project-brief.md` — full technical brief including vision, stack, Strategyn formula, user workflow, and UI components.
- Appended **Project Setup ToDo List** to the brief — initial folder/file structure and package install plan.
- Appended **Bootstrap Command Sequence** to the brief — ordered, executable PowerShell commands covering scaffold, installs, and folder/file creation.

#### Project Scaffold
- Initialized **Vue 3 + Vite 8 + TypeScript** app (`sovereign-jtbd`) via `npm create vite@latest`.
- Preserved existing `.github/` and `notes/` directories during scaffold.

#### Dependencies installed
| Category | Packages |
|---|---|
| Runtime | `vue`, `vue-router`, `pinia`, `@xenova/transformers`, `idb` |
| PWA / Offline | `vite-plugin-pwa`, `workbox-window` (installed with `--legacy-peer-deps` due to Vite 8 peer conflict) |
| Linting / Formatting | `eslint`, `prettier`, `eslint-config-prettier`, `eslint-plugin-vue`, `@typescript-eslint/parser`, `@typescript-eslint/eslint-plugin` |
| Testing | `vitest`, `@vue/test-utils`, `jsdom`, `playwright` |
| Playwright browsers | Chromium (147.0.7727.15), Chrome Headless Shell, FFmpeg |

**Total installed: 677 packages.**

> Note: 8 audit vulnerabilities exist in dev/test tooling only (not production code). Run `npm audit fix` when convenient.

#### Folder structure created
```
src/
  app/
  components/
    job-cards/
    upload/
    power-meter/
    tension-map/
  views/
  router/
  stores/
  workers/
  services/
    ai/
    storage/
    export/
  domain/
    strategyn/
    transcript/
  composables/
  styles/
  utils/
public/
  models/
tests/
  unit/
  e2e/
```

#### Placeholder files created (26 total)
`src/router/index.ts`, `src/stores/researchProject.ts`, `src/stores/processing.ts`, `src/workers/ai.worker.ts`, `src/workers/messages.ts`, `src/services/ai/transformersRuntime.ts`, `src/services/ai/transcriptionPipeline.ts`, `src/services/ai/jtbdExtractionPipeline.ts`, `src/services/storage/indexedDb.ts`, `src/services/storage/repositories.ts`, `src/services/export/exportCsv.ts`, `src/services/export/exportJson.ts`, `src/domain/strategyn/opportunityScore.ts`, `src/domain/strategyn/variance.ts`, `src/domain/types.ts`, `src/components/upload/FileDropzone.vue`, `src/components/job-cards/JobCardsTable.vue`, `src/components/job-cards/JobCardEvidencePanel.vue`, `src/components/tension-map/TensionMapBadge.vue`, `src/components/power-meter/PowerMeter.vue`, `src/styles/tokens.css`, `src/styles/base.css`, `.eslintrc.cjs`, `.prettierrc`, `public/manifest.webmanifest`, `README.md`

#### Build verification
`npm run build` — **✓ built in 1.67s**, no errors. Output in `dist/`.

---

## Next Steps (updated 2026-04-29 — session 2)

- [ ] Wire `processMedia` end-to-end in Mock Mode: drop a file → see mock job cards render
- [ ] Implement IndexedDB persistence (`src/services/storage/`)
- [ ] Write Strategyn formula unit tests (edge cases: I=1,S=10 → 1; I=10,S=1 → 19)
- [ ] Add `PowerMeter.vue` — GPU load + CO₂ saved widget in the header
- [ ] Multi-file averaging: when >1 file processed, merge `SpeakerOutcome` arrays before scoring
- [ ] V1 vertical slice end-to-end (real AI): one file → transcript → 5-row JTBD draft table

---

## 2026-04-29 — UI Layer: JobCard + ResearchDashboard

### What was done

#### Design system
- **`src/styles/tokens.css`** — full design token system:
  - Forest Green palette (`--c-forest-*`) for high-opportunity heatmap
  - Amber palette (`--c-amber-*`) for tension/conflict indicators
  - Slate palette (`--c-slate-*`) for neutral/low-priority states
  - Semantic roles (`--color-*`), spacing (`--space-*`), radii, typography, shadows, motion
- **`src/styles/base.css`** — CSS reset + root typography; imports tokens.css
- **`src/main.ts`** — added `import './styles/base.css'` so tokens are globally available

#### Components

| File | Purpose |
|---|---|
| `TensionMapBadge.vue` | Amber pill badge (⚠ icon + "Tension") rendered when `hasTension` is true |
| `JobCardEvidencePanel.vue` | Collapsible evidence section with speaker ID, timestamp, and blockquote; chevron animates on open |
| `JobCard.vue` *(new file)* | Core card: score ring (76 px circle coloured by heatmap class), description, Strategyn sliders, evidence panel |
| `JobCardsTable.vue` | Responsive CSS grid (`auto-fill, minmax(320px, 1fr)`) of `JobCard` components |
| `FileDropzone.vue` | Drag-and-drop zone with active state, hidden file input, browse button |
| `ResearchDashboard.vue` *(new view)* | Full-page shell: sticky header, drop zone, progress bar, error state, sorted results grid |

#### Heatmap design
- Score `> 15` → `.job-card--high` → forest green accent (`--c-forest-700`), green score ring
- Score `10–15` → `.job-card--mid` → sage green accent (`--c-forest-500`), light mint ring
- Score `< 10` → `.job-card--low` → slate accent (`--c-slate-400`), grey ring
- Modifier classes override three local custom properties: `--score-accent`, `--score-bg`, `--score-text`; these propagate automatically into the slider thumb, evidence quote border, and score value colour

#### Slider behaviour
- `localImportance` / `localSatisfaction` refs initialised from props
- `displayScore` computed live as slider moves — instant visual feedback, no store round-trip on every tick
- `onSliderInput` debounces the `store.updateCardScore()` call by 300 ms
- Custom `::-webkit-slider-thumb` styling (size 16 px, border-radius 50 %, accent-color per card class, scale-up on hover)

#### Router
- `src/router/index.ts` updated: root `/` now lazy-loads `ResearchDashboard.vue`

#### Build verification
`npm run build` — **✓ built in 2.19s**, 71 modules, zero TypeScript errors.
CSS correctly code-split: `ResearchDashboard-*.css` (11.5 kB) emitted separately. WASM chunk warning is expected (ONNX runtime).


---

## 2026-04-29 — Worker-First Architecture + Pinia Store

### What was done

#### Dependencies
- Installed `@huggingface/transformers@4.2.0` (`--legacy-peer-deps`). This is the v3+ package (renamed from `@xenova/transformers` at v3.0).

#### Domain layer
- **`src/domain/types.ts`** — all core interfaces: `SpeakerSegment`, `Evidence`, `SpeakerOutcome`, `JobCard`, `ResearchProject`, `ProcessingStage`.
- **`src/domain/strategyn/opportunityScore.ts`** — pure `computeOpportunityScore(I, S)` function with input clamping.
- **`src/domain/strategyn/variance.ts`** — `hasTension(speakerOutcomes)` (max−min satisfaction > 3 threshold) and `averageOutcome()` helper.

#### Worker layer
- **`src/workers/messages.ts`** — fully typed discriminated union message contracts (`WorkerInMessage` / `WorkerOutMessage`) shared between worker and main thread.
- **`src/workers/ai.worker.ts`** — complete Web Worker implementation:
  - Handles `LOAD_MODELS`, `TRANSCRIBE`, `RUN_STRATEGYN_ANALYSIS` messages.
  - Real path: Whisper (ASR) + Qwen2.5-0.5B (LLM) loaded via `@huggingface/transformers` onto WebGPU.
  - Mock path: returns pre-canned `MOCK_SEGMENTS` and `MOCK_JOB_CARDS` instantly, covering normal cards, high-opportunity cards, and a tension card (5-point satisfaction spread).
  - LLM extraction uses structured JSON prompt → `extractJson()` → `matchQuoteToSegment()` (Jaccard word-overlap fuzzy match).
  - Mock Mode controlled per-message via `payload.mockMode: boolean`.

#### Services layer
- **`src/services/ai/transformersRuntime.ts`** — `configureTransformersRuntime()` (env flags) + `MODEL_IDS` constants.

#### Store layer
- **`src/stores/useResearchStore.ts`** — Pinia store bridging the UI and worker:
  - `export const MOCK_MODE = true` — single toggle at top of file for Fast UI Mode.
  - Worker lifecycle: lazy init on first `processMedia()`, terminated by `resetProject()`.
  - Sequencing: `MODELS_READY` → TRANSCRIBE → `TRANSCRIPTION_COMPLETE` → RUN_STRATEGYN_ANALYSIS → `ANALYSIS_COMPLETE` → `applyVariance()` → update store.
  - Audio decoded on main thread via `AudioContext.decodeAudioData()`, mixed to mono Float32Array; skipped entirely in Mock Mode.
  - `updateCardScore(cardId, patch)` recomputes formula in-place for Evidence Drawer sliders.
  - Exposes `processingStage`, `loadProgress`, `currentProject`, `error` as reactive readonly refs.

#### App bootstrap
- **`src/App.vue`** — stripped to blank shell with `<router-view />`.
- **`src/main.ts`** — added `createPinia()` and `configureTransformersRuntime()` calls.
- **`src/router/index.ts`** — minimal router wired to `HomeView`.
- **`src/views/HomeView.vue`** — empty placeholder view created.
- **`vite.config.ts`** — added `worker.format: 'es'` and `optimizeDeps.exclude: ['@huggingface/transformers']`.

#### Build verification
`npm run build` — **✓ built in 999ms**, no TypeScript errors. (Large WASM chunk warning from ONNX runtime is expected and non-blocking.)

---

## 2026-04-29 — Real-Time Pipeline Visibility + ETA Calibration

### What was done

#### Feature Flags
- **`src/featureFlags.ts`** (new file) — centralized `MOCK_MODE` export, replacing inline constant in store for easier testing toggles.

#### Processing Status Component Suite

| File | Purpose |
|---|---|
| `ProcessingStatus.vue` | Top-level status strip: progress bar (loading-models phase), stage label with pulsing dot, fallback badge, sovereign privacy badge, time stats |
| `ProcessingTimeStats.vue` | Elapsed time (mm:ss) and remaining time display; auto-learns stage durations; triggers calibration recordRun on 'done' |
| `ProcessingTaskList.vue` *(new file)* | Visual task checklist: maps `ProcessingStage` enum to 4 UI tasks with status indicators (✓ completed, ● in-progress, ○ pending) |
| `useEtaCalibration.ts` (composable) | Persistent per-device ETA profile; localStorage-backed; auto-learns stage durations; confidence blending for estimates |

#### ResearchDashboard enhancements
- Added sticky header with **Mock Mode badge**, **Auto-calibrate toggle**, **runs counter** (e.g. "Learned from 3 runs"), **Reset ETA button**
- Integrated `useEtaCalibration` composable
- Wired `allowCalibrationLearning` prop (disabled in MOCK_MODE) to ProcessingStatus

#### Problem fixes

| Issue | Root Cause | Solution |
|---|---|---|
| CSS nesting not recognized | Volar not supporting scoped Vue style nesting syntax | Flattened all nested selectors (& syntax) to standalone BEM classes |
| AudioContext autoplay warning | Web Audio API strict user-gesture requirement | Switched to `OfflineAudioContext` for audio decoding (no autoplay restriction) |
| Transformers.js language warning | Whisper pipeline not passed explicit language param | Added `language: 'english'` to pipeline call |
| LLM JSON parsing failures | Qwen 2.5 0.5B produces syntactic errors (trailing commas, ellipsis) | Implemented `extractJson()` with repair logic: strip trailing commas, handle ellipsis truncation |
| Progress bar jitter | Worker sending progress updates too frequently (100+/sec) | Added 1% threshold throttle in worker + 600ms CSS transition easing |
| ETA showing 27 minutes and rising | Single global progress metric unsuitable for multi-stage pipeline | Switched to per-stage estimate tracking; confidence blending as more runs complete |
| Users unable to trust/calibrate ETA | Hidden defaults prevent transparency | Added user-visible calibration controls: auto-toggle, runs counter, reset button |

#### ETA Calibration System
- **Profile storage**: localStorage key `airgapux.eta-calibration.v1` persists:
  - Per-stage average seconds (from completed runs)
  - Sample count per stage (confidence indicator)
  - Auto-calibration enabled flag
- **Confidence blending**: `estimate = default * (1 - confidence) + learned * confidence`
  - Confidence = samples / (samples + constant smoothing factor)
- **Auto-learn**: On `processingStage` transition to 'done', if `allowCalibrationLearning=true`, records actual durations per stage
- **User controls**:
  - Toggle auto-calibration on/off
  - View "Learned from N runs" counter
  - Reset to factory defaults

#### Build verification
`npm run build` — **✓ built successfully**. No new logic errors. (Pre-existing Vue SFC "no default export" Volar warning remains cosmetic.)

---

## 2026-04-30 — JSON Export

### What was done

#### Export service
- **`src/services/export/exportJson.ts`** — implemented `exportJson(cards, projectName)`:
  - Reconstructs the `LlmResponse` shape from store `JobCard[]`: each outcome contains `description`, `importance`, `satisfaction`, `opportunityScore`, and `evidenceQuotes` (plain text array).
  - Adds top-level metadata: `exportedAt` (ISO 8601 timestamp) and `projectName`.
  - **Primary path**: uses the File System Access API (`showSaveFilePicker`) so the user selects the exact save folder and filename.
  - **Fallback path**: creates a Blob URL and triggers a classic `<a download>` for browsers without the API.
  - Output filename pattern: `<project-name>_jtbd.json` (special characters replaced with `_`).

### Next Steps
- Hook exports into IndexedDB persistence layer
- Multi-file averaging: when >1 file processed, merge `SpeakerOutcome` arrays before scoring
- V1 vertical slice end-to-end (real AI): one file → transcript → 5-row JTBD draft table

---

## 2026-05-02 — Mock Mode Fix & Progress Bar Jitter Fix

### What was done

#### Mock Mode Bug Fixed
- **Root cause**: `MOCK_MODE` was hardcoded to `true`, forcing all file drops to trigger mock analysis (5 sec instant mock outcomes) instead of real transcription.
- **Solution**: Changed [src/featureFlags.ts](src/featureFlags.ts) to read from `VITE_MOCK_MODE` env variable. Real analysis now the default; mock only runs if explicitly set.
- **Impact**: Dropped files now trigger real Whisper + Strategyn analysis instead of pre-canned outcomes.

#### Progress Bar Jitter Eliminated
- **Root cause**: 1% throttle threshold too loose during rapid model downloads (100+ callbacks/sec); too many crossed the boundary.
- **Solution**: 
  - Increased `PROGRESS_THRESHOLD` from `0.01` (1%) to `0.03` (3%) in [src/workers/ai.worker.ts](src/workers/ai.worker.ts#L56)
  - Extended CSS transition from `600ms` to `1000ms` in [src/components/ProcessingStatus.vue](src/components/ProcessingStatus.vue#L109) for smoother visual motion
- **Result**: Progress bar now stays smooth from 0–100% instead of jittering until ~20%.

#### Build verification
`npm run build` — **✓ built in 3.23s**, 84 modules. No TypeScript errors.

---

## 2026-05-02 — JSON & CSV Export Implementation

### What was done

#### Export services refactored

| File | Changes |
|---|---|
| `src/services/export/exportJson.ts` | Refactored to export speaker-level outcomes (not aggregated job cards). Format: flat array of objects with `title`, `speaker`, `importance`, `satisfaction`, `evidence`. Uses first evidence quote as string, or empty if no evidence. Preserves File System Access API + blob fallback. |
| `src/services/export/exportCsv.ts` *(new)* | Implemented full CSV export with same speaker-level data structure. CSV columns: title, speaker, importance, satisfaction, evidence. Includes proper field escaping (quotes, newlines, commas). Same file picker / blob fallback pattern. |

#### ResearchDashboard.vue enhancements
- Imported `exportJson` and `exportCsv` functions
- Added `handleExportJson()` and `handleExportCsv()` handler functions
- Added two export buttons (↓ JSON, ↓ CSV) to results header, aligned right
- Updated results header layout to flex with space-between for button placement
- Added `.dashboard__export-btn` styles with hover effects (accent color, background shift)

#### Example output format
```json
[
  {
    "title": "Real-time dashboard updates",
    "speaker": "Speaker_01",
    "importance": 9,
    "satisfaction": 9,
    "evidence": "Being able to see the opportunity scores update in real time... is a game changer"
  },
  {
    "title": "Local memory management/upload process",
    "speaker": "Speaker_02",
    "importance": 10,
    "satisfaction": 2,
    "evidence": "I'm struggling with the upload process... it's a nightmare."
  }
]
```

#### Build verification
`npm run build` — **✓ built in 6.07s**, 84 modules transformed. No TypeScript errors.

---

## 2026-05-02 — JTBD Synthesis, Speaker Batching, and Manual Card Curation

### What was done

#### JTBD prompt moved from atomic extraction to synthesis
- Updated [src/workers/ai.worker.ts](src/workers/ai.worker.ts) system prompt to instruct the model as a JTBD Research Consultant with explicit synthesis behavior.
- Added guidance to combine same-speaker segments into cohesive Desired Outcomes instead of producing one card per segment.
- Added extreme scoring rules (full 1-10 usage), strict speaker attribution, and professional card title requirements.

#### Speaker batching implemented for extraction
- Implemented [src/services/ai/jtbdExtractionPipeline.ts](src/services/ai/jtbdExtractionPipeline.ts):
  - `batchSegmentsBySpeaker(segments, maxChunkSize = 500)` groups consecutive transcript segments by `speakerId`.
  - `chunkBatch()` splits long speaker turns only when combined text exceeds 500 characters.
- Updated [src/workers/ai.worker.ts](src/workers/ai.worker.ts) extraction flow to:
  - Process speaker batches instead of sending one monolithic transcript block.
  - Send each speaker-turn batch to the LLM and accumulate outcomes.
  - Preserve speaker attribution on extracted outcomes.

#### Store-level manual curation: mergeCards action
- Added `mergeCards(cardIds: string[])` to [src/stores/useResearchStore.ts](src/stores/useResearchStore.ts):
  - Uses first selected card as Primary.
  - Appends evidence from all secondary cards into Primary.
  - Recalculates average Importance and Satisfaction across merged cards.
  - Recomputes Opportunity Score from the merged averages.
  - Deletes secondary cards from store state.
  - Sets `hasBeenManuallyEdited = true` on Primary.
- Extended [src/domain/types.ts](src/domain/types.ts) `JobCard` with optional `hasBeenManuallyEdited?: boolean`.

#### JobCards UI: selection + floating merge action bar
- Updated [src/components/job-cards/JobCardsTable.vue](src/components/job-cards/JobCardsTable.vue):
  - Added per-card checkbox selection state.
  - Added bottom floating Action Bar shown when 2+ cards are selected.
  - Added "Merge Selected" button wired to `store.mergeCards(selectedIds)`.
  - Clears selection after merge.
  - Added "Clear" action and selection pruning when card list changes.

#### Verification notes
- Type diagnostics checked on updated files via editor problems:
  - No new errors in [src/services/ai/jtbdExtractionPipeline.ts](src/services/ai/jtbdExtractionPipeline.ts), [src/stores/useResearchStore.ts](src/stores/useResearchStore.ts), and [src/domain/types.ts](src/domain/types.ts).
  - Existing workspace-wide Vue SFC default-export diagnostics remain in multiple components/views and are pre-existing.

---

## 2026-05-14 — LPM-001-a: Add "Select Vault" UI action (GitHub #4)

### Files created
- `src/stores/vault.ts` — new Pinia setup store with `selectVault()` action, `activeVault`, `isSelecting`, and `error` state.
- `src/components/VaultSelector.vue` — button component that calls `vault.selectVault()`. Scoped CSS, CSS custom properties for theming.
- `src/components/VaultSelector.spec.ts` — 2 passing tests: renders button, calls store on click.
- `src/views/HomeView.vue` — wired `VaultSelector` into the home view; shows vault name once selected.

### Key decisions
- Used `window.showDirectoryPicker({ mode: 'readwrite' })` per ADR (File System Access API).
- `AbortError` (user cancels picker) is silently ignored — not treated as an error.
- Raw media is never stored; only the `FileSystemDirectoryHandle` and `name` are held in store state (IndexedDB persistence is a separate task, LPM-001-e).

### Next steps
- [ ] LPM-001-b: Open native directory picker on action (already implemented as part of `selectVault()` — may close directly)
- [ ] LPM-001-c: Request read/write access to selected folder
- [ ] LPM-001-d: Register selected folder as active vault
- [ ] LPM-001-e: Store vault directory handle in IndexedDB
- [ ] LPM-001-f: Ensure vault contents are never uploaded to server

---

## 2026-10-26 — Remove audio/video transcription (ADR 0002)

### Files changed
- Deleted: `services/audio/audioPreprocessor.ts`, `composables/useMediaSync.ts`, `composables/useWavesurferSync.ts`, `components/VideoPlayer.vue` + spec, `components/WaveformTimeline.vue` + spec, empty `services/ai/transcriptionPipeline.ts`.
- `workers/ai.worker.ts`: removed Whisper loading, `TRANSCRIBE` handler, resampling and ASR types. Model loading now reports progress for the LLM only.
- `workers/messages.ts`: removed `TRANSCRIBE` and `TRANSCRIPTION_COMPLETE`.
- New `services/ai/mockData.ts`: mock transcript and job cards moved out of the worker so the store can use the transcript too.
- `stores/useResearchStore.ts`: `processMedia(blob)` replaced by `analyzeSegments(segments, projectName)`, which queues segments until `MODELS_READY`. New `useResearchStore.spec.ts` covers queueing, the warm path, applying results, and reset.
- `views/ResearchDashboard.vue`: removed video, waveform and playback controls. When idle, it shows a "transcript import is coming" notice, plus an "Analyse sample transcript" button in Mock Mode.
- `ProcessingStage` lost `audio-preprocessing` and `transcribing`; status label, task list, ETA calibration and their specs updated.
- Removed `wavesurfer.js` and `@xenova/transformers`; removed the `OfflineAudioContext`/`AudioBuffer` ESLint globals; removed `whisper` from `MODEL_IDS`.

### Key decisions
- Pure removal: real-mode analysis has no entry point until the text import lands. Mock Mode keeps the analysis UI demoable.
- `useEtaCalibration` kept (it also times model loading and LLM stages); only its `transcribing` stage was removed. ADR 0002 corrected.
- `FileDropzone.vue` kept but unused; it will be reworked for transcript upload.

### Next steps
- Plain-text transcript parser + optional timestamps; reuse the drop zone for upload.
- Pre-existing breakages logged in `notes/task-list.md` (`ResearchWorkbench` import, `vue-tsc -b` errors).

---

## 2026-10-26 — Fix ResearchWorkbench (broken import and stub)

### Files changed
- `components/ResearchWorkbench.vue`: restored to the version before `a6876f9` (identical to `242f539`). That commit had replaced the working `<script setup lang="ts">` component with an unfinished Options API stub that imported `./JobCardsTable.vue` (wrong path), had no `transcriptBlocks` prop, and referenced undefined `sortedCards` / `handleExportJson` / `handleExportCsv`.

### Key decisions
- Restored rather than patched: fixing only the import made the spec load, but all 5 tests then failed, and the dashboard would have crashed on `sortedCards.length` as soon as results appeared.
- Dropped the stub's export buttons: `ProcessingStatus` already has them.

### Next steps
- Follow-ups logged in `notes/task-list.md` under "ResearchWorkbench follow-ups" (`v-html` XSS risk, keyboard access, tokens).
- `npm run build` still fails on the logged `vue-tsc -b` errors.

---

## 2026-10-27 — HFP-001: Optional segment timestamps and plain-text transcript parser (#16)

### Files changed
- `domain/types.ts`: `startTime` / `endTime` are optional on `SpeakerSegment` and `Evidence`.
- New `domain/transcript/parsePlainTextTranscript.ts` (+ spec): `Name: text` starts a segment, other non-empty lines continue it, text before the first speaker goes to `Unknown`, blank lines are ignored, `\r\n` is handled. Segments carry no timestamps.
- `stores/useResearchStore.ts`: manual cards no longer get `0` timestamps (spec added).
- `components/job-cards/JobCardEvidencePanel.vue`: timestamp hidden when absent (new spec).

### Key decisions
- Speaker prefix is a short name (max 40 chars, starting with a letter or digit, then letters, digits, spaces, `_ . ' -`) followed by a colon. A line like `Note: ...` inside an answer will start a new "Note" segment; acceptable for now.
- A speaker line with no text and nothing after it is dropped rather than kept as an empty segment.
- Worker unchanged: it already copies the segment's timestamps, which are now simply absent for text transcripts.

### Next steps
- Rework `FileDropzone` for `.txt` upload and wire it to `parsePlainTextTranscript` + `analyzeSegments`.

---

## 2026-10-27 — HFP-002: Data model ADR

### Files changed
- New `docs/adr/0004-data-model.md`: tables and columns for users, projects, participants, transcripts, segments, excerpts, tags, insights, job cards, outcome ratings and the three join tables.
- `CLAUDE.md`: lists ADR 0004.
- `notes/task-list.md`: schema item ticked; migration tool, migrations and follow-ups added.
- `.gitignore`: ignores `notes/llm-brief.md`.

### Key decisions
- Transcripts never change after upload; a changed file becomes a new version (`replaces_transcript_id`), detected by `content_hash` and filename.
- One `excerpts` table (segment + offsets) for all quotes; tags, insights and ratings link to it.
- Speakers are `participants` with a pseudonymous label. Scores are computed from `outcome_ratings`; the sliders write a nullable override on the job card.
- Join tables use composite keys, the one exception to ADR 0001's UUID rule.

### Next steps
- Owner picks a migration tool and local Postgres, then writes the migrations by hand; Claude reviews.

## 2026-10-27 — HFP-003: Local Postgres setup
- We settled on dbmate for the database migration tool
- Put the DATABASE_URL in .env
- Installed postgres:17 image
- Postgres port (5432) bound to 127.0.0.1 only, so the dev database (with its committed password) isn't reachable from the local network. 

## 2026-11-05 — Rename to AirGap UX, drop brand names

### Files changed
- `package.json`, `package-lock.json`: package `sovereign-jtbd` → `airgap-ux`. `index.html`: title `AirGap UX`.
- `src/domain/strategyn/` → `src/domain/opportunity/`; imports updated in `mockData.ts`, `useResearchStore.ts`, `ai.worker.ts`.
- Worker message `RUN_STRATEGYN_ANALYSIS` → `RUN_JTBD_ANALYSIS` (`messages.ts`, `ai.worker.ts`, `useResearchStore.ts` + spec); `runStrategynAnalysis` → `runJtbdAnalysis`.
- Comments and UI text: dashboard title, `types.ts`, `tokens.css`, `opportunityScore.ts`, `JobCard.vue`; "Sovereign Badge" → "Privacy Badge" (`ProcessingStatus.vue`, `ResearchDashboard.vue`).
- Local DB user/name `sovereign` → `airgap` in `compose.yaml`, `.env` and the README `psql` command.
- `CLAUDE.md`, `.github/prompts/system.prompt.md`, `notes/project-brief.md`: "opportunity score" instead of Strategyn/ODI.

### Key decisions
- Dated history (`progress.md`, `market-research.md`) and the owner's `ux-notes.md` keep the old names.

### Next steps
- Owner runs `docker compose down -v && docker compose up -d` and `npx dbmate up` to recreate the local database under the new user.
- `notes/epics/file-mgmt-&-storage.md` still says "ODI priority" and "Sovereign Data"; not in this task's scope.

## 2026-11-05 — HFP-004: Remove the vault flow (#22)

### Files changed
- Removed `src/views/HomeView.vue`, `src/components/VaultSelector.vue`, `src/stores/vault.ts` and their specs.
- `src/router/index.ts`: dropped the `requiresVault` guard and `/dashboard`; `/` renders `ResearchDashboard`.
- `GLOSSARY.md` created (User, Project; "vault" listed under _Avoid_).
- `notes/task-list.md`: vault removal ticked, LPM-001 marked superseded, `showDirectoryPicker` type error removed from the breakages list.

### Key decisions
- The vault code is archived at tag `archive/vault-flow` (same approach as ADR 0002) in case a local mode returns.
- Removed rather than bypassed: ADR 0001 had already retired the vault, so a dev bypass would have kept dead code alive.
- The app now opens in every browser; the File System Access API only worked in Chromium.

### Next steps
- After merge: close #4–#9 as not planned, linking ADR 0001 and the tag.
- HFP-005: projects API slice (Hono + `pg` in `server/`, Vite `/api` proxy, seeded dev user, list/create/delete, project list on `/`, ADR 0005).

## 2026-11-06 — HFP-005: Projects API slice (#24), Claude's part

### Files changed
- `server/` (new package): `src/config.ts`, `src/db/pool.ts`, `src/app.ts`, `src/index.ts`, `src/projects/{dto,routes,queries}.ts`, `src/test/testDb.ts`, specs, `scripts/seed.ts`, `tsconfig.json`, `vitest.config.ts`, `README.md`, npm scripts `dev` / `test` / `seed` / `type-check`.
- Root: `vite.config.ts` (proxy `/api` → `127.0.0.1:3001`; Vitest excludes `server/**`), `package.json` (`db:test:prepare`), `.env` (`TEST_DATABASE_URL`, `DEV_USER_ID`), `eslint.config.js` (`fetch`, `Response` globals).
- App: `src/services/api/projectsApi.ts`, `src/stores/useProjectsStore.ts`, `src/views/ProjectListView.vue` on `/`, `/projects/:id` → `ResearchDashboard` (`id` prop), `useResearchStore.openProject`. Specs for each.
- `docs/adr/0005-api-hono-raw-sql-same-origin.md` (Proposed).

### Key decisions
- `createApp({ db, devUserId })` takes anything with `.query`, so API tests run on one connection inside `BEGIN … ROLLBACK` against `airgap_test`. The test helper refuses a database whose name doesn't end in `_test`.
- Name validation in the API (trim, 1–200 code points) mirrors the CHECK. The CHECK uses plain `btrim` (spaces only), so the API is stricter for tabs/newlines; documented in `dto.ts`.
- Malformed UUID on DELETE → 400; another owner's or unknown id → 404.
- `openProject` resets the in-memory analysis only when the Project id changes; returning to the same Project keeps it. The dashboard waits for `openProject` before showing analysis, so the previous Project's results never flash.
- Server keeps Vitest 5 and uses the root's `tsc`; frontend Vitest 5 upgrade noted in `task-list.md`.

### Next steps
- Owner: SQL in `server/src/projects/queries.ts`, `db/seed.sql` (user id `00000000-0000-4000-8000-000000000001`), `projects.name` CHECK migration.
- Then: `docker compose up -d`, `npx dbmate up`, `npm run db:test:prepare`, `cd server && npm test`; tick HFP-005 in `task-list.md` when green.
- ~~No delete button in the UI yet (the endpoint exists; not in the issue's App criteria).~~ Done in HFP-007 (2026-11-11, PR #29).

### Follow-up: `.env` no longer tracked
- Settings moved to a committed `.env.example`; `.env` is gitignored and removed from the index (`git rm --cached`). Fresh clones run `cp .env.example .env`. The server's Vitest config says so if `.env` is missing.
- Caveat: pulling this commit into another existing clone deletes that clone's `.env`; recreate it from `.env.example`.

## 2026-11-09 — HFP-005: Projects API slice (#24), owner's part

### Files changed
- `server/src/projects/queries.ts`: the list, create and delete SQL (written by the owner).
- `db/migrations/20261109132042_projects_name_check.sql` and `db/schema.sql`: CHECK on `projects.name` (written by the owner).
- `db/seed.sql`: dev User and one sample Project (written by the owner).
- `docs/adr/0005-api-hono-raw-sql-same-origin.md`: status Accepted.
- `notes/task-list.md`: HFP-005 items ticked; UI delete added as follow-up.

### Key decisions
- The project list sorts by `created_at DESC, id`: newest first, with `id` as a tie-break so rows created in one transaction keep a stable order.
- The seed uses `ON CONFLICT DO NOTHING` without a conflict target, so it is safe to re-run whichever unique column (`id` or `email`) conflicts. The sample Project has a fixed id so a re-run can't duplicate it.

### Verification
- Root `npm run code-quality`: 61 tests pass, plus type-check and lint. `server/`: type-check passes, 29 tests pass against `airgap_test`.

### Next steps
- ~~Add a way to delete a Project in the UI (in `notes/task-list.md`), on its own branch.~~ Done in HFP-007 (2026-11-11, PR #29).
- From the next slice (transcript upload) the owner writes the API plumbing too.

## 2026-11-10 — HFP-006: same-project links enforced by the schema

### Files changed
- `db/migrations/20261110133029_project_scoped_foreign_keys.sql` and `db/schema.sql`: `project_id` added to `segments`, `excerpts`, `outcome_ratings`, `excerpt_tags`, `insight_excerpts` and `rating_excerpts` (backfilled from the parent, then `NOT NULL`). `UNIQUE (id, project_id)` on each parent. Every parent link is now a composite FK on `(parent_id, project_id)`, and the old single-column FKs are dropped. Owner wrote the first blocks; Claude wrote the rest.
- `docs/adr/0004-data-model.md`: consequence recording the denormalization and the rejected API-only option.
- `server/src/projects/projects.spec.ts`: the cascade-delete fixture passes `project_id` for its segment and excerpt.
- `notes/task-list.md`: item ticked; delete bug and API follow-up added.

### Key decisions
- Denormalize rather than check in the API: the foreign keys enforce the rule for every writer, and the API only checks that the user owns the Project. Safe because a row never moves between Projects, and a wrong copy is rejected, not stored.
- Delete rules kept: `CASCADE` everywhere, `segments.participant_id` stays `NO ACTION`, and `replaces_transcript_id` uses `ON DELETE SET NULL (replaces_transcript_id)` so `project_id` is not nulled.

### Verification
- A psql script tries all nine cross-project links; each is rejected with `foreign_key_violation`. Valid links and speakerless segments are accepted.
- `dbmate rollback` + `dbmate up` run cleanly. `server/`: type-check passes, 29 tests pass.

### Next steps
- Fix: deleting a User/Project fails when a Participant has Segments (existed before this change; in `task-list.md`).
- Local `.env` was deleted by pulling the HFP-005 commit that untracked it (see the caveat above); recreated from `.env.example`.

## 2026-11-11 — HFP-007: delete a Project from the project list

### Files changed
- `src/services/api/projectsApi.ts` (+ spec): `deleteProject(id)`; `request` returns `undefined` on 204 instead of parsing an empty body.
- `src/stores/useProjectsStore.ts` (+ spec): `remove(id)`.
- `src/components/ConfirmDialog.vue` (+ spec): reusable modal confirmation on the native `<dialog>`.
- `src/views/ProjectListView.vue` (+ spec): Delete button per row, confirmation dialog, focus handling.
- `src/styles/tokens.css`: red palette and `--color-danger` / `--color-danger-bg`.
- `src/test/stubDialog.ts`: `showModal()`/`close()` polyfill for jsdom. `eslint.config.js`: `HTMLDialogElement` global.
- `.github/generated-issues/HFP-007.md`: issue draft.

### Key decisions
- Wait for the API before removing the row, rather than removing it first and restoring it on failure: the delete can't be undone, so the list shouldn't show it gone before it is. A 404 counts as success.
- Native `<dialog>` with `showModal()` instead of `window.confirm` (can't be styled or explain the consequences well) or a dialog library (new dependency). The parent owns `open`; Esc is turned into a `cancel` event so the parent decides, and the dialog can't be dismissed while the request runs.
- A plain confirmation naming the Project, not "type the name to confirm". Easy to add later if needed.
- The Delete button sits beside the `RouterLink`, since a button inside a link is invalid HTML. The `<li>` became the card.
- After a delete, focus moves to the "Projects" heading; otherwise it would fall back to `<body>` with the removed button.

### Verification
- Root `npm run code-quality`: 76 tests pass, plus type-check and lint. Not tried against the real API (Docker was off).

### Next steps
- Fix the Participant/Segments delete bug before transcript upload lands, or deleting a real Project will fail with a 500.

## 2026-11-18 — Task list review

### Files changed
- `notes/task-list.md`: compared with this file and the code.
  - Ticked "Scaffold own API with SQL migrations". The work was done in HFP-003 (dbmate migrations) and HFP-005 (`server/`), but the item was never ticked.
  - Ticked the `vue-tsc -b` breakage: `npx vue-tsc -b` now exits 0.
  - Reworded the GLOSSARY item: the file exists since HFP-004, but only defines User and Project.

### Checked and still open
- Participant/Segments delete bug (no `DEFERRABLE` FK yet), `AnalysisProvider`, `FileDropzone` rework, `Evidence` segment ID + offsets, `v-html` in `ResearchWorkbench`, `JobCard` slider sync and writable `currentProject`, analysis re-entry, Vitest 5 upgrade on the frontend (still `^4.1.5`), `vite-plugin-pwa` peer conflict, project brief (still describes the local-first V1).
- HFP-004's "close #4–#9" step is done: #5–#9 are closed as not planned, and #4 as completed. HFP-007 was merged in PR #29.

## 2026-11-18 — Roadmap and issues for the open tasks

### Files changed
- `.github/generated-issues/HFP-008.md` to `HFP-025.md`: one draft per open task-list item, each with a "Blocked by" section and a suggested triage label. `HFP-roadmap.md`: the overview.
- GitHub: roadmap #30, with HFP-008 to HFP-025 as sub-issues #31–#48. Native blocked-by links: #34 ← #31, #32, #33; #36 ← #35; #37 ← #34, #35; #38 ← #37; #39 ← #34, #37.
- `notes/task-list.md`: pointer to the roadmap issue at the top.

### Key decisions
- Grouped related items: the three re-entry tasks became HFP-013; `project_id` on every insert is folded into transcript upload (HFP-011); `currentProject` readonly is folded into the slider fix (HFP-017).
- Labels: migrations, the owner's SQL and API plumbing, and decisions are `ready-for-human`; the rest are `ready-for-agent`; re-anchoring excerpts (HFP-016) is `needs-triage`.

### Next steps
- Start with #31 (HFP-008) or #32 (HFP-009), the first unblocked steps toward transcript upload. Or pick a standalone issue (#40–#46) for a short session.
- Consider splitting #34 (transcript upload) into API and app issues before starting it.

## 2026-11-20 — HFP-026: clean up UI left over from the air-gapped design (#50)

### Files changed
- `src/components/AppHeader.vue` (new): the shared header. "AirGap UX" is a link to `/`, not a heading; a default slot holds page actions.
- `src/views/ProjectListView.vue`: uses `AppHeader`. "Projects" is now the page's only `<h1>` (it was an `<h2>` under an `<h1>` AirGap UX); post-delete focus still targets it. Subtitle removed.
- `src/views/ResearchDashboard.vue`: uses `AppHeader`, with "Start over" in its slot. The back link and the `<h1>` (Project name, or "Project" while loading) moved into the page body, so all lookup states share one `<main>` and one `<h1>`. Removed the subtitle, the Settings button, and dead styles for the settings button, the old ETA controls and `__controls`.
- `src/components/AppSettings.vue`: deleted. `useEtaCalibration` is untouched; auto-calibrate still defaults to on.
- `src/components/ProcessingStatus.vue`: removed the "100% Private | 0g CO₂ Transferred" badge with its icon and styles.
- `src/services/ai/transformersRuntime.ts`: reworded the "air-gapped PWA" comment.
- Specs: header tests in `ProjectListView.spec.ts` and `ResearchDashboard.spec.ts` (app name links to `/`, one `<h1>` each, header present while loading); dropped the `AppSettings` stub.

### Key decisions
- The header is a component with a slot rather than a layout route in `App.vue`, so each page still decides its own actions. Moving it to `App.vue` would also work, but then page actions such as "Start over" would need a teleport or a store.

### Next steps
- A browser that saved `autoCalibrate: false` earlier keeps it, and there is no longer any UI to turn it back on. Only matters on dev machines that unticked the box.
- `ResearchDashboard.vue` still has unused styles (`__logo`, `__mock-badge`, `__mock-dot`) that predate this issue.

## 2026-12-09 — Agent pipeline skill

### Files changed
- `.claude/skills/agent-pipeline/` (new): `SKILL.md` (the orchestrator's steps), `a1-tests.md`, `a2-implement.md` and `migrations.md` (briefs the subagents read).
- `docs/adr/0004-data-model.md`: dated amendment so agents may write migrations for `ready-for-agent` issues.
- `CLAUDE.md`: the same migration exception, the branch-approval exception for pipeline runs, and a pointer to the skill.

### Key decisions
- A1 writes minimal failing tests (at most one per acceptance criterion) and commits them; A2 may add tests but never change A1's. The orchestrator checks this with a diff, not a hook.
- A3 is the `code-review` skill's two review subagents, run on Opus, so the reviewer starts fresh each time.
- Issues without testable behaviour (docs, upgrades, styling) skip A1.
- State lives in git and GitHub, so a new session can resume a batch.

### Next steps
- Run `/agent-pipeline` on the 11 `ready-for-agent` issues; review after the first one or two whether the A1/A2 split pays off.

## 2026-12-09 — HFP-009: render transcript highlights without v-html (#32)

### Files changed
- `src/domain/transcript/splitHighlights.ts` (new): pure `splitHighlights(text, needles)` that returns `{ text, highlighted }` segments. Case-insensitive, regex characters matched literally, empty needles ignored, overlapping and adjacent matches merged so no text appears twice.
- `src/components/ResearchWorkbench.vue`: no `v-html` left. Each transcript block renders `splitHighlights` segments as text nodes, with `<mark class="highlight-active">` around matches. A template comment explains why the `<p>` contents stay on one line (whitespace between the nodes would show as spaces).
- Specs: `src/components/ResearchWorkbench.highlight.spec.ts` (markup in a transcript stays literal text, the active card's evidence is wrapped in `<mark>`) and `src/domain/transcript/splitHighlights.spec.ts` (10 cases).

### Key decisions
- Matching is now fully case-insensitive. The old code only highlighted when a case-sensitive `includes` matched first, then used a `gi` regex.
- Built through the agent pipeline: A1 tests, A2 implementation, A3 review with one fix round (S2 comment, S4 extraction, P2 specs) plus a comment fix.

### Next steps
- `scrollToEvidence` is still case-sensitive (added to `notes/task-list.md`).
- HFP-022 (#45) and HFP-023 (#46) touch the same template and wait for this PR.

## 2026-12-09 — HFP-017: job card sliders show stale values after a merge (#40)

### Files changed
- `src/components/job-cards/JobCard.vue`: the sliders follow the card's averages through one `immediate` watch and a `syncFromCard()` function. While a debounced update is pending the watch leaves the sliders alone (the user's value wins). The update sends only the slider(s) the user moved, then re-syncs both from the card. A pending update is cancelled on unmount.
- `src/stores/useResearchStore.ts`: `currentProject` is returned `readonly`; every change goes through an action.
- Specs: `JobCard.spec.ts` (outside change with a new object and in place, unmount cancels the update, only the moved slider is sent, re-sync after a send that changes nothing) and `useResearchStore.spec.ts` (writes to `currentProject` from outside are ignored).

### Key decisions
- Only the moved slider is sent, so a merge arriving while the user drags keeps its value on the other field. The existing test "calls store with debounced score updates" now expects `{ importance: 8 }` only.
- Built through the agent pipeline with two fix rounds (S1, S2, S3, P1, P2, then P6).

### Next steps
- Three follow-ups in `notes/task-list.md`: `hasTension` not recomputed in `updateCardScore`, the sync assumption once saving is async, and a misplaced comment in `JobCard.vue`.

## 2026-12-09 — HFP-020: fill in GLOSSARY.md (#43)

### Files changed
- `GLOSSARY.md`: new entries for Transcript (with transcript version), Segment, Participant, Excerpt, Tag, Insight, Evidence, Job card, Desired outcome, Outcome rating, Opportunity score and Tension, each with _Avoid_ terms. "Job card" in sentence case throughout. Planned-only behaviour is marked "(target)". A new section lists where the code and ADR 0004 disagree (`speakerId` / `SpeakerSegment` / `SpeakerOutcome` names, free-text Evidence, stored vs computed scores, `hasBeenManuallyEdited` vs `origin`, segment creation) and the terms that don't exist in the code yet.
- `notes/task-list.md`: glossary item ticked. Follow-ups for the renames, `origin`, and the sliders writing overrides. Existing Evidence and computed-score items tagged with HFP-014 (#37) and HFP-015 (#38).

### Key decisions
- ADR 0004's terms are the target wherever the code differs. "Excerpt" replaces "quote" in the data model and API; the UI may still say quote.
- Built through the agent pipeline: A2, then A3 with two fix rounds (S1–S4, P1, P2, P4, P5; then S5–S7, P7) and a wording fix.

### Next steps
- Open judgement calls from the last review (in the PR): one style for the "(target)" marker; the slider-override follow-up is a behaviour change filed under the rename section and overlaps the HFP-017 `hasTension` follow-up in `updateCardScore`.

## 2026-12-09 — HFP-021: update the project brief to the hosted-first scope (#44)

### Files changed
- `notes/project-brief.md`: rewritten to follow ADRs 0001–0006 and the GLOSSARY terms (PR #64). Vision, architecture (Hono API, EU Postgres, in-browser `AnalysisProvider`), data model and workflow, with planned parts marked "(target)". A Privacy promise subsection (EU hosting provider and opt-in AI provider as the only third parties; transcripts not sent to a model provider by default). A "Later" section with ADR links, or "owner's judgement, no ADR" where none applies: transcription and diarization, vault and the local / air-gapped option, air-gap toggle and offline PWA, power meter / CO2, vector search, server-side AI provider, Codebook export. Obsolete scaffold content removed (setup checklists, bootstrap commands incl. the PWA installs, React prompt, audio feature list).
- `notes/task-list.md`: HFP-021 ticked; follow-ups for transcript formats beyond plain text and for deleting the unused `PowerMeter.vue`.

### Key decisions
- Rewritten rather than patched. The Tension rule is defined in `GLOSSARY.md`, so PR #64 must merge first.
- Built through the agent pipeline: A2, then A3 with two fix rounds (S1–S8, P1–P4, P6; then S10, P8).

### Next steps
- Open finding: the privacy bullet allows an opt-in AI provider but still says "no … cloud AI APIs"; CLAUDE.md has the same absolute wording. Align both with ADR 0003's conditions (EU, DPA, updated privacy notice, grounding evals).
- Owner reviews the wording.

## 2026-12-09 - HFP-019: remove vite-plugin-pwa (#42)

### Files changed
- `package.json`, `package-lock.json`: removed `vite-plugin-pwa` and `workbox-window` (never configured or imported; peer conflict with Vite 8).
- `CLAUDE.md`: dropped the plugin from the Placeholders note.
- `notes/task-list.md`: ticked the item.

### Key decisions
- Removed rather than configured, since offline support is no goal after ADR 0001.

### Next steps
- The HFP-019 criterion "`npm run build` passes" is not met: `vue-tsc -b` fails with pre-existing readonly-type errors (see HFP-027 in `notes/task-list.md`).

## 2026-12-10 - HFP-027: readonly job cards and a type-check that checks (#63)

### Files changed
- `package.json`: `type-check` is now `vue-tsc -b`, so it follows the root `tsconfig.json` references (app + node). Before, `vue-tsc --noEmit` checked no files. Build info goes to gitignored `node_modules/.tmp/*.tsbuildinfo`; nothing is emitted.
- `CLAUDE.md`: Commands line for `type-check`.
- `src/domain/types.ts`: new framework-free `ReadonlyDeep<T>`.
- `src/services/export/exportCsv.ts`, `exportJson.ts`, `src/components/job-cards/JobCardsTable.vue`, `JobCard.vue`: take `readonly ReadonlyDeep<JobCard>[]` / `ReadonlyDeep<JobCard>`.
- `src/components/job-cards/JobCardEvidencePanel.vue`: `readonly Evidence[]`; `src/components/ResearchWorkbench.vue`: `transcriptBlocks` is `readonly TranscriptBlock[]`.

### Key decisions
- `currentProject` stays readonly; read-only consumers take readonly types, no casts.
- Own `ReadonlyDeep` instead of Vue's `DeepReadonly`, to keep `src/domain` and `src/services` free of Vue. Named differently so auto-import can't mix them up (review finding S2).
- Store `readonly()` is deep, so the job-card types needed deep readonly; `transcriptBlocks` and evidence only need a shallow readonly array.
- Built through the agent pipeline: A2, A3, one fix round (rename).

### Next steps
- `server/` type-check is still outside `code-quality` (task-list).

## 2026-12-10 - HFP-018: upgrade the frontend to Vitest 5 (#41)

### Files changed
- `package.json`, `package-lock.json`: `vitest` `^4.1.5` to `^5.1.2` (matches `server/`).
- `CLAUDE.md`: removed the dead `.windsurf/skills/write-unit-test` and `vitest-4-reference.md` pointers from the Tests bullet.
- `notes/task-list.md`: ticked the item; added a follow-on for the other dead `.windsurf` reference.

### Key decisions
- No config or spec changes were needed: `vite.config.ts` and all 98 tests pass unchanged on Vitest 5, jsdom kept.
- Also fixed the dead `implement-feature` skill reference at CLAUDE.md:49 (fix round 1).
- The `.windsurf/` docs criterion could not be met (folder deleted in `a6876f9`); the references were removed instead of recreating the files.

### Next steps
- None.

## 2026-12-10 - HFP-022: create a job card from the keyboard (#45)

### Files changed
- `src/components/ResearchWorkbench.vue`: the transcript paragraph is focusable (`tabindex="0"`) and opens the "Create Card" menu on `keyup` from the current selection, as `mouseup` does. The menu is `role="toolbar"` with `aria-label="Selection actions"`; focus moves to its button when it opens from the keyboard; Esc closes it and returns focus to the paragraph; it closes when focus leaves it. A visually hidden `role="status"` region announces "Card created". The card text is the selection limited to the paragraph. The mouse and keyboard paths share `openMenuForSelection` / `selectedTextWithin`; `resetMenu()` clears the menu state. The new focus ring uses `--color-accent` in native nesting.
- `src/components/ResearchWorkbench.keyboard.spec.ts` (new): 7 tests covering keyboard open, Esc, accessible name and announcement, creating a card, no reopen after Esc on an unchanged selection, an announcement for every creation, and Ctrl+A limited to the paragraph.
- `docs/shortcuts.md`: started the list; untested parts and the announcement timing.
- `notes/task-list.md`: ticked the item; added four follow-ups.

### Key decisions
- `keyup` on the paragraph rather than `selectionchange` or a separate button. Escape and Tab keyups are ignored, and after Esc the menu only reopens when the selected text changes.
- Focusout with a null `relatedTarget` doesn't close the menu, so Safari mouse clicks (which don't focus the button) still work.
- The live region is cleared, then set on `nextTick`, so a second card is announced too.
- Built through the agent pipeline: A1, A2, A3, two fix rounds (S1–S5 and P1–P5, then a stronger live-region test). A1's first live-region test could never pass (MutationObserver records were already delivered before `takeRecords()`); A2 stopped on it and A1 rewrote it.

### Next steps
- Keyboard path that doesn't depend on selecting text (real browsers need caret browsing for Shift+arrows on plain text). Needs a design decision.
- Check the "Card created" announcement with NVDA.
- HFP-023 (#46) next: colour tokens and the results heading (owner chose to add it).

## 2026-12-10 - HFP-023: ResearchWorkbench colour tokens and results heading (#46)

### Files changed
- `src/components/ResearchWorkbench.vue`: an `h2` "Desired Outcomes" with the count ("1 outcome" / "N outcomes") above the job cards. No hex or `rgb()` literals left: borders, hover, menu surface and shadow, Create Card button (now `--color-accent` with hover/active tokens, nested), speaker label, selected block and highlighted quote all use tokens. The highlighted quote has a 2px `--color-accent` underline as a cue that doesn't rely on colour alone.
- `src/styles/tokens.css`: new semantic tokens `--color-accent-hover`, `--color-accent-active`, `--color-on-accent`, `--color-highlight-bg` (forest-200); the palette header says forest is also the accent and the highlight colour.
- `src/components/ResearchWorkbench.heading.spec.ts` (new): heading level and text, plural and singular count.
- `docs/shortcuts.md`, `notes/task-list.md`: ticked both items; follow-ups for the remaining hard-coded spacing and the reuse of the new tokens.

### Key decisions
- Heading added (owner). `h2`, because the dashboard's only `h1` is the project name and the workbench sits right under it.
- Blue became the project's forest-green accent; the tokens have no blue. The old blue button with white text was 3.68:1 (an AA fail); now 6.39:1.
- The highlight no longer uses amber, which the tokens reserve for tension. Its fill is too faint on its own (1.41:1 on white), so the underline is the cue (at least 4.55:1 in every state).
- Comments state the contrast requirement rather than measured numbers, so they don't go stale when a token changes.
- Built through the agent pipeline: A1, A2, A3, two fix rounds (S1, P1, P2; then S6, S7, P4).

### Next steps
- Look at the new colours in the browser.
- The follow-ups in `notes/task-list.md` (spacing tokens, reuse of the new tokens).

## 2026-12-11: role change, Claude codes by default

- From today Claude writes all code, tests and migrations by default; the owner reviews and merges. He codes a task himself only when he says so.
- Files: `CLAUDE.md` (Workflow conventions, ADR 0004 line, agent pipeline), `docs/agents/triage-labels.md`, `docs/adr/0004-data-model.md` (amendment), `.claude/skills/agent-pipeline/migrations.md`, issue drafts HFP-008/010/011/012/025.
- GitHub: #31, #33, #34, #35, #48 relabelled `ready-for-human` → `ready-for-agent`. #47 (HFP-024, EU host) stays `ready-for-human`: a decision with accounts and a DPA, not code. #39 (HFP-016) stays `needs-triage`.
- Next: HFP-025 wiring (#48) continues from the owner's work in `git stash@{0}`, not from scratch.

## 2026-12-11 - HFP-025 slice 1: project routes read the User from the session (#48)

### Files changed
- `server/src/app.ts`: `sessionMiddleware({ db, devUserId })` mounted on `/projects/*` before the project routes; `currentUserId` removed.
- `server/src/projects/routes.ts`: `Hono<Env>`; GET, POST and DELETE read `c.get('userId')`; `currentUserId` left `ProjectRoutesDeps`.
- `server/src/auth/sessions.ts`: exports `SESSION_COOKIE = '__Host-session'`, used by `sessionMiddleware.ts`.
- `server/src/test/sessionCookie.ts` (new): `sessionCookieHeader(token)` for the specs.
- `server/src/projects/projects.spec.ts`: GET, POST and DELETE (own Project; another User's Project → 404) with a session cookie; `sessionMiddleware.spec.ts` uses the helper.

### Key decisions
- The wiring is the owner's code from the 2026-12-07 mentoring session (stash), committed unchanged apart from trailing spaces. #48 is now `ready-for-agent`; the rest is done in four more slices (task list).
- No cookie or an invalid token still falls back to the dev User; 401 comes in the last slice, after the app has a sign-in screen.
- Mutation check: with `app.use` below `app.route` the session tests fail.
- argon2id package for slice 2: `argon2` (owner).
- Built through the agent pipeline: A1, implementation from the stash, A3, one fix round (S1 cookie constant, P1 DELETE tests). Skipped: `Env` name, `AppDeps.devUserId` pass-through (goes in part 2), import order, route-level fallback test (part 2 replaces it).

### Next steps
- Slice 2: sign-in route (see `notes/task-list.md`).

## 2026-12-11 - HFP-025 slice 2: sign-in route (#48)

### Files changed
- `server/src/auth/passwords.ts` (new): argon2id via the `argon2` package (m=19456, t=2, p=1, PHC string); `passwordLengthOk` / `passwordTooLong` (12–128 code points); a dummy hash, computed when the routes are created.
- `server/src/auth/users.ts` (new): `createUserWithPassword(db, email, password)` inserts the User and the credential in one statement; email trimmed and lowercased.
- `server/src/auth/signIn.ts` (new): `POST /api/auth/sign-in`. 8 KB body limit (413); same 401 body for a wrong password and an unknown email (dummy hash for an unknown email; over-cap passwords never reach the hasher); sets `__Host-session` (HttpOnly, Secure, SameSite=Strict, Path=/, Expires = the 30-day absolute limit).
- `server/src/auth/rateLimiter.ts` (new): in memory, per `createApp`; per email and per TCP peer IP; `tryAttempt` counts before hashing so concurrent bursts can't exceed 10, `release` takes a success or an error back; prune at most once a minute.
- `server/src/http/originCheck.ts` (new): every state-changing `/api` request must carry a matching `Origin` (403 otherwise).
- `server/src/auth/sessions.ts`: `createSession` also returns `absoluteExpiresAt`.
- `server/src/app.ts`: Origin check app-wide, sign-in routes under `/auth`.
- `server/scripts/create-user.ts` (new), `npm run user:create -- <email>`: prompts for the password without echo (or reads it from stdin), prints only the new user id.
- Specs: `passwords`, `users`, `signIn`, `rateLimiter` (new); `projects.spec.ts` sends `Origin`.
- `docs/adr/0006-...`: amended. The Origin check is our own middleware, because Hono's `csrf` only checks form content types.
- `docs/shortcuts.md`, `server/README.md`, `notes/task-list.md`.

### Key decisions
- `argon2` package (owner); installed from its bundled Windows prebuild.
- Cookie Expires is the 30-day absolute limit; the server enforces the 7-day idle window. With 7 days in the cookie, the browser would have dropped active sessions, because the cookie is never re-sent.
- A missing `Origin` is rejected on every state-changing request, as ADR 0006 says; browsers send it on same-origin POST and DELETE.
- Errors during sign-in don't count towards a lockout; wrong passwords do.
- Built through the agent pipeline: A1, A2, A3, two fix rounds (P1–P3, S1–S3, S5, S6, S8–S11; then S12–S14). Skipped and logged in `docs/shortcuts.md`: Origin check and rate-limit IP behind a proxy (HFP-024), password rehash on sign-in.

### Next steps
- Open findings after two rounds (task list): idempotent `release()`, 400 for control characters in the email.
- Slice 3: sign-out and `GET /api/auth/me`.

## 2026-12-11 - HFP-025 slice 3: sign-out and `GET /api/auth/me` (#48)

### Files changed
- `server/src/auth/signOut.ts` (new): `POST /api/auth/sign-out` deletes the session row for the `__Host-session` cookie and clears the cookie (`Path=/`, `Secure`, `Max-Age=0`). Answers 200 `{ ok: true }` with or without a valid cookie. The app-wide Origin check covers it.
- `server/src/auth/me.ts` (new): `GET /api/auth/me` returns `{ id, email }` for the session's User; 401 `Not signed in.` when the User row is missing.
- `server/src/auth/sessions.ts`: exported `deleteSession(db, token)`.
- `server/src/auth/users.ts`: `findUserById` (named SQL constant), `UserSummary` type.
- `server/src/app.ts`: mounts sign-out under `/auth`; `app.use('/auth/me', sessionMiddleware)` outside `/projects/*`.
- Specs: `signOut.spec.ts`, `me.spec.ts` (new).
- `docs/shortcuts.md`: `/me` answers "signed in" via the dev-User fallback until slice 5.

### Key decisions
- Sign-out always succeeds and always clears the cookie, even with no or an unknown cookie.
- With no session, `/me` still falls back to the dev User (200). The 401 comes in slice 5.
- Built through the agent pipeline: A1, A2, A3, one fix round (S2 named SQL, S3 `UserSummary`, S4 split into `signOut.ts`/`me.ts`, S6 401 instead of 404, P1 cookie attribute assertions). Skipped: S1 (logged in shortcuts), S5 single `authRoutes`, P2 missing-Origin test (covered in `projects.spec.ts`); after the fix round S7 unused `me` in the spec setup, S8 duplicated spec setup, P3 (logged in shortcuts), P4 the cookie assertions document rather than guard (Hono enforces `__Host-` rules).

### Next steps
- Slice 4: app sign-in screen, router guard via `/me`, any 401 → sign-in, sign-out button.

## 2026-12-11 - HFP-025 slice 4: app sign-in screen (#48)

### Files changed
- `src/services/api/apiClient.ts` (new): the shared `request`, `ApiError` and `setUnauthorizedHandler`, moved out of `projectsApi.ts` (which re-exports `ApiError`). A 401 outside `/api/auth/*` calls the handler.
- `src/services/api/authApi.ts` (new): `signIn`, `signOut`, `getMe` (null on 401).
- `src/stores/useAuthStore.ts` (new): `ensureChecked()` calls `/me` once and caches it, and retries after a network error; `signIn` makes the next check call `/me` again; `signOut` and `markSignedOut` clear per-user state; `signOutFailed`.
- `src/router/authGuard.ts` (new): `installAuthGuard(router)`, `SIGN_IN_PATH`. Every route except `/sign-in` waits for the check; signed out → `/sign-in?redirect=<path>`. An API 401 marks the store signed out and goes to sign-in, unless the user is already there.
- `src/views/SignInView.vue` (new): labelled email/password form, server error in `role="alert"`. Follows `redirect` only for in-app paths (`/…`, not `//`). Shows an error if `/me` still says no after sign-in, and a `role="status"` notice after a failed sign-out.
- `src/components/AppHeader.vue`: Sign out button, shown when signed in. It goes to sign-in even if the request fails.
- `src/stores/useProjectsStore.ts`: `reset()`; a generation counter drops `load()` and `create()` replies that arrive after a reset.
- `src/stores/useResearchStore.ts`: `clearForSignOut()` (`resetProject()` plus forgetting the open Project); `resetProject()` is unchanged for the dashboard's Reset.
- `src/router/index.ts`: `/sign-in` route, guard installed.
- Specs: `authApi`, `authGuard`, `SignInView`, `AppHeader`, `useAuthStore` (new); `useProjectsStore`, `useResearchStore`.
- `docs/shortcuts.md`: blank page when `/me` fails; the status notice may not be announced; the `inFlight` reset is untested.

### Key decisions
- `?redirect=` names where to return after sign-in. The guard caches the `/me` result per page load.
- Sign-out always clears local state and goes to sign-in. If the server call failed, the sign-in screen says sign-out may not have finished, because the cookie may still be valid.
- Built through the agent pipeline: A1, A2, A3, three fix rounds; the third was approved by the owner for one privacy bug.
  - Round 1: S1 clear stores on sign-out, S2 failed sign-out, S3 lost session after sign-in, S4 `apiClient.ts`, S6 one sign-in path, S7 spec isolation, S8 auth store spec, P1 redirect tests, P2 401 test details.
  - Round 2: S12 late load after reset, S13 sign-out-failed notice, P4 Reset keeps the open Project, P5 test.
  - Round 3: late `create()` after reset.
- Skipped: S5 per-call 401 option, S9 error screen (shortcuts), S10 signed-in user on `/sign-in` (task list), S11 focus after a failed submit, P3 redirect during a pending navigation, S14 store registry, S15 `SIGN_IN_PATH` location, S16 duplicate unstub; the status-notice announcement and the `inFlight` reset test (shortcuts).

### Next steps
- Slice 5: 401 with no session, remove `DEV_USER_ID`, seed a User with a known password, account-deletion test. `Closes #48`. Rewrite the `/me` tests as noted in `docs/shortcuts.md`.


## 2026-12-19 - HFP-008: deleting a Project with Segments (#31)

### Files changed
- `db/migrations/20261219161703_deferred_segments_participant_fk.sql` (new), `db/schema.sql`: `segments (participant_id, project_id) → participants` is now `DEFERRABLE INITIALLY DEFERRED`.
- `server/src/db/deleteCascade.spec.ts` (new): deleting a Project or a User with a spoken Segment removes everything; deleting only the Participant is still rejected.
- `docs/adr/0004-data-model.md`, `notes/migrations-summary.md`: the check runs at commit, not at the end of the statement.

### Key decisions
- The deferral also covers inserts and updates: in an explicit transaction, a Segment with a wrong Participant fails at `COMMIT`, not at the `INSERT`. The upload API (HFP-011) has to handle that.
- The tests run `SET CONSTRAINTS ALL IMMEDIATE`, because they end in `ROLLBACK` and a deferred check would never fire.
- Built through the agent pipeline: A1, A2, A3, one fix round (S1–S4, P1). Skipped: S5, insert code repeated from `projects.spec.ts`.

### Next steps
- HFP-025 slice 5 (#48).

## 2026-12-19 - HFP-025 slice 5: require a session (#48)

### Files changed
- `server/src/auth/sessionMiddleware.ts`, `app.ts`, `config.ts`, `index.ts`: no valid session → 401; the dev User fallback and `DEV_USER_ID` are gone (also from `.env.example`). The middleware is restyled to the `server/` style.
- `server/scripts/seed.ts`: gives the seed User a known password, so you can sign in locally.
- `server/src/projects/routes.ts`: `UUID_PATTERN` moved here from `config.ts`.
- `vite.config.ts`: the dev proxy keeps the browser's `Host` header.
- `server/src/auth/accountDeletion.spec.ts` (new): deleting a User leaves no rows behind; its table list is compared with the real tables, so a new table fails the spec until it is added. Other server specs sign in with a real session.
- ADR 0005 and 0006, `server/README.md`, `docs/shortcuts.md` (the `/me` entry is now under "Resolved").

### Key decisions
- Vite's string proxy form sets `changeOrigin: true`, so the `Origin` check answered every POST and DELETE through the dev server with 403 (on `main` since #73). The specs missed it because they call the API directly.
- The unknown-token and expired-session cases are tested once, in `sessionMiddleware.spec.ts`; the route specs only check the no-cookie case.
- Built through the agent pipeline: A1, A2, A3, one fix round (S1–S4, P1, P3). P2 (operator scripts) went to the task list.

### Next steps
- After merging: remove `DEV_USER_ID` from your local `.env` and run `npm run seed` in `server/`.
- HFP-010 (#33) and HFP-012 (#35).

## 2026-12-19 - HFP-010: participant names in transcript text (#33)

### Files changed
- `docs/adr/0004-data-model.md`: amended with "Names in uploaded text", including the personal data that remains and how it is deleted. Corrections to the sync section of ADR 0001.
- `GLOSSARY.md`: Transcript, Segment and Participant.
- `.github/generated-issues/HFP-011.md` and issue #34: acceptance criteria for the decision.
- `notes/migrations-summary.md`: the decision is no longer open.

### Key decisions (owner)
- The server replaces recognised speaker prefixes (`Ana:` → `P1:`) before storing. `content_hash` is of the text before replacement.
- Names said inside the text, in file names and in titles stay; the upload screen warns about it, lists the detected speakers and lets the researcher cancel.
- Every speaker in every file gets a new Participant, also in a new version. The interviewer starts as `participant`.
- The server returns the list of names and labels (Ana → P1) once, in the upload response, and doesn't store it (decided 2026-12-20). The preview can't show the labels, because the server assigns them later.
- Built through the agent pipeline: A2, A3, one fix round (P1-P6, S1-S9), and a second one on 2026-12-20 for the open findings. Skipped: P7, S10. What is still open is in the PR.

### Next steps
- HFP-011 (#34) once #33 is merged.

## 2026-12-20 - HFP-012: AnalysisProvider interface (#35)

### Files changed
- `src/services/ai/analysisProvider.ts` (new): the interface, `analyze(segments, onProgress)` and `cancel()`.
- `src/services/ai/workerAnalysisProvider.ts` (new): the in-browser worker behind it; the only code that creates the worker.
- `src/stores/useResearchStore.ts`: calls the provider instead of the worker. Tests swap in a fake with `setAnalysisProviderFactory`.
- `src/views/ResearchDashboard.vue`: shows a message when a run is refused; cleared on reset and on Project switch.
- ADR 0003 (amendment), `CLAUDE.md` (architecture), `docs/shortcuts.md`.

### Key decisions
- One run at a time: a second call is refused and the first run continues. Reset, Project switch and sign-out cancel the run.
- A crashed worker is thrown away and the next run starts a fresh one. An `ERROR` message keeps the worker, so the model isn't loaded again.
- Evidence has no segment IDs yet; that is HFP-014 (#37).
- Built through the agent pipeline: A1, A2, A3, one fix round (P1-P3, S1-S3, S5). Skipped: P4, S4, S6, S7. Open findings are in the PR.

### Next steps
- HFP-013 (#36): check what is left of it, since a second call is now refused.

## 2026-12-20 - HFP-011: transcripts API (#34, first of two PRs)

### Files changed
- `server/src/transcripts/` (new): upload, list and get routes, queries and DTOs.
- `server/src/db/transaction.ts` (new): `withTransaction`, one checked-out client on a Pool, a savepoint in tests.
- `server/src/http/uuid.ts` (new): UUID check shared with the projects routes.
- `server/src/app.ts`: mounts the routes; Postgres errors are logged without message or detail, which can hold transcript text.
- `src/domain/transcript/speakerPrefix.ts` (new): the one place that recognises a speaker prefix, used by the parser and the server. `parsePlainTextTranscript.ts` also returns offsets now (`parseTranscriptWithOffsets`).
- ADR 0004 (what a prefix is), `server/README.md`, `docs/shortcuts.md`.

### Key decisions (owner)
- Limit of 1,000,000 bytes of UTF-8 text; larger gets 400.
- The same text in the same Project gets 409 with the existing transcript's id and title. Nothing is stored.
- The Project row is locked during an upload, so labels stay unique without a migration.
- The same file name with different text is stored as a separate transcript.
- #36 (HFP-013) closed: #80 already covers it.
- Built through the agent pipeline: A1, A2, A3, one fix round (S1-S4, S6, S7, P1, P2). Skipped: S5 (in shortcuts), S8, P3-P6. Open findings are in the PR.

### Next steps
- The app half of #34 on `feat/hfp-011-transcript-upload-ui`, once this is merged.

## 2026-12-20 - HFP-011: transcript upload screen (#34, second of two PRs)

### Files changed
- `src/services/api/transcriptsApi.ts`, `src/stores/useTranscriptsStore.ts` (new): list, get and upload; late answers are dropped after a Project switch or sign-out.
- `src/components/upload/`: `FileDropzone` takes `.txt` only; new `TranscriptUploadPreview` (detected speakers, warning, confirm or cancel) and `TranscriptUploadResult` (names and labels, shown once).
- `src/views/ResearchDashboard.vue`: upload, transcript list and "Analyse this transcript".
- `src/services/api/apiClient.ts`: `ApiError` carries the response body, kept out of messages and logs. `messageOf.ts` (new) is shared by two stores and the dashboard.
- `CLAUDE.md`: the app can import transcripts now.

### Key decisions
- A file that isn't valid UTF-8 is refused, because a damaged transcript can't be corrected after upload.
- Cancel, "Start over" and choosing another file are blocked while an upload runs.
- Names and the original text are kept in memory only, and cleared on Project switch, "Start over" and sign-out.
- A duplicate shows a warning with no "upload anyway".
- Built through the agent pipeline: A1, A2, A3, one fix round (S1-S4, S6, S7, P1-P9). Skipped: S5. Open findings are in the PR.

### Next steps
- HFP-014 (#37) on `feat/hfp-014-evidence-offsets`, once this is merged.

## 2026-12-21 - HFP-028: timestamped speakers and a metadata block (#84)

### Files changed
- `src/domain/transcript/speakerPrefix.ts`: `Name [m:ss]:`, `Name [mm:ss]:` and `Name [h:mm:ss]:` (minutes and seconds 00-59, one-digit hours) are speaker prefixes. `prefixModeFor(text)` decides per file: with at least one timestamped prefix, only those count. `replaceSpeakerPrefixes` keeps the timestamp (`P2 [00:07]:`) and drops the text before the first one. New `analyzeSpeakerText` gives the preview the block and the untimestamped speaker-like lines.
- `src/domain/transcript/parsePlainTextTranscript.ts`: parses the stored text in the same mode, so segments have neither the name nor the timestamp.
- `src/components/upload/TranscriptUploadPreview.vue`: shows the metadata block as not stored, lists `Ana:`-style lines without a timestamp as stored as written, and shows the "What I need: speed" hint in plain files only.
- `docs/adr/0004-data-model.md`: "Names in uploaded text" amended.
- Specs: `speakerPrefix.timestamps`, `.timestampRules`, `.crlf`; `TranscriptUploadPreview.timestamps`, `.timestampRules`; `server/src/transcripts/transcriptsTimestamps`, `transcriptsTimestampRules`.

### Key decisions
- The server code is unchanged: it already calls the shared functions, so the preview and the server stay in step. `content_hash` is still of the text as received.
- Built through the agent pipeline: A1, A2, A3, one fix round (S1, S2, S4, P1, P3, P4). Skipped: S3 (the default `'any'` mode is used by tests), P2 (other formats are out of scope), S5 and P5 (both in `docs/shortcuts.md`).

### Next steps
- HFP-014 (#37) on `feat/hfp-014-evidence-offsets`, once this is merged.

## 2026-12-21 - HFP-014: evidence points at a segment and offsets (#37)

### Files changed
- `src/domain/types.ts`: `SpeakerSegment.id`; `Evidence` gets `segmentId`, `startOffset`, `endOffset` (end exclusive, into the segment text) and `match: 'exact' | 'approximate'`. `text` stays a cached copy.
- `src/domain/evidence/` (new): `locateEvidence` (exact, then case-insensitive with offsets mapped back per character, then word overlap of at least 60%, which is `approximate`; an invented quote gives null), `placeQuotes` (places quotes within the speaker's own turn only, drops the rest), `evidenceQuote` (the slice when it equals `text`, else the cached text).
- `src/workers/ai.worker.ts`: uses `placeQuotes`; an outcome with no placed evidence is dropped; the whole-turn guess and `matchQuoteToSegment` are gone; if every outcome is dropped, the deterministic fallback cards are used.
- `src/services/ai/mockData.ts`: segment ids `seg-1`..`seg-5`; evidence built from exact substrings (mock-4 wording shortened).
- `ResearchWorkbench.vue`: blocks carry `segmentId`; highlight by offsets via `splitByRanges` (moved to `src/domain/transcript/splitByRanges.ts`; `splitHighlights` deleted); `scrollToEvidence` matches by segment id; a manual card passes the selection's segment and offsets.
- `JobCardEvidencePanel.vue` shows `evidenceQuote` (segments passed by `JobCard.vue`).
- `useResearchStore.createManualCard(text, speakerId, location?)`: no location, or offsets that don't slice to the text, means no card.
- `ResearchDashboard.vue` maps the stored segment id through to the worker.

### Key decisions
- Owner chose option (a) for evidence that can't be placed exactly: flag word-overlap matches `approximate`, no whole-turn guess, drop outcomes without evidence.
- The prompt doesn't ask the model for ids or offsets (a 0.5B model can't count them); a text search in the turn is the main path.
- Built through the agent pipeline: A1, A2, A3, one fix round (S1-S6, P1 a, P2, P4). Skipped: S7, S8, P3 (task list), P5. The re-review found that Create Card made no card for Ctrl+A or a triple-click; an extra, owner-approved round fixed it (one clipped range gives the card text and its location; nothing is announced without a card).

### Next steps
- Open in the PR: a selection that starts in another block is clipped instead of refused. Then HFP-015 (#38) once this is merged.

## 2026-12-21: HFP-015 merge cards by ADR 0004 (#38)

### Files changed
- `src/domain/opportunity/cardScores.ts` (new, with spec): `deriveCardScores` gives averages, opportunity score and tension from the per-participant ratings; an override wins per field.
- `src/domain/types.ts`: `JobCard.importanceOverride` / `satisfactionOverride` (nullable).
- `src/stores/useResearchStore.ts`: `mergeCards` merges per `speakerId` in `cardIds` order (primary's rating wins, the other cards' evidence is appended without duplicates, new participants are moved over; the first card listed wins for a participant on two merged cards). `refreshScores` is the only writer of the card-level numbers (analysis result via `withDerivedScores`, formerly `applyVariance`; merge; slider; manual card). `updateCardScore` now sets the override.

### Key decisions
- The card-level fields stay on the type (UI and export read them) but are only written by `refreshScores`.
- Owner decision: on a merge only the primary card's override counts; the merged cards' overrides are dropped.
- Built through the agent pipeline: A1, A2, A3, one fix round (S2, S4, P1, P3 a, P4). Skipped: S1 (in shortcuts), S3, S6, P2 (task list), S5 (moot after P3), P5.

### Next steps
- Sliders still set an override with no way to clear it; the existing task-list item about `override_*` covers the API side.
