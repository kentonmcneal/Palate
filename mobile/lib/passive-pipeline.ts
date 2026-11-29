// ============================================================================
// passive-pipeline.ts — Phase 3: qualify a raw visit, then resolve it to a venue.
// ----------------------------------------------------------------------------
// A raw CLVisit is just coordinates + a dwell time. Before spending a Google
// Places call we filter hard (dwell window, accuracy, home/work suppression),
// then resolve the survivor to at most 3 candidate restaurants.
//
// PRIVACY: raw coordinates NEVER leave the device. Home/work clusters are held
// only in AsyncStorage and are never transmitted. Only a *confirmed* venue id +
// timestamp reaches the server, and that happens later in saveVisit() (Phase 4).
// ============================================================================

import AsyncStorage from "@react-native-async-storage/async-storage";
import { refusalsNearStop, DROP_AFTER_LOCAL_REFUSALS } from "./visits";
import { retryLater } from "./passive-runner";
import type { RawVisit } from "./passive-capture";
import type { Restaurant } from "./places";
import { supabase } from "./supabase";
import { nearbyRestaurantsDetailed, nearbyRestaurants } from "./places";
import { getCachedNearby, setCachedNearby } from "./nearby-cache";
import { confidenceScore, confidenceBand, dwellFit, type ConfidenceBand } from "./passive-confidence";
import { loadEatingPattern, patternFit } from "./eating-pattern";
import { venueOpenAt } from "./opening-hours";
import { recordMiss } from "./passive-misses";
import { restaurantsNear } from "./cuisine-catalogue";
import { track } from "./analytics";
import { breadcrumb } from "./observability";

// Qualifying thresholds (spec Phase 3).
// Five minutes. A sit-down meal and a Shake Shack counter order are both real
// signals, and the confirmation step absorbs the false positives a short floor
// lets through — a dismissed prompt costs a tap, a missed meal costs the entire
// premise of the feature.
const MIN_DWELL_MIN = 5;
const MAX_DWELL_MIN = 240; // 4 hours
const MAX_ACCURACY_M = 100;
const RESOLVE_RADIUS_M = 75;

// Significant-change fixes are far coarser than a CLVisit centroid — a few
// hundred metres is normal. Judging them by the CLVisit thresholds would reject
// every one, so each source gets its own bounds. The wider search radius means
// more candidates, which is acceptable: resolution already returns a top-3 and
// the user confirms the venue, so a coarse fix costs an extra tap, not a wrong
// entry in their diary.
const SLC_MAX_ACCURACY_M = 500;
const SLC_RESOLVE_RADIUS_M = 300;

// Only the legacy significant-change source is coarse. "stop" records are
// emitted alongside a one-shot high-accuracy fix, so they earn the same tight
// bounds as CLVisit — which is what lets us name one restaurant instead of
// offering a neighbourhood.
function accuracyBound(raw: RawVisit): number {
  return raw.source === "slc" ? SLC_MAX_ACCURACY_M : MAX_ACCURACY_M;
}

export function resolveRadius(raw: RawVisit): number {
  return raw.source === "slc" ? SLC_RESOLVE_RADIUS_M : RESOLVE_RADIUS_M;
}

// Home/work suppression tuning.
const CLUSTER_HISTORY_KEY = "palate.passive.clusterHistory";
const CLUSTER_RADIUS_M = 60;
const CLUSTER_MIN_HITS = 3;
// Conservative work evidence, separate from the five-minute meal floor.
// A heuristic, not a calibrated workplace classifier: recurring coffee stops
// must not become office evidence merely because they happen during desk hours.
const WORK_MIN_DWELL_MIN = 120;

// ----------------------------------------------------------------------------
// Travel
// ----------------------------------------------------------------------------
// Home/work suppression is learned from clusters of places somebody keeps
// returning to. Leave the city and there are no clusters, so suppression stops
// firing entirely — at exactly the moment detection volume explodes, because
// everything is unfamiliar and nothing is filtered.
//
// Measured on the founder's own week away: 987 detections in seven days, 7
// logged visits, and one restaurant near where he was staying resolved 24
// times. Nothing was wrong with the detector. It simply had nothing to
// suppress against.
//
// So being away is treated as its own mode with two changes, in opposite
// directions:
//
//   • a longer minimum dwell, because away from home almost every stop is
//     somewhere new, and five minutes is how long a queue takes;
//   • a LOWER bar for learning where you are sleeping, because a hotel has to
//     be recognised in two nights rather than three or the trip is over first.
const TRAVEL_RADIUS_KM = 50;
const TRAVEL_MIN_DWELL_MIN = 12;
const TRAVEL_CLUSTER_MIN_HITS = 2;
const CACHE_STATS_KEY = "palate.passive.cacheStats";

