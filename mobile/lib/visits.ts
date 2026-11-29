import { supabase } from "./supabase";
import { signedVisitPhoto, signedVisitPhotos } from "./storage-urls";
import { getRestaurantIdByPlaceId, type Restaurant } from "./places";
import {
  accountWriteSession, accountWriteAuthorization, requireAccountWriteUser,
  assertAccountWriteSession, isAccountWriteSession, type AccountWriteSession,
} from "./account-write";
import { triggerHapticSuccess } from "./haptics";
import { invalidatePersonalSignal } from "./personal-signal";
import { captureError } from "./observability";

export type Visit = {
  id: string;
  user_id: string;
  restaurant_id: string;
  visited_at: string;
  meal_type: "breakfast" | "lunch" | "dinner" | "snack" | "unknown";
  detection_source: "auto" | "manual";
  confirmed_by_user: boolean;
  notes: string | null;
  photo_url: string | null;
  overall_rating: "loved" | "ok" | "not_for_me" | null;
  /** Whether this visit appears on the profile. The ledger is always complete. */
  is_public?: boolean;
  restaurant?: Restaurant;
};

function mealTypeFor(date: Date): Visit["meal_type"] {
  const h = date.getHours();
  if (h >= 5 && h < 11) return "breakfast";
  if (h >= 11 && h < 15) return "lunch";
  if (h >= 17 && h < 22) return "dinner";
  return "snack";
}

// Time-of-day buckets per spec. Distinct from `meal_type` (the legacy enum
// column) so Insights can answer "afternoon coffee runs?" / "late-night
// kebab habit?" without ambiguity. Boundaries are inclusive on the start.
export type TimeOfDayBucket =
  | "breakfast"   // 05:00 – 10:59
  | "lunch"       // 11:00 – 14:59
  | "afternoon"   // 15:00 – 16:59
  | "dinner"      // 17:00 – 21:59
  | "lateNight";  // 22:00 – 04:59

const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export function timeOfDayBucket(date: Date): TimeOfDayBucket {
  const h = date.getHours();
  if (h >= 5 && h < 11) return "breakfast";
  if (h >= 11 && h < 15) return "lunch";
  if (h >= 15 && h < 17) return "afternoon";
  if (h >= 17 && h < 22) return "dinner";
  return "lateNight";
}

/**
 * Build the canonical time metadata stored on every new visit. All fields are
 * computed in the user's LOCAL timezone — visited_at stays UTC for queries
 * across timezones, the local_* fields preserve "what time it felt like" for
 * the user when Wrapped runs.
 */
export function buildVisitTimeMeta(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const localDate = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const localTime = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return {
    visited_at: date.toISOString(),
    local_date: localDate,
    local_time: localTime,
    hour_of_day: date.getHours(),
    day_of_week: DOW[date.getDay()],
    time_of_day_bucket: timeOfDayBucket(date),
  };
}

export type SaveVisitResult = Visit & {
  isFirstVisit: boolean;
  totalVisits: number;
};

const VISITS_BEFORE_WRAPPED = 3;

export function visitsToWrapped(currentTotal: number): number {
  return Math.max(0, VISITS_BEFORE_WRAPPED - currentTotal);
}

/** Micro-reward copy for the save toast. */
export function rewardCopy(totalVisits: number): { title: string; message: string } {
  if (totalVisits === 1) {
    return {
      title: "+1 data point",
      message: "We're starting to learn your patterns. Two more visits to unlock your first Weekly Palate.",
    };
  }
  if (totalVisits === 2) {
    return {
      title: "+1 data point",
      message: "One more visit and your first Weekly Palate unlocks.",
    };
  }
  if (totalVisits === VISITS_BEFORE_WRAPPED) {
    return {
      title: "Your Weekly Palate is ready",
      message: "Open the Wrapped tab to see what your week is starting to say.",
    };
  }
  return {
    title: "+1 data point",
    message: "Each visit sharpens your Palate.",
  };
}

// Maximum time separation at the same restaurant treated as the "same session"
// rather than a new visit. Stops double-logging when a user taps Save twice
// or auto-detect re-fires within the same meal.
const VISIT_DEDUP_WINDOW_HOURS = 4;

