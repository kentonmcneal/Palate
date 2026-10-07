# Independent raw passive queue review — APPROVED, bounded scope

**WORKING TREE / scratch executed evidence.** No blocking correctness defect found in Laplace's exact `RAW_QUEUE_SERIALIZATION.patch`. Approve only the same-module JS raw-queue serialization change and its tests. This is not approval of native completion reconciliation, deployment, capture-account isolation, or a zero-total-spend claim.

Read current governing AGENTS/CLAUDE instructions, handoff/current worklog context, actual passive-capture and passive-runner, debug drain/clear callers, native TypeScript interface and Swift clear implementation. Repo HEAD at review: `4c9fa07eb59f4ecc4f719f7ca6905059e7dc09d5`. Current capture and runner hashes match the author's recorded baseline. Candidate source hash exactly matches the reviewed author's source. Read-only patch application check passes against current main.

## Correctness assessment

**WORKING TREE, actual-source local controls:** withRawQueue enqueues the complete native snapshot → strict JS read → merge → save → ID acknowledgement operation. Clear uses the same tail, so drain/clear/drain observes invocation order. Each caller receives its own `result`, while only the private tail swallows rejection to permit later operations. A failed read or write cannot authorize native acknowledgement. A failed clear rejects the clear caller and does not turn the next drain into a failure or erase its previous durable queue. A synchronous native snapshot throw becomes a rejected promise and releases the queue normally.

There is no nested use of withRawQueue from its locked implementation; readQueuedVisits does not acquire the queue, so this patch introduces no recursive-lock deadlock. A never-settling storage operation still stalls later mutations; that limitation is intentional and documented, not proof of progress under unavailable storage.

**WORKING TREE, source comparison:** only drain wrapping and clear serialization change application code. Native functions remain synchronous getPendingVisits() and clearVisits(ids); payload, IDs, platform code, opt-in/flag gates, processed-ID policy, retry limits and resolution remain unchanged. The runner already guards its own runs, but debug Refresh drains outside that runner guard; serializing only runner invocations was insufficient. Search found raw queue writes in drain and clear, both covered by the new tail.

**WORKING TREE, spend scope:** drains do not call the resolver; the unchanged actual runner processes preserved distinct IDs through its existing admission path and does not replay the tested processed IDs. No new endpoint, resolution path, retry allowance, cap or native contract is introduced. Previously lost legitimate records can now reach existing potentially paid resolution, so aggregate spend may increase relative to a lossy baseline. This review does not assert zero extra billable work, production budget availability, or global exactly-once processing.

## Independently executed results

Installed Palate Jest, copied actual capture/runner, synthetic deferred AsyncStorage/native boundaries; resolver/notification/analytics/flags mocked. No native call, live service, dependency installation or repository edit.

- Candidate: **59/59 tests, 6/6 suites pass**. Includes author's seven, existing 45 storage/admission/retry controls, and seven independently authored controls below.
- Exact original capture source: **6 fail / 8 pass among the 14 author+independent controls**. Author baseline reproduced three failures; independent baseline adds three red cases. Failures are assertions, not import/time-out failures.
- Full app typecheck/build was not rerun by this review; main integration gates remain appropriate.

| Independent control | Original | Candidate |
|---|---|---|
| Deferred clear holds its slot; later drain does not snapshot/read old queue before deletion | FAIL | PASS |
| Failed clear rejects only its caller; waiting drain retains old + native records | PASS | PASS |
| Deferred failed strict read blocks later native acknowledgement; next drain recovers both IDs | FAIL | PASS |
| Synchronous native snapshot error rejects its own promise; next drain recovers | PASS | PASS |
| Drain → clear → drain returns ordered snapshots and preserves later distinct native ID | FAIL | PASS |
| Failed save → clear leaves native recoverable; later drain succeeds without resolving | PASS | PASS |
| Same-ID newer native payload during save is still erased by ID-wide acknowledgement (explicit limitation control) | PASS | PASS |

The final row asserts the known limitation, not successful reconciliation. The remaining controls test queue and error ownership rather than authentication ownership.

## Limits and integration notes

- **COMMITTED source / INFERENCE about device effects:** Swift clearVisits uses `try?` for native file reading/writing and returns a count without propagating all persistence errors. A mocked thrown acknowledgement failure tests JS rejection recovery, not native fsync or file failure reporting. Failure to clear can replay a native record; existing ID merge/processed bookkeeping suppresses the ordinary repeated-ID case. No native transaction proof is claimed.
- **WORKING TREE limitation control:** a newer observation sharing an ID during JS persistence remains vulnerable to ID-wide native clear. Fixing that requires a separately validated native protocol; this patch makes no inferred revision contract.
- Clear is explicit JS deletion, not cancellation of an already-returned runner snapshot, retry queue, native records, or already-issued resolution. A subsequent debug refresh can drain still-pending native records again. This is existing behavior, not a newly promised global erase.
- One module instance only. Cross-runtime races, ownerless legacy captures, account boundaries, processed-ID retention limits and existing retry bookkeeping failures remain separate problems.
- getQueuedVisits remains a best-effort display read outside the mutation queue. This patch does not promise a linearizable debug read or fix overlapping UI refresh publication.

No corrective application patch is necessary. `INDEPENDENT_TESTS.patch` optionally adds the seven local regression controls without modifying Laplace's source patch. `HASHES.json` pins reviewed source, original proposal, tests and report. `CANDIDATE.log` / `BASELINE.log` contain executed evidence.