export type QualifyOutcome =
  | { ok: true; dwellMin: number }
  | {
      ok: false;
      reason: "invalid-observation" | "open-visit" | "dwell-too-short" | "dwell-too-long" | "low-accuracy" | "home-work-suppressed";
    };

export type ResolvedVisit = {
  raw: RawVisit;
  candidates: Restaurant[];
  cacheHit: boolean;
  /** Confidence in the TOP candidate, 0-1. Drives pre-check and prompt gating.
   *  Optional because objects built before scoring existed still flow through
   *  the inbox. */
  confidence?: number;
  confidenceBand?: ConfidenceBand;
};

/** Native/queued JSON is runtime input despite its TypeScript annotation.
 * Reject malformed values before history or venue lookup; comparisons alone
 * allow NaN through, and subtraction silently coerces timestamp strings. */
function validObservation(raw: RawVisit): boolean {
  const validTime = (value: unknown) => typeof value === "number" &&
    Number.isFinite(value) && Number.isFinite(new Date(value).getTime());
  return Number.isFinite(raw.lat) && Math.abs(raw.lat) <= 90 &&
    Number.isFinite(raw.lng) && Math.abs(raw.lng) <= 180 &&
    Number.isFinite(raw.horizontalAccuracy) && raw.horizontalAccuracy >= 0 &&
    validTime(raw.capturedAt) && validTime(raw.arrivalAt) && validTime(raw.departureAt);
}

export function dwellMinutes(raw: RawVisit): number | null {
  if (raw.arrivalAt == null || raw.departureAt == null) return null;
  return (raw.departureAt - raw.arrivalAt) / 60000;
}

export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// ----------------------------------------------------------------------------
// Home/work suppression — on-device clustering of recurring locations.
// A place is suppressed if we've seen >= CLUSTER_MIN_HITS prior visits within
// CLUSTER_RADIUS_M whose times skew overnight (home) or weekday-daytime (work).
// ----------------------------------------------------------------------------

type ClusterPoint = {
  visitId?: string;
  lat: number; lng: number; hour: number; weekday: boolean;
  /** Minutes stayed. Absent on points written before this existed; those fall
   *  back to arrival-instant behaviour rather than breaking. */
  dwellMin?: number;
};

// One JS-runtime queue for every history read and read/merge/write operation.
// A rejected job must not poison later recovery. Never nest queued operations.
let clusterHistoryTail: Promise<unknown> = Promise.resolve();
function withClusterHistory<T>(work: () => Promise<T>): Promise<T> {
  const result = clusterHistoryTail.then(work);
  clusterHistoryTail = result.catch(() => undefined);
  return result;
}

async function readClusterHistoryLocked(): Promise<ClusterPoint[]> {
  try {
    const raw = await AsyncStorage.getItem(CLUSTER_HISTORY_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.some((p) =>
      !p || !Number.isFinite(p.lat) || Math.abs(p.lat) > 90 ||
      !Number.isFinite(p.lng) || Math.abs(p.lng) > 180 ||
      !Number.isInteger(p.hour) || p.hour < 0 || p.hour > 23 ||
      typeof p.weekday !== "boolean" ||
      (p.dwellMin !== undefined && (!Number.isFinite(p.dwellMin) || p.dwellMin < 0)) ||
      (p.visitId !== undefined && (typeof p.visitId !== "string" || !p.visitId)))) {
      throw new Error("Invalid cluster history");
    }
    return parsed;
  } catch {
    // Unknown history cannot authorize a new-area floor, a suppression decision,
    // or overwriting the only stored evidence. Retry without consuming attempts.
    throw retryLater("cluster history unavailable");
  }
}

function loadClusterHistory(): Promise<ClusterPoint[]> {
  return withClusterHistory(readClusterHistoryLocked);
}

