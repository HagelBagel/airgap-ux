# AirGap UX API

Hono on Node with raw SQL through `pg`. See [ADR 0005](../docs/adr/0005-api-hono-raw-sql-same-origin.md).

Settings come from the repo's root `.env` (copy it from `.env.example`): `DATABASE_URL`, `TEST_DATABASE_URL` and optionally `API_PORT` (default 3001).

## Run

```bash
docker compose up -d          # at the repo root: Postgres
npx dbmate up                 # at the repo root: migrate the dev database
npm run seed                  # here: insert the dev User and sample project (see below)
npm run user:create -- <email> # here: create a User; prompts for the password (12–128 characters)
npm run dev                   # here: API on http://127.0.0.1:3001/api
```

The seed User is for development only: sign in as `admin@example.com` with the password `dev-password-1234`. Running the seed again resets that password. The seed refuses to run with `NODE_ENV=production`.

Start the app with `npm run dev` at the root; Vite proxies `/api` to the API.

## Test

```bash
npm run db:test:prepare       # at the repo root: create and migrate airgap_test
npm test                      # here
```

Almost every API test runs inside `BEGIN … ROLLBACK` on one connection, so the test database stays empty. The exceptions are the `pg.Pool` tests (`src/db/transaction.spec.ts` and `src/transcripts/transcriptsUploadEdgeCases.spec.ts`): they commit for real, because a Pool cannot share one transaction, and each deletes the User it created in a `finally` block (which cascades to its Projects, transcripts, Participants and segments). If a run is killed half-way, rows can be left behind: delete them with `DELETE FROM users WHERE email LIKE 'pool-%@example.test' OR email LIKE 'tx-%@example.test'`, or re-run `db:test:prepare`. Re-run `db:test:prepare` after adding a migration.
