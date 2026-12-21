> **What to work on next:** see the roadmap issue [#30](https://github.com/HagelBagel/airgap-ux/issues/30). Every open item below has a GitHub issue (HFP-008 to HFP-025, #31–#48) with its blockers set. This file stays the running log; tick items here as well when an issue closes.

## Hosted-first pivot (ADRs 0001-0003)

- [x] Record decisions as ADRs 0001-0003 and update CLAUDE.md
- [x] Remove audio/video transcription code and deps (ADR 0002)
- [x] Make `SpeakerSegment` timestamps optional; add plain-text transcript parser (HFP-001, #16)
- [x] Draft Postgres schema (users, projects, transcripts, segments, tags, insights, evidence); settles where parsing runs and how evidence references segments (HFP-002, ADR 0004)
- [x] Choose migration tool (suggested: dbmate) and local Postgres setup (suggested: Docker `postgres:17`)
- [x] Write Postgres migrations from ADR 0004 (owner writes these by hand; Claude reviews)
- [x] Rework `FileDropzone` (was audio/video only and unused) for transcript upload and wire it into the dashboard
- [x] Transcript upload (HFP-011, #34), in two PRs
  - [x] API: `POST` / `GET /api/projects/:id/transcripts`, names in prefixes replaced on the server (2026-12-20)
  - [x] App: upload screen with the detected speakers, transcript list, name-to-label list (2026-12-20)
- [ ] Show a transcript's text in the dashboard; today it shows only the title and the number of segments. Found 2026-12-20 in HFP-011
- [ ] Use the shared `messageOf` in `useResearchStore`, `ProjectListView` and `SignInView` too. Found 2026-12-20 in HFP-011
- [ ] Ask whether an upload with the same file name but different text is a new version (ADR 0004); #34 has no criterion for it, so it is stored as a separate transcript. Found 2026-12-20 in HFP-011
- [ ] Decide on a cap on speakers per transcript: a file with thousands of `Name:` lines creates as many Participants. Found 2026-12-20 in HFP-011
- [x] Introduce `AnalysisProvider` interface around the in-browser worker (ADR 0003) (HFP-012, #35)
- [ ] Choose EU host for API + Postgres
- [x] Scaffold own API with SQL migrations (dbmate migrations in HFP-003; `server/` with Hono + `pg` in HFP-005, ADR 0005)
- [x] Remove vault flow (HomeView, VaultSelector, requiresVault); `/` opens the dashboard. Code archived at tag `archive/vault-flow` (HFP-004, #22)
- [x] Project list backed by the API (HFP-005), then sign-in
  - [x] Server plumbing, app UI, tests, ADR 0005 draft (Claude, 2026-11-06)
  - [x] Owner: write the three SQL statements in `server/src/projects/queries.ts` (list, create, delete; each scoped by `owner_id`, placeholders described in the comments)
  - [x] Owner: write `db/seed.sql` inserting the dev User with id `00000000-0000-4000-8000-000000000001` (= `DEV_USER_ID` in `.env`), optionally a sample Project. Make it safe to run twice (e.g. `ON CONFLICT DO NOTHING`)
  - [x] Owner: write the migration `npx dbmate new projects_name_check` adding `CHECK (char_length(btrim(name)) BETWEEN 1 AND 200)` on `projects.name`
  - [x] Run it all, from the repo root (Docker running):
    ```bash
    docker compose up -d --wait     # Postgres
    npx dbmate up                   # migrate the dev database (also updates db/schema.sql)
    npm run db:test:prepare         # create/migrate airgap_test; re-run after each new migration
    cd server
    npm test                        # 29 tests; on 2026-11-06, 9 failed waiting on the steps above
    npm run seed                    # insert the dev User
    npm run dev                     # API on http://127.0.0.1:3001/api
    ```
    Then `npm run dev` at the root and open the app: create a Project, open it, go back.
  - [x] Accept ADR 0005 (change status from Proposed), tick this item, open the PR (`Closes #24`)
- [x] Add a way to delete a Project in the UI (found 2026-11-09 in HFP-005; done in HFP-007). `DELETE /api/projects/:id` exists and is tested, but the project list has no delete action and `projectsApi` has no delete call. The delete cascades to transcripts, segments and excerpts, so it needs a confirmation step
- [x] Enforce same-project links in the schema with `project_id` on child tables and composite foreign keys (HFP-006, decided 2026-11-10, ADR 0004 consequences). Migration `20261110133029_project_scoped_foreign_keys.sql`; verified that all nine cross-project links are rejected
- [x] Deleting a User or Project fails once a Participant has Segments (done 2026-12-19 in HFP-008, #31; found 2026-11-10 in HFP-006; also true before that migration). The delete cascades to `participants`, but `segments.participant_id` is `NO ACTION` and Postgres checks it before the cascade through `transcripts` has removed the segments. ADR 0004 says this case is "resolved within the same delete", which is not true today. Likely fix: make that FK `DEFERRABLE INITIALLY DEFERRED`, so it is checked at commit (a lone participant delete is still blocked). Add a test that deletes a Project with a spoken segment
- [ ] When writes for transcripts, segments, excerpts, ratings and links are added: the API passes the Project's `project_id` on every insert (after checking the user owns that Project)
- [x] Sign-in (HFP-025, #48; ADR 0006; done 2026-12-19, open follow-ups below). Agreed 2026-12-02: done in two parts, so the app keeps working while sign-in is built
  - [x] Part 1: session middleware reads `__Host-session`; no cookie or an invalid token → dev User (temporary) (2026-12-03)
  - [x] Wire the middleware into the routes (Option B: routes read `c.get('userId')`, `currentUserId` leaves `ProjectRoutesDeps`) (2026-12-11)
  - [x] Sign-in route `/api/auth/sign-in` sets the cookie (ADR 0006); argon2id via the `argon2` package (owner, 2026-12-11); `npm run user:create`; dummy-hash timing, in-memory rate limit and the `csrf` Origin check from ADR 0006 go here (2026-12-11)
  - [ ] Sign-in follow-ups from the slice 2 review (open findings in PR): make the limiter's `release()` idempotent (`signIn.ts` can call it twice when an error comes after `createSession`, and a same-millisecond attempt on that key could lose its count); reject control characters in the email with 400, so input that makes the DB lookup throw doesn't give unlimited requests the limiter never counts
  - [ ] Delete expired sessions periodically (`DELETE FROM sessions WHERE expires_at < now()`, ADR 0006); no slice owns it yet. Found 2026-12-11 in the slice 2 review
  - [x] Sign-out deletes the session row; `GET /api/auth/me`. `/me` lives outside `/projects/*`, so it needs its own `app.use` for the session middleware (2026-12-11)
  - [x] App: sign-in screen, router guard via `/me`, any 401 sends the user to sign-in, sign-out button (2026-12-11)
  - [ ] App: a signed-in user who opens `/sign-in` is sent on to the project list; found 2026-12-11 in the slice 4 review
  - [x] Part 2: no valid session → 401; remove `DEV_USER_ID` (`config.ts` and its tests, `.env`/`.env.example`, seed) (2026-12-19)
  - [ ] Operator scripts promised in ADR 0006 but not built: reset a User's password (which also ends all of that User's sessions) and delete an account. Found 2026-12-19 in the slice 5 review
- [x] Restyle `server/src/auth/sessionMiddleware.ts` to the `server/` style (single quotes, no semicolons, no trailing space on the `c.set` line); found 2026-12-11 in HFP-025 review
- [x] Update notes/project-brief.md to the new scope (HFP-021, #44)
- [ ] Support transcript formats beyond plain text (ADR 0001: "other formats later"; HFP-021 brief)
- [ ] Delete dead code `src/components/power-meter/PowerMeter.vue` (nothing imports it; the power meter is dropped, see `notes/project-brief.md`)
- [x] Fill in root `GLOSSARY.md`. Created in HFP-004 with User and Project only; still missing: transcript, segment, speaker, tag, insight, evidence, job card, desired outcome, opportunity score, tension
- [x] Add segment ID + offsets to the domain `Evidence` type; worker returns them instead of word-overlap matching (ADR 0004) (HFP-014, #37)
- [x] Manual cards (`createManualCard`) get no evidence when the selection is not inside one segment of that speaker (e.g. spans two blocks); pass the selected segment id and offsets from the workbench instead (found in HFP-014)
- [ ] `buildFallbackJobCards` returns a card with `evidence: []` when every segment is shorter than 24 characters, which breaks "scores always carry Evidence"; easier to reach since HFP-014 drops outcomes without evidence (HFP-014 re-review)
- [x] Rework `mergeCards` to ADR 0004's merge rule (primary card's rating per participant wins) and compute averages from ratings, not from card averages (HFP-015, #38)
- [ ] Later: move excerpts from an old transcript version to a new one (re-anchor by exact text, flag misses for review)
- [x] Block 2: decide whether to remove participant names from `raw_text` / segment text on upload (ADR 0004 consequence). Decided 2026-12-19 in HFP-010 (#33): the server replaces recognised speaker prefixes with `P` labels; built in HFP-011 (#34)
- [ ] Recognise more speaker prefix formats in `parsePlainTextTranscript`, so their names are replaced too: `[00:01] Ana:`, `00:12 Ana:`, `Ana (Acme):`. Found 2026-12-19 in HFP-010
- [x] Recognise `Name [mm:ss]:` speaker prefixes; in such a file only timestamped prefixes count and the metadata block before the first one isn't stored (HFP-028, #84)
- [ ] Later: a find/replace step before a transcript is stored, for names said inside the text (HFP-010)
- [ ] Later: let the researcher link Participants who are the same person, and change a Participant's role to interviewer (HFP-010)
- [x] Clean up UI left over from the air-gapped design: subtitle, privacy badge, Settings button and `AppSettings.vue`; shared `AppHeader` with one `<h1>` per page (HFP-026, #50)
- [ ] Maybe later: a "where is this project stored" indicator (local or hosted) once local storage returns. The old "100% Private" badge was removed in HFP-026 because it no longer matched the hosted design

## Rename to AirGap UX, drop brand names (found 2026-10-31)

The app is called **AirGap UX**, not "Sovereign JTBD", and must not use the brand names "Strategyn" or "ODI" (use "opportunity score" instead). The README is already done. Do this on its own `chore/` branch.

- [x] Rename the package `sovereign-jtbd` in `package.json` / `package-lock.json`, and the app title in `index.html`
- [x] Rename `src/domain/strategyn/` and update its imports; remove "Strategyn"/"ODI" from code, comments and UI text (`types.ts`, `ai.worker.ts`, `messages.ts`, `useResearchStore.ts` + spec, `mockData.ts`, `JobCard.vue`, `ProcessingStatus.vue`, `ResearchDashboard.vue`, `tokens.css`)
- [x] Rename the local DB user/name `sovereign` in `compose.yaml`, `.env` (`DATABASE_URL`) and the README `psql` command. Needs `docker compose down -v`, which wipes the local database
- [x] Update `CLAUDE.md`, `.github/prompts/system.prompt.md` and `notes/project-brief.md`; leave dated history (`progress.md`, `market-research.md`) as is

## Pre-existing breakages (found 2026-10-26)

- [x] Fix `ResearchWorkbench.vue` import of `./JobCardsTable.vue` (restored the pre-`a6876f9` component)
- [x] Fix `vue-tsc -b` error: `test` key rejected in `vite.config.ts` (the `showDirectoryPicker` error went away with the vault code in HFP-004). Checked 2026-11-18: `npx vue-tsc -b` exits 0
- [x] Resolve `vite-plugin-pwa` peer conflict with Vite 8 (npm needs `--legacy-peer-deps`)
- [x] HFP-027: fix the `npm run build` errors and make `code-quality` catch build-mode type errors. `vue-tsc -b` reports 4 readonly-type errors (ProcessingStatus.vue:29 and :34 TS2345, ResearchWorkbench.vue:14 TS4104, ResearchDashboard.vue:137 TS4104), probably from making `currentProject` readonly in HFP-017 (#61). They also fail on main. `code-quality` misses them because `type-check` (`vue-tsc --noEmit`) checks no files at all: the root `tsconfig.json` has `"files": []` and only `references`, which are followed only with `-b` (#63)
- [x] Upgrade the frontend from Vitest 4 to Vitest 5 so it matches `server/` (found 2026-11-06 in HFP-005; HFP-018, #41)
- [ ] Try `pool: 'vmThreads'` (or `isolate: false`) in `vite.config.ts`: Vitest 5 reports jsdom is set up 14 times per run (~67 s of environment time). Measure before/after (found in HFP-018)

## ResearchWorkbench follow-ups (found 2026-10-26)

- [x] Remove `v-html` from transcript rendering: transcript and evidence text are inserted as raw HTML (XSS risk once researchers upload transcripts). Render highlights as text nodes instead (HFP-009, #32)
- [x] Make the "Create Card" floating menu keyboard-accessible (currently mouse-selection only; WCAG 2.2 AA) (HFP-022, #45)
- [ ] Keyboard path that doesn't depend on selecting text: in real browsers Shift+arrows only select non-editable transcript text with caret browsing (F7) on. E.g. a per-segment "Create card from segment" button. Needs a design decision (found 2026-12-10 in HFP-022)
- [ ] Mouse selections (drag, double-click) open the menu but don't move focus into it; Cmd+A on a Mac and touch selection are untested (found 2026-12-10 in HFP-022)
- [ ] Gather the floating-menu state in `ResearchWorkbench.vue` (`showFloatingMenu`, `selectedText`, `selectedSpeakerId`, `floatingMenuPosition`, `focusReturnTarget`, `dismissedText`) into one object or a small composable; `dismissedText` is written in five places (HFP-022 review S7/S8, 2026-12-10)
- [ ] Shared test helper for the `useResearchStore` mock and the `window.getSelection` mock, now copied into three `ResearchWorkbench*.spec.ts` files (HFP-022 review S6, 2026-12-10)
- [x] Replace hard-coded colours in `ResearchWorkbench.vue` with tokens from `src/styles/tokens.css` (HFP-023, #46)
- [ ] `ResearchWorkbench.vue` still hard-codes spacing, radius, font size and z-index (`padding: 4px`, `6px 12px`, `1rem`, `border-radius: 6px`, `0.875rem`, `z-index: 1000`) next to tokenised rules; use `--space-*`, `--radius-*`, `--text-*` (HFP-023 review, 2026-12-10)
- [ ] Use the semantic tokens added in HFP-023 elsewhere: `FileDropzone.vue:175` hard-codes `--c-forest-800` for hover (`--color-accent-hover`), and several components put `--c-white` on an accent background (`--color-on-accent`). The selected transcript block still uses raw `--c-forest-100` (HFP-023 review, 2026-12-10)
- [x] Decide whether to bring back the "Desired Outcomes / N outcomes" heading that the stub in `a6876f9` added: yes, as an `h2` with the count (HFP-023, #46)
- [x] Click-to-scroll (`scrollToEvidence`) still matches evidence case-sensitively with `includes`, so it can miss a block that the highlight (case-insensitive since HFP-009) marks. Use `splitHighlights` or the same matching rule (found 2026-12-09 in HFP-009)

## Analysis re-entry bug (found 2026-11-05)

Calling `analyzeSegments` again before `MODELS_READY` arrives (`src/stores/useResearchStore.ts:137`) causes, without any error:
- the first call's segments are lost, because `pendingSegments` holds one array and is overwritten
- `LOAD_MODELS` is posted again, because `modelsReady` is still false. The worker's `onmessage` is async, so both `pipeline()` loads run at once: two copies of the model in memory, `llm` overwritten by whichever finishes last, and two `PROGRESS` streams interleaved (the progress bar can jump backwards)
- the second `MODELS_READY` finds `pendingSegments` empty and does nothing
- the second call's `projectName` is ignored, because `ensureProject()` keeps the existing project

Mock mode hides it. It isn't reachable from the UI today (the sample button is only shown while `processingStage` is `idle`), but it will be once transcript upload exists.

- [x] Decide what a second call while analysis is in flight should do: it is refused with an "already running" error and the first run continues (HFP-012, #35, ADR 0003)
- [ ] Track model loading separately from "ready" (e.g. a `loading | ready` state, or one shared load promise) so `LOAD_MODELS` is sent at most once per worker
- [ ] Add a store test: two `analyzeSegments` calls before `MODELS_READY` → exactly one `LOAD_MODELS` posted, and a defined outcome for both sets of segments

## Stale job card sliders after a merge (found 2026-11-05)

`JobCard.vue:26–27` sets up its slider state once, from the prop: `localImportance = ref(Math.round(props.card.averageImportance))` (same for satisfaction). That copies the value when the card first appears. Nothing in the file uses `watch` on `props.card`, so later changes to the card don't reach the sliders.

`mergeCards` (`src/stores/useResearchStore.ts:323–324`) changes the primary card's averages but keeps its `id`. `JobCardsTable.vue:65–66` keys cards by `card.id`, so Vue reuses the same `JobCard` component. The sliders and the live score (`displayScore`, `JobCard.vue:32`) keep showing the old values while the store holds the new averages. No error appears. Touching a slider then sends the stale value back through `updateCardScore` and overwrites the merged average.

The same applies to any other change to a card's averages that doesn't come from its own sliders (e.g. a future reload from the API).

- [x] Keep the sliders in sync with the prop: `watch` `props.card.averageImportance` / `averageSatisfaction` and reset the local refs (keeping the debounce for the user's own dragging)
- [x] Add a component test: mount `JobCard`, change the card's averages from outside, and expect the sliders to show the new values
- [x] Related: `currentProject` is returned writable from the store, "so components can bind sliders" (`useResearchStore.ts:377`), but the sliders use `updateCardScore`. Make it `readonly` like the rest so every change goes through an action, which is where API saving will go
- Done in HFP-017 (#40). Follow-ups found in review (2026-12-09):
- [ ] `updateCardScore` recomputes `opportunityScore` but not `hasTension` (`useResearchStore.ts:200-214`), so a slider change can leave the tension badge wrong
- [ ] `JobCard.vue` calls `syncFromCard()` right after `updateCardScore` and relies on the store changing the card synchronously. Once saving goes through the API, an async `updateCardScore` would snap the slider back until the response arrives; keep the local change first (optimistic) or resync on the response
- [ ] `JobCard.vue:32-34`: the comment about the pending debounce describes the watch but now sits above `syncFromCard`; move it to the watch

## HFP-020: Align code with glossary terms

- [ ] Rename `speakerId` to `participantId`, `SpeakerSegment` to Segment and `SpeakerOutcome` to Outcome rating (`src/domain/types.ts` and users)
- [ ] Replace `JobCard.hasBeenManuallyEdited` with `origin` (`ai` | `manual`), per ADR 0004
- [ ] Make the score sliders write `override_importance` / `override_satisfaction` instead of overwriting the averages (ADR 0004; HFP-015 only requires that an existing override still wins)

Note: Evidence with segment ID and offsets is the existing item "Add segment ID + offsets to the domain `Evidence` type" (HFP-014, #37). Computing averages from ratings is the existing item "Rework `mergeCards` ..." (HFP-015, #38).

## LPM-001: Select a Vault Folder

Superseded by ADR 0001. The vault flow was removed in HFP-004 (#22); the code is archived at tag `archive/vault-flow`.

- [x] LPM-001: Add "Select Vault" UI action
- [x] LPM-001: Open native directory picker on action
- [x] LPM-001: Request read/write access to selected folder
- [x] LPM-001: Register selected folder as active vault
- [x] LPM-001: Make HomeView the app entry point and gate /dashboard behind vault selection
- [ ] ~~LPM-001: Store vault directory handle in IndexedDB~~ (dropped: superseded by ADR 0001)
- [ ] ~~LPM-001: Ensure vault contents are never uploaded to server~~ (dropped: superseded by ADR 0001)

00004 - Bug: still cannot hear processed audio (dropped)

DONE 00003 - Add audio processing step to todo list

DONE 00002 - Make media player more compact (maybe resizable?) and remove temp gain slider

DONE 00001 - Update existing unit tests
- [ ] `npm run code-quality` does not run `server/`'s own `type-check` (`tsc -p .`), so server type errors only show if someone runs it by hand. Add it to `code-quality` or CI (found in HFP-027 review, 2026-12-10)
- [ ] Agent pipeline skill, step 6: findings the wrap-up covers (progress log, task-list tick, PR body) go in a separate "Bookkeeping" list, not the S/P triage lists (owner, 2026-12-10)
- [ ] Mock Mode analysing an uploaded transcript returns evidence with the mock ids seg-1..5, so nothing is highlighted (HFP-014 review P3)

## Found in the HFP-015 review

- [ ] The worker still computes the card numbers by hand in three places (`ai.worker.ts` ~263, 300, 330), and the store overwrites them (HFP-015 review)
- [ ] `SpeakerOutcome.opportunityScore` is still stored per rating; ADR 0004 says scores are computed, not stored (HFP-015 review)
- [ ] Evidence lives on both `card.evidence` and `outcome.evidence`, kept in step by hand in `mergeCards` (HFP-015 review)
- [ ] Manual Create Card clips a selection that starts in another block instead of refusing it: a drag from the middle of block A into B makes a card from B's part (`ResearchWorkbench.vue` ~145; found in the HFP-014 re-review) (HFP-015 review)
