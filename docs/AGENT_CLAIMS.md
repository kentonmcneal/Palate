# AGENT_CLAIMS.md — who is holding what, right now

More than one coding agent works this repo at the same time. This file is how they avoid
editing the same thing. It is **advisory, append-only, and self-expiring** — read it before you
edit, add a row when you start something that will take a while, and never delete somebody
else's row.

## Why this exists, concretely

Every one of these happened on 2026-09-29, in one session:

- A Claude session committed onto `codex/handoff-priorities` **without noticing it was on
  someone else's feature branch**. No harm, because the change was one appended doc section —
  luck, not care.
- That branch tip moved **three times** under an in-progress task (`854cd8c` → `95f94b2` →
  `2940e17` → `cac1285`).
- Twice the working tree held **another agent's uncommitted files** (`observability*`, then
  `delete-account/index.ts` + a new script).
- Earlier, a patch was written against a **stale copy of `reclassify/index.ts`** that had been
  rewritten two days before. It failed on a string mismatch, which is the only reason it did not
  land on top of somebody's fix.

`AGENTS.md` already records the same shape from 09-27: *"HEAD moved four times during the
handoff review."*

## The rules

1. **Before you edit anything, run the check.** One command, costs nothing:

   ```bash
   ./scripts/checks/claims.sh
   ```

   It prints the live claims, the branch you are on, and anything uncommitted. If you skip this,
   nothing else here helps — the information was always available; the failures above were
   failures to look.

2. **Uncommitted changes in the working tree are a claim, and they outrank this file.** If
   `git status` shows files you did not touch, someone is mid-edit. Do not edit those paths, do
   not `git add -A`, and never run `git checkout .`, `git stash`, `git clean` or
   `git reset --hard` (`AGENTS.md` rule 3).

3. **Commit only the paths you claimed.** `git add <path>`, never `git add -A`. This is what
   made today's collisions harmless.

4. **Say which branch you are on.** Branch confusion, not file confusion, was the actual
   failure. If you are about to commit to a branch with someone else's name on it, stop.

5. **Claims expire.** Default two hours. An expired row is void and needs no cleanup — that is
   deliberate, because a lock that has to be released is a lock that gets abandoned. Give
   yourself a longer window if the work is genuinely long, and say so in the note.

6. **This file is not a mutex.** Two agents can still claim the same path in the same second and
   neither will see the other, because a claim has to be committed to be visible and commits
   race. It reduces collisions; it cannot prevent them. Rule 2 is the reliable half.

## Enforcement

`.githooks/pre-commit` refuses a commit whose staged paths fall under another agent's
unexpired claim. **One-time setup per clone**, because git does not share hooks:

```bash
git config core.hooksPath .githooks
export PALATE_AGENT=claude        # or codex — the hook cannot tell you apart otherwise
```

`./scripts/checks/claims.sh` warns when either is missing.

It is a **no-op while the table below is empty**, deliberately: a hook with false positives
gets deleted and then protects nothing. It is also not security — `--no-verify` bypasses it and
git offers no way to prevent that. It makes not-looking fail loudly rather than silently.

Verified by making it fire: an unexpired claim by another agent blocks (including via glob), and
an empty table, an expired claim, a non-matching path, and your own claim with `PALATE_AGENT`
set all pass.

## Active claims

Newest first. **Exactly six columns — the hook parses `agent`, `paths` and `expires` by
position, so do not add or reorder them.** `expires` must be UTC ISO to the minute
(`2026-09-29T23:04Z`); it is compared as a string, which is why the format is fixed. `paths` is
space-separated and may glob (`mobile/lib/observability*`). Delete your own row when done, or
let it expire.

