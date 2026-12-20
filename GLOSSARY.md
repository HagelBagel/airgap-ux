# AirGap UX

UX researchers turn interview transcripts into tagged quotes, insights and scored Jobs-to-be-Done Job cards.

## Language

**User**:
A signed-in researcher. A User owns Projects.
_Avoid_: Account, researcher (as a data term), member

**Project**:
The unit of research a User opens and works in; every Transcript, Tag, Insight and Job card belongs to exactly one Project.
_Avoid_: Vault, workspace, study, folder

**Transcript**:
The text of one interview, never edited after upload. Target: the server replaces speaker prefixes with Participant labels before storing, so the stored text is not the file as uploaded (names said inside the text stay); `content_hash` is of the text as received, before the prefixes are replaced. A changed file is uploaded as a new **Transcript version** (`replaces_transcript_id`); the old version keeps its Excerpts. Belongs to one Project.
_Avoid_: Document, recording, file (as a data term)

**Segment**:
One speaker's turn in a Transcript, created once by the parser on upload (target; today the client parses). Has an order, one Participant (or none) and its text. Target: the parser strips the speaker prefix from the Segment text and normalises whitespace; the Participant's label appears in the Transcript's `raw_text` and in the `speaker_label` of each Segment that has a Participant.
_Avoid_: Utterance, line, turn

**Participant**:
A person in a Project's interviews, identified (target) by a pseudonymous label ("P3") and an optional real display name (personal data). Segments point to a Participant; the Participant's label is also kept on the Segment as `speaker_label`, never the name written in the file (target). Target: the same person in two files is two Participants unless the researcher links them. In the code this is still `speakerId`.
_Avoid_: Speaker, interviewee, respondent

**Excerpt**:
A quote: a range of characters inside a single Segment, so it always has one Participant. The text is not stored; it is cut from the Segment. Tags, Insights and Outcome ratings all link to Excerpts.
_Avoid_: Quote (in the data model and API), snippet, highlight, passage

**Tag**:
A researcher's label, unique by name within a Project, applied to Excerpts.
_Avoid_: Code, category, theme

**Insight**:
A finding the researcher writes (title and body) that cites Excerpts. Belongs to one Project.
_Avoid_: Finding, note

**Evidence**:
The Excerpts that back an Outcome rating, so a human can check a score against what was said. Every score on a Job card must have it.
_Avoid_: Proof, source, citation

**Job card**:
One Desired outcome in a Project, with one Outcome rating per Participant. Its origin (target) is `ai` or `manual`. Target: the researcher's slider changes are stored as overrides next to the computed values, not over the AI's ratings.
_Avoid_: Card (alone), JTBD item

**Desired outcome**:
What a person wants to achieve or improve, as written in a Job card's description.
_Avoid_: Need, goal, requirement

**Outcome rating**:
One Participant's Importance and Satisfaction (each 1-10) for one Job card, with the Excerpts that back it. Averages, Opportunity score and Tension are (target) computed from these, never stored.
_Avoid_: Score (for the input), speaker outcome

**Opportunity score**:
`Importance + max(Importance - Satisfaction, 0)`, from the Job card's Importance and Satisfaction (the override if set, otherwise the average of its Outcome ratings).
_Avoid_: Priority, rank

**Tension**:
A Job card is in Tension when the Participants' Satisfaction ratings differ by more than 3 points (max minus min).
_Avoid_: Conflict, disagreement, variance

## Where the code and the ADRs disagree

Target is the ADR 0004 term. Follow-ups are in `notes/task-list.md`.

- **Participant vs speaker**: `SpeakerSegment.speakerId`, `SpeakerOutcome` in `src/domain/types.ts`. Target: `participantId`, Segment, Outcome rating.
- **Excerpt vs Evidence/quote**: `Evidence` is free text plus `speakerId`, matched to Segments by word overlap. Target: Evidence is a set of Excerpts with a segment ID and offsets (HFP-014, #37).
- **Stored vs computed scores**: `JobCard` stores `averageImportance`, `averageSatisfaction`, `opportunityScore` and `hasTension`, and the sliders overwrite the averages. Target: compute them from Outcome ratings; sliders write overrides. Computing from ratings is HFP-015 (#38); the slider overrides are a separate follow-up in `notes/task-list.md`.
- **Origin vs edited flag**: the code has `JobCard.hasBeenManuallyEdited` (set for manual and merged cards). Target: `origin` (`ai` | `manual`).
- **Segment creation**: today the client parses the transcript; target is the server parsing once on upload (ADR 0004), after replacing speaker prefixes with Participant labels (amended 2026-12-19).
- **Not in the code yet**: Transcript (`ResearchProject` holds `segments` directly), Transcript version, Excerpt, Tag, Insight.
