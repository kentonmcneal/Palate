# Codex worklog — 2026-09-28

## Baseline and scope
- User confirmed prior sessions finished. Baseline tag: `codex-baseline-20260928`; branch: `codex/handoff-priorities`.
- Handoffs and governing rules read in full before code. No landing changes, deployment, paid calls, real user data, or credentials added.
- Existing handoffs were committed by the previous session before the baseline was created.

## Changes (WORKING TREE)
- Persona nearby lookup and candidate generation now use `getOrFetchNearby`; pair compatibility reaches the latter, so it is not a third independent direct call.
- Cache coalesces simultaneous requests per location/radius and awaits persistence before releasing the pending request. Failures release the pending entry. TTL expires at five minutes; malformed/future cache timestamps are rejected.
- Synthetic 2,000-restaurant fixture and proxy-boundary counting tests: the modeled journey makes 11 nearby requests plus three explicit searches, with zero additional requests for same-bucket repeats within the TTL. Different radii intentionally have different cache keys.
- Actual server spending helper is executed in an isolated VM with mocked database and fetch. Tests prove sequential cutoff, unreadable-budget refusal, and a metering retry without a second fetch.

## Verification
- WORKING TREE: TypeScript check passed.
- WORKING TREE: Full Jest suite after cache changes: 131 suites; 1,137 passed, one skipped. Three additional server-helper tests subsequently passed separately.
- WORKING TREE: Source scan found Google Places URLs only in centralized-spend callers, plus gmail-import's documented direct IDs-only call. No masks or SKU prices changed.
- No LIVE or DEVICE verification performed. Xcode/Sentry/GCP blockers in handoff remain.

## Limits and next work
- Client proxy calls are not synonymous with Google billed calls. The fixture does not prove UI rendering or live backend fan-out behavior.
- INFERENCE from current helper source: post-request metering allows concurrent calls to overshoot; a thrown fetch is not metered, and two failed meter writes can leave usage uncounted. A durable atomic reservation requires a separately tested database change. Do not describe this budget as a strict concurrent cap.
- An unauthenticated response would prove function boot only, NOT the deployed version or migrations; handoff claims to the contrary are insufficient.
- Remaining: verify deployed controls when safe access permits, crash reporting, feed/profile/UI work, broader ranking evaluation, confirmed SKU prices.

## Rollback
Revert only Codex commits on this branch. The baseline tag preserves the starting source. Do not reset/clean/stash or restore unrelated paths. No secrets were copied or committed.

Final first-batch validation: WORKING TREE full Jest suite passed 132 suites, 1,140 tests, one skipped; TypeScript passed. Server tests are mocked, not LIVE evidence.

## Feed/profile copy batch
- WORKING TREE: empty feed now describes shared/public activity accurately and offers Find people and Log a visit actions; removed the claim that every logged meal appears.
- WORKING TREE: profiles with fewer than five visits label the taste persona as an early impression. Restaurant labels are clearer.
- WORKING TREE: year-in-review placeholder no longer promises an unsupported December 15 launch; describes the feature as in development.
- TypeScript passed. No DEVICE or LIVE verification; these copy changes do not complete the larger social/profile redesign.
- First cost/cache batch is COMMITTED as fac1d9d. Strict concurrent server budget reservations remain outstanding and require database validation.

## Budget configuration and sequential boundary hardening
- WORKING TREE: invalid, zero, negative, overflowing or sub-micro-dollar budget settings disable spending. Current recorded spend is checked as well as the trip flag, so lowering the cap takes effect immediately. An individual request that cannot fit the remaining recorded budget is refused, including the first request of a day.
- WORKING TREE validation: six actual-helper VM tests passed, TypeScript passed, full Jest suite passed 132 suites / 1,143 tests / one skipped. Entirely mocked networking and database; no real API requests.
- This is NOT an atomic reservation. Concurrent requests can still race; thrown fetches and failed post-fetch metering remain gaps. Missing/malformed spend data fails closed; source relies on spend_micros added by migration 0179. No field masks or SKU prices changed.
- Supabase reference fetches failed (markdown unsupported, reference routes 404). No Supabase feature/API change or schema migration was introduced; existing maybeSingle query adds an existing column. No LIVE or DEVICE claims, deployment, or spend.

## Crash-reporting resilience
- WORKING TREE: concurrent initialization shares one attempt; failed initialization is contained and retryable. SDK capture/breadcrumb/normalization failures no longer reject back into the global rejection handler. Test events return false when they cannot be queued.
- Admin wording separates SDK acceptance from verified delivery and configured DSN from successful initialization. Root crash screen no longer guarantees unsaved data safety.
- Validation: actual observability source executed in a VM with mocked SDK/synthetic DSN; five new tests cover concurrent init, retry, capture failures, hostile error getter, breadcrumb failures and accepted test events. Existing normalization tests pass. TypeScript passes. Full Jest: 133 suites, 1,148 passed, one skipped. Initial test harness hit Jest dynamic-import limitations; CommonJS VM transpilation resolved it without package changes.
- No Sentry network calls, DEVICE testing, or LIVE verification. Production DSN and actual delivery remain unknown. No change to the existing policy of swallowing global production exceptions. Native crashes remain outside this JS-only evidence.
- Budget configuration changes are COMMITTED in c0be455; earlier local test evidence applies to that commit.

## Ranking location robustness — 2026-09-29
- WORKING TREE: malformed coordinates (nonfinite or outside geographic bounds) now receive neutral missing-location treatment instead of a NaN score or invented proximity signal. Valid zero and boundary coordinates remain accepted. No ranking weights changed.
- Three targeted tests and TypeScript passed. Initial full Jest launcher crashed with a segmentation fault; repeated using explicit native /opt/homebrew/bin/node succeeded. Full result recorded below. No API calls or DEVICE/LIVE validation.


Test Suites: 134 passed, 134 total
Tests:       1 skipped, 1151 passed, 1152 total
Snapshots:   0 total
Time:        11.112 s
Ran all test suites.

## New autonomous window — 2026-09-29 16:01:54 UTC
Deadline 2026-09-30 16:01:54 UTC. Existing follow-up reactivated, no duplicate. User explicitly authorized bounded subagents; Groundwork vocabulary, quant and home UI have disjoint scopes. See CODEX_BACKLOG.md for current priorities and blocked verification.

## Conservative Google reservations
- WORKING TREE: reserve assigned SKU cost through existing atomic bump_google_spend before fetch. Only valid returned totals within cap authorize a Google call. Read/RPC failure or malformed reservation refuses spending. Fetch errors retain reserved cost; unknown RPC outcomes can double-reserve on retry but never double-fetch.
- Independent read-only reviewer assessed SQL locking, retries, cap changes, midnight, free SKUs and rollout. Details and limitations in GOOGLE_RESERVATION_REVIEW.md. No schema change; no local or live Postgres execution claimed.
- Fourteen actual-helper offline tests passed, including two isolated workers sharing a serialized fake meter with stale reads, mixed SKUs, committed-but-lost replies and HTTP/network failures. TypeScript passed. Full Jest: 134 suites, 1,159 passed, one skipped. No network-capable mocks or real service calls.
- Counter totals now represent conservative reservations, not exact invoice spend; alerts use matching wording. Complete fleet adoption and real prices remain unverified.

## Compatibility cache correctness
- WORKING TREE: cache identities now include actual taste-graph values (including Map/Set contents), not just counts; restaurant snapshots also participate. This fixes collisions between equal-size profiles, edited ratings, and enriched restaurant rows. Implicit feedback remains excluded because it affects rank rather than the headline match.
- Four regression tests passed for distinct profiles, in-place rating changes, restaurant updates and equivalent snapshots. TypeScript passed. Combined full suite before final social guard edits: 136 suites / 1,166 passed / one skipped. No paid requests, live evaluation or DEVICE validation. Snapshot serialization trades some CPU for correctness; device profiling is still needed at large histories.


