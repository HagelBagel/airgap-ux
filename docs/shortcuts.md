Think of `shortcuts.md` as a list of debts you're taking on knowingly. Every time you do something the simple way because you don't know the proper way yet, or because its module hasn't come up, you write one entry. That way you can build with what you understand today without pretending it's finished, and without having to remember later where the weak spots are.

**What goes in it:** deliberate simplifications that you'd do differently once you know more. Three things don't belong there:

- **Features you haven't built yet.** Those go on the roadmap.
- **Bugs.** Something that doesn't work is a bug, not a shortcut.
- **Considered decisions.** If you weighed the options and chose one, that's an ADR. A shortcut is a decision you haven't really made yet.

**Each entry has four parts:** what you did, why it's naive (or a question, if you don't know yet), which block resolves it, and the date. Write it at the moment you take the shortcut, not afterwards. If you don't know what the proper solution looks like, write that down as a question. Those questions often end up being the most useful entries.

Here's an example, sorted by the block that resolves each entry:

```markdown
# Shortcuts

Known simplifications, taken on purpose. Fixed in the refactor pass of the block that resolves them.

## Security (30 Nov – 20 Dec)
- **No ownership check on projects.** Any signed-in user can open any project by changing the id in the URL. Should check the project belongs to the user — on every route, or in one place? (30 Nov)
- **Deleting a project leaves the transcripts behind.** Rows stay in the transcripts table. Cascade delete, or soft delete for an undo window? Matters for GDPR. (30 Nov)

## AI features (4 Jan – 7 Feb)
- **JTBD prompt is one long string inside the route handler.** No structured output, no evals; I check results by eye. (2 Dec)

## Accessibility (by 17 Jan)
- **Tag picker is a custom dropdown.** Mouse only; can't be reached or operated by keyboard. Native element or ARIA combobox? (3 Dec)

## Testing (8 Feb – 7 Mar)
- **Workbench colours checked by numbers, not by eye.** HFP-023 contrast ratios were computed from the token hex values; nobody has looked at the new green button, highlight fill and underline in a browser. (HFP-023, 10 Dec)
- **Upload flow has no tests.** Checked by hand with two sample files. Acceptance criteria are in the task description. (1 Dec)

## Trade-offs and debugging (8 Mar – 11 Apr)
- **Card scores are stored fields, kept right only by convention.** `JobCard.averageImportance`, `averageSatisfaction`, `opportunityScore` and `hasTension` are ordinary writable fields; only `refreshScores` should write them. Make them getters, or derive at read time, before cards are saved (ADR 0004: computed, never stored)? (HFP-015, 21 Dec)
- **Upload is processed inside the request.** A large transcript may time out. Background job? Not sure yet. (1 Dec)
- **Errors are only logged to the console.** Nothing tells me when something breaks in production. (1 Dec)

## Already-learned topics (next refactor pass)
- **Tags are stored as a comma-separated string on the transcript row.** I know this should be a join table; skipped it to get tagging working. (2 Dec)

## Resolved
- ~~Passwords compared in plain text~~ → hashed with argon2, see ADR-007. (fixed 8 Dec)
```

**How to use it at the end of a block:** go through that block's section. For each entry, either fix it, consciously accept it ("fine for a single-user app," and move it to Resolved with that reason), or keep it for later. If the fix involved a real choice, such as cascade versus soft delete, write an ADR and link to it from the Resolved line.

**Two rules keep it honest.** First, an entry in the security or personal data sections can't wait for its block if real researchers' data is going into the app. Fix it before anyone outside tries the app. Second, if the list grows faster than you resolve it, the slices are too big. Make them smaller.

Over time, the Resolved section becomes a record of what you learned, entry by entry, and that's useful material for interviews.

---

# Shortcuts

Known simplifications, taken on purpose. Fixed in the refactor pass of the block that resolves them.

