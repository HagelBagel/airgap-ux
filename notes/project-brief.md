# Project Brief: AirGap UX

Product context for architects and coding assistants. Terms (Transcript, Segment, Participant, Excerpt, Tag, Insight, Evidence, Job card, Desired outcome, Outcome rating, Opportunity score, Tension) are defined in `GLOSSARY.md`. Decisions are in `docs/adr/`; this brief summarises them and does not replace them.

History: the first version of this brief described a local-first, air-gapped PWA with in-browser Whisper transcription. That direction was dropped in ADRs 0001 and 0002 (2026-10-26). The dated history lives in `notes/progress.md` and the git log.

## 1. Vision and problem statement

* **The problem:** UX researchers who work on client interviews need to turn transcripts into evidence-backed findings, and they cannot hand those transcripts to a cloud AI service: NDAs, and the interviews contain personal data about other people.
* **The solution:** A web app where a researcher signs in, uploads interview transcripts as text, tags quotes, links insights to the quotes they came from, and runs Jobs-to-be-Done analysis. The AI runs in the researcher's own browser. Outcomes are scored with the opportunity score formula, and every score points back to the quotes that justify it.
* **Unique selling points:**
    * **Privacy by design:** see "Privacy promise" below (ADR 0001, ADR 0003).
    * **Methodologically rigorous:** the opportunity score formula, with Evidence a human can verify.
    * **Grounded:** a score on a Job card cannot exist without Excerpts behind it.

### Privacy promise

Say it this way, and no stronger:

* Data is stored only in our own API and Postgres, hosted in the EU. No third party stores or processes it except our EU hosting provider (still to be chosen; ADR 0001 lists Hetzner, Scaleway and Neon as candidates) or an AI provider the user explicitly opts into (ADR 0003). No third-party analytics, trackers or cloud AI APIs.
* Transcripts are uploaded to our API but, by default, never sent to a model provider. AI analysis runs in the browser; only its results (Job cards and their Evidence links) are saved. Any server-side provider is opt-in (ADR 0003).
* Collect only what a feature needs. Document new personal data before shipping it. A User's or Project's data can be deleted for real.
* We no longer claim "100% local" or "zero data transfer". That belonged to the retired air-gapped design.

## 2. Core technical architecture

* **Frontend:** Vue 3 (`<script setup lang="ts">`), Vite, Pinia, hash-history router.
* **API:** our own, Hono on Node with raw SQL through `pg`, served same-origin under `/api` (ADR 0005). Sign-in is email and password with sessions in Postgres (ADR 0006).
* **Database:** Postgres in the EU is the system of record (ADR 0001). The provider is still to be chosen. Migrations are written by hand.
* **AI analysis:** `AnalysisProvider` interface; the first implementation runs `onnx-community/Qwen2.5-0.5B-Instruct` through `Transformers.js` in a Web Worker (ADR 0003). A server-side provider is possible later, under the conditions in ADR 0003.
* **Data model (ADR 0004):**
    * Today only Users and Projects exist in the API (`server/src` has projects and auth). Everything below marked (target) is the planned model, not yet built; today there is no transcript upload and the browser parses Segments.
    * A User owns Projects. A Project holds Participants, Transcripts, Tags, Insights and Job cards (target).
    * A Transcript never changes after upload; a changed file becomes a new Transcript version (target). Its Segments (one Participant's turn, or none) are parsed once **on the server** at upload and stored in Postgres (target; ADR 0001, 0004).
    * An Excerpt is a range of characters inside one Segment. Tags, Insights and Outcome ratings all link to Excerpts (target).
    * A Job card is one Desired outcome with one Outcome rating (Importance, Satisfaction) per Participant. Averages, Opportunity score and Tension are computed from the ratings; a researcher's slider change is stored as an override next to them (target; today the sliders overwrite the averages).

## 3. The opportunity score logic

The app extracts Desired outcomes and assigns each Participant's Outcome rating two scores on a 1-10 scale:

1. **Importance (I):** how critical the outcome is to the Participant.
2. **Satisfaction (S):** how well their current solution works.

**Formula:**
$$I + \max(I - S, 0) = \text{Opportunity score}$$

With several Participants, Importance and Satisfaction are averaged. **Tension** is defined once, in `GLOSSARY.md` (Satisfaction differs by more than 3 points between Participants).

## 4. Primary user workflow

1. **Sign in** and open or create a Project.
2. **Upload** an interview transcript as text (plain text first, other formats later). Target: the Transcript is stored as uploaded and the server parses it into Segments. Today there is no upload; the sample transcript is analysed in Mock Mode.
3. **Tag and cite** (target): the researcher selects an Excerpt, tags it, and links it from Insights.
4. **Analyse:** the in-browser model reads the Segments and drafts Job cards with Outcome ratings, each backed by Evidence (Excerpts). While the model downloads and warms up, the UI shows progress.
5. **Refine:** the researcher opens a card, checks the Evidence, and adjusts the sliders to finalise the score. Target: the AI's ratings are kept and the adjustment is an override.
6. **Export:** structured JSON or CSV. Target fields: Description, Participant, Importance, Satisfaction, Opportunity score, Evidence (scores always carry Evidence). Today `src/services/export/exportCsv.ts` exports `title, speaker, importance, satisfaction, evidence`.

## 5. Key UI components

* **Job cards table** with an **Evidence panel** per card.
* **Tension badge** on Job cards in Tension (rule in section 3).
* **Model progress** during download and warm-up. Models load `fp16` or quantized, and the UI shows a clear message when WebGPU is missing (target; not in the repo today).
* **Regression fixture (target; not in the repo today):** one sample transcript must give an expected Job card draft (the grounding evals in ADR 0003).

## 6. Implementation note

Prioritise "single transcript to Job cards with Evidence" first, then multi-Participant averages and Tension, then tags and insights. Where today's code still differs from the ADR terms (for example `speakerId`, free-text Evidence, stored averages), `GLOSSARY.md` lists the gaps and `notes/task-list.md` the follow-ups.

## Later (removed or deferred)

* **Audio and video transcription** (Whisper in the browser, WebGPU): deferred, code archived at tag `archive/audio-transcription` (ADR 0002). Brings with it audio pre-processing, the waveform and media player, timestamp-linked Evidence and speaker diarization ("who spoke when").
* **Local-first vault:** the File System Access API vault is replaced by sign-in, projects and the hosted API (ADR 0001). A local-only mode stays a possible add-on, see ADR 0001, "Future option: local / air-gapped mode"; it is not designed.
* **Air-Gap Toggle and offline PWA** (offline-first storage in IndexedDB): dropped with the hosted design. Owner's judgement, no ADR.
* **Power meter and "CO2 saved" widget:** dropped with the local-processing claim; revisit only if there is a defensible way to measure it. Owner's judgement, no ADR.
* **Vector search** (`Voy` or a WASM vector DB) across files: not planned. Owner's judgement, no ADR.
* **Codebook export** (research summaries and codebooks): was in the old brief; not planned yet.
* **Server-side AI provider:** allowed later under the conditions in ADR 0003.
* **Other transcript formats** (beyond plain text) and **moving Excerpts to a new Transcript version:** see `notes/task-list.md`.