/** Record a raw visit centroid into the on-device clustering history (capped). */
export async function recordForClustering(raw: RawVisit): Promise<void> {
  // Do not persist an identity the strict history reader would reject.
  if (typeof raw.id !== "string" || raw.id.length === 0) return;
  if (!validObservation(raw)) return;
  const dwell = dwellMinutes(raw);
  // Retain long work/home stays even when they fail the meal-duration ceiling.
  // Incomplete, invalid or very coarse observations cannot teach a location.
  if (dwell == null || !Number.isFinite(dwell) || dwell <= 0 ||
      !Number.isFinite(raw.lat) || Math.abs(raw.lat) > 90 ||
      !Number.isFinite(raw.lng) || Math.abs(raw.lng) > 180 ||
      !Number.isFinite(raw.horizontalAccuracy) || raw.horizontalAccuracy < 0 ||
      raw.horizontalAccuracy > MAX_ACCURACY_M) return;
  const when = new Date(raw.arrivalAt!);
  if (!Number.isFinite(when.getTime())) return;
  const point: ClusterPoint = {
    visitId: raw.id,
    lat: raw.lat,
    lng: raw.lng,
    hour: when.getHours(),
    weekday: when.getDay() >= 1 && when.getDay() <= 5,
    // How long they stayed, so a stay that runs through the night can be
    // recognised as home even though it began in the evening.
    dwellMin: dwellMinutes(raw) ?? 0,
  };
  await withClusterHistory(async () => {
    const history = await readClusterHistoryLocked();
    // A stop rejected for duration must not turn an unfamiliar city into a
    // familiar one. Apply the same source-independent floor BEFORE recording;
    // deliberately do not apply the meal ceiling to genuine long stays.
    if (dwell < minDwellFor(isAwayFromKnownAreas(raw.lat, raw.lng, history))) return;
    // Resolution retries must not manufacture independent visits. Legacy rows
    // have no identity; they remain readable but cannot be retrospectively deduped.
    const previous = history.findIndex((p) => p.visitId === raw.id);
    if (previous >= 0) history[previous] = point;
    else history.push(point);
    // Keep the most recent 500 points — plenty to learn home/work, bounded storage.
    const trimmed = history.slice(-500);
    try {
      await AsyncStorage.setItem(CLUSTER_HISTORY_KEY, JSON.stringify(trimmed));
    } catch {
      throw retryLater("cluster history write unavailable");
    }
  });
}

const LUNCH_START_HOUR = 11;
const LUNCH_END_HOUR = 15;

/**
 * Whether a stay covers the middle of the night, which is the only reliable
 * signal for "this is where they sleep".
 *
 * This used to test the ARRIVAL HOUR alone: `hour >= 22 || hour < 6`. Nobody
 * arrives home at 2am. People get home at seven in the evening and leave at
 * eight the next morning, so the arrival hour was 19 — not overnight, and not
 * inside work hours either. Home therefore accumulated as neutral points and
 * suppression never fired once: `home-work-suppressed` was 0 across 668 real
 * detections in 30 days, while 92 stops resolved to no-venue-found with GPS
 * accuracy between 4 and 27 metres. Those were somebody's flat and office,
 * looked up against Google one at a time.
 *
 * A stay is overnight if any hour it spans falls in the small hours.
 */
export function spansOvernight(startHour: number, dwellMin = 0): boolean {
  const hours = Math.min(24, Math.floor(dwellMin / 60));
  for (let i = 0; i <= hours; i++) {
    const h = (startHour + i) % 24;
    if (h >= 23 || h < 6) return true;
  }
  // No dwell recorded (an older point, or an open visit): fall back to the
  // arrival instant, which is what this did before.
  return dwellMin === 0 && (startHour >= 22 || startHour < 6);
}

function isOvernight(p: ClusterPoint): boolean {
  return spansOvernight(p.hour, p.dwellMin ?? 0);
}
// Weekday desk hours MINUS the lunch window. The exclusion is the whole point:
// a 9-17 test swallows lunch, so eating at the same weekday spot three times
// used to classify it as the user's workplace and suppress it permanently.
// That silently killed exactly the restaurants someone visits most.
//
// A real workplace still accumulates evidence easily — arrivals, afternoons,
// anything outside 11:00-15:00 — while a lunch habit no longer counts against
// itself.
export function isWorkHours(hour: number, weekday: boolean): boolean {
  if (!weekday) return false;
  if (hour >= LUNCH_START_HOUR && hour < LUNCH_END_HOUR) return false;
  return hour >= 9 && hour < 17;
}

/**
 * Away from every place this person is known to return to.
 *
 * Pure so it can be tested without AsyncStorage. Returns false when there is no
 * history at all: a brand-new account is not "travelling", it is simply new,
 * and holding it to the stricter bar would hide its first real meals.
 */
