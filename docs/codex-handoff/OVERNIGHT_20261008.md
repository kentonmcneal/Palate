# Overnight reliability work — October 8, 2026

COMMITTED with this report: search and nearby response envelopes must contain an actual places array and, when supplied, a boolean degraded flag. Malformed success payloads now produce temporarily_unavailable instead of false successful empty results (search) or invalid arrays (nearby). Valid empty results and cached/degraded results remain unchanged. No extra request or automatic retry was added. Individual restaurant-field validation remains outside this narrow change.

RUN: 14 malformed-response regression cases failed before implementation; all22 new response scenarios pass afterward. Five focused suites/46 tests pass, plus mobile TypeScript. Tests use mocked transports only. No paid call, migration, deployment, subscription, budget or server_push change in this batch.

Limits: local code only, not shipped to devices. The new cases cover the shared loader boundary, not an on-device journey. Existing cost releases remain separate: places-proxy37 and disabled daily/monthly Google admission; AI enrichment disabled. Do not assume these local mobile changes are deployed.

Next priorities: restaurant detail asynchronous loading ownership; preserve visible free local suggestions across wider-search failure; review request/cache coalescing without sharing private account state; core passive capture/device issues remain subject to existing native and user-account constraints.

## Restaurant detail follow-up

Restaurant loads now belong to the current route and focus generation. Late restaurant responses, failures and editorial blurbs cannot replace a newer screen; blurred/unmounted loads stop starting subsequent reads. Repeated retry taps share the active load, and a retained retry from an older route cannot restart that route. A missing restaurant clears old content; auth/database failures show the retry state. Route changes reset the previous photo.

Validation: the initial six mounted regression cases failed before the fix. All ten final mounted cases pass. Full mobile Jest run: 198 suites passed, 2,439 tests passed, one skipped; TypeScript passed. The final retained-retry guard also passed its focused ten-case suite and TypeScript after the full suite started. All transports were mocked. No deploy, device test or paid request.

Limits: this does not implement auth-change subscription handling while the screen remains focused, cancel already-issued transport requests, or change mutation callback ownership. Automatic capture, history, recommendations and social functionality still require device/release verification; passing unit tests is not that evidence.

## Continued work: restaurant wishlist response ownership

COMMITTED with this report: a Save action belongs to its restaurant route and focus/load generation. Duplicate synchronous taps and a retained completed handler cannot issue repeated wishlist writes. Late success/error responses and confirmation timers no longer update or alert over a different restaurant. A new restaurant can save while the old request is pending; current failures remain retryable. The already-issued wishlist write is not cancelled when navigating away.

Verification: four new mounted regressions reproduced the duplicate-write/stale-response bugs before implementation. All17 restaurant loading/save cases and TypeScript pass after the final change. Tests use mocked transports, no paid calls. Full mobile suite was not repeated for this scoped follow-up; earlier full-suite evidence belongs to the prior checkpoint. No deployment/device verification.

Limits: this is route/focus ownership, not an account-transition subscription or server-side authorization change. Visit logging, cuisine corrections and administrative removal callbacks remain separate candidates. A completion that arrives after leaving the screen no longer emits screen-local celebration/analytics; the original wishlist write may still succeed and is read on return.

## Continued work: free local search fallback

COMMITTED with this report: the empty degraded-search explanation no longer promises service will return tomorrow. Disabled/monthly policies do not justify that promise. The replacement explains current unavailability and directs the learner to search existing places by another name. No search, cache, retention or spending-policy logic changed.

Verification: actual mounted Add screen with real suggestion debounce and mocked service boundaries preserves local suggestions after both a wider-search exception and an empty degraded response. Each remains usable for manual visit logging without a second wider-search call. Added regression for the unverified tomorrow promise failed before the copy fix. Four focused suites/79 tests and TypeScript pass. Existing query-edit reset test updated to the new text. No paid calls, deployment or device proof. This closes the narrow local-fallback investigation for Add; availability/coverage of production cached data remains unverified.

## Continued work: visit-history search recovery