// A missing/invalid exact count is unavailable evidence, not a first visit.
function requireVisitCount(count: number | null): number {
  if (count === null || !Number.isSafeInteger(count) || count < 0) {
    throw new Error("Visit count is unavailable. Please try again.");
  }
  return count;
}

export async function saveVisit(opts: {
  googlePlaceId: string;
  visitedAt?: Date;
  source: "auto" | "manual";
  notes?: string;
}): Promise<SaveVisitResult> {
  // Capture before any await; A -> B -> A is a different generation too.
  const token = accountWriteSession();
  if (!token.accountId) throw new Error("Not signed in");
  const userId = await requireAccountWriteUser(token);
  const authorization = await accountWriteAuthorization(token);
  assertAccountWriteSession(token);
  const restaurantId = await getRestaurantIdByPlaceId(opts.googlePlaceId);
  assertAccountWriteSession(token);
  const visitedAt = opts.visitedAt ?? new Date();

  // Dedup: if the user already logged this restaurant within the window,
  // return that existing row instead of creating a duplicate.
  const dedupCutoff = new Date(visitedAt.getTime() - VISIT_DEDUP_WINDOW_HOURS * 3_600_000);
  const dedupEnd = new Date(visitedAt.getTime() + VISIT_DEDUP_WINDOW_HOURS * 3_600_000);
  const { data: existing, error: dedupError } = await supabase
    .from("visits")
    .select("*")
    .eq("user_id", userId)
    .eq("restaurant_id", restaurantId)
    .gte("visited_at", dedupCutoff.toISOString())
    // Backdated visits must not match an unrelated visit days later.
    .lte("visited_at", dedupEnd.toISOString())
    .order("visited_at", { ascending: false })
    .limit(1)
    .maybeSingle().setHeader("Authorization", authorization);
  assertAccountWriteSession(token);

  if (dedupError) throw dedupError;

  if (existing) {
    const { count, error: countError } = await supabase
      .from("visits")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId).setHeader("Authorization", authorization);
    assertAccountWriteSession(token);
    if (countError) throw countError;
    const totalVisits = requireVisitCount(count);
    return {
      ...(existing as Visit),
      isFirstVisit: false,
      totalVisits,
    };
  }

  const { count: priorCount, error: countError } = await supabase
    .from("visits")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId).setHeader("Authorization", authorization);
  assertAccountWriteSession(token);

  if (countError) throw countError;
  const verifiedPriorCount = requireVisitCount(priorCount);

  const meta = buildVisitTimeMeta(visitedAt);
  const insertPayload: Record<string, unknown> = {
    user_id: userId,
    restaurant_id: restaurantId,
    visited_at: meta.visited_at,
    meal_type: mealTypeFor(visitedAt),
    detection_source: opts.source,
    confirmed_by_user: true,
    notes: opts.notes ?? null,
    local_date: meta.local_date,
    local_time: meta.local_time,
    hour_of_day: meta.hour_of_day,
    day_of_week: meta.day_of_week,
    time_of_day_bucket: meta.time_of_day_bucket,
  };

  let { data, error } = await supabase
    .from("visits")
    .insert(insertPayload)
    .select("*")
    .single().setHeader("Authorization", authorization);
  assertAccountWriteSession(token);

  // Graceful degradation: if the migration hasn't been applied yet, retry
  // without the new columns so the app keeps working in the meantime.
  if (error && /column .* does not exist/i.test(error.message)) {
    const fallback = {
      user_id: insertPayload.user_id,
      restaurant_id: insertPayload.restaurant_id,
      visited_at: insertPayload.visited_at,
      meal_type: insertPayload.meal_type,
      detection_source: insertPayload.detection_source,
      confirmed_by_user: insertPayload.confirmed_by_user,
      notes: insertPayload.notes,
    };
    const retry = await supabase.from("visits").insert(fallback).select("*").single().setHeader("Authorization", authorization);
    assertAccountWriteSession(token);
    data = retry.data;
    error = retry.error;
  }

  if (error) throw error;
  const total = verifiedPriorCount + 1;
  void trackVisitWrite(token, authorization, "visit_logged", { source: opts.source, visit_total: total });
  void triggerHapticSuccess();
  // Invalidate the personal-signal cache so the next recs / scoring pass sees
  // the new visit (anti-staleness + friend signal stay accurate in real time).
  try { invalidatePersonalSignal(); } catch {}

  // Quietly drop a feed event so friends see "Kenton visited an American spot."
  // No push notification — visit events are passive, not real-time.
  // Only announce a visit that is actually public. The flag defaults true, so
  // this is a no-op today — it matters the moment defaultVisitVisibility is
  // wired, and wiring it later without this would publish hidden visits.
  if ((data as { is_public?: boolean }).is_public !== false) {
    void emitVisitFeedEvent(token, authorization, userId, restaurantId, opts.googlePlaceId, (data as { id: string }).id);
  }

  return { ...(data as Visit), isFirstVisit: total === 1, totalVisits: total };
}