export function isAwayFromKnownAreas(
  lat: number,
  lng: number,
  history: readonly ClusterPoint[],
  radiusKm = TRAVEL_RADIUS_KM,
): boolean {
  if (history.length === 0) return false;
  return !history.some((p) => distanceMeters(lat, lng, p.lat, p.lng) <= radiusKm * 1000);
}

/** The dwell floor for this stop. Longer when away, for the reason above. */
export function minDwellFor(away: boolean): number {
  return away ? TRAVEL_MIN_DWELL_MIN : MIN_DWELL_MIN;
}

/** How many sightings before a cluster counts as home or work. Lower when
 *  away, so a hotel is recognised inside a short trip. */
export function clusterHitsFor(away: boolean): number {
  return away ? TRAVEL_CLUSTER_MIN_HITS : CLUSTER_MIN_HITS;
}

export async function isHomeOrWorkSuppressed(raw: RawVisit): Promise<boolean> {
  return homeOrWorkSuppressed(raw, await loadClusterHistory());
}

function homeOrWorkSuppressed(raw: RawVisit, history: ClusterPoint[]): boolean {
  const away = isAwayFromKnownAreas(raw.lat, raw.lng, history);
  const hits = clusterHitsFor(away);
  const near = history.filter((p) => distanceMeters(raw.lat, raw.lng, p.lat, p.lng) <= CLUSTER_RADIUS_M);
  if (near.length < hits) return false;
  const overnight = near.filter(isOvernight).length;
  const work = near.filter((p) => Number.isFinite(p.dwellMin) && p.dwellMin! >= WORK_MIN_DWELL_MIN && isWorkHours(p.hour, p.weekday)).length;
  // If the recurring cluster is dominated by sleep hours or the 9–5 weekday
  // block, treat it as home/work and suppress. Away from home the bar is two
  // rather than three, so the place somebody is sleeping stops being offered
  // as a restaurant by the second night.
  return overnight >= hits || work >= hits;
}

// ----------------------------------------------------------------------------
// Qualification
// ----------------------------------------------------------------------------

export async function qualifyVisit(raw: RawVisit): Promise<QualifyOutcome> {
  const dwell = dwellMinutes(raw);
  if (dwell == null) return { ok: false, reason: "open-visit" };
  if (!validObservation(raw)) return { ok: false, reason: "invalid-observation" };
  const history = await loadClusterHistory();
  const away = isAwayFromKnownAreas(raw.lat, raw.lng, history);
  if (dwell < minDwellFor(away)) return { ok: false, reason: "dwell-too-short" };
  if (dwell > MAX_DWELL_MIN) return { ok: false, reason: "dwell-too-long" };
  if (raw.horizontalAccuracy > accuracyBound(raw)) return { ok: false, reason: "low-accuracy" };
  if (homeOrWorkSuppressed(raw, history)) return { ok: false, reason: "home-work-suppressed" };
  return { ok: true, dwellMin: dwell };
}

// ----------------------------------------------------------------------------
// Resolution — cache-first, food-filtered, top-3, meal-window weighted ranking.
// ----------------------------------------------------------------------------

async function bumpCacheStats(hit: boolean): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_STATS_KEY);
    const s = raw ? (JSON.parse(raw) as { hits: number; total: number }) : { hits: 0, total: 0 };
    s.total += 1;
    if (hit) s.hits += 1;
    await AsyncStorage.setItem(CACHE_STATS_KEY, JSON.stringify(s));
  } catch {
    // stats are best-effort
  }
}

export async function getCacheHitRate(): Promise<{ hits: number; total: number; rate: number }> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_STATS_KEY);
    const s = raw ? (JSON.parse(raw) as { hits: number; total: number }) : { hits: 0, total: 0 };
    return { ...s, rate: s.total ? s.hits / s.total : 0 };
  } catch {
    return { hits: 0, total: 0, rate: 0 };
  }
}

type MealWindow = "breakfast" | "lunch" | "dinner" | "off";

export function mealWindow(hour: number): MealWindow {
  if (hour >= 6 && hour < 10) return "breakfast";
  if (hour >= 11 && hour < 15) return "lunch";
  if (hour >= 17 && hour < 22) return "dinner";
  return "off";
}