COMMITTED with this report: no-match visit search now offers Show all visits, clearing only the local filter, plus short guidance. Existing empty-history Add a meal flow is unchanged. Header now correctly says newest first, matching groupByDay ordering; the previous oldest-to-newest label contradicted the rendered ordering.

Validation: TypeScript passed, and all11 existing visit-history helper tests passed, including empty-query restoration and newest-first ordering. No new tests were added for this simple state-reset button. This is source/helper-test evidence, not mounted interaction or device visual verification. No additional request, dependency, paid call or deployment.

## Continued work: visit-history refresh ownership

COMMITTED with this report: each Visits focus owns its refresh. Responses and failures from an earlier focus cannot overwrite current history, pending-review counts or loading state. Repeated retry taps share the active request. Refresh keeps the existing content-first error behavior.

Validation: all3 new mounted regressions failed before the fix and pass afterward. Focused23tests and TypeScript pass. Full mobile Jest suite after this batch:199suites passed,2452tests passed,1skipped. No external service calls, deployment or device proof. This is focus lifecycle protection; account changes that do not cause blur/remount remain a separate audit, and transport requests already dispatched are not cancelled.

## Continued work: account-bound visit history

COMMITTED with this report: Visits reuses the existing account generation (as Add already does). Account rerenders remount visit state; reads require a current signed-in token; pending responses check that token before publishing. A→B, sign-out and A→B→A transitions invalidate old results even before the root rerender.

Validation: five new mounted regressions failed before implementation. Four focused suites/68tests and TypeScript pass after it; no new auth subscription or extra auth/API call. Full-suite199/2452 evidence belongs to the preceding focus-ownership commit, not this follow-up. No deployment or device/account-live test. Already-visible state is cleared on the existing root account rerender; this patch does not introduce a synchronous global account subscription, change server authorization, or cancel dispatched transport reads.

## October 9: vibrant Home and Discover presentation

COMMITTED with this report: cream page ground, warmer readable neutrals, sunshine mastheads, tomato discovery heading and Home craving headline, 44-point add-visit control. Existing data, photo behavior, ranking, capture, history and social logic unchanged. New food accents separate from status colors. No service/API additions.

RUN: TypeScript and full Jest199 suites passed (2457 passed,1 skipped). WORKING TREE then COMMITTED source validation only: native render/device not verified due unavailable local iOS build. HTML concept is not proof of native appearance. No EAS/backend deployment. Next: iPhone visual verification with existing real content, check food card hierarchy and empty/search states; batch approved release after validation. Prior code68c7c42 remains a rollback reference.

## October 9: restaurant card hierarchy and controls

COMMITTED with this report: existing cached photos use180-point art; match label moves below identity so the name has more space, duplicate tile spacing removed. Save/Maps/dismiss targets44points, Save uses accessible primaryFill, saving is announced and disabled during visible pending state, saved confirmation uses basil. No new image requests, fake photos, ranking or data-source changes.

RUN: TypeScript and2targeted suites7tests passed; measured white/primaryFill5.37:1 and basil text8.68:1. Prior full199suite2457pass evidence predates this card change. Native layout and screen-reader/device interaction remain unverified; no deployment. Existing asynchronous card save ownership is not fixed by disabling the visible pending button; same-tick/stale-account callbacks require separate work.

## October 9 morning: restaurant-card save ownership

COMMITTED with this report: synchronous save lock prevents same-tick duplicates and retained completed handlers; card sessions keyed to account generation and place; unmount/replacement revokes result handlers and clears delayed confirmation. Current failures unlock retry. Account changes immediately invalidate callbacks even before parent rerender. Existing issued server writes are not cancelled.

RUN:8of9 initial mounted scenarios failed before fix. Final13 card cases and full200suites2470passed1skipped, plus TypeScript, pass. All network/wishlist/telemetry mocked; no paid calls or deployment. Limits: background navigation retaining the mounted card and dismissal callbacks are not separately focus-scoped by this change. Saved display resets on parent account rerender, not a new auth subscription. Native visual/device release verification remains pending.

