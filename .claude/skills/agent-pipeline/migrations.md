# Writing a migration (ready-for-agent issues)

ADR 0004 allows an agent to write migrations for issues labelled `ready-for-agent`. The owner reviews them in the PR before merging.

## Rules

- **New file only**: `npx dbmate new <snake_case_name>` at the repo root, which creates `db/migrations/<timestamp>_<name>.sql`. Never edit a migration that is already on `main`; change the schema with a new one.
- **Both directions**: a `-- migrate:up` and a working `-- migrate:down`.
- **Follow the data model**: `docs/adr/0004-data-model.md` (tables, cascades and their two exceptions, composite `(parent_id, project_id)` foreign keys) and the conventions in `notes/migrations-summary.md` (UUID ids, `set_updated_at` trigger, `CHECK` instead of enums, indexed foreign keys, index names).
- **Data in existing tables**: if the change would rewrite or drop existing data, stop and report; the owner decides.

## Prove it

Postgres runs from `compose.yaml` (`docker compose up -d`). Then, at the repo root:

1. `npm run db:test:prepare` applies it to `airgap_test`.
2. Round trip: `npx dbmate -e TEST_DATABASE_URL --no-dump-schema rollback`, then `npm run db:test:prepare` again. Both must succeed.
3. `npm test` in `server/`.

Put the file name, what it does, and these results in your report.