## Social mutation reliability — 2026-09-29
- WORKING TREE: Feed likes now use per-row synchronous gates and pending controls. Failed optimistic updates reverse only their own like delta; stale refreshes cannot overwrite an in-flight/recent like mutation. Other rows remain intact.
- WORKING TREE: Comments use distinct post sessions, send ownership tokens, load sequence and successful mutation replay. Switching A→B→A cannot let an old response clear a new draft or replace new comments; successful sends/deletes/blocks/likes reconcile against stale list snapshots. Deleting/blocking also clears an affected reply target. Composer is disabled until initial load succeeds.
- WORKING TREE: Replaced direct native input rendering with the shared TextInput wrapper; removed unsupported report-response SLA and improved feed description. Landing untouched.
- Independent review found three additional reopen races; reviewer implemented fixes and fifteen mounted regression cases. Main reviewed the mutation replay and added affected reply-target cleanup.
- Validation: complete local Jest run passed 137 suites / 1,182 tests, one skipped (/tmp/palate-social-reviewed.log). After final reply-target cleanup, focused 19 tests and TypeScript passed. Mocked component cases cover out-of-order loads, same-tick duplicate likes, old/new send ownership, reopened sends, stale snapshots, delete cascades, blocks and stale error alerts.
- LIVE / DEVICE: not tested or deployed. This establishes mocked local behavior, not production authorization, network reliability or device visual quality. Existing Xcode license blocker remains.
- Rollback: revert this batch commit, preserving unrelated work and baseline recovery tag. No database changes.


## Recommendation missing-evidence corrections — 2026-09-29
- WORKING TREE: fixed three independently reproduced defects. Empty format/occasion histories no longer penalize newly available restaurant metadata; known cuisine types can populate familiar pools when subregion is absent; diversity cap falls back to known subregion/region when type is absent.
- WORKING TREE:49 synthetic tests include32 combinations of four tastes ×0/1/5/35 visits ×40/2,000 candidates, through actual candidate/scoring/shortlist/Best/Comfort code. Only data-loading boundaries mocked; accidental live requests throw.14 targeted tests fail on unchanged baseline, pass on proposed fixes. Main reviewed the scoped changes and actual pipeline tests.
- Validation: all49 new tests passed in integrated full run; TypeScript passed. Overall run1230 passed/1failed/1skipped; sole failure was unrelated concurrent profile typography and is handled in its separate batch. Detailed cases and limitations in PALATE_RANKING_REVIEW_20260929.md.
- INFERENCE: synthetic invariants improve known broken behavior, not measured human recommendation relevance. No ranking weights tuned. Mixed type/subregion taxonomy remains separately keyed; region-only grouping is broad. Upstream live retrieval limits and device latency remain unverified.
- LIVE / DEVICE: no calls or deployment. Rollback: revert this recommendation commit only; baseline recovery retained.


## Edge authorization hardening — 2026-09-29
- WORKING TREE: group-recs now checks bidirectional blocks independently of retained follow edges; follows/profile/block authorization read failures fail closed. Existing authorized public/mutual-friends cases preserved.
- WORKING TREE: notify-feed-post verifies linked visit ownership/publicity, friends-only reciprocity, bidirectional blocks and explicit JWT authentication before selecting push recipients. Existing push kill-switch unchanged. No real push sent.
- Independent source audit identified8 server issues plus3 UI contract mismatches (SECURITY_AUDIT_20260929.md). This commit addresses the two edge routes only; SQL repairs remain a separate uncommitted review/testing task. Source findings are not live exploit results.
- Validation:26 mocked executions of actual transpiled handlers passed after integration via scripts/security-edge-authorization.test.cjs. Both block directions with retained follows, private/one-way access, hidden/forged visit references, invalid auth, authorization read failures and valid controls covered. No real SDK/network/database used. Main reviewed patch; no production deployment.
- Limits: SQL RLS/grants, concurrent privacy changes after recipient selection, queued notifications and deployed auth SDK behavior require separate verification. Rollback: revert this edge commit only, understanding that it restores the identified authorization gaps; retain tests/evidence when planning a replacement.


## Own profile navigation and privacy wording — 2026-09-29
- WORKING TREE: introduced owner-only My profile / Connections sections, six explicit navigation actions, shared typography tokens and a 44px settings control. No invented counts or activity; no landing changes. Connection definitions reflect mutual follows.
- Privacy wording now acknowledges visible basic identity and connection counts, instead of claiming a private profile hides everything. Compatibility recommendations are labeled TASTE MATCHES instead of implying friendship. These are intended contracts; outstanding SQL privacy findings are tracked separately, not represented as resolved.
- Validation: nine mounted profile navigation/auth tests plus three typography checks passed; complete integrated Jest passed139 suites /1,240 tests /one skipped. TypeScript passed. Main reviewed the component and corrected off-scale typography and overly broad connection-list wording.
- DEVICE / LIVE: no native visual, VoiceOver, large-text or live privacy verification. Switching to Connections unmounts ProfileBody, so returning reloads it and resets its scroll; accepted bounded tradeoff, not a preserved-scroll implementation.
- Rollback: revert this batch commit to restore the prior profile layout/copy. Baseline recovery tag retained; no database change.


## Local SQL privacy and integrity protections — 2026-09-29
- WORKING TREE: additive migration0183 denies blocked/private-mutual readers, excludes hidden visits from city summaries, rejects forged feed visit links, requires visible posts for likes, and validates same-post one-level comment parents. Comment identity/post/parent are immutable, including privileged structural updates, to prevent stranding replies. Visit pushes require public visits and the correct audience. Existing feed selection remains unchanged.
- Main reviewed candidate and integrated durable tests under scripts/security-sql. Actual integrated PGlite0.5.8/PostgreSQL18.3 run:57/57 passed, comprising8 baseline controls,43 patched SQL cases and6 actual-handler/SQL authorization cases. Real local roles/RLS/security-definer functions execute; auth/transport and unrelated schema remain synthetic. The prior26 offline edge tests are separate evidence.
- Evidence and limitations: LOCAL_SQL_SECURITY_20260929.md; reproduction in scripts/security-sql/README.md. Fixture does not replay full migration history or test multi-session timing. No real notifications, LIVE operations or deployment. PGlite is an external free test tool, not a production dependency.
- Existing malformed reply trees require separate preflight/repair decisions. Legacy forged events are hidden, not deleted. Read-only preflight supplied but not run live. Deployed version, grants, auth, concurrent privacy changes and queued notification delivery remain unverified.
- Rollback: since nothing is deployed, revert this batch commit locally; do not reverse security SQL against production without a separately reviewed replacement migration. Baseline tag retained.


## Correct field-mask pricing and actual SQL budget proof — 2026-09-29
- WORKING TREE: current rating/price/opening-hours masks require Enterprise, while prior callers declared Pro. Corrected structural details20,000 micros and text/nearby search35,000 micros; rich details25,000 unchanged. Public global first-paid-tier sources independently verified; no claim of account invoice verification. Unknown/retired/inherited SKUs now refuse before any meter read/fetch.
- Six paid-mask variants and Gmail's free IDs-only exception are covered by AST contracts. These checks enumerate current callers; they are not runtime mask validation or automatic future-spender discovery. See GOOGLE_FIELD_PRICING_20260929.md.
- Independent review:18 focused cases passed; main full integration141 suites /1,266 tests passed, one skipped, TypeScript passed.
- New durable scripts/security-sql/budget-sql.test.cjs executes original0033 and0179 SQL plus current helper against PGlite. Main rerun41/41 passed. Real committed reservations are exercised under lost/malformed replies and SQL/HTTP failures; no network-capable fetch. Source hashes print with results.
- GOOGLE_BUDGET_SQL_PROOF_20260929.md records counterexamples and limits: mixed caller caps can exceed the smaller cap; old deployments do not dollar-meter; raising a cap retains old trip; lost replies can consume alert flags without delivery. Single embedded backend does not prove multi-session concurrency or deployed auth. No billing access, paid calls or deployment.
- Rollback: revert this batch commit locally, recognizing it restores lower inaccurate estimates. Original migrations untouched; baseline tag retained.


