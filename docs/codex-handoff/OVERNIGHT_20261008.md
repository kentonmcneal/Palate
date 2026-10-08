# Overnight reliability work — October 8, 2026

COMMITTED with this report: search and nearby response envelopes must contain an actual places array and, when supplied, a boolean degraded flag. Malformed success payloads now produce temporarily_unavailable instead of false successful empty results (search) or invalid arrays (nearby). Valid empty results and cached/degraded results remain unchanged. No extra request or automatic retry was added. Individual restaurant-field validation remains outside this narrow change.

RUN: 14 malformed-response regression cases failed before implementation; all22 new response scenarios pass afterward. Five focused suites/46 tests pass, plus mobile TypeScript. Tests use mocked transports only. No paid call, migration, deployment, subscription, budget or server_push change in this batch.

Limits: local code only, not shipped to devices. The new cases cover the shared loader boundary, not an on-device journey. Existing cost releases remain separate: places-proxy37 and disabled daily/monthly Google admission; AI enrichment disabled. Do not assume these local mobile changes are deployed.

Next priorities: restaurant detail asynchronous loading ownership; preserve visible free local suggestions across wider-search failure; review request/cache coalescing without sharing private account state; core passive capture/device issues remain subject to existing native and user-account constraints.