// Types that suit a given meal. Breakfast at a bakery or cafe is far likelier
// than breakfast at a bar; dinner is the reverse.
const MEAL_TYPE_HINTS: Record<MealWindow, string[]> = {
  breakfast: ["bakery", "cafe", "coffee_shop", "breakfast_restaurant", "brunch_restaurant"],
  lunch: ["sandwich_shop", "fast_food_restaurant", "cafe", "deli", "restaurant"],
  dinner: ["restaurant", "bar", "steak_house", "fine_dining_restaurant", "pizza_restaurant"],
  off: [],
};

// Scores are in METRES, so every signal is expressed as "how much closer would
// this place have to be for distance alone to justify picking it". That keeps
// the weights arguable in concrete terms instead of as opaque constants.
export const RANK_WEIGHTS = {
  /** You return to places you like; a place you've been to before is a strong prior. */
  visited: 45,
  /** A busy venue is likelier than the quiet office suite sharing its wall. */
  popularityMax: 25,
  /** Type suits the time of day. */
  mealFit: 20,
  /** Pushed down, not removed — see the comment at the call site. */
  closed: 120,
  /**
   * How much a mismatch between stop LENGTH and venue FORMAT can move a
   * candidate. Sized against popularityMax (25) on purpose: a drive-through
   * that somebody sat at for 25 minutes must be able to lose to the sit-down
   * place next door even when it has twenty times the reviews.
   */
  dwellFitMax: 30,
};

function popularityBoost(count: number | null | undefined): number {
  if (!count || count <= 0) return 0;
  // Log-scaled and capped: the gap between 10 and 100 reviews should matter far
  // more than the gap between 5,000 and 50,000.
  return Math.min(RANK_WEIGHTS.popularityMax, Math.log10(count) * 8);
}

function mealFitBoost(place: Restaurant, window: MealWindow): number {
  if (window === "off") return 0;
  const hints = MEAL_TYPE_HINTS[window];
  const types = [place.primary_type, ...(place.types ?? [])].filter(Boolean) as string[];
  return types.some((t) => hints.includes(t)) ? RANK_WEIGHTS.mealFit : 0;
}

/**
 * Which of these places has user-confirmed visit history. Scoped to the candidate
 * ids so it stays a small query, and failure-tolerant: losing this signal
 * should degrade ranking, never drop a detected visit.
 */
async function visitedPlaceIdsAmong(placeIds: string[]): Promise<Set<string>> {
  if (!placeIds.length) return new Set();
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return new Set();

    // Two bounded queries rather than one unbounded one. Selecting every visit
    // and filtering client-side would pull a heavy user's entire history over
    // the network on every detected stop — in the background, on cellular.
    // Both queries here are capped by the candidate count (at most a handful).
    const { data: rests } = await supabase
      .from("restaurants")
      .select("id, google_place_id")
      .in("google_place_id", placeIds);
    const rows = (rests ?? []) as Array<{ id: string; google_place_id: string }>;
    if (!rows.length) return new Set();

    const byId = new Map(rows.map((r) => [r.id, r.google_place_id]));
    const { data: visits } = await supabase
      .from("visits")
      .select("restaurant_id")
      .eq("user_id", user.id)
      // Imported receipts can be marked manual without confirming presence.
      .eq("confirmed_by_user", true)
      .in("restaurant_id", rows.map((r) => r.id));

    const out = new Set<string>();
    for (const v of (visits ?? []) as Array<{ restaurant_id: string }>) {
      const placeId = byId.get(v.restaurant_id);
      if (placeId) out.add(placeId);
    }
    return out;
  } catch {
    return new Set();
  }
}

// ----------------------------------------------------------------------------
// Loggability
// ----------------------------------------------------------------------------
//
// recommendation_eligibility answers "should we RECOMMEND this place?".
// Passive capture asks a different question: "did you eat here?" — and the
// answers diverge. Chipotle and Shake Shack are deliberately eligibility 0 so
// the gems-first recommender never suggests them, but they are absolutely
// places people eat, and a food diary that silently refuses to log them is
// broken.
//
// So we do NOT reuse the eligibility flag as a logging filter. We drop only
// the venues where eating is not the plausible reason for the stop.
//
// Verified against classifier.ts rather than assumed: every eligibility-0
// branch there sets one of these reasons ("event_venue" and
// "non_food_primary_type" are assigned through a variable, so they do not
// appear in a naive grep for the literal).
const NOT_A_DINING_STOP = new Set([
  // Not food at all.
  "not_a_food_venue",
  "not_a_restaurant",
  "non_food_primary_type",
  "event_venue",
  // Captive venues: a stop here is transit or a stay, not a chosen meal, and
  // prompting about them is noise.
  "airport",
  "captive_venue",
  "lounge_gated",
  "hotel",
  "hotel_generic",
  // Added 2026-09-12 by diffing this set against the reasons the classifier
  // actually emits. `entertainment_venue` existed in the data and was missing
  // here, so a cinema could be offered as somewhere you ate — which is the
  // same call already made for `event_venue` two lines up.
  //
  // `nightlife` and `lounge_nightlife` were in that diff too and are staying
  // OUT of this set on purpose: the test above says bars are places people
  // eat, and it is right. A diff finds differences, not mistakes.
  "entertainment_venue",
]);