## Search respects blocks — 2026-09-29
- WORKING TREE: additive migration0184 excludes blocks in both directions inside search_users before the20-row limit. Source audit found the security-definer search lacked the directory's block predicate. Existing exact-email (email not returned), display substring, username prefix and bare-identity visibility remain unchanged; private/friends identities are not made public-content profiles.
- Independent worker supplied real local PostgreSQL tests; main reviewed and integrated durable scripts/security-sql/search fixture. Main rerun20/20 passed: bidirectional baseline reproductions, incoming-block RLS, unblocked parity, ACLs, query matching/limits, no-subject and wildcard controls.
- No LIVE calls/deployment; minimal fixture does not prove full migration-chain compatibility, production grants, query performance or concurrent block changes. SEARCH_BLOCKS_REVIEW_20260929.md records limits.
- Rollback: revert locally only; deployed reversal would reopen the privacy gap and needs a separately reviewed replacement. Baseline tag retained.


## Connections navigation and request ownership — 2026-09-29
- WORKING TREE: own follower/following/friend tabs validate route inputs; other profile counts no longer open the caller's own list under a misleading target. Unsupported target routes explain the limitation. Per-row synchronous gates remain until authoritative reconciliation, including errors, refocus and tab/route changes.
- Independent review reproduced three regressions in the initial proposal. Integrated fixes retain mutation ownership across route changes and isolate profile state by target identity; old target/focus loads cannot overwrite a newer profile or launch stale reloads. Removed unsupported report-response SLA.
- Validation:38 mounted connection/profile cases pass; full integration1337 passed/one skipped/one unrelated unused People helper failure. After that cleanup,84 focused connection/People/dead-export cases pass; TypeScript passed. Native transport cancellation and already-dispatched writes are not claimed.
- DEVICE / LIVE: no device visual/accessibility or deployed privacy verification. Target-key isolation resets profile local state on target changes. Landing untouched.
- Rollback: revert this batch commit only; preserve baseline tag and unrelated changes.


## People discovery privacy and asynchronous recovery — 2026-09-29
- WORKING TREE: screen sessions follow actual account identity; stale session restoration, old focus/search/enrichment replies and captured old actions cannot publish into the new screen. Search uses the server's three-character boundary. Failed reads have retry states, and unknown follow status disables mutations until reconciled.
- Strict bidirectional block reads fail closed. Independent review reproduced retained hidden identities when a sibling data read failed, plus named mutation errors that could retain/reintroduce blocked people. Privacy results now retire identities independently of search/directory success; errors are pruned/suppressed too. Migration0184 remains separately required server protection.
- Visibility invitation links to explicit profile settings; it no longer silently writes visibility. Session dismissal replaces the unused discovery-prompt write helper, which was removed after the dead-export guard caught it.
- Validation:43 mounted People cases pass, including real helper mapping/failure controls. Full integrated run1337 passed/one skipped with only the subsequently fixed dead-export failure; final84 focused tests pass. TypeScript passed before unused helper removal; no test threshold relaxed. PEOPLE_INDEPENDENT_REVIEW_20260929.md records red/green reproductions and limits.
- LIVE / DEVICE: no production/service calls, native layout or VoiceOver validation. No realtime block subscription, transport cancellation, or rollback of already-sent mutations. Landing untouched.
- Rollback: revert this batch commit locally; keep baseline/recovery tag and server privacy migration independently.


## Account transition and profile write ownership — 2026-09-29
- WORKING TREE: root rejects stale initial auth restoration and unmounted callbacks; navigation state remounts on account replacement/sign-out while same-account refresh preserves drafts. Username claimed state is scoped to an account generation, including A→B→A, without dropping subscriptions.
- Username/onboarding completions use the initiating session token before navigation/marking; setUsername/setDisplayName recheck token and resolved user before submission, then pin the update row to the initiating ID. Independent review had caught the deferred-getUser wrong-account path; final review confirms it fixed.
- Validation:19 focused cases pass in main and independent review. Independent reviewer additionally ran20 actual-helper/gate cases covering explicit/default tokens, mismatched auth, A→B→A, same-ID refresh and post-submission account changes. Full integrated suite included these19 passing cases; only unrelated dead-export issue subsequently fixed. TypeScript passes.
- Evidence: ACCOUNT_WRITE_REVIEW_20260929.md. LIVE / DEVICE: auth transport, native routing and production RLS unverified. Already-submitted writes cannot be recalled; other profile/avatar/background writers are not certified by this scope.
- Rollback: revert this batch commit locally; retains baseline tag. This restores the identified account-state risks, so prefer a reviewed forward fix if a regression is discovered.


## Reviewed database-owned spending policy draft — 2026-09-29
- WORKING TREE / DRAFT: reproduced different worker caps admitting50,000 micros against a smaller25,000 cap. Added reviewed SQL draft under scripts/security-sql/policy, outside active migrations. A database-owned policy must match the caller cap; zero/missing policy refuses admission. Default is zero, not an authorized paid allowance.
- Existing0179 reservation routine body/OID preserved under an internal name; public guard share-locks policy before reserving, with explicit table/internal-function privileges revoked from public/anon/authenticated/service_role. Existing conservative accounting and warning/trip latches unchanged.
- Main source review and durable local reruns:21 policy cases plus11 independent ACL/compatibility groups pass. Independent reviewer also reran41 original baseline cases separately. No network-capable fetch, live service or deployment. Evidence: GOOGLE_POLICY_DRAFT_REVIEW_20260929.md and GOOGLE_POLICY_INDEPENDENT_REVIEW_20260929.md.
- BLOCKED migration-file integration: installed CLI evenhelp attempts denied ~/.supabase telemetry write; alternate official executable lacks migration commands. Required skill workflow uses migration new, so draft stays unnumbered rather than inventing migration metadata. Other work continues.
- LIVE / INFERENCE limits: single-backend PGlite does not prove multi-session policy update contention, deployed roles/ownership/OID-bound callers/PostgREST refresh or fleet adoption. Old/direct paid paths bypass the guard; current source inventory found no new unmetered paid Places caller. Already admitted calls cannot be recalled; no invoice guarantee. Before any deployment, follow README prerequisites and retain zero absent new spending authorization.
- Rollback: revert this draft/test commit only; active migrations/runtime are unchanged. Existing unrelated backlog commit854cd8c preserved.


## Bounded JavaScript crash-report privacy — 2026-09-29
- WORKING TREE: configured JS transport reconstructs error events/envelopes after SDK hooks. Removes freeform messages, user/request/extra data, attachments, breadcrumbs and unsupported channels; retains validated categories, coordinates, canonical Expo bundle names and supplied source-map debug IDs. Independent review fixed coercible values/changing getters forwarding unvalidated data.
- Native initialization/crash/session collection disabled through this JS configuration. This does not erase historical queues or independently initialized native SDKs. Default transient JS instrumentation may still run; no all-collection-disabled claim. Diagnostic detail/grouping reduced deliberately.
- Main full integration before final8 regressions:147 suites/1452 pass/one skipped including concurrent account work; final observability-focused59/59 pass. TypeScript passes before final primitive-validation follow-up; reviewer full scratch TypeScript passes after it. No service requests, real payloads or deployment.
- Independent real Core/Browser serialized-envelope controls reproduce eight validation failures then pass11/11; source-map compatibility controls11/11 include documented limitations. See OBSERVABILITY_JS_REVIEW_20260929.md and OBSERVABILITY_DIAGNOSTICS_REVIEW_20260929.md.
- INFERENCE / unverified: runtime debug-ID generation is not yet established; current default Expo serializer does not populate the Sentry registry in the reviewed fixture. Retaining supplied IDs does not prove shipped symbolication. Metro integration follow-up active. Native crash coverage/offline transport unavailable; device/server verification remains outstanding.
- Rollback: revert this local batch commit; doing so restores the earlier broad payload behavior. Prefer a reviewed forward fix. Baseline tag preserved, landing untouched.


