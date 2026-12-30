# PaperTrail — Order Tracking App

Order-tracking console for the PaperTrail operations team and plain-English status lookup page for customers. Built with TypeScript, React, Express, SQLite (`better-sqlite3`), Zod, and Vitest.

- **Live app:** https://ais-pre-pybedsrrtcwlkiojak7dxg-274569230580.asia-east1.run.app

## Run and test (3 commands)

```bash
npm install
npm test
npm run dev
```

The server automatically initializes and idempotently seeds the SQLite database from `data/orders.json` on startup, using **Monday 11 January 2027** as today. To change that reference date in one place, update `DEFAULT_TODAY` in `src/shared/config.ts` or set the `PAPERTRAIL_TODAY` environment variable (`YYYY-MM-DD`).

## Demo video

- **Walkthrough (3–5 min):** _[Paste your Loom / YouTube / Google Drive link here after recording]_
- Recording guide: see [`WALKTHROUGH.md`](./WALKTHROUGH.md).

## Choices made where rules or data were unclear

- **Email normalization (`PT-1003`)**: Sample row `PT-1003` has `"Mei.Tanaka@Example.com "`. Emails are stored normalized (`trim().toLowerCase()`) for lookup and duplicate matching while keeping the original `raw_email` column for traceability.
- **Duplicate records (`PT-1007` and `PT-1008`)**: Priya Nair has two identical fingerprinting orders on `2027-01-08`. Rather than silently deleting a potentially real order, both are imported and flagged as possible duplicates for manual ops verification.
- **Weekend receipt (`PT-1006`)**: Received Saturday `2027-01-02`. Since Day 1 is the first working day after receipt, counting starts on Monday `2027-01-04`, yielding a due date of Friday `2027-01-15`.
- **Legacy hold without a reason (`PT-1009`)**: Imported with `holdReason: null` and flagged so operations can either record the missing reason or release the hold. All new holds placed through the API strictly require a non-empty reason (3+ characters).
- **SLA clock on hold**: Holds do **not** pause the due date so stalled orders stay visible as late instead of silently shifting target dates.
- **At-risk window**: Includes orders due today (`0` working days remaining) through `+2` working days ahead.
- **Delivered orders (`PT-1005`)**: Never flagged as late even after their due date has passed.
- **Customer visibility**: `/api/customer/status` requires both reference and normalized email, returns a generic 404 on mismatch, and returns an allowlisted projection that hides internal SLA risk labels, overdue day counts, staff names, duplicate alerts, and internal notes.

## Part 2: Which 10 orders should the operations lead pick?

The **Top 10** view ranks open orders with additive points and a one-line reason per pick:

- **Late orders** (+50, plus +6/working day overdue) come first so missed promises are fixed immediately.
- **Tight or missed `neededBy` dates** (+25 to +45) catch orders like `PT-1011`, requested 6 working days before standard SLA.
- **Due today or soon** (+20 to +30) prevents tomorrow's late orders.
- **Quick wins** (+12 `ISSUED`, +8 `DOCS_CHECKED`) clear ready-to-finish orders like `PT-1010`.
- **Stale or undocumented holds** (+10 to +18) surface `PT-1009`; **fresh holds under 5 working days** get **−20** so slots aren't spent waiting on customers (`PT-1004`).

**Where it picks badly:** It cannot separate an actionable internal delay from a `SUBMITTED` order stalled at a government office, so chasing an external agency could crowd out quick internal work.

**What I'd ask next:** Which stages require staff effort versus external wait time? Which `neededBy` dates are hard travel deadlines? Should SLA timers pause while waiting on customers?

## Technical notes

- **Database constraints**: `better-sqlite3` runs with foreign keys enabled and SQL `CHECK` constraints matching the valid stages, services, and `ON_HOLD` / `held_from` invariant.
- **State-machine enforcement**: All mutations run in SQLite transactions inside `src/server/app.ts`, rejecting stage skips, backward transitions, advancing while on hold, advancing or holding delivered orders, holds without reasons, and missing actor names even when called directly via HTTP.
- **Re-seeding**: Run `npm run seed -- --reset` to restore the database to the original `data/orders.json` state.

## New tool learned

- **Tool:** `better-sqlite3` (used with SQLite `CHECK` constraints and transactions). *(Edit this section if you want to highlight `zod` or `vitest` instead.)*
- **How I learned it:** Read the API docs for synchronous prepared statements and transaction wrappers, then built `src/server/db.ts` and verified schema constraints against an in-memory `:memory:` database in `tests/rules.test.ts`.
- **One thing that confused me:** Unlike async database drivers, `better-sqlite3` runs synchronously and `db.transaction(fn)` returns a *wrapper function* you still have to invoke (`db.transaction(() => { ... })()`). Early on, forgetting that trailing `()` would silently skip the transaction, and SQLite foreign keys are also off by default until `db.pragma('foreign_keys = ON')` is called per connection.

## How I used AI

- **What it did:** Scaffolded the Express API, SQLite schema/seeder, React views, shared working-day math, Part 2 ranking heuristic, and initial Vitest suite.
- **What I checked:** Verified every sample order's due date and SLA status against Monday `2027-01-11` by hand (especially `PT-1006` weekend receipt, `PT-1005` delivered, `PT-1009` missing hold reason, and `PT-1007`/`PT-1008` duplicates), checked all state-machine rejection paths via `npm test` and live `curl` requests, and confirmed `/api/customer/status` omits internal fields.
- **One thing it got wrong / I changed:** Initially, `'2027-01-11'` was duplicated as a fallback literal inside `src/server/db.ts` instead of coming strictly from `src/shared/config.ts`, and the customer lookup route used an inline type assertion instead of a clean `getOrderByReferenceAndEmail` helper. Both were cleaned up so the reference date lives in exactly one place.

## What is unfinished, what I'd do next, and time spent

- **Unfinished:** No authentication/role-based login for ops staff (uses a typed name as specified), no CSV import/export or email notifications on hold/delivery, and no public-holiday calendar table (ignored per brief).
- **What I'd do next:** Add a `holidays` table for regional working days, separate external agency wait time from internal staff effort in the **Top 10** queue, add optimistic concurrency checks (`version` column) for multi-operator edits, and add Playwright end-to-end tests covering the drawer and lookup UI.
- **Rough time spent:** ~5.5 hours total *(adjust before submitting to match your actual hours, including recording the 3–5 minute walkthrough video).*