/**
 * Whether a venue is worth asking "did you eat here?" about.
 *
 * Deliberately generous. A wrong candidate costs the user one tap on a prompt
 * they dismiss; a missing one costs the entire premise of passive capture. So
 * fast food, chains, food courts and bars all stay — they are excluded from
 * recommendations, not from reality.
 */
export function isLoggableVenue(p: Restaurant): boolean {
  if (p.recommendation_eligibility !== 0) return true;
  // Hard-rejected with no reason recorded: unknown provenance, leave it out.
  if (!p.ineligibility_reason) return false;
  return !NOT_A_DINING_STOP.has(p.ineligibility_reason);
}

export type RankContext = {
  hour: number;
  /** When the stop happened, for the opening-hours check. */
  at?: Date;
  /** google_place_ids the user has already logged a visit to. */
  visitedPlaceIds?: Set<string>;
  /**
   * How long the stop lasted. Optional because an older caller may not pass
   * it, and a missing dwell must mean "no opinion" rather than "bad fit".
   */
  dwellMin?: number | null;
};

/**
 * Rank nearby candidates for a detected stop. Pure and exported so the tuning
 * decisions are testable with fixtures rather than only observable in the field.
 *
 * Lower score wins. Distance dominates — it is the only direct evidence — and
 * every other signal is a discount measured in metres.
 */