async function emitVisitFeedEvent(
  token: AccountWriteSession,
  authorization: string,
  userId: string,
  restaurantId: string,
  googlePlaceId: string,
  visitId?: string,
) {
  try {
    assertAccountWriteSession(token);
    const { data: rest } = await supabase
      .from("restaurants_resolved")
      .select("name, cuisine_type:resolved_cuisine_type, neighborhood")
      .eq("id", restaurantId)
      .maybeSingle().setHeader("Authorization", authorization);
    assertAccountWriteSession(token);
    if (!rest) return;
    const { data: created } = await supabase.from("feed_events").insert({
      user_id: userId,
      kind: "visit_logged",
      // Linked so hiding or deleting the visit can retract this post. Matching
      // on payload and timestamp would be a guess that retracts the wrong one.
      visit_id: visitId ?? null,
      payload: {
        restaurant_name: rest.name,
        cuisine: rest.cuisine_type,
        neighborhood: rest.neighborhood,
        google_place_id: googlePlaceId,
      },
    }).select("id").single().setHeader("Authorization", authorization);
    assertAccountWriteSession(token);

    // Friends are told by the database, not from here. visits_enqueue_friend_push
    // fires on the visit insert above and writes one push_outbox row per
    // accepted friend, which send-push drains on a schedule with quiet hours,
    // dedupe and a daily cap. A direct notify-feed-post call from here sent a
    // second, uncapped push for the same meal the moment that drain was turned
    // on, so it is gone. `created` is kept only so the feed row exists.
    void created;
  } catch {
    // silent — feed event is best-effort
  }
}

