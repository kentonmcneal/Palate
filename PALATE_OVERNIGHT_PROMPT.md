# Palate — overnight autonomous session

Paste this as the opening message of a fresh session with cwd
`~/Claude Code/Palate`. Written 2026-09-14. Budget ~6 hours.

---

## STOP — preconditions. Do these first, in order. If any fails, do nothing else and say so.

1. **Is another session already on this repo?** The standing rule is one agent
   session at a time on Palate. Check for a running session with Palate in its
   title or cwd. If one exists, STOP — two sessions on this repo is how the OTA
   disaster below happens.
2. **Is an OTA mid-flight?** `ls ~/Claude\ Code/Palate/.ota-running` must be
   absent, and `grep -m1 '"version"' mobile/app.json` must equal the version at
   `git show HEAD:mobile/app.json`. `scripts/ota.sh` rewrites that version
   through four runtimes (0.1.10 → 0.1.9 → 0.1.8 → 0.1.7) and restores it at the
   end; if it is left at anything but the first entry, a publish was interrupted.
   **Do not clean this up yourself** — it may belong to a live process. Report it.
3. **Baseline the tests.** `cd mobile && npx jest`. Record the numbers. As of
   writing: 120/121 suites, 1023/1026 tests, the 3 failures all in
   `app-version.test.ts` and all caused by precondition 2, not by code.

**Never run `git add -A`.** Stage named files only. A `git add -A` once landed
mid-OTA and committed the wrong runtime version, so every later update sailed
past the build that shipped. This is the single most expensive mistake available
in this repo.

---

## Hard constraints — these are not negotiable and not worth re-deriving

- **Spend nothing.** No Google Places calls. No live LLM API calls. Do **not**
  enable the Gmail cron (migration 0051, commented out) — enabling it starts
  recurring spend. Do not increase call volume anywhere.
- **Deploy nothing.** No `eas update`, `eas build`, `eas submit`, no
  `supabase functions deploy`, no OTA, no Vercel. Local work only.
- **Push nothing.** No remote pushes, no PRs. Commits stay on a local branch.
- No account creation, no signups, no new hosts, no spending money.
- Secrets stay out of git and out of the report. The service-role key is stored
  nowhere — do not add it anywhere.
- **App only.** Leave the landing site alone.
- Do **not** start the OpenTable/Airbnb re-skin. It is deferred and needs a
  design decision (open question: serif vs sans) that is not yours to make.

---

## Method — this is the part that matters

The recommendation engine is a set of scoring functions over user data. That
makes it measurable, so measure it.

1. **Measure, don't sample.** Do not read a scoring function and form an
   impression. Build a harness that runs it across many fixture profiles and
   report a **percentage**. "This looks wrong" is not a finding. "This changes
   the top-3 for 41% of profiles, here is one" is.
2. **A passing test suite is not evidence.** 1023 tests pass right now and the
   known algorithmic bug in item 1 below is live. If a finding is one a test
   *should* have caught, say which test ought to have caught it — that sentence
   is worth more than the fix.
3. **Reproduce every finding.** Inputs, the score produced, and why it is wrong.
4. **Fixtures already exist** — `mobile/lib/recommendation/__fixtures__`. Use
   them, extend them, do not invent a parallel world.
5. **Say what you could not verify.** Anything needing live API calls is out of
   bounds; name it as unverified rather than asserting it.

---

## Known open problems, highest value first

1. **The held-out finding: never-eaten reads as disliked.** In the learning
   loop, a restaurant the user has simply never eaten at appears to be treated
   as a negative signal. Verify it is still live, **quantify how often it
   changes a ranking**, fix it, add a regression test. This is the most
   valuable single item here.
2. **Implicit feedback must stay PLACE-SCOPED.** `recommendation/feedback.ts`
   feeds `finalScore` only — never the taste graph, never the match percentage.
   That is a deliberate constraint, not a bug. Any change must preserve it, and
   there should be a test that fails loudly if implicit feedback ever leaks into
   the graph. If that test does not exist, write it.
3. **Distance is a tiebreaker, not a driver.** The ranking principle is: the
   best restaurant in the city *for that person* first. Measure it — set the
   distance weight to zero and report how often the top-3 changes. If it changes
   a lot, distance is driving the ranking and the principle is violated.
4. **Gems-first still holds?** Chains and fast food are excluded, real gems
   boosted. The non-food gate (classifier v1.6.0, `eligibility.ts`) was added
   after UNIQLO, cinemas, transit stops and banks leaked into recs. Verify
   nothing non-food leaks now.
5. **Price is an explicit +10/−8 table in `gems.ts`.** Check it is not also
   leaking in through rating or popularity — a double count would quietly bias
   everything.
6. **Classifier eval.** `evals/classifier/` has `golden.ts`, `score.ts`,
   `cost.ts` and there is `mobile/lib/__tests__/classifier-llm-eval.test.ts`.
   Run whatever runs **without live API calls** and report the score. If it
   needs live calls, skip it and say so — do not spend.

## Other things worth looking at

- **`featured-lists-refresh` calls Google directly, outside the kill switch.**
  Every other path checks `google_usage_counter.tripped` first. Adding that
  guard *reduces* spend and is in scope. Adding it is fine; enabling anything is
  not.
- Test-coverage holes around the scoring functions specifically.
- Do **not** re-sweep DB functions, tables or edge functions for dead paths —
  the 2026-09-09 sweep came back clean on all three. The one win there was an
  unwired delete-undo, so UI wiring is where dead paths actually hide.

---

## Deliverables

- A branch `overnight/2026-09-14`, with **small, separately reviewable commits**.
  One concern per commit, with the measurement in the message.
- `OVERNIGHT_REPORT.md` at the repo root, structured as:
  - **What I measured**, with numbers and how they were produced.
  - **What I changed**, and the before/after measurement for each.
  - **What I found and did NOT fix**, and why — this section is as valuable as
    the fixes. Anything needing a product decision goes here, not into a commit.
  - **What I could not verify**, explicitly.
- Every claim carries the measurement that produced it, or an explicit
  "no measurement — judgement".

## Stop immediately if

- Another session touches the repo, or `.ota-running` appears.
- Tests that passed at baseline start failing and you cannot fix them — revert
  and report rather than leaving the tree worse than you found it.
- You are about to do anything that costs money, deploys, pushes, or leaves the
  machine.
- You find yourself about to run `git add -A`.

## One more thing

`RESUME_HERE.md` says Palate was **shelved on 2026-08-10** to focus on the
test-prep business, and it opens by asking for the one-sentence reason Palate
survives Beli having every feature it has. That is Kenton's call, not yours, and
he has asked for this work — so do it. But if something you find bears on that
question either way, put it in the report. It is the most useful thing you could
surface.