## Remaining profile writes and coordinated account cleanup — 2026-09-29
- WORKING TREE: eight profile/preference writers capture initiating account generation and pin row identity. Avatar pickers guard permission/picker/file/upload stages; already-issued A uploads may leave A-owned orphans. Destructive confirmations capture identity and send the initiating JWT explicitly. Public-avatar wording corrected.
- Privacy editor serializes same-tick writes, suppresses an unconfirmed audience while saving and reconciles uncertain errors. A read is only a snapshot, not proof of final ordering against a delayed commit; zero-row updates remain an unverified acknowledgement limitation.
- Independent review reproduced old A logout clearing a newly signed-in B with the real installed SDK. Added one public-helper promise queue for OTP/Google/Apple credential submission and logout; stale cleanup rechecks inside queue, which stays held through SDK storage removal/notifications. Current source has no implemented auth-callback token-ingestion path; future replacement paths must join the queue.
- Main integrated147 Jest suites/1452 tests pass/one skipped; TypeScript passes. Actual installed SDK mock-transport controls17/17 plus independently authored7/7 pass in main. Independent bypass-queue negative control18fail/6pass establishes ordering dependence. No real auth/sign-in/messages/services.
- Evidence: REMAINING_PROFILE_WRITES_REVIEW_20260929.md, AUTH_CLEANUP_AUTHOR_20260929.md and AUTH_CLEANUP_REVIEW_20260929.md. Original author claims are superseded by independent R1 finding and queue correction.
- Remaining: notification-toggle overlap is a separate active fix; SDK refresh/startup/native/multiprocess behavior not exhaustively verified; unresolved SDK operation can hold queue. Endpoint erasure completeness separately scoped. No deployment or device proof.
- Rollback: revert this batch locally as a unit, preserving baseline tag and unrelated work. Removing queue restores reproduced replacement-session loss risk.


## Account-storage deletion pagination — 2026-09-29
- WORKING TREE: repeatedly list offset0 while deleting flat user-prefix objects. Previous increasing offsets skipped100 objects in a250-object example. Listing errors/missing data now fail closed before account-row deletion.
- Main actual-handler mock execution:10 author cases plus8 independent cases pass, covering0–1000objects, listing/removal failures, auth/method contracts, later-bucket failure, RPC failure and repeat cleanup. No Deno remoteimports or actual Storage SDK/service run.
- Evidence: DELETE_PAGINATION_AUTHOR_20260929.md and DELETE_PAGINATION_REVIEW_20260929.md. Tests supplied as durable offline scripts. Current uploaders use flat filenames; nested folders/concurrent uploads/eventual consistency are not certified. Partial deletion is not rolled back; error counts omit partial current-bucket removals.
- LIVE / unverified: deployedStorage/auth/RPC behavior and exhaustive erasure remain unverified; no deployment or user deletion occurred.
- Rollback: revert this local batch commit; that restores skipped-page/list-failure behavior. Preserve baseline tag and unrelated work.


## Notification preference ownership and readback — 2026-09-29
- WORKING TREE: Activity/Likes/Comments controls start unknown, use strict account-bound reads, serialize same-field callbacks before render and reconcile both successful/failed updates. Missing/nonboolean/wrong-account rows never become a guessed switch value. Failed reads offer retry; ambiguous writes retain an explicit snapshot warning. Different fields remain independent.
- Independent review executed the actual CollapsibleSection and reproduced12 failures: collapse destroyed operation ownership and allowed overlapping writes or lost warnings. State now lives above collapsible presentation and survives closing/reopening. Account generation still invalidates old callbacks/results.
- Main integration151 suites/1565 tests pass/one skipped; TypeScript passes. Six focused suites contain178 tests, including27 actual-collapse cases and18 independent strict-reader cases. No real push/auth/service calls, native UI or deployed policy verification.
- Evidence: PUSH_PREFS_AUTHOR_20260929.md and PUSH_PREFS_REVIEW_20260929.md. Receive-preference comments now follow current source columns; sender visibility is separate. Backend-wide ordering, cross-screen recreation of uncertain writes and notification delivery remain unverified. Readback is a snapshot, not proof a timed-out request cannot commit later.
- Rollback: revert this local batch; earlier preference guessing/overlap returns. Existing recovery tag, landing and account cleanup preserved.


## Offline Metro runtime/source-map identity — 2026-09-29
- WORKING TREE: added installed Sentry Expo Metro integration to generate matching runtime registry and source-map debug IDs. Release-for-web/replay/annotations/development-source-context additions explicitly disabled. No uploader/dependency/native project changes.
- Actual isolated whole-app iOS/Android plain-JS and Hermes exports succeeded with allowlisted environment, dotenv/telemetry/upload disabled and network-denial preload. Default Expo iOS control has map/comment ID but no Sentry runtime registry; proposed JS exports populate it. Core derives metadata from generated registries and existing privacy transport preserves it.
- Main durable artifact gate9/9 passes against author artifacts; independent gate9/9 plus separate source/hash/config checks pass. Both real Hermes bytecodes contain matching composed-map IDs and registry identifier; bytecode was not executed on a device. Independent59 observability tests and main full151 suites/1565 tests/one skipped pass.
- Evidence: METRO_DEBUG_ID_AUTHOR_20260929.md and METRO_DEBUG_ID_REVIEW_20260929.md. App-export VM stops at missing native bridge after registry creation; this is not app boot/device proof. Source maps stay local.
- LIVE / DEVICE limits: upload/OTA packaging/ingestion/server symbolication/native crashes/web or split bundles unverified. This closes the demonstrated runtime-ID generation gap for tested local export paths only. No paid calls/deployment.
- Rollback: revert this local config/test commit; runtime registry generation then returns to the demonstrated missing-default condition. Baseline tag retained.


## Recommendation selection and metadata invariants — 2026-09-29
- WORKING TREE: unknown cuisine cannot establish novelty merely through matching format/flavor; prevents otherwise eligible unknown rows emptying Best/Comfort. Right Now and secondary Stretch prefer the first not-known-closed venue within their existing strategy subset; preserve order and all-closed fallback. Unknown hours are not certified open. Browsing compatibility/weights and upstream eligibility remain unchanged.
- WORKING TREE: duplicate occasion/affinity keys and case-normalized gem tags count once. Distinct evidence still contributes. Existing writers already deduplicate common paths; no live duplicate prevalence claim. Flavor compatibility weight remains zero; no claim of improving that disabled dimension.
- WORKING TREE validation:82 author synthetic controls,45 fail on baseline;21 independent boundary controls,8 fail on baseline. Four tastes,0/1/5/35-history and40/2000-row pools, actual pipeline, throwing I/O boundaries. Independent checks include hard exclusions, open/close boundaries, overnight/week wrap and multi-candidate all-closed order. Main full153suites/1668passed/1skipped plus TypeScript pass (/tmp/palate-ranking-full.log and -tsc.log). No API/service/device execution.
- INFERENCE/LIMITS: invariant correctness supports these bounded fixes, not measured human relevance, personal satisfaction or native performance. Device-local hours interpretation, imperfect/stale data, mixed cuisine taxonomy, strategy exclusions and upstream retrieval caps remain. No invented precision/MRR or known-open guarantee. Detailed evidence RECOMMENDATION_QUALITY_AUTHOR/REVIEW_20260929.md.
- Coordination: read new a57e72a governing changes; recorded scoped claim366e0ee, preserved other-session docs and504 observations. This session performed no live verification/deployment. COMMITTED identifier is the commit containing this entry. Rollback: revert that isolated batch; baseline recovery tag remains; no data migration.


## Feed read ownership and visible recovery — 2026-09-29
- WORKING TREE: focus/request generations own feed reads and taste enrichment; stale results cannot overwrite current content or release newer gates. Same-tick refreshes coalesce; like gates survive blur. Completed blocks/reports/comment-count updates invalidate an overlapping snapshot rather than guessing a merge.
- WORKING TREE: failed refresh keeps existing cards with explicit retry; loading/error/successful-empty states remain distinct. Independent review caught returned auth errors and explicit null sessions appearing successful; errors now recover, absent account clears reader state, root account remount remains the cross-account boundary. Blocking also removes that user's inline comment previews, without subtracting preview count from an already-authoritative total.
- Validation:18 actual-screen mounted cases (including real report/block menu chain) plus focused regressions; main full154suites/1686passed/1skipped andTypeScript pass. Logs /tmp/palate-feed-final-full.log and -tsc.log. Original12cases had11baselinefailures; independent18-case extension caught4failures before additional correction. Mockedservices/focus/commentsboundary, no realAPI/nativeexecution.
- UI: original recovery card using existingtokens,44point minimumactions and accessibilityroles/live-regionprops. DEVICE rendering,VoiceOver,touch/large-text behavior stillunverified. Conservatively discarding an overlapping snapshot may delay other newposts untilnextrefresh; never-settlingreadneedsfocuschange; no persistentblocktombstones or eventualconsistency guarantee. Counts on other unopened posts may be stale.
- Evidence FEED_RECOVERY_AUTHOR/REVIEW_20260929.md. COMMITTED is this entry's commit. No landing changes, deployment or paidcalls. Rollback: revert thisbatch; retains prior mutation/auth/privacy improvements and recoverytag.


