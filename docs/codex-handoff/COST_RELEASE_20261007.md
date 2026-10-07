# Palate cost-control release — 2026-10-07

## LIVE outcome

Applied migration `20261007133253_enforce_provider_spending_policies` to Palate (`oxzsspbojeyeelbjqjdx`). The locally generated filename was reconciled to the actual version returned by the management migration registry; no history repair was performed.

Deployed and retrieved byte-for-byte matching function files:

| Function | Before | After |
| --- | --- | --- |
| places-proxy | 35 | 36 |
| featured-lists-refresh | 25 | 26 |
| reclassify | 11 | 12 |
| classify-cuisine-backfill | 7 | 8 |

The old deployed Google helper fetched before metering. The replacement reserves before fetching, refuses uncertain reservations, and uses the reviewed Enterprise prices. The database owns the authoritative Google cap and rejects differently configured workers. The AI routes now use reserve/confirm/settle admission instead of direct SDK dispatch.

**Current operating state:** Google policy cap is 0; all four AI policy scopes are disabled with zero limits and unknown opening liabilities. Job 14 `llm_cuisine_backfill` remains paused. No paid provider test was invoked. No subscription or infrastructure was provisioned. The organization was verified on the free plan.

The user has been asked to choose the ongoing budget. No response had arrived at this checkpoint. Do not infer approval for $5/day from the helper's existing environment default. New paid operations remain disabled until a budget is explicitly chosen and enablement checks are completed.

## Verification

- LIVE: service-role invocation of `bump_google_spend` refused with 42501; `reserve_llm_v1` returned not admitted. Test transaction rolled back. AI reservation count remained zero.
- LIVE: actual PostgREST requests using the publishable key returned HTTP401 / SQL42501 for both Google and AI admission, verifying schema-cache visibility and anonymous denial. SQL role checks also confirm anon/authenticated cannot execute Google/AI admission; service_role can execute guarded routines but cannot call the Google internal routine or update the Google policy.
- LIVE: no OID-bound dependents or other stored routine references to `bump_google_spend` found; existing owner is postgres, with no app-role memberships found. Existing reservation implementation matched migration 0179.
- LIVE: all four deployed functions booted and returned their own application responses to empty unauthenticated POSTs: places 401 missing auth, featured lists 400 unknown_action, reclassify 401 unauthorized, classifier 401 unauthorized. These are boot/auth checks, not paid success-path tests.
- LIVE source inventory: inspected all 14 deployed functions. Paid Places routes are the three updated Google functions. AI provider dispatch is in the two updated AI functions (places-proxy overlaps). Gmail retains its IDs-only Places call; receipt ingest is local parsing. The remaining functions use Expo push or no relevant provider transport.
- LOCAL EXECUTION: Google policy 21 cases and independent permission/compatibility 11 groups passed. Full AI suite passed (13 bypass controls, 2 operator controls, type check, 50 handler cases, 16 confirmation cases, 42 adversarial cases). All external transports mocked.
- LOCAL EXECUTION: `scripts/security-sql/policy/release.test.cjs` applies the exact combined numbered migration, invokes disabled policies as service_role, proves named-role denials and unchanged empty Google counters.
- Security advisors: new private policy/ledger tables intentionally have RLS enabled with no client policy and revoked grants. Existing unrelated view/search-path findings remain; no broad security remediation was included in this cost release.

## Product effect

Paid fresh Google lookups and AI enrichment are currently unavailable. Cached nearby/detail responses remain available through existing fallback paths; uncached details can return 503 and text search can return an empty degraded response. This release must not be described as preserving all discovery functionality while paid calls are disabled. Saved visits and catalogue data were not deleted.

## Remaining before paid enablement / complete billing closure

1. Obtain the user's explicit ongoing budget. Keep the database policy disabled until then.
2. Verify worker environment caps match the intended database cap. Reconcile cutover usage and any in-flight old requests; do not reset historical counters.
3. For a positive Google cap, verify genuine multi-session policy-update/admission contention. Embedded tests alone do not prove it. For AI enablement, reconcile opening liabilities and verify provider tariff/model assumptions, positive admission/confirmation contracts and concurrency before enabling any policy.
4. Provider invoices and account-wide keys/quotas were not accessible through these database tools. Database reservations are not invoice reconciliation; historical charges, non-Palate keys, other accounts and platform subscriptions are outside this verified containment claim.
5. Best-effort alert delivery has not been verified on a physical device. Paid requests admitted by old workers before rollout cannot be recalled.

## Rollback

Prefer keeping both policies disabled and repairing forward. Restoring the old function bundles reinstates fetch-before-meter Google behavior and direct AI dispatch; do not roll them back merely to restore paid service. The migration preserves the old Google implementation privately, with direct execution revoked. Do not drop policy tables, reset counters, or reactivate the AI cron as an automatic rollback.

The deployed pre-release bundles and test outputs were preserved in the task workspace under `work/live-before` and `work/evidence`. The source safeguards were already committed at the release base `38e45bd`; this release adds the numbered migration, exact migration regression, and deployment record.

Advisor references: [intentional RLS with no client policies](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), [existing security-definer views](https://supabase.com/docs/guides/database/database-linter?lint=0010_security_definer_view), [existing mutable search paths](https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable).