| agent | branch | paths | opened | expires | note |
|---|---|---|---|---|---|
| codex | `codex/handoff-priorities` | `mobile/scripts/visit-write-account*` `mobile/lib/visits.ts` `mobile/lib/__tests__/prompt-refusals.test.ts` `mobile/lib/__tests__/visit-write-*` `docs/codex-handoff/VISIT_WRITE_*` `mobile/lib/passive-runner.ts` `mobile/lib/passive-pipeline.ts` `mobile/lib/passive-confidence.ts` `mobile/lib/__tests__/digest-cancels-on-confirm.test.ts` `mobile/lib/passive-digest.ts` `mobile/lib/passive-confirm.ts` `mobile/lib/__tests__/passive-*` `docs/codex-handoff/PASSIVE_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-29T23:12Z | 2026-09-30T01:12Z | Task01a0e643 user-prioritized offline passive capture and evening reminder recovery; no device/live messages. |
| codex | `codex/handoff-priorities` | `mobile/lib/recommendation/right-now.ts` `mobile/lib/recommendation/chains.ts` `mobile/lib/recommendation/__tests__/right-now-chain-parity.test.ts` `docs/codex-handoff/RIGHT_NOW_CHAIN_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-29T22:53Z | 2026-09-30T00:53Z | Task01a0e643 duplicate chain substring gate false-positive audit; synthetic pipeline only. |
| codex | `codex/handoff-priorities` | `supabase/functions/_shared/llm-admission*` `supabase/functions/classify-cuisine-backfill/index.ts` `supabase/functions/places-proxy/index.ts` `supabase/scripts/*llm*` `supabase/scripts/llm-admission/*` `supabase/scripts/backfill-classifier.ts` `mobile/package.json` `.github/workflows/build.yml` `supabase/eval/run.ts` `mobile/lib/__tests__/classifier-llm-eval.test.ts` `docs/codex-handoff/LLM_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-29T22:31Z | 2026-09-30T00:31Z | Task01a0e643 reviewed disabled-by-default LLM admission integration and offline tests; no migration/deployment. |
| codex | `codex/handoff-priorities` | `supabase/functions/classify-cuisine-backfill/index.ts` `supabase/functions/places-proxy/index.ts` `supabase/scripts/test-llm-spend-guards.cjs` `docs/codex-handoff/LLM_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-29T21:55Z | 2026-09-29T23:55Z | Task01a0e643 bounded LLM accounting and retry safeguards; atomic policy remains separate draft. |
| codex | `codex/handoff-priorities` | `mobile/app/(tabs)/feed.tsx` `mobile/lib/__tests__/feed-loading-races.test.tsx` `docs/codex-handoff/CODEX_BACKLOG.md` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/FEED_*_20260929.md` | 2026-09-29T20:30Z | 2026-09-29T22:30Z | Task01a0e643; recommendation integration complete a72d662. Reviewed feed integration; other workers scratch-only. |
| claude | `codex/handoff-priorities` | `mobile/app/thread/*` `mobile/app/profile/*` `mobile/lib/messages.ts` `mobile/lib/friends.ts` `mobile/lib/__tests__/dm-*` `mobile/lib/profile-route.ts` `mobile/lib/__tests__/profile-route-*` `docs/codex-handoff/DM_SOCIAL_AUDIT_20260930.md` | 2026-09-30T07:31Z | 2026-09-30T09:53Z | Direct-message and other-user profile audit. Zero test coverage and untouched since 09-05/09-13, so it predates the account-binding and block-enforcement passes applied elsewhere. Offline/synthetic only; no deploy, no paid calls. |
| codex | `codex/handoff-priorities` | `mobile/app/restaurant/[place_id].tsx` `mobile/lib/__tests__/restaurant-loading-races.test.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-08T12:59:50.273615+00:00 | 2026-10-08T14:59:50.273615+00:00 | Overnight restaurant load ownership; completed, tested offline, released. |
| _(none)_ | | | | | |

## Closed recently

Kept briefly so the next session can see what was just touched.

| agent | branch | paths | closed | outcome |
|---|---|---|---|---|
| claude | `main` | `docs/AGENT_CLAIMS.md`, `scripts/checks/claims.sh`, `AGENTS.md`, `CLAUDE.md` | 2026-09-29 | this convention |
| claude | `main` | `supabase/functions/send-push/index.ts`, `CODEX_HANDOFF.md` | 2026-09-29 | surfaced retry counts (S8) |
| codex | `codex/handoff-priorities` | `mobile/lib/observability*`, `supabase/functions/delete-account/index.ts` | 2026-09-29 | in flight at time of writing |

| codex | `codex/handoff-priorities` | `mobile/app/(tabs)/add.tsx` `mobile/lib/__tests__/add-search-*` `docs/codex-handoff/ADD_SEARCH_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T00:39Z | 2026-09-30T02:39Z | Task01a0e643 reviewed Add search admission integration, offline only. |

| codex | `codex/handoff-priorities` | `mobile/lib/passive-pipeline.ts` `mobile/lib/passive-confirm.ts` `mobile/lib/__tests__/passive-*` `docs/codex-handoff/PASSIVE_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T01:09Z | 2026-09-30T03:09Z | Task01a0e643 offline passive input validation and inbox recovery; no native/deployment. |

| codex | `codex/handoff-priorities` | `mobile/app/(tabs)/add.tsx` `mobile/lib/__tests__/add-save-*` `docs/codex-handoff/ADD_SAVE_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T01:14Z | 2026-09-30T03:14Z | Task01a0e643 independently reviewed Add save completion ownership; offline only. |

| codex | `codex/handoff-priorities` | `mobile/app/confirm-visit.tsx` `mobile/app/confirm-multi.tsx` `mobile/app/digest.tsx` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T01:23Z | 2026-09-30T03:23Z | Task01a0e643 coffee-inclusive confirmation copy, no flow changes. |

| codex | `codex/handoff-priorities` | `mobile/lib/passive-digest.ts` `mobile/lib/__tests__/passive-digest*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T01:30Z | 2026-09-30T03:30Z | Task01a0e643 accurate delayed-reminder date wording; no schedule changes. |

| codex | `codex/handoff-priorities` | `mobile/lib/passive-runner.ts` `mobile/lib/passive-capture.ts` `mobile/lib/__tests__/passive-storage-*` `docs/codex-handoff/PASSIVE_STORAGE_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T01:31Z | 2026-09-30T03:31Z | Task01a0e643 preserve unreadable retry/processed/raw queues before native acknowledgement; offline. |

| codex | `codex/handoff-priorities` | `mobile/lib/passive-inbox-sync.ts` `mobile/lib/passive-confirm.ts` `mobile/scripts/passive-sync-account*` `mobile/lib/__tests__/passive-*` `mobile/app/passive-inbox.tsx` `docs/codex-handoff/PASSIVE_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T01:43Z | 2026-09-30T03:43Z | Task01a0e643 initiating-account mirror and honest inbox recovery, offline review only. |

| codex | `codex/handoff-priorities` | `mobile/lib/passive-inbox-policy.ts` `mobile/lib/passive-confirm.ts` `mobile/lib/passive-digest.ts` `mobile/lib/__tests__/passive-digest-expiry.test.ts` `docs/codex-handoff/PASSIVE_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T01:54Z | 2026-09-30T03:54Z | Task01a0e643 prevent low-only deferral beyond inbox expiry; synthetic offline. |

| codex | `codex/handoff-priorities` | `mobile/lib/passive-pipeline.ts` `mobile/lib/passive-misses.ts` `mobile/lib/__tests__/passive-radius*` `docs/codex-handoff/PASSIVE_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T02:09Z | 2026-09-30T04:09Z | Task01a0e643 radius rejection diagnostics after independently reviewed cache correction. |

| codex | `codex/handoff-priorities` | `mobile/lib/capture-status.ts` `mobile/lib/passive-capture.ts` `mobile/lib/passive-permissions.ts` `mobile/lib/notifications.ts` `mobile/components/CaptureWarning.tsx` `mobile/components/HomeHero.tsx` `mobile/app/(tabs)/me.tsx` `mobile/app/settings.tsx` `mobile/lib/home-state.ts` `mobile/lib/__tests__/capture-status*` `mobile/lib/__tests__/home-state.test.ts` `docs/codex-handoff/PASSIVE_STATUS_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T02:13Z | 2026-09-30T04:13Z | Task01a0e643 reviewed permission-status honesty and local auth ordering; no permission requests or activation. |

| codex | `codex/handoff-priorities` | `mobile/app/settings.tsx` `mobile/components/PassiveCaptureToggle.tsx` `mobile/lib/__tests__/passive-toggle*` `docs/codex-handoff/PASSIVE_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T05:19Z | 2026-09-30T07:19Z | Task01a0e643 reviewed saved-consent settings and repair ownership; offline mocks only. |

| codex | `codex/handoff-priorities` | `mobile/lib/__tests__/push-preferences-mounted.test.tsx` `mobile/lib/__tests__/push-preferences-independent.test.tsx` `mobile/lib/__tests__/profile-settings-boundary.test.tsx` | 2026-09-30T05:27Z | 2026-09-30T07:27Z | Task01a0e643 exact new capture component test boundary; preserves existing push/profile assertions. |

| codex | `codex/handoff-priorities` | `mobile/lib/passive-capture.ts` `mobile/lib/__tests__/passive-start-stop*` `mobile/lib/__tests__/passive-toggle-safety.test.tsx` `docs/codex-handoff/PASSIVE_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T05:39Z | 2026-09-30T07:39Z | Task01a0e643 independently reviewed same-runtime consent start/stop ordering; no native/deviceclaims. |

| codex | `codex/handoff-priorities` | `mobile/app/digest.tsx` `mobile/app/passive-capture-intro.tsx` `mobile/app/onboarding/why-location.tsx` `mobile/app/(tabs)/visits.tsx` `mobile/app/settings.tsx` `mobile/components/ProfileBody.tsx` `mobile/lib/__tests__/digest-screen-*` `mobile/lib/__tests__/passive-intro-*` `docs/codex-handoff/PASSIVE_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T06:05Z | 2026-09-30T08:05Z | Task01a0e643 reviewed passive-first intro and digest recovery; offline tests only. |

| codex | `codex/handoff-priorities` | `mobile/lib/visits.ts` `mobile/lib/__tests__/digest-rating-account.test.tsx` `mobile/scripts/rate-visit-account-controls.cjs` `docs/codex-handoff/PASSIVE_RATING_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T06:38Z | 2026-09-30T08:38Z | Task01a0e643 independently reviewed rating initiating-account boundary; synthetic SDK only. |

| codex | `codex/handoff-priorities` | `mobile/app/onboarding/permission.tsx` `mobile/app/onboarding/privacy.tsx` `docs/codex-handoff/PASSIVE_DISCLOSURE_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-09-30T06:44Z | 2026-09-30T08:44Z | Task01a0e643 reviewed two JS screen disclosures only; no appjson/native/policy edits. |

| codex | `codex/handoff-priorities` | `mobile/lib/passive-capture.ts` `mobile/lib/__tests__/passive-drain-*` `docs/codex-handoff/PASSIVE_DRAIN_*` `docs/codex-handoff/CODEX_WORKLOG.md` `docs/codex-handoff/CODEX_BACKLOG.md` | 2026-10-07T05:05Z | 2026-10-07T07:05Z | Task01a0e643 independently reviewed rawqueue serialization; localtests only. |

| codex | `codex/handoff-priorities` | `supabase/migrations/20261007133253_enforce_provider_spending_policies.sql` `docs/codex-handoff/COST_RELEASE_20261007.md` `scripts/security-sql/policy/release.test.cjs` `scripts/security-sql/policy/README.md` `supabase/scripts/llm-admission/README.md` | 2026-10-07T13:31:07.242135+00:00 | 2026-10-07T15:31:07.242135+00:00 | Task01a11689 cost-control deployment and verification. Existing source safeguards; no paid test calls. |
| codex | `codex/handoff-priorities` | `supabase/migrations/*_google_monthly_ceiling.sql` `supabase/functions/places-proxy/index.ts` `supabase/functions/_shared/google-spend.ts` `scripts/security-sql/policy/monthly.test.cjs` `supabase/scripts/test-llm-admission-handlers.cjs` `supabase/scripts/test-llm-admission-adversarial.cjs` `supabase/scripts/test-cheap-details.cjs` `supabase/scripts/llm-admission/harness.cjs` `docs/codex-handoff/COST_OPTIMIZATION_20261007.md` | 2026-10-07T18:28:14.551819+00:00 | 2026-10-07T20:28:14.551819+00:00 | Task01a11689 monthly cost cap and routine details reduction; deployed disabled policy and cheaper details; offline/live controls passed; no paid calls. |
| codex | `codex/handoff-priorities` | `mobile/lib/places.ts` `mobile/lib/__tests__/places-response.test.ts` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-08T04:05:24.391897+00:00 | 2026-10-08T06:05:24.391897+00:00 | Overnight response validation; completed and tested offline; local commit. |

| codex | `codex/handoff-priorities` | `mobile/app/restaurant/[place_id].tsx` `mobile/lib/__tests__/restaurant-loading-races.test.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-08T19:54:36.461239+00:00 | 2026-10-08T21:54:36.461239+00:00 | Restaurant wishlist response ownership; completed and released, offline tests passed. |

| codex | `codex/handoff-priorities` | `mobile/app/(tabs)/add.tsx` `mobile/lib/__tests__/add-search-safety.test.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-08T19:58:45.480655+00:00 | 2026-10-08T21:58:45.480655+00:00 | Free search fallback verified; unavailable copy corrected; completed and released. |

| codex | `codex/handoff-priorities` | `mobile/app/(tabs)/visits.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-09T00:15:48.479605+00:00 | 2026-10-09T02:15:48.479605+00:00 | Visit history empty-search recovery UX; completed and released. |

| codex | `codex/handoff-priorities` | `mobile/app/(tabs)/visits.tsx` `mobile/lib/__tests__/visits-loading-races.test.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-09T01:06:14.792442+00:00 | 2026-10-09T03:06:14.792442+00:00 | Visit history focus refresh ownership; completed and released. |

| codex | `codex/handoff-priorities` | `mobile/app/(tabs)/visits.tsx` `mobile/lib/__tests__/visits-loading-races.test.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-09T02:11:37.295211+00:00 | 2026-10-09T04:11:37.295211+00:00 | Visit history account generation; completed and released. |

| codex | `codex/handoff-priorities` | `mobile/theme.ts` `mobile/app/(tabs)/index.tsx` `mobile/app/(tabs)/discover.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-09T05:07:20.179036+00:00 | 2026-10-09T07:07:20.179036+00:00 | Completed and released: vibrant Palate presentation; full199-suite gate green; no deployment. |

| codex | `codex/handoff-priorities` | `mobile/components/RestaurantCompatibilityCard.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-09T05:22:54.281309+00:00 | 2026-10-09T07:22:54.281309+00:00 | Completed and released: card presentation; TypeScript and focused checks passed; no deployment. |

| codex | `codex/handoff-priorities` | `mobile/components/RestaurantCompatibilityCard.tsx` `mobile/lib/__tests__/restaurant-card-save.test.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-09T13:05:30.496830+00:00 | 2026-10-09T15:05:30.496830+00:00 | Completed and released: card save ownership;200suites2470tests pass; no deployment. |

| codex | `codex/handoff-priorities` | `mobile/app/restaurant/[place_id].tsx` `mobile/lib/__tests__/restaurant-loading-races.test.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-09T17:15:14.210910+00:00 | 2026-10-09T19:15:14.210910+00:00 | Manual visit logging focus/route ownership; offline only. |

| codex | `codex/handoff-priorities` | `mobile/app/restaurant/[place_id].tsx` `mobile/lib/__tests__/restaurant-loading-races.test.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-09T18:29:13.009347+00:00 | 2026-10-09T20:29:13.009347+00:00 | Restaurant detail account lifetime; offline only. |

| codex | `codex/handoff-priorities` | `mobile/app/restaurant/[place_id].tsx` `mobile/lib/__tests__/restaurant-loading-races.test.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-09T19:38:23.036799+00:00 | 2026-10-09T21:38:23.036799+00:00 | Cuisine correction lifecycle; offline only. |

| codex | `codex/handoff-priorities` | `mobile/app/restaurant/[place_id].tsx` `mobile/lib/__tests__/restaurant-loading-races.test.tsx` `docs/codex-handoff/OVERNIGHT_20261008.md` | 2026-10-12T00:44:56.422156+00:00 | 2026-10-12T02:44:56.422156+00:00 | Admin confirmation UI lifetime; offline only. |

| codex | codex/handoff-priorities | mobile/lib/passive-digest.ts mobile/lib/__tests__/passive-digest.test.ts mobile/components/Button.tsx mobile/components/RecommendationsCard.tsx mobile/lib/next-step.ts mobile/lib/__tests__/next-step.test.ts docs/codex-handoff/RETENTION_20261017.md | 2026-10-18T04:46Z | 2026-10-18T06:46Z | First-use value, optional social activation, recommendation explanations and button accessibility. |

| codex | codex/handoff-priorities | mobile/app/confirm-visit.tsx mobile/lib/__tests__/confirm-outcome-events.test.tsx docs/codex-handoff/RETENTION_20261017.md | 2026-10-18T05:31Z | 2026-10-18T07:31Z | Correct misleading correction/dismissal event semantics; parent sole integrator. |

| codex | codex/handoff-priorities | mobile/lib/recommendation/explanations.ts mobile/lib/recommendation/__tests__/explanations.test.ts | 2026-10-18T05:34Z | 2026-10-18T07:34Z | Evidence-backed recommendation fallback language; independently reviewed. |

| codex | codex/handoff-priorities | mobile/components/Impressions.tsx mobile/lib/__tests__/impression-native-ref.test.tsx mobile/lib/__tests__/no-new-dead-exports.test.ts | 2026-10-18T05:38Z | 2026-10-18T07:38Z | Native host reference correction for impression measurement; independent audit. |

| codex | codex/handoff-priorities | mobile/components/Impressions.tsx mobile/lib/__tests__/impression-native-ref.test.tsx docs/codex-handoff/RETENTION_20261017.md | 2026-10-18T06:40Z | 2026-10-18T08:40Z | Foreground-only impression dwell and stale measurement protection. |

| codex | codex/handoff-priorities | mobile/lib/invite.ts mobile/lib/referrals.ts mobile/components/InviteCard.tsx mobile/components/FirstVisitCelebration.tsx mobile/app/settings.tsx mobile/app/compatibility/* mobile/app/(tabs)/index.tsx mobile/app/(tabs)/wrapped.tsx mobile/lib/__tests__/invite-handoff.test.ts docs/codex-handoff/RETENTION_20261017.md | 2026-10-18T07:37Z | 2026-10-18T09:37Z | Reviewed mobile TestFlight/manual-code sharing repair with account-generation checks. |

| codex | codex/handoff-priorities | mobile/app/confirm-visit.tsx mobile/lib/__tests__/confirm-outcome-events.test.tsx docs/codex-handoff/RETENTION_20261017.md | 2026-10-18T08:37Z | 2026-10-18T10:37Z | Prevent overlapping correction saves and duplicate learning evidence. |

| codex | codex/handoff-priorities | mobile/lib/recommendation/explanations.ts mobile/lib/recommendation/__tests__/explanations.test.ts mobile/lib/__tests__/feedback-provenance.test.ts docs/codex-handoff/RETENTION_20261017.md | 2026-10-18T09:30Z | 2026-10-18T11:30Z | Truthful feedback provenance in recommendation explanations. |

| codex | codex/handoff-priorities | mobile/lib/passive-pipeline.ts mobile/lib/__tests__/verified-familiarity.test.ts mobile/lib/__tests__/confirm-outcome-events.test.tsx mobile/lib/__tests__/impression-native-ref.test.tsx docs/codex-handoff/RETENTION_20261017.md | 2026-10-18T15:33Z | 2026-10-18T17:33Z | Verified location familiarity and targeted native test-mock repair. |

| codex | codex/handoff-priorities | mobile/lib/visits.ts mobile/scripts/visit-write-account.test.cjs docs/codex-handoff/RETENTION_20261017.md | 2026-10-18T16:36Z | 2026-10-18T18:36Z | Bound visit dedup to same four-hour neighborhood before confirmation promotion. |

| codex | codex/handoff-priorities | mobile/lib/confirmation-time.ts mobile/app/confirm-visit.tsx mobile/lib/__tests__/confirm-outcome-events.test.tsx docs/codex-handoff/RETENTION_20261017.md | 2026-10-18T17:49Z | 2026-10-18T19:49Z | Preserve stored encounter time in single confirmation and correction. |

| codex | codex/handoff-priorities | mobile/app/confirm-multi.tsx mobile/lib/__tests__/confirm-multi-time.test.tsx docs/codex-handoff/RETENTION_20261017.md | 2026-10-18T22:32Z | 2026-10-19T00:32Z | Multi-confirm stored timestamps and partial retry integrity. |

| codex | codex/handoff-priorities | mobile/lib/__tests__/local-refusals.test.ts | 2026-10-18T22:38Z | 2026-10-19T00:38Z | Adapt existing source wiring guard for account-checked stop variable; mounted test verifies coordinates. |

| codex | codex/handoff-priorities | mobile/lib/passive-confirm.ts mobile/lib/__tests__/confirm-queue-storage.test.ts docs/codex-handoff/RETENTION_20261017.md | 2026-10-18T23:54Z | 2026-10-19T01:54Z | Strict queue read preserving unavailable/corrupt pending actions. |

| codex | codex/handoff-priorities | mobile/lib/passive-confirm.ts mobile/lib/__tests__/confirm-queue-storage.test.ts docs/codex-handoff/RETENTION_20261017.md | 2026-10-19T00:54Z | 2026-10-19T02:54Z | Queue owner tagging and reject cross-account replay; legacy ownerless retained. |