export function rankCandidates(
  raw: { lat: number; lng: number },
  places: Restaurant[],
  ctx: RankContext,
): Restaurant[] {
  const window = mealWindow(ctx.hour);
  return places
    .map((p) => {
      const dist =
        p.latitude != null && p.longitude != null
          ? distanceMeters(raw.lat, raw.lng, p.latitude, p.longitude)
          : RESOLVE_RADIUS_M;
      const visited = ctx.visitedPlaceIds?.has(p.google_place_id) ? RANK_WEIGHTS.visited : 0;
      // A closed venue is pushed down rather than removed: hours data is
      // imperfect, and dropping the only candidate on a bad record would turn a
      // resolvable stop into no-venue-found.
      const closedPenalty =
        ctx.at && venueOpenAt(p.regular_opening_hours, ctx.at) === false ? RANK_WEIGHTS.closed : 0;
      // Does the LENGTH of this stop suit this kind of venue?
      //
      // Without this the ranker was dist - visited - popularity - mealFit, and
      // popularity decided every positional tie. On Winchester Road a
      // 25-minute stop resolved to Sonic Drive-In (1,346 reviews) instead of
      // China Taste 52m away (62 reviews), where the person had actually
      // eaten. Accuracy was 34m, so distance could never separate them — and
      // the ranker handed the tie to the busiest chain in the strip mall.
      //
      // In practice that meant: the more of a chain a place is, the more often
      // it gets credited with your meals. Exactly backwards for a product
      // whose thesis is finding the independent.
      //
      // Dwell was the discriminating signal sitting unused. It was fed to
      // confidenceScore, but confidenceScore only ever ran on ranked[0] — it
      // SCORES the winner, it does not PICK one. So the evidence never
      // reached the decision.
      const fitPenalty = ctx.dwellMin == null
        ? 0
        : (1 - dwellFit(ctx.dwellMin, p)) * RANK_WEIGHTS.dwellFitMax;
      const score =
        dist - visited - popularityBoost(p.user_rating_count) - mealFitBoost(p, window)
        + closedPenalty + fitPenalty;
      return { p, score };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map((x) => x.p);
}

/** Resolve a qualified raw visit to its top candidate restaurants (cache-first). */
/**
 * Restaurants we already know about within the resolve radius. Free: one
 * bounding-box scan over rows we own (migration 0109).
 *
 * Deliberately uses the SAME radius as the Google call it replaces, so this
 * is a cheaper source for an identical question rather than a looser one. A
 * wider search here would resolve stops to plausible neighbours and quietly
 * degrade accuracy to save money, which is the wrong trade.
 */
async function catalogueCandidates(raw: RawVisit, radius: number): Promise<Restaurant[]> {
  try {
    // recommendableOnly: false is load-bearing. restaurants_near defaults to
    // filtering recommendation_eligibility > 0, which is right for a
    // suggestion and wrong here: 258 chain rows sit at 0, including
    // Chick-fil-A, which is the founder's most-visited restaurant. Without
    // this flag a stop there returns nothing — or worse, returns an eligible
    // NEIGHBOUR inside the 75m radius, and we ask him about the wrong place
    // without ever consulting Google. isLoggableVenue below is the gate that
    // belongs on this path, and it admits chains deliberately.
    const rows = await restaurantsNear(
      { lat: raw.lat, lng: raw.lng },
      { radiusM: radius, limit: 20, recommendableOnly: false },
    );
    return rows.filter(isLoggableVenue);
  } catch {
    return [];
  }
}

export async function resolveVenue(raw: RawVisit): Promise<ResolvedVisit | null> {
  const radius = resolveRadius(raw);
  const cached = await getCachedNearby(raw.lat, raw.lng, radius);
  let places: Restaurant[];
  let cacheHit: boolean;
  let degradedResponse = false;
  // Resolved once, before the branch. This ran catalogueCandidates twice — once
  // in the condition and again in the body — which is two identical round trips
  // for one answer.
  const fromCatalogue = cached ? [] : await catalogueCandidates(raw, radius);

  if (cached) {
    places = cached;
    cacheHit = true;
    void breadcrumb("passive: candidates from cache", { count: cached.length, radius });
  } else if (fromCatalogue.length > 0) {
    // OUR OWN CATALOGUE, BEFORE GOOGLE.
    //
    // This path is the largest per-user cost in the product. Every stop that
    // is not already in the local cache used to buy a billable Nearby Search,
    // and it is the one Google call that scales linearly with users: more
    // people eating more meals is more paid lookups, forever.
    //
    // But we already hold the answer most of the time. `restaurants` has
    // 1,620 rows, 200 of them inside 8km of Memphis, and a stop is by
    // definition somewhere a person actually went — which for a returning
    // user is overwhelmingly somewhere we, or another user, have already
    // resolved once. Asking Postgres first is free.
    //
    // Same question, same radius, cheaper source. Google is still there for
    // the genuinely new place, which is the case worth paying for.
    places = fromCatalogue;
    cacheHit = true;
    void track("visit_resolved_from_catalogue", { count: places.length });
    void breadcrumb("passive: candidates from catalogue", { count: places.length, radius });
  } else {
    const res = await nearbyRestaurantsDetailed(raw.lat, raw.lng, radius);
    places = res.places;
    degradedResponse = res.degraded;
    cacheHit = false;
    void breadcrumb("passive: candidates from google", {
      count: places.length, radius, degraded: res.degraded,
    });
    // A degraded answer (Google budget tripped) is not evidence about the
    // place. Cache nothing from it, and if it finds nothing, retry later
    // rather than recording a miss and consuming the visit.
    if (res.degraded) {
      if (places.filter(isLoggableVenue).length === 0) throw retryLater("google budget tripped");
    } else {
      void setCachedNearby(raw.lat, raw.lng, radius, places);
    }
  }
  void bumpCacheStats(cacheHit);

  // When the stop ended, in device-local time. Departure when we have it,
  // otherwise the capture moment; the same instant feeds the meal window,
  // the opening-hours check, and the personal eating pattern below.
  const endedAt = new Date(raw.departureAt ?? raw.capturedAt);
  const hour = endedAt.getHours();
  // Nearby cache buckets span more than a precise-source search radius.
  // A result near the bucket's original query may be outside THIS stop's
  // search. Do not turn that known separation into a venue suggestion.
  // Unknown coordinates retain the existing unchecked-attribution behavior.
  const loggable = places.filter(isLoggableVenue);
  const byType = loggable.filter((place) => {
    const { latitude, longitude } = place;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        Math.abs(latitude!) > 90 || Math.abs(longitude!) > 180) return true;
    return distanceMeters(raw.lat, raw.lng, latitude!, longitude!) <= radius;
  });

  // A degraded reply with no usable in-radius candidate is still unavailable.
  if (degradedResponse && byType.length === 0) throw retryLater("google budget tripped");

  // What this person has already said no to, HERE. Two refusals at a spot and
  // the venue stops being offered at that spot — dropped, not demoted. A
  // demoted place still appears, so somebody who has answered "not here" twice
  // keeps being asked and stops trusting the prompt altogether.
  //
  // Scoped to the position rather than the brand: refusing the Panda Express
  // across a Walmart car park should teach the app nothing about a Panda
  // Express anywhere else, and the old place-level rule taught it the opposite.
  const refusedHere = await refusalsNearStop(
    byType.map((p) => p.google_place_id),
    { lat: raw.lat, lng: raw.lng },
  );
  const eligible = byType.filter(
    (p) => (refusedHere.get(p.google_place_id) ?? 0) < DROP_AFTER_LOCAL_REFUSALS,
  );

  const ranked = rankCandidates(raw, eligible, {
    hour,
    at: endedAt,
    dwellMin: dwellMinutes(raw),
    visitedPlaceIds: await visitedPlaceIdsAmong(eligible.map((p) => p.google_place_id)),
  });

  if (!ranked.length) {
    // Record WHY, not just that. "It never fires here" was unfalsifiable
    // before this: the detection resolved to nothing and left no trace.
    const reason = places.length === 0
      ? "no_places_returned"
      : loggable.length === 0
        ? "all_filtered_out"
        : byType.length === 0
          ? "outside_search_radius"
        : eligible.length === 0
          // Not a failure. Everything in range is somewhere this person has
          // already said they were not, at this spot. Named separately so the
          // funnel can tell a silence we LEARNED from one we could not explain.
          ? "all_refused_here"
          : "ranked_empty";
    void recordMiss({
      at: Date.now(),
      reason,
      placesFound: places.length,
      loggableCount: eligible.length,
      radiusM: radius,
      accuracyM: raw.horizontalAccuracy ?? null,
      // Arrival to departure, the same measure qualification uses. This read
      // departureAt - capturedAt, which is how long we WATCHED rather than how
      // long the user SAT: capture happens whenever the app next wakes, so a
      // 40-minute dinner could be logged as a 3-minute miss. Threshold tuning
      // reads this table, so the wrong number here argues for the wrong fix.
      dwellMin: dwellMinutes(raw) != null ? Math.round(dwellMinutes(raw)!) : null,
      source: raw.source ?? null,
      rejectedSample: places
        .filter((p) => !isLoggableVenue(p))
        .slice(0, 5)
        .map((p) => p.name),
    });
    return null;
  }
  // Score the top candidate. candidateCount is the ambiguity measure — how many
  // plausible venues were in range, not how many we chose to show.
  const visited = await visitedPlaceIdsAmong([ranked[0].google_place_id]);
  // This person's own eating hours, read once per stop from AsyncStorage.
  // This path runs from background wakes, where a network read is both slow
  // and a cost, so the pattern is whatever the last taste-vector computation
  // left behind. Null until they have enough visits for it to mean anything,
  // and then the scorer leans on the generic meal window alone.
  const pattern = await loadEatingPattern();
  const confidence = confidenceScore({
    dwellMin: dwellMinutes(raw) ?? 0,
    accuracyM: raw.horizontalAccuracy,
    // Missing native source is the legacy CLVisit format. Unknown runtime
    // values pass through and are treated as unverified by the scorer.
    source: raw.source ?? "visit",
    matchedVenueDistanceM:
      Number.isFinite(ranked[0].latitude) && Number.isFinite(ranked[0].longitude) &&
      Math.abs(ranked[0].latitude!) <= 90 && Math.abs(ranked[0].longitude!) <= 180 &&
      Number.isFinite(raw.lat) && Number.isFinite(raw.lng) &&
      Math.abs(raw.lat) <= 90 && Math.abs(raw.lng) <= 180
        ? distanceMeters(raw.lat, raw.lng, ranked[0].latitude!, ranked[0].longitude!)
        : null,
    candidateCount: eligible.length,
    hour,
    place: ranked[0],
    visitedBefore: visited.has(ranked[0].google_place_id),
    // The strongest cheap veto in the table. Null when we have no hours, which
    // the scorer treats as unknown rather than closed.
    venueOpen: venueOpenAt(ranked[0].regular_opening_hours, endedAt),
    patternFit: patternFit(pattern, hour, endedAt.getDay()),
  });

  return { raw, candidates: ranked, cacheHit, confidence, confidenceBand: confidenceBand(confidence) };
}