## Restaurant manual visit logging ownership

Manual I’ve been here actions now use a synchronous operation lock and focus/route lifetime. Duplicate taps cannot start multiple saveVisit calls; retained handlers cannot write for a departed restaurant; late results cannot refresh or confirm on another page; new restaurant logging is not held by an old pending write. Confirmation Open it navigation also checks its original screen lifetime. The post-save refresh intentionally retains the operation while load generation advances.

Validation: seven mounted scenarios added; initial run reproduced duplicate writes, stale confirmation/navigation, and blocked new-route logging. Test saveVisit mock reset was added to isolate queued one-shot outcomes between cases. All24 detail loading/action tests and TypeScript pass. Full suite result recorded below after completion. Offline mocks only; already-dispatched writes are not cancelled. Account-generation ownership for the detail screen and cuisine/admin actions remains separate unfinished work. No device/native visual/deployed claim; published aesthetic release unchanged.

Full mobile suite:200 suites passed,2477 tests passed,1 skipped.

## Restaurant detail account lifetime

RestaurantDetailScreen now mounts its stateful body by the existing account generation (same adapter as Visits). Loads, photo/admin results, wishlist saves, manual logs, and their late feedback check the captured account session. Signed-out mounts start no detail reads; account rerender clears old visible state even when the place route is unchanged. No new auth subscription or backend/security-policy change.

Eight new mounted scenarios failed before the fix; all32 detail tests and TypeScript pass afterward. Covers A-to-B, sign-out, A-to-B-to-A before rerender; replacement pending load; signed-out reads; retained Save/Log callbacks and pending completion feedback. This verifies UI lifetime, not cancellation of already-issued requests or server authorization. Visible state reset relies on the existing account-driven rerender, matching Visits; physical device transition not observed. Cuisine override/revert and admin blacklist mutation callback ownership are still separate work. No deployment or paid calls.

Full mobile suite:200 suites passed,2485 tests passed,1 skipped.

## Cuisine correction and revert ownership

Cuisine edit/revert share an operation lock, require the initiating account via existing requireAccountWriteUser, and check route/focus/load generation before dispatch and after completion. Old picker/confirmation callbacks cannot write after navigation or account change. Revert now explicitly filters the initiating user_id as well as restaurant and field; the copy accurately says remove your correction. Thrown auth/network failures are caught and current failures release the lock for retry. A fresh detail load clears the picker/operation. No backend policy or dependency changes; already-issued writes are not cancelled.

Six mounted scenarios failed before the fix and passed after: duplicate picks, auth/account race, late result replacing another restaurant, retained picker, stale revert confirmation, duplicate revert and own-user filter. Added handled write rejection/retry and mismatched authenticated-user tests. Existing Supabase upsert/delete docs reviewed; changelog markdown web fetch returned unsupported content type, no SDK feature/version change made. Only offline mocked writes; no production corrections/deletes or security-policy verification. Admin blacklist callback ownership remains separate. Full suite result follows.

Full mobile suite completed:200 suites passed,2493 tests passed,1 skipped; TypeScript passed. Completion recorded October11 after interrupted session; repository HEAD unchanged at a9e3093 before this commit.

## Admin removal confirmation UI ownership — October11

Admin remove confirmation now belongs to the initiating account, focused route and load generation. A synchronous operation token blocks duplicate/retained successful confirmations; current failures unlock for retry. Late results cannot alert, haptic or navigate on another restaurant. New detail loads clear the token. No changes to blacklistPlace RPC, backend authorization, or removal semantics; already-issued requests are not cancelled and this is not an audit of SDK credential resolution.

Validation: four of five new mounted cases failed before the fix. All45 restaurant-detail tests and TypeScript pass afterward. Cases cover account/route departure, duplicate/retained confirmation, late navigation, and current failure/retry. Full200-suite result remains from4b8fcd1; not rerun for this narrow guarded UI handler. No live admin writes, deployment, paid API usage or physical-device claim.