## Security (30 Nov – 20 Dec)
- **Origin check compares against the URL the API sees.** `server/src/http/originCheck.ts` uses `new URL(c.req.url).origin`. Behind a reverse proxy that terminates TLS, the API sees `http://` while browsers send `https://`, so every write would get 403. Compare against a configured public origin? Decide with the host (HFP-024). (HFP-025, 11 Dec)
- **Sign-in rate limit keys on the TCP peer address.** Behind a proxy every request has the proxy's IP, so 10 failures from anyone would lock everyone out of sign-in. Trust `X-Forwarded-For` from the proxy only? Decide with the host (HFP-024). (HFP-025, 11 Dec)
- **No password rehash on sign-in.** ADR 0006 says old hashes are upgraded on the next successful sign-in; `argon2.needsRehash` is never called. Harmless while every hash uses the current parameters; needed the first time they're raised. (HFP-025, 11 Dec)
- **App shows a blank page when `/me` fails.** If `GET /api/auth/me` fails with a network error or a 500, the router guard's navigation is aborted and nothing renders, with no message. Needs an error screen or a retry. (HFP-025, 11 Dec)
- **Transcript size and file name length are checked only in the API.** `server/src/transcripts/dto.ts` refuses text over 1,000,000 bytes and file names over 255 characters, but the database has no matching `CHECK`, which ADR 0005 asks for. Needs a migration. (HFP-011, 20 Dec)

## Accessibility (by 17 Jan)
- **"Sign-out may not have finished" notice may not be announced.** `SignInView.vue` renders the `role="status"` paragraph with its text already in it; screen readers often announce only changes after the live region exists. Keep an empty status container mounted and fill it? Check with NVDA. (HFP-025, 11 Dec)
- **"Card created" announcement is cleared and set again within one task.** `ResearchWorkbench.vue` clears the live region and refills it on `nextTick`. Some screen reader and browser pairs may merge that and stay silent on the second card. Check with NVDA; if it's silent, use a short `setTimeout` or alternate the message. (HFP-022, 10 Dec)

## Testing (8 Feb – 7 Mar)
- **Two worker-provider paths are untested.** `workerAnalysisProvider.ts`: a `postMessage` that throws when the transcript is sent after `MODELS_READY` (only the throw on `LOAD_MODELS` is tested), and an `ERROR` message keeping the loaded worker for the next run. (HFP-012, 20 Dec)
- **`useProjectsStore.reset()` clearing `inFlight` is untested.** Without it, a `load()` started after a reset, while the old request is still pending, would join the stale promise and load nothing. (HFP-025, 11 Dec)
- **Workbench colours checked by numbers, not by eye.** HFP-023 contrast ratios were computed from the token hex values; nobody has looked at the new green button, highlight fill and underline in a browser. (HFP-023, 10 Dec)
- **Keyboard "Create Card" has gaps in its tests.** `ResearchWorkbench.keyboard.spec.ts` mocks `getSelection` (jsdom has no real selection or Tab order). Untested: limiting the card text to the paragraph on the mouse path, mouse-created cards not moving focus, Tab out of the menu closing it, a null `relatedTarget` on focusout being ignored, and real screen-reader output. (HFP-022, 10 Dec)
- **The worker's evidence rules have no spec.** `ai.worker.ts` isn't unit-testable (it imports transformers and uses `self`), so dropping an outcome with no placed evidence and falling back to the deterministic cards are untested; `placeQuotes` is tested on its own. Extract the card-building into a pure module? (HFP-014, 21 Dec)
- **Upload error path not checked for transcript text in logs.** HFP-028 tests that the metadata block reaches no log on a successful upload; a failing upload (`server/src/app.ts` logs the error) is untested. Today the error carries no text. (HFP-028, 21 Dec)

## Trade-offs and debugging (8 Mar – 11 Apr)
- **One timestamp-like line switches a whole file to timestamped mode.** A plain file with a line like `Agenda [10:30]: start` loses everything before that line as a "metadata block", and its `Ana:` turns are stored with the name as written. The preview shows both, but it is easy to miss. Guard it, e.g. the first timestamped line must come before any plain speaker, or at least two timestamped lines? (HFP-028, 21 Dec)

## Resolved

- ~~**`GET /api/auth/me` says "signed in" without a session.**~~ → the dev-User fallback is gone: `/me` now returns 401 without a valid session, with a "no cookie → 401" test in `me.spec.ts` (HFP-025 slice 5, #48). (fixed 19 Dec)