## Bounded LLM accounting, retries and persistence safeguards — 2026-09-29
- WORKING TREE/offline RUN: disable Anthropic automatic retries in both Edge handlers, deny malformed/unreadable totals/counts and unconfirmed call-meter writes, require admin for classifier fallback, and account valid returned token usage even when parsing fails. Missing/invalid usage or unconfirmed ledger writes stop the current backfill batch without inventing zero cost. Sequential lifetime count checked inside loop.
- Confirm matching restaurant row for cache/classification/abstention/failure stamps. Unconfirmed writes stop backfill with separate persistence/accounting flags and truthful remaining estimate. Preserve successful paid blurb at HTTP200 with cache confirmation metadata; current mobile loader uses result once. Empty/null results use existing empty-string sentinel because actual enrichment trigger preserves old text on NULL. No production trigger changes.
- Main80 author actual-SDK controls +13 independent handler/trigger controls pass (/tmp/palate-llm-final-main.log and -independent-final.log). Actual preservation trigger executed in PGlite with minimal synthetic table. Focused count/write typechecks pass; no Deno binary, so full Edge typecheck unavailable. Supabase2.110.7 installed differs from Edge2.45.0 pin; Anthropic0.32.1 matches. All transports synthetic; no provider request/liveSQL/deployment.
- Repeatable repo harness: node supabase/scripts/test-llm-spend-guards.cjs, using already-installed mobile/eval dependencies.93 controls include explicit remaining-gap reproductions; their passing does NOT approve the cap. Reports LLM_BUDGET_AUTHOR/REVIEW and LLM_PERSISTENCE_AUTHOR/REVIEW_20260929.md contain negative evidence and SDK/runtime boundaries.
- UNVERIFIED/KNOWN GAP: read-before-call admission still races; next request can exceed remaining dollars; unknown charges survive only as batch-local stop, not durable hold. Proxy/operator/eval paths do not share full dollar accounting. Later jobs/navigation can pay again after lost cache/stamps. HTTP200 cron requires body-flag monitoring, not demonstrated. commit:false still spends and may stamp failures. No hard ceiling/provider invoice claim; all changes local only.
- Separate default-deny atomic policy/helper draft remains outside migrations and under independent review. No positive cap authorized. CLI telemetry and real Postgres shared-memory blockers remain; no bypass attempted.
- Rollback: revert this batch locally preserving earlier Google and recovery safeguards/baseline tag. Reversion restores observed accounting/retry/cache defects; it is not a safe deployment recommendation. Landing untouched.


## Database-confirmed LLM admission, local integration — 2026-09-29
- WORKING TREE: all three known Edge model paths now require a central reservation and a separate uncached confirmation request before one raw provider invocation. Unknown/lost/expired/malformed confirmations refuse transport. Paid operator/evaluation bypasses refuse even with legacy opt-ins. Existing successful paid results survive lost settlement acknowledgement; backfill stops on uncertainty and leaves denied/preflight rows eligible.
- DRAFT SQL remains unnumbered outside active migrations, every policy disabled/zero with unknown opening liability. Private serializing gate/global+action caps retain a permanent720000micro-USD debit on success/failure/timeout; settlement never refunds. Conditional tariff/model bound is not an invoice/account-wide guarantee or spending authorization. No migration/deployment/paidcalls.
- RUN: main integrated50actual-handler+42independent adversarial controls pass, followed by durable123cases plus focused types. Full mobile154suites/1686passed/1skipped andTypeScript pass. Independent durability review adds15execution/portability controls and rejection mutants, including literal-true confirmation and exact-expiry predicates. Main finalguards pass after generated.next exclusion; no landing edits.
- Durable runners resolve source/dependencies relative toselectedrepo; explicit existing PGLITE_MODULE supplies fresh in-memory SQL. Missing prerequisites/childfailures fail rather than skip. Existing CI gains source/operator/type guards only; full SQL suite is separatelocalcommand, CIworkflow/Node20notexecuted. Historical SDK-era harness archived exactly; oldentry forwards tocurrenttests. Do notaddold93cases tocurrent123.
- LIMITS: PGlite singlebackend, actualmultisessioncontention/PostgRESTconfiguration/fullmigrationchain/ACLowners/pinnedDenoSDK/oldworkerretirement/openingliabilities/liveprovidercoverage unverified. Required migration CLI blocked bytelemetrywrite; no workaround. Native device remainsXcodelicenseblocked. Reports LLM_ADMISSION_* andLLM_CONFIRMATION_DRAFT_20260929; sourcecanonicaldraft/testfixturesbyte-identical.
- ROLLBACK: revert this integration batch, preserve0b6a783boundedguards andbaseline. Rollback restores directmodelpaths andremovescentralrefusal; it is not spendingauthorization. No production changes occurred.


## 2026-09-29 — shared Right Now chain gate

WORKING TREE, locally verified: removed duplicate hero-only substring matcher, which incorrectly rejected independent names such as Sonic Boom Ramen and Masonic Dining Hall. Added nine canonical brand/alias entries centrally to retain reviewed known-chain coverage. Existing conservative exact/generic suffix matching remains; passive visit logging remains separate. Independent review accepted exact three-file source: 545 cases, including 433 independent controls, with missing-entry and broad-prefix mutants rejected. See RIGHT_NOW_CHAIN_REVIEW_20260929.md for source provenance and limits.

Main validation: 155 suites, 1,785 tests passed, one skipped; TypeScript passed. Logs /tmp/palate-chain-final-tests.log and /tmp/palate-chain-final-types.log. No device, deployment or live restaurant checks. Rollback: revert this coherent application commit, retaining unrelated work and codex-baseline-20260928. Latest user priority is passive detection and end-of-day reminder reliability; separate proposals are under independent review.


## 2026-09-29 — passive coffee history and reminder admission

WORKING TREE, offline verified: unknown confirmation flag defers raw visits without consuming retry attempts or running qualification/lookup; explicit false remains terminal. Runner takes same-process admission before its first await, with finally release. Brief weekday observations no longer count as work: requires known finite two-hour dwell, conservatively heuristic. Invalid/coarse/incomplete observations cannot teach clusters; duration-rejected new points cannot weaken travel floor; repeated same-ID observations replace instead of manufacturing history. Existing overnight/legacy data preserved; no blanket dwell relaxation.

Main validation: existing full155 suites/1,785 tests passed, one skipped after both source patches; new durable admission6 and cluster44 tests passed separately. Main actual-handler notification11 and admission6 controls passed; author cluster30 passed. Independent prior cluster40 passed; integration rerun initially had two stale flag-call-count expectations due new confirmation read (38/40, zero forbidden calls); durable integrated44 explicitly checks per-flag semantics. Review reports separate source/offline/device claims.

Limitations: not a diagnosis of actual7Brew; sub-five-minute native misses, early five-minute emission versus twelve-minute travel floor, stale fixes/120m NYC radius, confidence without matched-venue distance, contaminated legacy area data, short late-night home inference and account-global passive data remain. Reminder read/cancellation recovery is next separate reviewed batch. No live notifications, device execution, paid calls or deployment. Rollback: revert this coherent batch; baseline tag preserved.

WORKING TREE final TypeScript check passed with both new durable test files included (/tmp/palate-passive-types-final.log).


## 2026-09-29 — reminder recovery and cautious venue attribution

WORKING TREE locally verified: scheduler distinguishes unavailable/corrupt inbox from verified empty, preserving armed requests on read failure. Independent correction treats present empty string as corrupt, only null as missing. Digest replacement enumerates only owned pending requests, awaits cancellation and verifies none remain before replacing; failed/no-op/partial cancellation blocks replacement. Shared scheduler policy unchanged. May leave no reminder if verification fails after cancellation; inbox remains for retry.

