import { getInboxReadResult } from "./passive-confirm";
import { assertAccountWriteSession, type AccountWriteSession } from "./account-write";

/** Stored detection time, never a route timestamp or the time of confirmation. */
export async function confirmationTime(
  inboxId: string | undefined,
  originalPlaceId: string,
  selectedPlaceId: string,
  session: AccountWriteSession,
): Promise<Date> {
  assertAccountWriteSession(session);
  if (!inboxId) throw new Error("The original stop is unavailable. Add this visit manually, then edit its date in visit details.");
  const result = await getInboxReadResult();
  assertAccountWriteSession(session);
  if (result.status === "unavailable") throw new Error("Couldn’t read the original stop. Please try again.");
  const entry = result.entries.find(e => e.id === inboxId && e.place_id === originalPlaceId);
  if (!entry) throw new Error("The original stop is unavailable. Add this visit manually, then edit its date in visit details.");
  if (selectedPlaceId !== entry.place_id && !entry.alternates.some(p => p.google_place_id === selectedPlaceId)) {
    throw new Error("This restaurant no longer matches the original stop. Reopen the stop and try again.");
  }
  const time = entry.detectedAt;
  if (!Number.isFinite(time) || time <= 0 || time > Date.now() || !Number.isFinite(new Date(time).getTime())) {
    throw new Error("The original stop’s date is unavailable. Add this visit manually, then edit its date in visit details.");
  }
  return new Date(time);
}
