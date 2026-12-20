# 0001: Hosted first: own API and Postgres in the EU

## Status

Accepted (2026-10-26). Supersedes the local-first vault ADR in `notes/epics/adr.md`.

## Context

The product was first designed as a local-first, air-gapped PWA: researchers picked a vault folder on their own disk (File System Access API), and IndexedDB mirrored file metadata. Nothing left the machine.

The goals have changed:

- Researchers sign in, create projects and upload interview transcripts.
- Transcripts can be tagged, and insights link back to the quotes they came from.
- Personal data is documented, minimised, deletable and kept in the EU.
- The project is also a way for the author to learn database design and operation.

Sign-in, shared projects and a deliberate data-retention story all assume a server. The data is relational (projects contain transcripts, transcripts contain segments, insights cite segments, tags apply to many things), which suits a relational database much better than files in a folder or IndexedDB.

## Decision

Build hosted first:

- **Postgres** is the system of record for users, projects, transcripts, segments, tags, insights and evidence links.
- **Our own HTTP API** sits between the Vue app and Postgres. We write the API, the auth and the SQL migrations ourselves instead of using a backend-as-a-service, because learning databases is an explicit goal.
- **The API and database are hosted in the EU.** The provider is still to be chosen; candidates include Hetzner, Scaleway and Neon (EU region).
- **Transcripts are uploaded as text** (plain text first, other formats later) and parsed into segments on the server.

Schema rules that keep later options open:

- UUID primary keys, so rows can be created offline or on another machine without colliding.
- `created_at` and `updated_at` on every table.
- Deleting a user or project removes their personal data for real. Any soft-delete window is short and documented.

## Consequences

- The "no external API calls / fully air-gapped" constraint no longer applies to the app as a whole. It still applies to AI analysis (see [0003](0003-in-browser-ai-analysis-behind-provider-interface.md)).
- We now own auth, sessions, migrations, backups and GDPR duties: a record of processing, deletion and data export.
- The File System Access API vault (`HomeView`, `VaultSelector`, `stores/vault.ts`, the `requiresVault` route guard) no longer fits the main flow. It will be replaced by sign-in and a project list in a separate change.
- IndexedDB is no longer the planned persistence layer. It may still be used for client-side cache and UI state.

## Future option: local / air-gapped mode

A local-only mode, where data stays on the researcher's machine, remains a possible add-on. It is not designed for now. Moving from hosted to local later would mean running the same schema locally (for example SQLite or PGlite) and dealing with sync. Neither direction is cheap, so this is deliberately left out of scope.

What UUID keys do and don't solve for sync:

- **They solve id collisions.** Any machine can create rows without coordinating, and a row keeps its id when it moves between a local database and the server, so foreign keys stay valid. With sequential ids, two databases would both hand out id 42 for different rows, and syncing would mean renumbering rows and every foreign key that points at them.
- **They don't solve semantic duplicates.** The same thing created on two machines gets two different UUIDs. Sync has to decide, table by table, when two rows are "the same" and merge them:
  - **Tags and participants** are unique by name/label per project (`UNIQUE (project_id, name)` and `UNIQUE (project_id, label)`). Two machines creating the tag "frustration" offline will conflict on sync. Merging tags means keeping one row, repointing `excerpt_tags` at it and deleting the other. Participants are different (amended 2026-12-19): `P1` is generated per Project, so two machines can both have a `P1` who are different people, and merging by label would combine them. Participants with the same label are left as they are, and one of them is relabelled; merging two people is something only the researcher does, by moving segments and ratings to one Participant.
  - **Transcripts** are not unique by title; a title is a label, not an identity. Two transcripts with the same title and different text are two interviews. The same text uploaded twice is found through `content_hash` (indexed, deliberately not unique). Because transcripts never change after upload ([0004](0004-data-model.md)), identical text gives identical segment text, so excerpts can be moved to the surviving transcript with their offsets inside the segment intact (amended 2026-12-19: speaker labels, Participants and `start_char` can differ between two uploads of the same file, because prefixes are replaced per upload; excerpt offsets are within the segment text, so the move still works, but the excerpts must be pointed at the surviving transcript's segments; excerpts point only to segments, and it is the Outcome ratings that point to Participants). Excerpts that land on the same span hit `UNIQUE (segment_id, start_offset, end_offset)`, and their tags, insights and ratings must be combined onto one excerpt.
- Conflicting edits to the same row and propagating deletes are a separate problem that UUIDs don't touch either.
