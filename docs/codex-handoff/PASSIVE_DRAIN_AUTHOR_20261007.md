# First JS-only passive reconciliation slice — READY for independent review

WORKING TREE / scratch proposal. RAW_QUEUE_SERIALIZATION.patch modifies only mobile/lib/passive-capture.ts and adds one actual-source Jest regression. No repository edits, native assumptions, services, installs, permissions, paid calls or deployment. Read-only patch application check passes.

## Concrete data-loss reproduction

Two callers can drain concurrently: the runner serializes its own invocations, but debug Refresh calls drainNativeVisits directly outside that runner lock.

1. Drain A snapshots native observation a, reads an empty JS queue, and pauses its write of [a].
2. Native observation b arrives. Drain B snapshots [a,b], also reads the empty queue, writes [a,b], and acknowledges both native IDs.
3. A resumes and writes its older [a] snapshot. Native b has already been cleared and b is now absent from JS too.

This is a distinct-ID race within the current UUID/ID contract, not a hypothetical revised native payload. The first regression executes actual drainNativeVisits with explicitly deferred storage, normal snapshot native reads and ID-based acknowledgements. Original source loses b. Original source also lets an in-flight older drain resurrect the queue after an explicit debug clear.

## Bounded correction

All raw JS queue mutations share one same-runtime promise queue. A drain takes its native snapshot and strictly reads/merges/saves/acknowledges while holding that slot. The next drain reads after the earlier operation finishes. Explicit clearQueuedVisits participates in the same invocation order, so an earlier write cannot undo that clear. Rejections release the slot for later recovery; they are still reported to the initiating caller.

No change to payloads, native signatures, merge-by-ID policy, processed IDs, retry attempts/budgets, caps, qualification, resolution or notifications. No previously processed observation is reopened. No guessed revision or capture-account assignment is introduced. Debug clear remains intentionally destructive to the JS queue, with deterministic ordering; it does not become a cancellation or native clear operation.

## Executed evidence

BASELINE.log: seven new controls run against original source — three fail/four pass. Failing cases are lost distinct observation, older-write resurrection after clear, and the runner control detecting that b never survived to processing. These are not three independent reconciliation mechanisms.

FIXED.log: **52/52 tests across five suites pass**, including the seven new actual-source controls plus existing storage recovery, independent storage, admission and retry suites. Tests use installed Palate Jest, actual passive-capture/passive-runner code, synthetic AsyncStorage/native boundaries and mocked resolver/notification calls. No paid/live request.

New controls cover concurrent drains, explicit clear ordering, failed first write followed by successful queued recovery, save-before-ack ordering, failed native acknowledgement with idempotent JS recovery, corrupt raw storage preservation, and actual runner processing each preserved unique ID once with no replay of processed IDs.

The resolver spy is never called by draining. After preserving a and b, the actual runner calls it twice; supplying the same processed IDs again calls it zero additional times. No new retry/admission path is introduced. No full-app typecheck/build or native execution is claimed for this small slice. HASHES.json binds the exact inputs and patch.

## Spend precision

The fix cannot justify a literal “total spend never increases” promise: an observation previously destroyed can now reach its already-authorized normal processing, including an existing budgeted lookup. The verified narrower property is **no lookup inside draining, no processed-ID replay, no added retry, no cap/flag relaxation, no new spending path**. If zero additional processing of recovered observations is required, retaining them would need a separately designed quarantine workflow; this patch does not silently invent one.

## Remaining limits

- One module instance only; not a cross-process or native/JS transaction. An unresolved storage promise blocks later mutations, retaining native evidence rather than releasing the lock and allowing another unsafe writer. No timeout is added.
- Same-ID newer native records arriving during the JS save can still be erased by ID-wide clear. JS cannot close that race without native exact-event/revision acknowledgement. This patch expressly does not claim it does.
- Existing conflicting/duplicate same-ID payload handling remains unchanged. No last-writer-wins revision inference. Processed-ID suppression, early-away completion loss and old retry payload precedence remain as previously reproduced.
- Existing legacy ownerless queue/account-isolation limitations remain. Serialization is not ownership. No queue deletion/migration/relabeling is introduced; explicit debug clear keeps its existing purpose.
- Another runtime or writer bypassing this helper is outside the promise queue. Source inspection found this module's drain and explicit clear as the raw-key mutation sites; future writers must use the same queue.
- Successful AsyncStorage acknowledgement is the existing API contract, not a new fsync/durable transaction guarantee. Native clear failure retains the JS copy; retry merges by the existing IDs.

## Integration

Independently review before main applies RAW_QUEUE_SERIALIZATION.patch. From mobile run installed Jest with --runInBand --watchman=false for passive-drain-serialization.test.ts, passive-storage-recovery.test.ts, passive-storage-independent.test.ts, passive-admission.test.ts and passive-retry.test.ts under lib/__tests__. Main should run its normal integration/type gates. No native build/runtime bump is needed for these JS changes; that does not authorize a release or solve the pending native protocol.
