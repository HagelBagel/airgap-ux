# 0004: Data model for projects, transcripts and quotes

## Status

Accepted (2026-10-27). Migrations are written by hand from this ADR.

Amended 2026-12-09: for issues labelled `ready-for-agent`, an agent may write the migration (rules in `.claude/skills/agent-pipeline/migrations.md`); the owner reviews it in the PR before merging. All other migrations are still written by the owner.

Amended 2026-12-11: the owner no longer writes code by default, so agents write all migrations and the owner reviews each one in the PR. He may still write one himself when he says so.

Amended 2026-12-19: speaker prefixes are replaced with the Participant's pseudonymous label on upload, before anything is stored (HFP-010, #33). See "Names in uploaded text". This changes what `raw_text`, `segments.speaker_label`, segment offsets and `content_hash` hold.

## Context

[0001](0001-hosted-first-own-api-and-eu-postgres.md) moves data into our own EU Postgres. Today a project lives only in the Pinia store's memory, so there is no data to migrate.

The app does four things with an uploaded transcript: researchers read it, tag passages, write insights that cite passages, and build job cards (AI-generated or manual) whose scores cite passages. Every one of these needs to point at "the exact quote". Today that link is weak: `Evidence` has no segment ID, and the worker matches quotes back to segments by word overlap. [0003](0003-in-browser-ai-analysis-behind-provider-interface.md) already requires evidence to reference segment IDs.

## Decision

### Ownership and access

A user owns projects, and everything else belongs to a project. Access control is `projects.owner_id = current user`. Shared projects (`project_members`) wait until someone needs them. Auth tables (credentials, sessions) are decided in the sign-in work, not here.

### Transcripts never change after upload

On upload the server replaces recognised speaker prefixes with Participant labels (see "Names in uploaded text"), stores the result as `raw_text`, and parses it into segments once (as 0001 says). The server's segments are the ones that get stored; the client may run the same parser for a preview, which is not saved.

Segments, and therefore quotes, are never re-parsed or edited. A changed file is uploaded as a **new version** (`replaces_transcript_id`), and the old version keeps its quotes. On upload:

- same `content_hash` as an existing transcript in the project: warn that it is already uploaded (the hash is of the text before replacement);
- same filename, different hash: ask whether it is a new version or a separate transcript.

No diff is stored; both texts are kept, so a diff can be computed when needed. Moving quotes from an old version to a new one is a later feature.

### A quote is an excerpt: a segment plus offsets

`excerpts` is the one table for quotes. Tags, insights and job-card ratings link to excerpts through join tables, so one quote can back all three. An excerpt lies inside a single segment, so it always has exactly one speaker. The quote text is not stored; it is a substring of the segment text, which never changes.

### Speakers are participants

Each project has `participants` with a pseudonymous `label` ("P3") and an optional real `display_name`. Segments keep the Participant's label as `speaker_label` and point to a participant (both null for text with no speaker). See "Names in uploaded text".

### Names in uploaded text