Source/distance confidence ceiling prevents high/prechecked status without a precise-source family, finite accuracy<=50m, valid actual-winner distance<=max(20m,accuracy), and exactly one eligible venue. Uncertain visits remain suggestions, not discarded. These are heuristic bounds, not probabilities or building containment; a bus stop at the restaurant centroid remains indistinguishable, and true drive-through visits can be demoted. Existing inbox scores not rescored.

Main actual-source attribution26 author and81 independent controls passed (zero Google calls); independent review additionally checked3,575 envelope combinations. Independent scheduling13 durable regressions integrated, including corrupt reads, no-op/partial cancellations and unknown enumeration. Full158 suites/1,861 tests passed, one skipped, TypeScript passed (/tmp/palate-passive-final-all.log and -types.log). No OS delivery/device/live/deployment claim. Reports PASSIVE_SCHEDULING_* and PASSIVE_ATTRIBUTION_* preserve evidence and limits.

Rollback this coherent batch to restore prior scheduler/scoring behavior; preserve7ddd2a2 and baseline tag. Account-global passive storage/mirror/actions require a separate coordinated ownership change; design recorded in workspace outputs/passive-account-isolation-plan. Short native capture and five/twelve-minute travel mismatch remain unresolved.


## 2026-09-29 — coffee-inclusive copy and ambiguous notification actions

WORKING TREE: food/drink copy includes coffee. A singleton high/medium stop with multiple plausible venues now has no direct Yes/No category or place/action parameters; body asks to tap and choose. Unambiguous singleton retains direct actions and now names the venue in the body (medium title was otherwise generic). Schedule/time/low-only deferral unchanged. Independent actual scheduler16 controls accepted final source, with original-action mutation rejected; routing reviewed in source only. Legacy missing-count behavior and stored high ambiguity/prechecks remain separate limitations.

Added durable actual resolver/scorer/digest attribution17 cases, including wrong-row and source-erasure mutations in author review; main inspected and ran the actual repository tests. Main focused5suites61tests passed plus full TypeScript. Prior full158suites1861tests passed for58a7f6a; do not mislabel that full-suite result as including these new23 tests. No device/live message or deployment. Rollback this copy/action/test batch, retaining58a7f6a/7ddd2a2 safeguards.


## 2026-09-29 — initiating-account visit writes

WORKING TREE offline verified: saveVisit and recordPromptDecision capture initiating account generation, verify user/session and pin Authorization per personal request. Stale completion stops following work; A→B→A remains stale. Detached feed/analytics continuations carry the same credentials. Public restaurant-ID metadata lookup remains unpinned; stale completion cannot continue into personal writes. Ordinary manual/auto, receipt time/notes, existing dedup and migration fallback retained.

Main durable54 installed-Supabase2.110.7 controls pass with injected transport, zero cancelled tests; approved visits source hash matches independent4878cb4…ea7. Independent12 additional actual-public-helper/transport controls passed, no-header mutant rejected. Full160suites1,884tests passed,1skip andTypeScript passed (/tmp/palate-visit-write-all.log, -types.log); durable runner command in mobile/scripts/visit-write-account.README.md.

Limits: already-started A requests may commit and trigger effects under A; stale rejection does not mean no row exists. Ownerless A payload first submitted while B is current, earlier/later caller steps, photo/rating/delete writers, passive account storage and native capture-time identity remain separate. No production RLS, device or live claims. No deployment or paid services. Rollback this coherent batch, preserving passive/recommendation safeguards and baseline tag.


## 2026-09-30 — unavailable visit reads and older ambiguous stops

WORKING TREE offline verified: saveVisit rejects failed dedup/count reads and missing/invalid exposed counts rather than inserting or inventing a first-visit reward; account-generation checks remain before errors. Valid zero still supports first visit. SDK error preserved; blank HEAD error messages remain a caller-copy follow-up. Dedup/count/insert are not transactional and lost-write responses remain uncertain.

High-band entries with candidateCount>=2, nonempty alternates or cluster=true stay visible but unchecked, including legacy entries missing a count. Reminder titles count only actually prechecked high entries. Existing explicit alternate/top-guess choice remains; notification direct-action guard now uses all known ambiguity evidence. Missing count without other ambiguity preserves legacy behavior; no retrospective GPS rescore.

Main75durable actual-SDK controls pass; independent10 actual-source read/caller controls and14 actual mobile renderer/scheduler controls pass, latter rerun on actual repo. Main full160suites1,892tests pass,1skip;TypeScript pass (/tmp/palate-read-ambiguity-final-all.log and -types.log). Six durable metadata cases plus main two legacy tests included. No device/OS delivery/live backend claim. Rollback this coherent batch, retaining e22348c account-credential safeguards and earlier passive fixes.

## Add search admission — 2026-09-30
- WORKING TREE (committed with this entry): repeated keyboard/button submissions share one pending search; stale input/account/lifetime requests cannot dispatch after location or overwrite current results/errors/spinner. Explicit different queries remain allowed; typing stays on the free local suggestions path.
- Main validation:162 Jest suites,1,940 tests passed,1skip; TypeScript passed.39 author and9 independent mounted controls included durably. Baseline37/48 failures independently demonstrated. Expo lazy-fetch teardown corrected with explicit throwing test network boundary; no logging suppression.
- Evidence:ADD_SEARCH_AUTHOR_20260930.md and ADD_SEARCH_REVIEW_20260930.md. All mocked/offline; client admission is not a verified live bill cap. No deployed/provider/device claims. Existing save-completion/timer ownership is a separate pending follow-up.
- Rollback: revert this coherent Add source/tests/reports commit; keep earlier initiating-account write safeguards and baseline tag.

## Strict inbox mutation reads — 2026-09-30
- WORKING TREE (committed with entry): add/remove/debug-seed/server-restore now require the existing strict inbox read. Failed/corrupt storage or failed expiry write cannot authorize a replacement, mirror or remote hydration. Display fallback unchanged.
- Main163suites/1,963tests pass,1skip;TypeScript passes. Subsequently integrated6 independent controls:29/29 focused pass. Independent corrected-boundary baseline27fail/2pass, candidate29pass. Initial author tests had fixture-call history/officialmock emptystring normalization issues; corrected without suppressing errors.
- PASSIVE_INBOX_READ_REVIEW_20260930.md documents actual-function scope and caller analysis. Ordinary storage errors still consume runner attempts and can exhaust after3; swallowed post-confirm removal errors can leave repeat prompts. Concurrent writers/stale hydration and ownerless queues remain unresolved. No indefinite-retry/no-loss/live/device claim.
- Rollback: revert this strict-read source/tests/report commit; preserve scheduler and initiating-account safeguards.

## Add save completion and malformed passive observations — 2026-09-30
- WORKING TREE (committed with entry): Add save callbacks, celebrations and delayed navigation belong to their initiating mounted account/session and save action. Superseded/duplicate timer or dismissal callbacks cannot navigate; normal manual saves and query edits preserved.26 author+12 independent new mounted controls, plus48 search controls pass. No writer cancellation or native celebration/blur guarantee.
- Passive qualification and cluster learning reject malformed coordinates/accuracy and nonnumeric/nonfinite/unrepresentable timestamps. Native source shapes, fractional milliseconds, coordinate/accuracy zero and open-visit sentinel behavior preserved. Source-specific dwell/accuracy thresholds unchanged. This is format validation, not freshness, transit detection or capture-owner isolation.
- Main full167suites/2,061tests pass,1skip;TypeScript pass.54new passive cases baseline27fail/27pass, final54pass; independent actualrunner/qualification27controls replayedmain pipeline pass, zero downstream boundaries. Reports ADD_SAVE_AUTHOR/REVIEW and PASSIVE_INVALID_REVIEW_20260930.md.
- No paid/provider/native/device/live operations. Rollback: revert this coherent two-surface safety commit; keep Addsearch7a28687 and inboxreadbdb475c.

## Coffee-inclusive confirmation wording — 2026-09-30
- WORKING TREE (committed with entry): single-stop, multiple-stop and daily confirmation screens explicitly include drinks. Removed the requirement implied by asking whether someone is inside, which excludes a drive-through coffee purchase; retrospective copy no longer says the person is currently there. Shared Yes action and dormant real-time copy align with the nightly reminder. No capture/action/notification timing changes.
- TypeScript and35 existing digest/confirmation tests in3suites pass. Source diff reviewed; no physical layout/notification evidence. Rollback: revert this copy-only commit; earlier reminder safeguards remain.

