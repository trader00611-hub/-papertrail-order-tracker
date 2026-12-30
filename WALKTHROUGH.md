# PaperTrail — 3 to 5 Minute Walkthrough Video Script

Use this script to record a simple screen recording (Loom, OBS, QuickTime, or Windows Game Bar). Aim for **~4 minutes**.

## 0:00 – 0:25 · Intro & setup
- Open the running app on the **Orders** page.
- Say: *"This is PaperTrail, an order-tracking app for official document processing. It runs locally with three commands — `npm install`, `npm test`, and `npm run dev` — backed by SQLite, Express, React, Zod, and Vitest. Everything is evaluated against Monday 11 January 2027, configured in one place in `src/shared/config.ts`."*

## 0:25 – 1:25 · Operations order list & messy data
- Show the KPI strip (**11 open · 4 late · 4 at risk · 2 on hold · 1 delivered**).
- Click the **Late** filter, then **On hold**, then **Clear filters**.
- Point out the untidy sample rows you preserved and flagged rather than silently deleting:
  - `PT-1006`: received on Saturday `2027-01-02`, so Day 1 starts Monday `2027-01-04` (due Friday `2027-01-15`).
  - `PT-1007` and `PT-1008`: exact duplicate candidates for Priya Nair, kept and flagged for manual check.
  - `PT-1009`: legacy `ON_HOLD` row imported with `holdReason: null` — open it and point out the missing-reason prompt.
  - `PT-1005`: delivered past its due date, so it is **not** marked late.

## 1:25 – 2:20 · Workflow rules, holds, and audit history
- Open `PT-1004` (On hold for *Passport scan unreadable*):
  - Show that there is no **Advance** button while on hold — only **Release hold (return to Received)**.
  - Type your name in **Your name**, click **Release hold**, and confirm it returns to `Received` with a new entry in the drawer's **History** timeline.
- Put it back on hold **with a blank reason** first (briefly click Confirm) to show validation rejects it, then enter a real reason.
- Open the **History** tab to show the global log (what changed, when, who did it).
- *(Optional quick terminal clip)* Show a direct `curl` trying to skip `PT-1003` from `RECEIVED` to `DELIVERED` returning `409 Conflict`:
  ```bash
  curl -i -X POST http://localhost:3000/api/orders/PT-1003/transition \
    -H "Content-Type: application/json" \
    -d '{"targetStage":"DELIVERED","actor":"Demo"}'
  ```

## 2:20 – 2:55 · Customer status lookup
- Switch to **Customer Status**.
- Click the `PT-1003 (Mixed-case email)` example to show `Mei.Tanaka@Example.com ` matches normalized lowercase/trimmed input.
- Click `PT-1004 (On hold)` to show the friendly paused message.
- Point out what the customer **cannot** see: internal SLA risk tags (`LATE` / `AT RISK`), overdue day counts, staff names, duplicate alerts, or other orders.

## 2:55 – 3:35 · Part 2: Today's Top 10
- Open **Top 10**.
- Explain why `PT-1009` (stale overdue hold with no reason) and `PT-1010` (late `ISSUED`, quick win) rank high, why `PT-1011` surfaces even though its SLA due date is later (`neededBy` is 6 working days early), and why `PT-1004` (fresh hold waiting on customer) is deferred to tomorrow.
- Click **How this queue ranks orders** to briefly mention one blind spot (cannot tell internal delay from external government-office wait).

## 3:35 – 4:25 · Code I'm proudest of + tests
- Open `src/server/app.ts` (around `/api/orders/:reference/hold` and `/transition`) **or** `src/shared/dates.ts` (UTC-safe working-day math) + `src/shared/domain.ts` (`toCustomerOrderView` allowlist).
- Explain *why* you chose it — e.g., enforcing the state machine inside SQLite transactions on the server with `CHECK` constraints in `src/server/db.ts` means invalid moves can never happen even if someone bypasses the UI.
- Run `npm test` in the terminal to show all 10 automated Vitest tests passing in under a second.

## 4:25 – 4:40 · Wrap-up
- Briefly mention one honest gap (no staff login / holiday calendar yet) and thank the reviewer.