export async function recentVisits(limit = 20) {
  const { data, error } = await supabase
    .from("visits")
    .select(`
      id, user_id, restaurant_id, visited_at, meal_type, detection_source,
      confirmed_by_user, notes, photo_url, is_public,
      restaurant:restaurants (
        id, name, chain_name, address, primary_type, google_place_id,
        cuisine_type, rating, price_level, user_rating_count
      )
    `)
    .order("visited_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  // Sign the photo paths before anybody tries to render one. visit-photos is
  // private as of 0167, so photo_url holds a PATH — every consumer of this
  // function puts it straight into an <Image source={{uri}}>, and a path is
  // not a URL. Signing here rather than at each render site means a screen
  // added later cannot forget.
  const rows = (data ?? []) as unknown as Visit[];
  const signed = await signedVisitPhotos(rows.map((v) => v.photo_url));
  return rows.map((v, i) => ({ ...v, photo_url: signed[i] }));
}

// ----------------------------------------------------------------------------
// Edit + photo
// ----------------------------------------------------------------------------

export async function updateVisit(
  id: string,
  patch: { googlePlaceId?: string; visitedAt?: Date; notes?: string | null },
): Promise<void> {
  const update: Record<string, unknown> = {};
  if (patch.visitedAt) {
    const meta = buildVisitTimeMeta(patch.visitedAt);
    update.visited_at = meta.visited_at;
    update.meal_type = mealTypeFor(patch.visitedAt);
    update.local_date = meta.local_date;
    update.local_time = meta.local_time;
    update.hour_of_day = meta.hour_of_day;
    update.day_of_week = meta.day_of_week;
    update.time_of_day_bucket = meta.time_of_day_bucket;
  }
  if (patch.notes !== undefined) update.notes = patch.notes;
  if (patch.googlePlaceId) {
    update.restaurant_id = await getRestaurantIdByPlaceId(patch.googlePlaceId);
  }
  if (Object.keys(update).length === 0) return;
  const { error } = await supabase.from("visits").update(update).eq("id", id);
  if (error && /column .* does not exist/i.test(error.message)) {
    // Pre-migration fallback — strip the new fields and retry.
    const legacy: Record<string, unknown> = {};
    for (const k of ["visited_at", "meal_type", "notes", "restaurant_id"]) {
      if (k in update) legacy[k] = update[k];
    }
    if (Object.keys(legacy).length === 0) return;
    const retry = await supabase.from("visits").update(legacy).eq("id", id);
    if (retry.error) throw retry.error;
    return;
  }
  if (error) throw error;
}

// Overall "how was this place" reaction for a visit — independent of any
// specific dish. Used when someone taps Loved / OK / Not for me without naming
// a dish. Idempotent (a plain column update), so re-tapping just overwrites.
export async function rateVisit(
  visitId: string,
  rating: "loved" | "ok" | "not_for_me",
): Promise<void> {
  const token = accountWriteSession();
  const userId = await requireAccountWriteUser(token);
  const authorization = await accountWriteAuthorization(token);
  assertAccountWriteSession(token);
  const { error } = await supabase
    .from("visits")
    .update({ overall_rating: rating })
    .eq("id", visitId)
    .eq("user_id", userId)
    .setHeader("Authorization", authorization);
  assertAccountWriteSession(token);
  // Tolerate the column not existing yet (JS shipped ahead of the migration) —
  // never crash the rating flow over it.
  if (error && !/column .* does not exist/i.test(error.message)) throw error;
  // The next scoring pass should reflect this reaction — bust the cache.
  invalidatePersonalSignal();
}

export async function attachPhotoToVisit(visitId: string, fileUri: string): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");

  const ext = (fileUri.split(".").pop() || "jpg").toLowerCase().slice(0, 4);
  const path = `${user.id}/${visitId}-${Date.now()}.${ext}`;

  const resp = await fetch(fileUri);
  const buf = await resp.arrayBuffer();

  const { error: upErr } = await supabase.storage
    .from("visit-photos")
    .upload(path, buf, {
      contentType: ext === "png" ? "image/png" : "image/jpeg",
      upsert: false,
    });
  if (upErr) throw upErr;

  // Store the PATH, not a URL.
  //
  // visit-photos is a private bucket as of 0167, so getPublicUrl no longer
  // resolves to anything. Storing a SIGNED url instead would be worse: the
  // signature expires, and a row outliving its signature is a broken image
  // with no explanation. The path is stable; storage-urls.ts signs it on read.
  const { error: updateErr } = await supabase
    .from("visits")
    .update({ photo_url: path })
    .eq("id", visitId);
  if (updateErr) throw updateErr;

  // Signed, so the screen that just uploaded can render it without a refetch.
  return (await signedVisitPhoto(path)) ?? path;
}

/**
 * Soft-delete-with-undo: stash the row contents, delete it, return a
 * function that re-creates it. Caller is responsible for showing UI within
 * an undo window.
 */
export async function deleteVisitWithUndo(id: string): Promise<{ undo: () => Promise<void> }> {
  const { data: row, error: fetchErr } = await supabase
    .from("visits")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (fetchErr || !row) throw fetchErr ?? new Error("Visit not found");

  const { error: delErr } = await supabase.from("visits").delete().eq("id", id);
  if (delErr) throw delErr;

  return {
    undo: async () => {
      const { id: _id, ...rest } = row as Record<string, unknown>;
      // Reinsert with the original id so any references (photos, etc.) still match.
      await supabase.from("visits").insert({ id, ...rest });
    },
  };
}

/** Was the user already prompted for this place recently? Used to suppress
 *  repeats. The "skip_today" outcome — fired by the "Don't ask again today"
 *  button — is honored for a full 24h regardless of `withinMinutes`. That
 *  branch could never fire before migration 0138: the enum lacked the value,
 *  so the button's insert failed and no row ever carried it. */
export async function recentlyPrompted(googlePlaceId: string, withinMinutes = 360) {
  const skipCutoff = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const recentCutoff = new Date(Date.now() - withinMinutes * 60_000).toISOString();
  const { data, error } = await supabase
    .from("prompt_decisions")
    .select("decided_at, outcome")
    .eq("google_place_id", googlePlaceId)
    .gte("decided_at", skipCutoff)
    .order("decided_at", { ascending: false })
    .limit(5);
  if (error) return false;
  const rows = data ?? [];
  if (rows.some((r) => r.outcome === "skip_today")) return true;
  return rows.some((r) => r.decided_at >= recentCutoff);
}