## Delayed digest date wording — 2026-09-30
- WORKING TREE (committed with entry): singleton notification body includes the actual stop date/time, and titles no longer assume every stop happened today. Covers late captures rolling to tomorrow and weekend midnight delivery without changing schedule/window/actions. Device timezone changes after scheduling can still leave frozen local text; not an OS presentation guarantee.
- TypeScript and48 existing/new digest/scheduler cases pass in3suites. New actualscheduler controls cover Monday23:00→Tuesday and Friday23:00→Saturday dates. No real notifications or device tests. Rollback this copy/formatter/test commit.

## Passive queue reads and local inbox serialization — 2026-09-30
- WORKING TREE (committed with entry): strict processed/retry reads precede native drain; strict durable raw read precedes replacement/native acknowledgement. Missing keys remain empty, failed/malformed reads preserve bytes and stop the run. Display fallback unchanged. Existing typed native producer/legacy identity envelopes retained.
- Local inbox reads/expiry/add/remove/seed/hydration commit share one same-runtime queue. Failed jobs release it. Remote hydration remains outside the lock; count/revision recheck prevents overwriting newer local work, including add→remove→empty and uncertain writes. Scheduling stays outside mutation lock.
- Main full169suites/2,097tests pass,1skip;TypeScript pass. Independent storage final34cases green, baseline26fail/8pass; main replay recorded separately. Initial author baseline had an invalid recursive mock and is excluded. Independent inbox12controls replay pass:8 behavior and4 explicit LIMIT demonstrations (not fixed). Author20standalone/10durable inboxcontrols reviewed.
- Limits: no capture-owner isolation, remote mirror ordering, durable removal tombstones, cross-runtime lock or transactional multi-key/OS operations. A fresh restore can still resurrect a stale mirror; account switch during hydration remains unsafe under global storage. Permanent corrupt storage blocks rather than resets; a never-settling local write blocks queued inbox work. Reports PASSIVE_STORAGE_REVIEW and PASSIVE_INBOX_CONCURRENCY_AUTHOR/REVIEW_20260930.md.
- No real service/native/notification calls, paid operations or deployment. Rollback: revert this coherent local-storage safety commit; keep earlier strict inboxread and scheduler safeguards.

## Initiating-account passive mirror and restore — 2026-09-30
- COMMITTED with this entry: mirror/hydration capture account generation before awaits, pin initiating user_id and Authorization on actual installed SDK requests, discard stale read results, stop prune after failed/stale upsert. Queued restore rechecks ownership before read/commit and after storage awaits. Existing inbox serialization/revision guards retained.
- Main170suites/2,107tests pass,1skip; TypeScript pass. Main47durable SDK/source controls plus11independent controls pass using synthetic transport/storage, zero real network. Independent header-removal4failures and restore-guard3failures establish negative controls. Reports PASSIVE_SYNC_ACCOUNT_AUTHOR/REVIEW_20260930.
- LIMITS: ownerless old captures/globalstorage remain; already-issued A requests and local writes can finish after account change. No cancellation/rollback, remote ordering/tombstone, downstream notification isolation or live RLS/device claim. A fresh B operation can still receive ownerless old A data.
- Rollback this source/test/report commit coherently; keep earlier queue safeguards and baseline tag. No deployment, paid calls or real users affected.

## Honest inbox recovery and weekend reminder expiry — 2026-09-30
- COMMITTED with entry: Recent visits distinguishes pending, unavailable and verified-empty reads. Retry/refresh retains but disables stale rows; focus/account/lifetime/request guards reject stale results and retained navigation. Independent review found retained Back callback issue; correction and seven independent mounted cases integrated, including actual exported route helper. Global ownerless bytes and read side effects remain outside UI protection.
- Low-only optional next-day deferral now checks earliest shown entry expiry using shared48-hour constant. Friday00:10/Thursday23:55 stop formerly scheduledSunday00 after expiry; nowSaturday00. Exact48-hour reader boundary is inclusive, but prunes1ms later; strictly-before-expiry avoids an effectively unusable reminder. Normal schedule/dwell/confidence unchanged; no guarantee for already-aged/restored entries or delayed human responses.
- Main full175suites/2,150tests pass,1skip; TypeScript and47SDKcontrols pass. Then replaced four pure expiry tests with eight independently authored actualscheduler/reader controls:8/8 pass each in NewYork,Chicago,UTC (24executions); finalTypeScript pass. Main original expiry baseline3fail/1pass; independent baseline4fail/4pass. Independent inbox78focused controls/review preserved in reports. Earlier focused invocation mistyped exports filename and ran41tests/foursuites only; full175 run includes actual exports suite.
- Physical layout/accessibility/native navigation/OSdelivery/Focus and 7Brewincident unverified. No live notifications or paid calls. Reports PASSIVE_INBOX_DISPLAY_* and PASSIVE_DIGEST_EXPIRY_REVIEW_20260930.
- Rollback this coherent source/tests/sharedpolicy/report commit; preserve earlier sync/queue protections and recovery tag. No deployment.

## Current-stop radius and cache collision — 2026-09-30
- COMMITTED with entry: actual nearby-cache buckets can reuse a row133m from a new75m precise-source query. Resolver now excludes known-coordinate rows beyond the current source radius, across cache/catalogue/provider; missing coordinates stay recoverable/unchecked. Existing300mSLC/65muncertain cases retained; no additional paid fallback.
- Independent review found degraded far-only provider result could become terminal no-venue; integrated retryLater correction and10independent controls. Main33focused attribution/radius tests pass. Main added actualdiagnostic separation: outside_search_radius vsnonfood all_filtered_out. Awaiting the real fire-and-forget diagnostic promise corrected two initial test timing failures; no persistence guarantee was invented. Reviewer report's old diagnostic limitation is superseded only by this new reason/display change.
- Main final177suites/2,170tests pass,1skip; TypeScript pass. Author cachecollision baseline2fail; independent degraded regression1fail beforecorrection. All actualalgorithm/cache/storage operations use synthetic records and mocked external services. Reports PASSIVE_RADIUS_AUTHOR/REVIEW_20260930.
- LIMITS: filtering may raise single-centroid confidence after distant alternatives are removed; accepted existing-radius policy, not GPS containment/calibration. An omitted in-range venue is not recovered from a neighboring-center cache response. No busstop-at-centroid distinction, native duration fix, real7Brew diagnosis or physicaldelivery proof.
- Rollback this resolver/diagnostic/tests/report commit together; preserve earlier capture protections and baseline. No paid calls, native build or deployment.

## Capture status honesty — 2026-09-30
- COMMITTED with entry: saved opt-out overrides granted OS permissions; unavailable consent/grants remain unknown. Additive strict status-only readers leave activation/scheduling behavior unchanged. Home/Profile/strip share permission-only status and food/drink confirmation copy, without promising detector health or complete capture. Older async status results cannot replace a newer read.
- Independent review supplied concise permission copy plus local auth revision guard: delayed getSession no longer overrides a newer signin/signout event.76focused reviewed tests pass; main179suites/2,199tests pass,1skip; TypeScript pass. ActualReact/test-renderer19.2.3 mounted components with native/service boundaries mocked. No real permission requests, tracking start, notification delivery or paid calls.
- Reports PASSIVE_STATUS_AUTHOR/REVIEW_20260930 preserve evidence; author verbosecopy superseded by independent shortcopy. Settings-toggle races, remote flag/native health, provisional Always ambiguity and global capture ownership remain. Quiet provisional allowance is displayed honestly, but legacy scheduling helper behavior remains separate. Unknown recovery uses focus/foreground/remount, not inline retry.
- Rollback this status/helper/consumer/tests/report commit together; preserve prior radius/reminder/account fixes and baseline. Physical layout/accessibility/device verification remains outstanding. No deployment.

