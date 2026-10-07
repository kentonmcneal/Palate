# Cost optimization — 2026-10-07

## Deployed, spending still disabled

LIVE: Applied `20261007184316_google_monthly_ceiling` and deployed places-proxy version 37. Retrieved all eight deployed files and matched them byte-for-byte against the release payload. Unauthenticated POST returned the handler's own HTTP 401 `missing auth`; this verifies module startup, not authenticated mobile behavior.

Routine details now use Place Details Enterprise ($0.020/request before free allowance), retaining identity, address, location, types, price, rating, opening hours and business status. They no longer fetch reviews/editorial/atmosphere fields ($0.025/request) or automatically call AI classification. The response uses the row returned by the database upsert so existing enrichment protected by the storage trigger survives. A missing/failed write returns the fetched result with `cache_write_confirmed:false` rather than pretending the cache succeeded.

No capture timing, visit history, social signals, recommendation scoring or mobile screens changed. INFERENCE: core field compatibility is supported by source and offline tests; no physical-device validation was performed. New places may have less optional vibe/occasion enrichment until a separately approved enrichment path runs. Existing Google-content retention requirements still apply; this change does not extend retention.

The central database reservation now enforces a monthly gross-cost ceiling alongside the existing daily ceiling. All existing Google spenders use that RPC, so they receive this restriction without changing their HTTP interface. Rich details are separately disabled. Unknown rates, forged dates, missing opening reconciliation, cap mismatch and exhausted caps fail closed. Policy and counters cannot be edited by service_role, anon or authenticated. The policy row lock serializes admissions. Failed/uncertain attempts can consume capacity conservatively; no refund is inferred.

The monthly window is UTC admission time, not Google's invoice timezone. Opening usage must be reconciled explicitly for that month; a new month denies admission until renewed. Free credits/discounts are not subtracted from the app's reservations. This is an application ceiling, not a billing-account-wide guarantee against other keys/projects or price changes.

## Verification

COMMITTED (this release): 27 in-memory PostgreSQL monthly/ACL assertions passed. Actual details handler with synthetic Google/database transports passed cheaper-field, no-AI, retained-enrichment, failed-write, cached fallback and empty fallback controls. Google field/pricing and reservation Jest tests: 2 suites / 18 tests passed. Mobile TypeScript passed. Full offline LLM admission suite passed, including 50 handler, 16 confirmation and 42 adversarial controls plus source/operator/type guards. Optional classifier coverage now invokes that helper explicitly; routine details separately prove zero AI calls even when AI policy is enabled in the synthetic database.

LIVE: Executed denied service-role admission on the disabled policy; exercised the positive reservation branch and monthly exhaustion with temporary policy values inside one transaction; proved direct internal reservation access denied; rolled back everything. Post-rollback daily/monthly caps are zero, opening usage is null, atmosphere is false, and monthly reservation table is empty. No Google or AI calls were made by verification. This is not a multi-connection concurrency stress test.

## Activation still requires dollar approval

Google daily and monthly policies remain zero. All four AI policy scopes remain disabled. AI cuisine cron is inactive; the bulk review cron is absent. Retention-pruning job remains active.

Fresh Google lookups can remain unavailable while the zero policy is active. Cached restaurants and saved user data are retained, but that is not full fresh-search functionality. User was asked whether to approve up to $10 before tax for the remainder of October for essential Google lookups; optional reviews and AI remain off. Do not interpret no answer as approval. Before enabling, reconcile October usage at the billing-account level, account for known prior reservations conservatively, and ensure other keys/projects are not consuming the same allowance. Do not guess opening usage from a $0 invoice. The local October meter records 105 attempts and $3.36 gross; valuing all 105 at the highest current caller rate ($0.035) gives $3.675. That is a conservative bound for these recorded attempts, not proof that all account usage was metered.

## Expected bills (estimate, not invoices)

- Google: target $0 within free monthly allowances; no new paid-request admission under current disabled policy. Delayed charges for prior usage remain possible. Current published Enterprise details, Text Search and Nearby Search each have 1,000 free monthly requests per SKU, then $20/$35/$35 per 1,000 respectively. Do not promise unlimited free growth.
- Supabase: Free plan verified again on 2026-10-07, $0 within its limits. Pro starts at $25/month if later needed; not enabled by this release.
- Expo: previously verified Starter; published $19/month, included build/update allowances. Extra usage can cost more; no plan change or build performed here. Current renewal date/account usage needs a fresh billing read for an exact next-invoice forecast.
- Apple Developer: $99/year at renewal (about $8.25/month annualized), not a new monthly charge. Exact renewal date not verified.
- Domain: renewal date/amount unverified.
- ChatGPT/Claude development subscriptions: separate from Palate runtime. Earlier $109.75/$114.82 charges remain unattributed without provider receipts/account billing. Do not conflate them with the Google invoice.

Planning baseline: approximately $19/month plus $99/year Apple, domain and any development subscriptions, assuming Google remains in free allowances, Supabase remains Free, and no Expo overages. Around $27.25/month when Apple is annualized, before those unknowns/tax. A later Supabase Pro upgrade would add at least $25/month; it is not needed for this release.

Sources checked 2026-10-07:
- https://developers.google.com/maps/billing-and-pricing/pricing
- https://docs.expo.dev/billing/faq/
- https://supabase.com/pricing
- https://developer.apple.com/programs/enroll/