export async function recordPromptDecision(
  googlePlaceId: string,
  outcome: "confirmed" | "dismissed" | "wrong_place" | "ignored" | "skip_today",
  /** Where the STOP was, not where the venue is. A refusal is evidence about
   *  a venue AT A POSITION: the Panda Express across a Walmart car park is
   *  wrong from inside that Walmart and right from its own doorway. Optional
   *  so callers that do not have the stop to hand still record the decision. */
  at?: { lat: number; lng: number } | null,
) {
  const token = accountWriteSession();
  if (!token.accountId) return;
  let userId: string;
  let authorization: string;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!isAccountWriteSession(token) || !user || user.id !== token.accountId) return;
    userId = user.id;
    authorization = await accountWriteAuthorization(token);
    assertAccountWriteSession(token);
  } catch (error) {
    // Bookkeeping from an abandoned account must not block the answer.
    if (!isAccountWriteSession(token)) return;
    throw error;
  }
  const { error } = await supabase.from("prompt_decisions").insert({
    user_id: userId,
    google_place_id: googlePlaceId,
    outcome,
    lat: at?.lat ?? null,
    lng: at?.lng ?? null,
  }).setHeader("Authorization", authorization);
  if (!isAccountWriteSession(token)) return;
  if (error) {
    // Reported, not thrown. The callers are the Yes, Not here and Don't ask
    // again handlers, and a failed bookkeeping row must not block the answer
    // or the visit behind it. It must not be silent either: this insert
    // dropped its result for as long as it existed, and in that time the
    // "Don't ask again today" button wrote a value the prompt_outcome enum did
    // not have, so every one of those taps failed and nothing said so. Now a
    // failed decision is a Sentry event and an analytics row.
    void trackVisitWrite(token, authorization, "prompt_decision_failed", {
      outcome,
      place_id: googlePlaceId,
      code: error.code ?? null,
      message: error.message,
    });
    void captureError(error, {
      at: "visits:recordPromptDecision",
      outcome,
      google_place_id: googlePlaceId,
    });
  }
}

/**
 * How many times, within the window, this person has answered a prompt about
 * this place with "not here" or "wrong place". Own rows only: RLS scopes
 * prompt_decisions to the caller, so there is no user_id filter to get wrong.
 * Any failure counts as zero, because a failed read must never demote a place;
 * the worst case is then the behaviour that existed before this did.
 */