## Strict serialized passive history — 2026-09-30
- COMMITTED with entry: only missing history key means empty; failed/malformed history reads cannot authorize new-user dwell floor, skip suppression evidence or overwrite history. Serialized reads/merges preserve concurrent updates; qualification uses one history snapshot. Failures throw existing retryLater without consuming attempts. Existing floor/duration/home-work thresholds and valid legacy rows remain.
- Independent review caught invalid incoming identity poisoning new strict history; added early identity guard and15independent tests. Main181suites/2,229tests pass,1skip; TypeScript pass. Author132controls baseline12fail; corrected independent147focused controls pass. All service/native boundaries synthetic/mocked. Reports PASSIVE_HISTORY_AUTHOR/REVIEW_20260930.
- LIMITS: persistent corrupt storage blocks processing until repaired; no automatic repair. One-JS-runtime lock, not cross-process transaction; qualification and insertion separate jobs. Retry cap50 and bookkeeping failures limit retention. Ownerless global history, legacy duplicates, native completion/revisions and actual coffee/busstop ground truth remain unresolved.
- Rollback this history/source/test/report commit together, retaining prior radius/degradedresponse/diagnostics and baseline tag. No native build, paid/live calls or deployment.

## Saved capture consent and settings recovery — 2026-09-30
- WORKING TREE (committed with entry): extracted actual capture control preserves saved opt-in independently of locationpermission/featureflag; unknown reads show recovery, savedon remains revocable with missingpermission. Pending writes/actions bind focus/account/lifetime; strictreadback and distinct start/partialsave/stop errors avoid claiming monitor health. Repaircompletion uses independentreviewed identitytoken so old Settingsreturn cannot release neweraction.
- Main183suites/2265tests pass,1skip; TypeScript pass. Initial fullrun failed67existing tests because their custom loaders treated the new named component as genericasyncfunction. Reviewed exactmodule-boundary fix restores126focused checks, keepsrealpush/profile implementation; negativecontrol still catches duplicatewrites. No assertion removal.
- Sharedhelper startup/optout races remain separate pendingreview; no coldrestart/native/device proof. Journey audit identified misleadingconsent/automaticlogging copy and digest unavailable/partialsave followups. No native activation ornotifications sent.
- User now authorizes tested deployments subject continuingno-cost rule. EASread-only:Starter account,400/4500buildcreditcents used,21/3000Updateusers,568MiB/100GiB,zerooverage reported; no release yet. Requires dependency/runtimeverification, no spend authorization implied.
- Rollback this component/settings/tests/report commit together. Preserve priorprivacywork and baseline.

## Passive startup/stop consent ordering — 2026-09-30
- COMMITTED with entry: eachstart strictlychecksconsent/flag/Always; failed/malformedconsent neverauthorizesstart. Same-runtime startgeneration cancels oldawaits afteroptout/stop, consentwrites serialize, optoutattemptsnativestop beforeawaitingstorage evenonfailedsave. Independentcorrection separates debugstop fromconsentgeneration so a completingenablecanrecoverfreshresume withoutrevivingoldstart.
- Main185suites/2289tests pass,1skip; TypeScript pass. Author16+independent8actualhelpercontrols; mountedtoggle expectationchanges only reflect immediate stoponfailedpersistence. NoOScalls.
- LIMITS: nativecoldresume consults separate enabledbit; JSblockdoesnotsurviveprocessdeath. Failedstop cannotguaranteeOSceased; failedoffwritecanpermitfuturecoldresume. Hungflagserializeslaterstarts butcannotblockimmediateoptout. Noownerprovenance/nativecompletionrewrite.
- Rollback helper/tests/reports together. No nativebuild orcaptureactivation performed.

## Live cost containment — 2026-09-30
- LIVE: management readconfirmed classifiercron active and olddeployedpath/newadmissionRPCsabsent. Pausedjob14 llm_cuisine_backfill; readbackactivefalse. No paidcall/jobinvocation, deletion orappdeployment. PASSIVE_LIVE_RELEASE_AUDIT_20260930 recordsrollback/limits. Allotherlivecostpathsremainunverified.

## Passive-first setup and evening review — 2026-09-30
- WORKING TREE verified before commit: intro distinguishes actual startup outcomes, partial/unknown consent writes and unsupported/disabled/permission states; no false completion or blanket location-on-device promise. Quick confirmed-place/time diary flow remains primary; dish details optional and never inferred. Independent account-generation and navigation guards prevent abandoned continuations from beginning later work.
- Evening review uses strict read results, preserves explicit selections across focus/retry, rejects duplicate/stale submissions, and retains acknowledged visit IDs across partial cleanup failure. All-skipped completion truthfully adds no visits. Changed answers after failed dismissal produce their changed decision; caches record completed calls, not durable optional bookkeeping.
- Independent reviews found and corrected intro account replacement/duplicate navigation, digest selection reset and suppressed changed decisions. Main matches reviewed production/shared-helper hashes. Main100focused controls,189suites/2345tests pass (1skip), no-emit TypeScript pass. Tests use synthetic external boundaries, no paid/live calls.
- Not DEVICE verified: native permission dialogs/layout, background detection, short7Brew visits, NYC ambiguity and notification delivery. Legacy inbox/capture ownership remains unresolved. Session save acknowledgements are not durable exactly-once transactions; already-dispatched helpers can complete after account/focus change. Rating helper account ownership review is next.
- Rollback this UI/test/report commit as a coherent unit; no schema/native/configuration changes. Existing diary data retained. Earlier LIVE cron pause remains separately documented; no app deployment in this batch.

## Rating account boundary — 2026-09-30
- rateVisit now captures/verifies initiating account and authorization, filters by user_id plus visit ID, sets explicit initiating bearer and rejects stale completion before personal-cache invalidation. Independent actualSDK token-provider await verifies account replacement cannot substitute the new bearer; already-entered request can still dispatch under original account.
- Main14author+8independent realSDK2.110.7 synthetic transport controls pass; sourcehash matches reviewed candidate. Main190suites/2349tests pass,1skip; TypeScriptpass. No live user/database calls. Official update documentation checked; changelog markdown fetch unsupported. Installed SDK behavior tested directly.
- LIMITS: Promise<void> and legacy missing-column tolerance unchanged; no affected-row/durable-rating claim. RLS still required; no live RLS proof. Optional rating failure does not remove a saved diary visit. Does not fix original ownership of global inbox/capture or cancel sent requests.
- Rollback this helper/tests/reports commit together; no schema/native/config changes or deployment.

## Passive onboarding disclosure — 2026-09-30
- Two JS onboarding screens now distinguish optional background suggestions from confirmed diary entries, qualify missed/wrong stops and reminder delivery, describe pre-confirmation lookup/sync and actual deletion controls, and make dish details optional. Independent review preserved documented no-sale/no-ad commitments rather than removing them for lack of code proof. No claim of audited business compliance.
- Main exact correctedhashes match independent review; TypeScriptpass. Copy-only JSX: no handler/control/nativeconfig changes; full190suite2349test run from preceding rating batch not rerun for prose. No device layout/VoiceOver signoff.
- app.json/nativepermissionstrings proposal remains unapplied for separate release compatibility review. Hostedpolicy/landing untouched. No live calls/deployment. Rollback the two-screen/docs commit together.

## Raw passive queue serialization — 2026-10-07 UTC
- Same-runtime drain and explicitdebugclear now share invocation order across native snapshot/strictread/merge/save/ack. Prevents older concurrent drain from overwriting a distinctnew observation already acknowledged natively, or resurrecting queue afterclear. Rejections reach theircaller whiletail recovers.
- Main reviewedcapture/unchangedrunnerhashes match; independent59focusedcontrols included7additionaladversarialcases, exactoriginal6fail/8pass. Main196suites/2407tests pass,1skip; TypeScriptpass on currenttree including preserved externalDM/profilework. No live/native calls.
- LIMITS: sameIDnewerpayload still vulnerable to ID-wideack; ownerlessqueue/accountprovenance, crossruntime/durabletransaction and nativeprotocol remain unresolved. No thresholds/newlookup/retry/cap changes. Preserved previouslylost observations may reach existingpaidresolution; zeroaggregatecostimpact NOT proven, no deployment performed.
- Rollback helper/two testfiles/reports coherently; preservequeue data and unrelatedcommits. Nativeproposal remains scratch/uncompiled, not integrated.
