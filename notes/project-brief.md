# Project Brief: AirGap UX

Product context for architects and coding assistants. Terms (Transcript, Segment, Participant, Excerpt, Tag, Insight, Evidence, Job card, Desired outcome, Outcome rating, Opportunity score, Tension) are defined in `GLOSSARY.md`. Decisions are in `docs/adr/`; this brief summarises them and does not replace them.

History: the first version of this brief described a local-first, air-gapped PWA with in-browser Whisper transcription. That direction was dropped in ADRs 0001 and 0002 (2026-10-26). The dated history lives in `notes/progress.md` and the git log.

## 1. Vision and problem statement

* **The problem:** UX researchers who work on client interviews need to turn transcripts into evidence-backed findings, and they cannot hand those transcripts to a cloud AI service: NDAs, and the interviews contain personal data about other people.
* **The solution:** A web app where a researcher signs in, uploads interview transcripts as text, tags quotes, links insights to the quotes they came from, and runs Jobs-to-be-Done analysis. The AI runs in the researcher's own browser. Outcomes are scored with the opportunity score formula, and every score points back to the quotes that justify it.
* **Unique selling points:**
    * **Privacy by design:** data is stored only in our own API and Postgres, hosted in the EU. No third-party analytics, trackers or cloud AI APIs. Transcript text is never sent to a model provider (ADR 0001, ADR 0003).
    * **Methodologically rigorous:** the opportunity score formula, with Evidence a human can verify.
    * **Grounded:** a score on a Job card cannot exist without Excerpts behind it.

### Privacy promise

Say it this way, and no stronger:

* Data is stored only in our own API and Postgres, hosted in the EU. No third party stores or processes it.
* Transcripts are uploaded to our API but never sent to a model provider. AI analysis runs in the browser; only its results (Job cards and their Evidence links) are saved.
* Collect only what a feature needs. Document new personal data before shipping it. A User's or Project's data can be deleted for real.
* We no longer claim "100% local" or "zero data transfer". That belonged to the retired air-gapped design.

## 2. Core technical architecture

* **Frontend:** Vue 3 (`<script setup lang="ts">`), Vite, Pinia, hash-history router.
* **API:** our own, Hono on Node with raw SQL through `pg`, served same-origin under `/api` (ADR 0005). Sign-in is email and password with sessions in Postgres (ADR 0006).
* **Database:** Postgres in the EU is the system of record (ADR 0001). The provider is still to be chosen. Migrations are written by hand.
* **AI analysis:** `AnalysisProvider` interface; the first implementation runs `onnx-community/Qwen2.5-0.5B-Instruct` through `Transformers.js` in a Web Worker (ADR 0003). A server-side provider is possible later, under the conditions in ADR 0003.
* **Data model (ADR 0004):**
    * A User owns Projects. A Project holds Transcripts, Tags, Insights and Job cards.
    * A Transcript never changes after upload; a changed file becomes a new Transcript version. Its Segments (one Participant's turn each) are created once on upload.
    * An Excerpt is a range of characters inside one Segment. Tags, Insights and Outcome ratings all link to Excerpts.
    * A Job card is one Desired outcome with one Outcome rating (Importance, Satisfaction) per Participant. Averages, Opportunity score and Tension are computed from the ratings; a researcher's slider change is stored as an override.

## 3. The opportunity score logic

The app extracts Desired outcomes and assigns each Participant's Outcome rating two scores on a 1-10 scale:

1. **Importance (I):** how critical the outcome is to the Participant.
2. **Satisfaction (S):** how well their current solution works.

**Formula:**
$$I + \max(I - S, 0) = \text{Opportunity score}$$

With several Participants, Importance and Satisfaction are averaged. A Job card is in **Tension** when the Participants' Satisfaction ratings differ by more than 3 points.

## 4. Primary user workflow

1. **Sign in** and open or create a Project.
2. **Upload** an interview transcript as text (plain text first, other formats later). The Transcript is stored as uploaded and parsed into Segments.
3. **Tag and cite:** the researcher selects an Excerpt, tags it, and links it from Insights.
4. **Analyse:** the in-browser model reads the Segments and drafts Job cards with Outcome ratings, each backed by Evidence (Excerpts). While the model downloads and warms up, the UI shows progress.
5. **Refine:** the researcher opens a card, checks the Evidence, and adjusts the sliders to finalise the score. The AI's ratings are kept; the adjustment is an override.
6. **Export:** structured JSON or CSV (Description, Participant, Importance, Satisfaction, Opportunity score).

## 5. Key UI components

* **Job cards table** with an **Evidence panel** per card.
* **Tension badge** for Job cards where Participants' Satisfaction differs by more than 3.
* **Model progress** during download and warm-up.

## 6. Implementation note

Prioritise "single transcript to Job cards with Evidence" first, then multi-Participant averages and Tension, then tags and insights. Where today's code still differs from the ADR terms (for example `speakerId`, free-text Evidence, stored averages), `GLOSSARY.md` lists the gaps and `notes/task-list.md` the follow-ups.

## Later (removed or deferred)

* **Audio and video transcription** (Whisper in the browser, WebGPU): deferred, code archived at tag `archive/audio-transcription` (ADR 0002). Brings with it audio pre-processing, the waveform and media player, timestamp-linked Evidence and speaker diarization ("who spoke when").
* **Local-first vault, air-gap toggle and offline PWA:** the File System Access API vault, the Air-Gap Toggle and offline-first storage in IndexedDB are replaced by sign-in, projects and the hosted API (ADR 0001).
* **Power meter and "CO2 saved" widget:** dropped with the local-processing claim; revisit only if there is a defensible way to measure it.
* **Vector search** (`Voy` or a WASM vector DB) across files: not planned. Revisit once there is a server-side data model worth searching (ADR 0001).
* **Server-side AI provider:** allowed later under the conditions in ADR 0003.
* **Other transcript formats** (beyond plain text) and **moving Excerpts to a new Transcript version:** see `notes/task-list.md`.