Decided 2026-12-19 (HFP-010, #33). Before storing anything, the server replaces each speaker prefix the parser recognises with the Participant's pseudonymous label (`Ana:` becomes `P1:`). A name in a recognised prefix is never saved.

- **`raw_text`** is the text after replacement, not the file as uploaded. Only recognised prefixes are changed; the rest is stored as written.
- **Segment offsets**: `start_char` / `end_char` point into the stored (replaced) `raw_text`. The parser trims lines, drops blank ones and joins continuation lines with a space, so for a multi-line turn the slice of `raw_text` equals `segments.text` only after whitespace is normalised.
- **`content_hash`** is of the text as the server received it, encoded as UTF-8, before replacement (not the file's bytes). Duplicate detection works, but the hash does not match the stored `raw_text`, and the original is not kept.
- **`segments.speaker_label`** is the Participant's label (`P1`), not the prefix as written. It is null for text before the first speaker, like `participant_id` (the parser's "Unknown" is not stored). `speaker_label` and the labels inside `raw_text` are a snapshot from upload: linking or merging Participants later does not change them. `participant_id` is what counts.
- **`participants.display_name`** is not filled from the file. Only the researcher sets it.
- **Names said inside the text stay** ("Hi, I'm Ana from Acme"), and so do `original_filename` and `title`, which are kept as they are. The upload screen warns the researcher about all three. A find/replace step before storing is a later issue.
- **Speakers**: within one file, names that differ only in case or surrounding spaces are the same speaker. Every speaker in every file gets a new Participant, including in a new transcript version and including the same person in another file, unless the researcher links them (a later feature). The interviewer gets a `P` label and role `participant` like everyone else; the researcher can change the role later.
- **The name-to-label list**: the preview in the browser may show the original names, but it cannot show the labels, because the server assigns them after the preview. So the server returns the list of names and the labels they became (`Ana` → `P1`) once, in the upload response, and the app shows it after upload and says it will not be shown again. Both the preview and the returned list cover every replaced prefix, including a speaker whose only line is `Ana:` with no text. The server does not store the list and does not log it. After that, nobody can see who became `P1` unless the researcher wrote it down or sets `display_name` themselves.

A prefix is what `parsePlainTextTranscript` recognises: a line that starts with a letter or digit, followed by up to 39 more letters, combining marks (so `é` written as `e` plus an accent counts), digits, spaces or `_ . ' -`, then a colon. Lines end at `\n`, `\r\n` or a lone `\r`; U+2028 and U+2029 do not end a line. Names that differ only in case, surrounding spaces or Unicode form (decomposed or precomposed accents) are the same speaker. The promise covers only those. `[00:01] Ana:`, `Ana (Acme):` and prefixes over 40 characters are not recognised and are stored as written; `00:12 Ana: hi` is recognised as speaker `00` and leaves `12 Ana: hi`. The reverse also happens: `What I need: speed` is taken for a speaker, becomes `P2: speed`, and the words before the colon are lost for good, because the original is not kept. So the upload screen lists the detected speakers before anything is stored, and the researcher can cancel.

**Timestamped speakers and a metadata block** (amended 2026-12-21, HFP-028, #84). A prefix can also be `Name [m:ss]:`, `Name [mm:ss]:` or `Name [h:mm:ss]:`, with the text after the colon or on the next line. The name is the part before the bracket and follows the rules above. The timestamp is kept: `MG [00:07]:` is stored as `P2 [00:07]:`, and `segments.text` holds neither name nor timestamp.

- **Files with timestamps.** If a file has at least one timestamped prefix, only timestamped prefixes count as speakers in that file. `Status:`, `Source:` and a spoken `One thing: it is slow` are ordinary text. A turn whose timestamp is missing (`Ana: hi`) therefore keeps its name as written; the upload screen lists such lines and says so.
- **The metadata block is not stored.** Text before the first timestamped prefix (title, status, source lines) is dropped before storing: not in `raw_text`, not as a segment, not logged. `start_char` / `end_char` point into the stored `raw_text`, which no longer has the block. `content_hash` is still of the text as received, including the block. The upload screen shows the block marked as not stored.
- **Files without timestamps** behave as before, including text before the first speaker, which is stored as a segment without a speaker.
- Timestamps are not saved in their own column or shown in the app yet. `[00:01] Ana:` and `Ana (Acme):` are still not recognised.

Files that already use `P1:`-style prefixes are renumbered, so mentions in the text ("as P2 said") may point to someone else.

Rejected for this decision:

- **Keep the text as uploaded, pseudonyms only in the UI.** Simplest, but names in prefixes would sit in the database.
- **A review and find/replace step before storing.** Covers names inside the text too, but is a feature of its own; it is left for a later issue.

**Personal data that remains.**

- **Stored:** `transcripts.raw_text` and `segments.text` (names inside the text, names in prefixes the parser does not recognise, anything people say about themselves), `transcripts.original_filename` and `title`, and `participants.display_name` if the researcher types one. Participants otherwise hold only a label.
- **Why:** researchers need the words to read, tag and cite. Only the project's owner sees them, through the API.
- **Deletion:** deleting a project or user removes all of it, including every transcript version and Participant, in one transaction (the cascades and the two exceptions are under Tables). Deleting one transcript removes its segments and their excerpts, but its Participants stay, with any `display_name` the researcher typed. That name is removed by clearing it with an update, by deleting the Participant once no segments reference it, or by deleting the project. A Participant that still has segments cannot be deleted. The original file and the original prefixes are not kept anywhere, and server logs and error messages must not contain a name from a recognised prefix.

### Scores are computed, with an optional override

`outcome_ratings` holds one importance/satisfaction rating per participant per job card. Averages, opportunity score and tension are computed from the ratings, not stored. The score sliders write `override_importance` / `override_satisfaction` on the job card, so the researcher's judgement sits next to the computed value and the AI's ratings stay intact for the grounding evals.

**Merging cards:** the primary card's rating for a participant wins; the merged card's excerpts are moved onto that rating, and its other ratings are moved to the primary card.

### Tables

Every table has `id uuid` primary key and `created_at` / `updated_at`, except the join tables (see below), which have a composite primary key and `created_at` only. Every foreign key cascades on delete, so deleting a user or project deletes everything under it. There are two exceptions:

- `transcripts.replaces_transcript_id` is set to null on delete: a cascade there would delete every newer version along with the old one.
- `segments.participant_id` blocks the delete (`NO ACTION`): a cascade would cut the participant's segments, and every quote in them, out of an immutable transcript, and setting it to null would leave those quotes without a speaker. Deleting a participant means first moving their segments to another participant (a merge). It does not erase what they said; that stays in `raw_text` and the segment text (see Consequences).

Deleting a project still removes everything, including all transcript versions and participants, because both exceptions are resolved within the same transaction. The `segments.participant_id` check is `DEFERRABLE INITIALLY DEFERRED` (decided 2026-12-19; migration `deferred_segments_participant_fk`), so it runs at commit, after the cascade through `transcripts` has removed the segments. Deleting a participant on its own still fails at commit while segments reference them. The deferral also covers inserts and updates, so in an explicit transaction a segment with a wrong participant fails at COMMIT (23503), not at the INSERT; code that writes segments must handle that or run `SET CONSTRAINTS ... IMMEDIATE` first.

| Table | Columns |
|---|---|
| `users` | `email` (citext, unique), `display_name` (null) |
| `projects` | `owner_id` → users, `name` |
| `participants` | `project_id`, `label` (unique per project), `display_name` (null, personal data), `role` (`participant` \| `interviewer`) |
| `transcripts` | `project_id`, `title`, `original_filename` (null), `raw_text` (prefixes replaced), `content_hash` (of the text as received, before replacement), `source` (`upload`; later `transcription`), `replaces_transcript_id` (null), `interviewed_on` (date, null) |
| `segments` | `transcript_id`, `ordinal` (unique per transcript), `participant_id` (null), `speaker_label` (the Participant's label), `text`, `start_char`, `end_char` (position in the stored `raw_text`), `start_time`, `end_time` (null until transcription) |
| `excerpts` | `segment_id`, `start_offset`, `end_offset` (within segment text, start < end) |
| `tags` | `project_id`, `name` (unique per project), `description` (null) |
| `insights` | `project_id`, `title`, `body` |
| `job_cards` | `project_id`, `description`, `origin` (`ai` \| `manual`), `override_importance`, `override_satisfaction` (1–10, null) |
| `outcome_ratings` | `job_card_id`, `participant_id`, `importance`, `satisfaction` (1–10); unique per card and participant |
| `excerpt_tags` | `excerpt_id`, `tag_id` |
| `insight_excerpts` | `insight_id`, `excerpt_id` |
| `rating_excerpts` | `rating_id`, `excerpt_id` |

## Alternatives rejected

- **Re-parsing a changed transcript in place and patching offsets.** If the patching is wrong, a quote silently points at words the participant never said, which breaks grounding.
- **Storing only `raw_text`, with quotes as character offsets into it.** Simpler, but the speaker of a quote would have to be recomputed on every read.
- **A separate evidence table per feature.** Easier at first, but the same sentence would be stored once per tag, insight and card.
- **Storing averages and opportunity scores.** They drift from the ratings; today's `mergeCards` already averages averages without weighting by speaker count.
- **A UUID on join tables.** The pair of IDs already identifies the row. This is the one exception to 0001's "UUID on every table".

## Consequences

- The domain `Evidence` type needs a segment ID and offsets; the worker and `AnalysisProvider` must return them instead of free text.
- The parser and the prefix replacement run on the server. If the API is not written in TypeScript, `parsePlainTextTranscript` must be ported and both versions kept in step.
- Recognised speaker prefixes are pseudonymised before storing, but `raw_text` and segment text still contain names said inside the text, unrecognised prefixes and anything people say about themselves, and `original_filename` and `title` can hold a name. Removing those is a later issue (a find/replace step before storing); until then the upload screen warns the researcher.
- `content_hash` does not match `raw_text`, and the original is not kept, so the stored text cannot be checked against it.
- Because each file creates its own Participants, one person in several files has several Participants until linked, and so several Outcome ratings on a job card. They count more than once in averages and Tension.
- `mergeCards` must follow the merge rule above.
- A transcription step (0002) fits in later: `source = 'transcription'` plus segment timestamps.
- With `project_id` only on the top-level tables, the schema could not stop a row from linking things in two different projects (an excerpt and a tag, a segment and a participant, a job card and a participant). So `project_id` is also stored on `segments`, `excerpts`, `outcome_ratings` and the join tables, and every link to a parent is a composite foreign key on `(parent_id, project_id)` → `parent (id, project_id)` (decided 2026-11-10; migration `project_scoped_foreign_keys`). This is deliberate denormalization: the foreign keys reject a wrong copy, and rows never move between projects. The API only has to check that the user owns the project and pass its `project_id` on every insert. Enforcing it in the API instead was rejected: every write path, script and manual fix would have to remember the check.
