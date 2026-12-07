# 10 — Refresh the star count every day, and make the refresh survive a bad API answer

Status: resolved
Type: task
Blocked by:

## Question

**The rendered count is seven days behind GitHub, and the workflow can still fail on a network error.**

Measured on 2026-12-07: the file held `366`, GitHub reported `369`. The file last changed on
2026-11-30. A visitor who compares the header with GitHub sees a number that did not move.

The cadence and the threshold were priced against a growth rate of 0.4 stars per week. The real rate is
higher. The count moved from 358 to 369 in 42 days, which is 1.8 stars per week, and 366 to 369 in the
last 7 days alone.

The refresh also has three avoidable failure paths:

1. One failed `gh api` call fails the whole run. A transient error costs a full day of refresh.
2. A non-whole-number answer would be written into the file. The site imports that file at build time,
   so a malformed file fails the build.
3. A push rejected as non-fast-forward fails the run. This happens when a commit lands on `main`
   while the run is writing.

The maintenance history shows the cost. The scheduled runs of 2026-11-02, 2026-11-09 and 2026-11-16
are not on `main`. The next run, on 2026-11-23, read a file dated 2026-10-26 and failed with
`scripts/star-count.json is 28 days old`.

So: does the schedule stay weekly, and does the job defend itself against a bad answer and a racing
commit?

## Answer

Claimed 2026-12-07.

**Daily schedule, 2-day staleness threshold, and a job that validates, retries and retries the push.**

### What changes

| Item | Was | Now |
|---|---|---|
| Schedule | `0 9 * * 1` (Mondays) | `0 9 * * *` (every day) |
| Staleness threshold | 9 days | 2 days |
| API answer | trusted | must be a whole number, 3 attempts |
| Push | one attempt | 3 attempts, take `main` and rewrite between |
| Run overlap | none declared | one `concurrency` group |

### Why daily

The count is read at build time. The number a visitor sees is the value in the file at the moment
Vercel builds the site. A weekly refresh therefore shows a number up to 7 days old in the normal case,
and up to 14 days old after one missed run.

Daily keeps the whole architecture of ticket 08 unchanged. The file still has two keys. The workflow
is still shell-only. The age is still captured before the write. The assertion still runs with
`always()` on scheduled runs only. GitHub still never sits in a visitor's request path.

The only cost is one bot commit per day, and one deploy per day. That is the mechanism working, as
ticket 08 already accepted it for a week.

### Why a 2-day threshold

The threshold must produce two consecutive failed refreshes before the dated message fires. With a
1-day period the ages run 1, 2, 3. The assertion must pass at 1 and 2 and fail at 3. So the threshold
is 2.

A single delayed run still cannot trigger the alert, because a delay of one day reads as age 2. The
failed run itself still turns red on the day it fails, which is the earlier and faster signal.

### Why the hardening

- **Validate.** The value must match `^[0-9]+$`. Anything else fails the step before the write. The
  file keeps the last good value, so the build never sees a broken file.
- **Retry the fetch 3 times, 10 seconds apart.** One transient API error must not cost a day.
- **Retry the push 3 times.** On a rejected push the job fetches `main`, resets to it, and writes the
  file again. The count fetched seconds earlier is still the right one, so no conflict can arise.
- **One `concurrency` group.** Two runs writing one file would race, and the loser would fail.

### What does not change

The render policy of ticket 03 is untouched. The number still renders with no date and no tooltip.
The component still imports the file statically. The tests still read the same two keys. The
repository address, the accessible name, the analytics event and the surface gate are all untouched.

## Acceptance

- [x] The workflow schedules `0 9 * * *`.
- [x] The workflow asserts at `days > 2`, on scheduled runs only, using the age captured before the
      write.
- [x] The workflow rejects a non-whole-number answer before it writes.
- [x] The workflow retries the fetch 3 times and the push 3 times.
- [x] The workflow declares one `concurrency` group.
- [x] The file holds the current live count.
- [x] Comments in the workflow, the component and the test state the daily cadence.
- [x] `spec.md` and `map.md` state the daily cadence.

## Comments

- 2026-12-07 — Measured live: GitHub reported 369 stars, the committed file reported 366 from
  2026-11-30. `www.rnui.dev` rendered 366.
- 2026-12-07 — Both shell loops were tested against a local bare repository. A competing commit that
  landed during the run caused the first push to fail. The loop took `main`, rewrote the file and
  pushed on attempt 2. The competing commit and the new count both survived.
- 2026-12-07 — Pushed as `f968030` on `main`. Local `pnpm test` passed both star test files, 11 tests.
  `pnpm check-types` passed.
- 2026-12-07 — The dispatched Star Count run `47746467234` finished green. The age step, the fetch step
  and the job all succeeded. The assertion step was skipped, because the run was manual.
- 2026-12-07 — The deploy of `f968030` went live. `www.rnui.dev` then rendered `Star 369 stars on
  GitHub`, which matches GitHub. The local preview renders the same number.
- 2026-12-07 — CI stays red on `pnpm lint`. The error is a `require()` in
  `.scratch/social-cards/probe/avif-datauri.tsx:35`. It predates this change.
- 2026-12-07 — `pnpm test` reports 4 failures in two files: `tests/recording-counts.test.ts` and
  `tests/firebase-token.test.ts`. Neither file imports the star count. Both failures predate this
  change.