export async function placeRefusals(googlePlaceId: string, days = 90): Promise<number> {
  try {
    const since = new Date(Date.now() - days * 24 * 60 * 60_000).toISOString();
    const { count, error } = await supabase
      .from("prompt_decisions")
      .select("id", { count: "exact", head: true })
      .eq("google_place_id", googlePlaceId)
      .in("outcome", ["dismissed", "wrong_place"])
      .gte("decided_at", since);
    if (error) return 0;
    return count ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Refusals for these places recorded NEAR this stop.
 *
 * One query for every candidate at once rather than one per candidate: a stop
 * has up to ten plausible venues and this runs on a background wake, where ten
 * round trips is the difference between logging a meal and missing it.
 *
 * Rows written before migration 0145 have no coordinates. They are counted at
 * the place level by `placeRefusals` and deliberately ignored here — a refusal
 * whose position is unknown cannot be evidence about a position.
 */
export async function refusalsNearStop(
  googlePlaceIds: string[],
  at: { lat: number; lng: number },
  radiusM = REFUSAL_RADIUS_M,
  days = 90,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (googlePlaceIds.length === 0) return counts;
  try {
    const since = new Date(Date.now() - days * 24 * 60 * 60_000).toISOString();
    const { data, error } = await supabase
      .from("prompt_decisions")
      .select("google_place_id, lat, lng")
      .in("google_place_id", googlePlaceIds)
      .in("outcome", ["dismissed", "wrong_place"])
      .gte("decided_at", since)
      .not("lat", "is", null);
    if (error || !data) return counts;
    for (const row of data as Array<{ google_place_id: string; lat: number; lng: number }>) {
      if (haversineMeters(at.lat, at.lng, row.lat, row.lng) > radiusM) continue;
      counts.set(row.google_place_id, (counts.get(row.google_place_id) ?? 0) + 1);
    }
  } catch {
    // A failed read counts as no refusals, so the worst case is the behaviour
    // that existed before this did.
  }
  return counts;
}

/** How close a past refusal has to be to count as being about this spot.
 *  Wider than the 75m resolve radius on purpose: the same stop is recorded
 *  with different GPS error each time, and two fixes for one doorway can sit
 *  100m apart in a city. */
export const REFUSAL_RADIUS_M = 150;

/** Refusals at this spot at or above this count remove the candidate outright,
 *  rather than demoting it. Demotion was the old answer and it is not enough:
 *  a demoted place still appears, so somebody who has said no twice keeps
 *  being asked and simply stops trusting the prompt. */
export const DROP_AFTER_LOCAL_REFUSALS = 2;

function haversineMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const la = (aLat * Math.PI) / 180;
  const lb = (bLat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Refusals at or above this count demote the place. */
export const DEMOTE_AFTER_REFUSALS = 2;

/**
 * Should a place the user keeps refusing stop being presented as a likely
 * visit? A place answered "not here" twice is almost always home, work, or the
 * shop next door: the phone keeps seeing a long dwell there, and nothing about
 * that dwell will change. Asking a third time is nagging, and nagging is how
 * people turn passive capture off. A demoted place still lands in the inbox,
 * under "Anything else?", so a real meal there is never lost; it just stops
 * being a pre-ticked guess and never earns a real-time buzz.
 */
export function shouldDemote(refusals: number): boolean {
  return refusals >= DEMOTE_AFTER_REFUSALS;
}


// ---------------------------------------------------------------------------
// Per-visit visibility — the private ledger / public profile split
// ---------------------------------------------------------------------------
//
// The ledger is ALWAYS complete: recommendations, the taste graph, Wrapped and
// insights read every visit regardless of this flag. It governs one thing —
// whether a visit is published to other people.

/**
 * Show or hide a visit on the public profile, and keep its feed post in sync.
 *
 * Hiding has to retract the announcement, not just the entry. A visit removed
 * from the profile while its "ate at X" post stays in friends' feeds is worse
 * than not having the feature: the user believes they hid something they did
 * not.
 */
export async function setVisitVisibility(visitId: string, isPublic: boolean): Promise<void> {
  const { error } = await supabase
    .from("visits")
    .update({ is_public: isPublic })
    .eq("id", visitId);
  if (error) throw error;

  if (!isPublic) {
    // Best-effort: the visibility flag is the source of truth, and a failed
    // cleanup must not leave the user thinking the update itself failed.
    try {
      await supabase.from("feed_events").delete().eq("visit_id", visitId);
    } catch {
      // ignore — see above
    }
  }
}

/** Visits for the curation surface. Own visits only — RLS enforces that. */
export async function listVisitsForCuration(limit = 100) {
  const { data, error } = await supabase
    .from("visits")
    .select("id, visited_at, is_public, restaurant:restaurants(google_place_id, name, chain_name, primary_type, types, cuisine_type)")
    .order("visited_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as unknown as Array<{
    id: string;
    visited_at: string;
    is_public: boolean;
    restaurant: { google_place_id: string; name: string; chain_name: string | null;
      primary_type: string | null; types: string[] | null; cuisine_type: string | null } | null;
  }>;
}

// Visit-write analytics must not resolve the replacement user's credentials
// after the visit/decision itself has been bound to its initiating account.
async function trackVisitWrite(
  token: AccountWriteSession,
  authorization: string,
  event: string,
  props: Record<string, unknown>,
): Promise<void> {
  try {
    assertAccountWriteSession(token);
    const { error } = await supabase.from("analytics_events").insert({
      user_id: token.accountId, event, props,
    }).setHeader("Authorization", authorization);
    if (error && isAccountWriteSession(token)) {
      void captureError(new Error(`analytics insert rejected: ${error.message}`), {
        at: "track", event,
      });
    }
  } catch {
    // Analytics never blocks the visit/answer.
  }
}
