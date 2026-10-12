import { useCallback, useEffect, useRef, useState } from "react";
import { LoadError } from "../../components/LoadError";
import { CuisinePicker } from "../../components/CuisinePicker";
import { saveVisit } from "../../lib/visits";
import { accountWriteSession, isAccountWriteSession, requireAccountWriteUser, type AccountWriteSession } from "../../lib/account-write";
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Image,
  Alert,
} from "react-native";
import { Text } from "../../components/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Spacer } from "../../components/Button";
import { colors, spacing, type, shadow, card } from "../../theme";
import { supabase } from "../../lib/supabase";
import { computeTasteVector } from "../../lib/taste-vector";
import { assembleGraph, getCompatibility } from "../../lib/recommendation";
import { loadPersonalSignal } from "../../lib/personal-signal";
import { addToWishlist } from "../../lib/palate-insights";
import { openInAppleMaps, openInGoogleMaps } from "../../lib/maps";
import { trackRecEvent, recContextFor } from "../../lib/recommendation-events";
import { isAdmin, blacklistPlace } from "../../lib/waitlist";
import { triggerHapticSuccess } from "../../lib/haptics";
import { pickSaveCopy } from "../../lib/save-copy";
import { Confetti } from "../../components/Confetti";
import {
  myRatingsForRestaurant, topItemsForRestaurant,
  type MyItemRating, type MenuItemSummary,
} from "../../lib/menu-items";
import { loadEditorialBlurb } from "../../lib/restaurant-blurb";
import { ineligibilityReason, type EligibilityInput } from "../../lib/recommendation/eligibility";
import { PlaceArt } from "../../components/PlaceArt";
import { loadPlacePhotos } from "../../lib/place-photos";

// ============================================================================
// Restaurant detail — your full history at one place + match score + actions.
// ============================================================================

type RestaurantRow = {
  id: string;
  name: string;
  google_place_id: string;
  address: string | null;
  cuisine_type: string | null;
  cuisine_region: string | null;
  cuisine_subregion: string | null;
  format_class: string | null;
  occasion_tags: string[] | null;
  flavor_tags: string[] | null;
  neighborhood: string | null;
  latitude: number | null;
  longitude: number | null;
  price_level: number | null;
  rating: number | null;
  user_rating_count: number | null;
  recommendation_eligibility: number | null;
  ineligibility_reason: string | null;
  // Per-field 0..1 confidence from the rule engine. JSONB on the DB side.
  classification_confidence?: {
    cuisine_type?: number;
    cuisine_subregion?: number;
    cuisine_region?: number;
    format_class?: number;
    chain_type?: number;
    cultural_context?: number;
  } | null;
  // Raw algorithmic values — present when reading the `restaurants_resolved`
  // view. We overlay them with resolved_* below so `cuisine_type` reflects
  // any user override; the `_raw` versions stay so we can show a "user-
  // corrected" badge by comparing.
  resolved_cuisine_type?: string | null;
  resolved_cuisine_subregion?: string | null;
  resolved_cuisine_region?: string | null;
  resolved_format_class?: string | null;
  resolved_chain_type?: string | null;
};

type VisitRow = {
  id: string;
  visited_at: string;
  meal_type: string;
  notes: string | null;
  photo_url: string | null;
};

export default function RestaurantDetailScreen() {
  const account = accountWriteSession();
  return <RestaurantDetailSession key={account.generation} account={account} />;
}

function RestaurantDetailSession({ account }: { account: AccountWriteSession }) {
  const router = useRouter();
  const { place_id } = useLocalSearchParams<{ place_id: string }>();
  const [restaurant, setRestaurant] = useState<RestaurantRow | null>(null);
  const [cuisinePickerOpen, setCuisinePickerOpen] = useState(false);
  const [logging, setLogging] = useState(false);
  // A photo someone actually took here, if there is one. Falls back to the
  // generated gradient — see lib/place-photos.ts.
  const [placePhoto, setPlacePhoto] = useState<string | null>(null);
  useEffect(() => {
    setPlacePhoto(null);
    if (!place_id || !isAccountWriteSession(account)) return;
    let alive = true;
    void loadPlacePhotos([String(place_id)])
      .then((m) => alive && isAccountWriteSession(account) && setPlacePhoto(m.get(String(place_id)) ?? null))
      .catch(() => {});
    return () => { alive = false; };
  }, [place_id, account]);
  const [visits, setVisits] = useState<VisitRow[]>([]);
  const [matchScore, setMatchScore] = useState<number | null>(null);
  const [matchReasons, setMatchReasons] = useState<string[]>([]);
  const [matchConfidence, setMatchConfidence] = useState<"low" | "medium" | "high">("low");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [alreadySaved, setAlreadySaved] = useState(false);
  const [myItems, setMyItems] = useState<MyItemRating[]>([]);
  const [topItems, setTopItems] = useState<MenuItemSummary[]>([]);
  const [confettiKey, setConfettiKey] = useState(0);
  const [cuisineOverridden, setCuisineOverridden] = useState(false);
  const [blurb, setBlurb] = useState<string | null>(null);
  const [blurbLoading, setBlurbLoading] = useState(false);
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    let alive = true;
    if (isAccountWriteSession(account)) {
      isAdmin().then((value) => { if (alive && isAccountWriteSession(account)) setAdmin(value); }).catch(() => {});
    }
    return () => { alive = false; };
  }, [account]);

  const currentPlace = useRef(place_id);
  currentPlace.current = place_id;
  const loadState = useRef({ focused: false, busy: false, generation: 0 });
  const saveOperation = useRef<object | null>(null);
  const logOperation = useRef<object | null>(null);
  const cuisineOperation = useRef<object | null>(null);
  const blacklistOperation = useRef<object | null>(null);
  const focusGeneration = useRef(0);
  const renderedGeneration = loadState.current.generation;
  const load = useCallback(async () => {
    const state = loadState.current;
    if (!state.focused || state.busy || currentPlace.current !== place_id || !isAccountWriteSession(account)) return;
    state.busy = true;
    const generation = ++state.generation;
    const current = () => state.focused && state.generation === generation && currentPlace.current === place_id && isAccountWriteSession(account);
    setLoading(true);
    setError(null);
    setRestaurant(null);
    setVisits([]);
    setAlreadySaved(false);
    setSaved(false);
    setSaving(false);
    saveOperation.current = null;
    cuisineOperation.current = null;
    blacklistOperation.current = null;
    setCuisinePickerOpen(false);
    setMyItems([]);
    setTopItems([]);
    setMatchScore(null);
    setMatchReasons([]);
    setMatchConfidence("low");
    setBlurb(null);
    setBlurbLoading(false);
    setCuisineOverridden(false);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (!current()) return;
      if (authError) throw authError;
      const { data: rest, error: rErr } = await supabase
        .from("restaurants_resolved")
        .select("*")
        .eq("google_place_id", place_id)
        .maybeSingle();
      if (!current()) return;
      if (rErr) throw rErr;
      if (!rest) return;
      // Overlay so consumers reading `.cuisine_type` etc. see the resolved
      // (override-applied) value. The raw `resolved_*` keys stay on the row
      // so the badge logic can detect "this was user-corrected" by diff.
      const raw = rest as RestaurantRow;
      const r: RestaurantRow = {
        ...raw,
        cuisine_type:      raw.resolved_cuisine_type      ?? raw.cuisine_type,
        cuisine_subregion: raw.resolved_cuisine_subregion ?? raw.cuisine_subregion,
        cuisine_region:    raw.resolved_cuisine_region    ?? raw.cuisine_region,
        format_class:      raw.resolved_format_class      ?? raw.format_class,
      };
      setRestaurant(r);
      // Override exists when the resolved value diverges from the raw
      // algorithmic value. Drives the "✓ Corrected" badge + revert action.
      setCuisineOverridden(
        raw.resolved_cuisine_type != null
        && raw.resolved_cuisine_type !== raw.cuisine_type,
      );
      // Editorial blurb fires in the background — null is fine, the slot
      // hides itself when there's no LLM key or no review snippets yet. The
      // loading flag drives a skeleton so cold-cache fetches don't look broken.
      setBlurbLoading(true);
      void loadEditorialBlurb(place_id)
        .then((b) => { if (current()) setBlurb(b); })
        .catch(() => { if (current()) setBlurb(null); })
        .finally(() => { if (current()) setBlurbLoading(false); });

      const [visitsRes, vector, wishRes, mine, top] = await Promise.all([
        user ? supabase
          .from("visits")
          .select("id, visited_at, meal_type, notes, photo_url")
          .eq("restaurant_id", r.id)
          .eq("user_id", user.id)
          .order("visited_at", { ascending: false }) : Promise.resolve({ data: [] }),
        computeTasteVector().catch(() => null),
        user ? supabase
          .from("wishlist")
          .select("id")
          .eq("user_id", user.id)
          .eq("restaurant_id", r.id)
          .maybeSingle() : Promise.resolve({ data: null }),
        myRatingsForRestaurant(r.id).catch(() => []),
        topItemsForRestaurant(r.id, 5).catch(() => []),
      ]);

      if (!current()) return;
      setVisits((visitsRes as any).data ?? []);
      setAlreadySaved(!!(wishRes as any).data);
      setMyItems(mine);
      setTopItems(top);
      if (vector) {
        // Canonical score — SAME engine + cache as the cards/map (getCompatibility),
        // so the % here can't disagree with the % that got the user here.
        // compatibility reads only the tag/rating fields; extra row fields are
        // ignored, so passing the whole row is safe.
        const personal = await loadPersonalSignal().catch(() => null);
        if (!current()) return;
        const graph = assembleGraph(vector, personal);
        const compat = getCompatibility(graph, r as any);
        setMatchScore(compat.score);
        setMatchReasons(compat.reasons);
        setMatchConfidence(compat.confidence);
      }
      setError(null);
    } catch (e: any) {
      if (current()) setError(e ?? new Error("restaurant load failed"));
    } finally {
      if (current()) {
        state.busy = false;
        setLoading(false);
      }
    }
  }, [place_id, account]);

  useFocusEffect(useCallback(() => {
    const state = loadState.current;
    state.focused = true;
    focusGeneration.current++;
    logOperation.current = null;
    setLogging(false);
    void load();
    return () => {
      state.focused = false;
      focusGeneration.current++;
      state.busy = false;
      state.generation++;
    };
  }, [load]));

  // Common cuisines for the override picker. Intentionally short — covers
  /**
   * Log a visit by hand, for a place the phone never noticed.
   *
   * Dated today by default rather than asking for a date first: the common
   * case is "I eat here, you just didn't catch it", and a date picker in front
   * of that turns one tap into a form. The visit screen can move it afterwards,
   * which is one tap further on and only for the people who need it.
   */
  async function logBeenHere() {
    if (!restaurant || logging || logOperation.current || !isAccountWriteSession(account) || !loadState.current.focused ||
      loadState.current.generation !== renderedGeneration || currentPlace.current !== place_id) return;
    const operation = {};
    const focus = focusGeneration.current;
    const ownsScreen = () => isAccountWriteSession(account) && loadState.current.focused &&
      focusGeneration.current === focus && currentPlace.current === place_id;
    const current = () => ownsScreen() && logOperation.current === operation;
    logOperation.current = operation;
    setLogging(true);
    try {
      const saved = await saveVisit({
        googlePlaceId: place_id,
        visitedAt: new Date(),
        source: "manual",
      });
      if (!current()) return;
      void triggerHapticSuccess();
      await load();
      if (!current()) return;
      Alert.alert(
        "Logged",
        "Added to your history. Tap the visit to change the date or rate it.",
        [{ text: "Done" }, ...(saved?.id ? [{ text: "Open it", onPress: () => { if (ownsScreen()) router.push(`/visit/${saved.id}`); } }] : [])],
      );
    } catch (e: any) {
      if (current()) Alert.alert("Couldn't add it", e?.message ?? "Try again.");
    } finally {
      if (current()) {
        logOperation.current = null;
        setLogging(false);
      }
    }
  }

  function handleBlacklist() {
    const r = restaurant;
    const ownsScreen = () => isAccountWriteSession(account) && loadState.current.focused &&
      loadState.current.generation === renderedGeneration && currentPlace.current === place_id;
    if (!r || !admin || !ownsScreen() || blacklistOperation.current) return;
    Alert.alert(
      "Remove from recommendations?",
      `"${r.name}" will never be recommended again. This is enforced permanently, even after re-classification.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            if (!ownsScreen() || blacklistOperation.current) return;
            const operation = {};
            blacklistOperation.current = operation;
            const current = () => ownsScreen() && blacklistOperation.current === operation;
            try {
              await blacklistPlace(r.google_place_id, true);
              if (!current()) return;
              void triggerHapticSuccess();
              Alert.alert("Removed", `"${r.name}" is out of recommendations.`);
              router.back();
            } catch {
              if (current()) {
                blacklistOperation.current = null;
                Alert.alert("Couldn't remove", "Try again in a moment.");
              }
            }
          },
        },
      ],
    );
  }

  function ownsCuisineScreen() {
    return isAccountWriteSession(account) && loadState.current.focused &&
      loadState.current.generation === renderedGeneration && currentPlace.current === place_id;
  }

  function reportWrongCuisine() {
    if (!restaurant || !ownsCuisineScreen() || cuisineOperation.current) return;
    setCuisinePickerOpen(true);
  }

  async function submitCuisineOverride(cuisine: string) {
    if (!restaurant || !ownsCuisineScreen() || cuisineOperation.current) return;
    const operation = {};
    cuisineOperation.current = operation;
    const current = () => ownsCuisineScreen() && cuisineOperation.current === operation;
    setCuisinePickerOpen(false);
    try {
      const userId = await requireAccountWriteUser(account);
      if (!current()) return;
      const { error } = await supabase.from("restaurant_overrides").upsert(
        { restaurant_id: restaurant.id, user_id: userId, field: "cuisine_type", value: cuisine },
        { onConflict: "restaurant_id,field,user_id" },
      );
      if (!current()) return;
      if (error) throw error;
      setRestaurant({ ...restaurant, cuisine_type: cuisine });
      setCuisineOverridden(true);
      void triggerHapticSuccess();
    } catch (error: any) {
      if (current()) Alert.alert("Couldn't update cuisine", humanizeSupabaseError(error));
    } finally {
      if (cuisineOperation.current === operation) cuisineOperation.current = null;
    }
  }

  function revertCuisineOverride() {
    if (!restaurant || !ownsCuisineScreen() || cuisineOperation.current) return;
    Alert.alert(
      "Revert cuisine?",
      "Remove your cuisine correction for this place?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Revert",
          style: "destructive",
          onPress: async () => {
            if (!ownsCuisineScreen() || cuisineOperation.current) return;
            const operation = {};
            cuisineOperation.current = operation;
            const current = () => ownsCuisineScreen() && cuisineOperation.current === operation;
            try {
              const userId = await requireAccountWriteUser(account);
              if (!current()) return;
              const { error } = await supabase.from("restaurant_overrides").delete()
                .eq("restaurant_id", restaurant.id)
                .eq("field", "cuisine_type")
                .eq("user_id", userId);
              if (!current()) return;
              if (error) throw error;
              await load();
            } catch (error: any) {
              if (current()) Alert.alert("Couldn't revert", humanizeSupabaseError(error));
            } finally {
              if (cuisineOperation.current === operation) cuisineOperation.current = null;
            }
          },
        },
      ],
    );
  }

  async function handleSave() {
    const ownsScreen = () => isAccountWriteSession(account) && loadState.current.focused &&
      loadState.current.generation === renderedGeneration && currentPlace.current === place_id;
    if (!ownsScreen() || !restaurant || alreadySaved || saved || saving || saveOperation.current) return;
    const operation = {};
    saveOperation.current = operation;
    const current = () => ownsScreen() && saveOperation.current === operation;
    let succeeded = false;
    setSaving(true);
    try {
      await addToWishlist(restaurant.google_place_id, { source: "manual" });
      if (!current()) return;
      succeeded = true;
      void triggerHapticSuccess();
      // Attributed to the recommendation this page was opened from, when it
      // was; otherwise recorded as a save from the page itself.
      void trackRecEvent("restaurant_saved", restaurant.google_place_id, recContextFor(restaurant.google_place_id) ?? { surface: "detail" });
      setSaved(true);
      setConfettiKey((k) => k + 1);
      const c = pickSaveCopy();
      setTimeout(() => { if (ownsScreen()) Alert.alert(c.title, c.body); }, 200);
    } catch (e: any) {
      if (current()) Alert.alert("Couldn't save", e?.message ?? "Try again");
    } finally {
      if (current()) {
        if (!succeeded) saveOperation.current = null;
        setSaving(false);
      }
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}><ActivityIndicator color={colors.red} /></View>
      </SafeAreaView>
    );
  }

  // This one was already honest that something went wrong. It just gave you
  // nowhere to go: no reason, no retry, and the same screen whether the place
  // does not exist or the network dropped.
  if (!restaurant && error) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={{ paddingHorizontal: spacing.lg }}>
          <LoadError error={error} onRetry={() => { void load(); }} />
        </View>
      </SafeAreaView>
    );
  }

  if (!restaurant) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={type.subtitle}>We don't have this place yet.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const r = restaurant;
  const showSaved = saved || alreadySaved;
  // Mute the cuisine label when the classifier was uncertain AND no user
  // override has confirmed it. Threshold chosen empirically: the eval shows
  // values above 0.5 are usually right, below 0.5 are coin-flips.
  const cuisineConf = r.classification_confidence?.cuisine_type;
  const lowConfCuisine =
    r.cuisine_type != null
    && !cuisineOverridden
    && cuisineConf != null
    && cuisineConf < 0.5;

  return (
    <SafeAreaView style={styles.safe}>
      <Confetti fire={confettiKey > 0} count={90} />
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.closeBtn}>
          <Text style={styles.closeText}>←</Text>
        </Pressable>
        <Text style={type.title}>Place</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.heroCard}>
          {/* Generated art, same seed as everywhere else so this place looks
              identical here and in the feed. See components/PlaceArt.tsx. */}
          {/* Same rule as the feed: a picture earns the space, initials don't. */}
          {!!placePhoto && (
            <PlaceArt
              seed={r.google_place_id}
              name={r.name}
              cuisine={r.cuisine_type}
              photoUrl={placePhoto}
              height={168}
            />
          )}
          <View style={styles.heroBody}>
          <View style={styles.heroTopRow}>
            <Text style={styles.heroName}>{r.name}</Text>
            {matchScore != null && (
              matchConfidence === "low" ? (
                <View style={styles.newBadge}>
                  <Text style={styles.newBadgeText}>New to you</Text>
                </View>
              ) : (
                <View style={styles.matchBadge}>
                  <Text style={styles.matchBadgeText}>{matchScore}% match</Text>
                </View>
              )
            )}
          </View>
          <Text style={styles.heroSub}>
            {r.cuisine_type ? (
              <Text style={lowConfCuisine ? styles.heroCuisineMuted : undefined}>
                {cap(r.cuisine_type)}{lowConfCuisine ? " (best guess)" : ""}
              </Text>
            ) : null}
            {r.cuisine_type && (r.neighborhood || r.address) ? " · " : ""}
            {[r.neighborhood, r.address].filter(Boolean).join(" · ")}
          </Text>
          {cuisineOverridden ? (
            <View style={styles.correctedRow}>
              <View style={styles.correctedBadge}>
                <Text style={styles.correctedBadgeText}>✓ Corrected by users</Text>
              </View>
              <Pressable onPress={revertCuisineOverride} hitSlop={6}>
                <Text style={styles.cuisineCorrect}>Revert</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={reportWrongCuisine} hitSlop={6}>
              <Text style={styles.cuisineCorrect}>
                {r.cuisine_type ? "Wrong cuisine? Tap to fix" : "Add cuisine"}
              </Text>
            </Pressable>
          )}
          {r.rating != null && (
            <Text style={styles.heroRating}>
              ★ {r.rating.toFixed(1)}{r.user_rating_count ? ` · ${r.user_rating_count.toLocaleString()} reviews on Google` : ""}
            </Text>
          )}
          {blurb ? (
            <Text style={styles.heroBlurb}>{blurb}</Text>
          ) : blurbLoading ? (
            <Text style={styles.heroBlurbLoading}>Reading reviews…</Text>
          ) : null}
          {ineligibilityHint(r) && (
            <Text style={styles.ineligibleHint}>{ineligibilityHint(r)}</Text>
          )}
          {matchReasons.length > 0 && (
            <View style={styles.reasonRow}>
              {matchReasons.map((rr, i) => (
                <Text key={i} style={styles.reasonText}>· {rr}</Text>
              ))}
            </View>
          )}
          </View>
        </View>

        {/* Action row */}
        <View style={styles.actions}>
          <Pressable onPress={handleSave} disabled={showSaved} style={[styles.actionBtn, showSaved && styles.actionBtnDone]}>
            <Text style={[styles.actionBtnText, showSaved && styles.actionBtnTextDone]}>
              {saving ? "…" : showSaved ? "Saved" : "Save"}
            </Text>
          </Pressable>
          <Pressable onPress={() => {
            void trackRecEvent("maps_opened", r.google_place_id, { ...(recContextFor(r.google_place_id) ?? { surface: "detail" }), provider: "apple" });
            openInAppleMaps(r.name, { address: r.address, lat: r.latitude, lng: r.longitude });
          }} style={styles.actionGhost}>
            <Text style={styles.actionGhostText}>Apple Maps</Text>
          </Pressable>
          <Pressable onPress={() => {
            void trackRecEvent("maps_opened", r.google_place_id, { ...(recContextFor(r.google_place_id) ?? { surface: "detail" }), provider: "google" });
            openInGoogleMaps(r.name, { address: r.address, lat: r.latitude, lng: r.longitude, placeId: r.google_place_id });
          }} style={styles.actionGhost}>
            <Text style={styles.actionGhostText}>Google Maps</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => router.push(`/similar/${r.google_place_id}` as any)}
          style={({ pressed }) => [styles.similarBtn, pressed && { opacity: 0.85 }]}
        >
          <Text style={styles.similarBtnText}>Find more like {r.name}</Text>
        </Pressable>

        {admin && (
          <Pressable
            onPress={handleBlacklist}
            style={({ pressed }) => [styles.blacklistBtn, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.blacklistBtnText}>Remove from recommendations (admin)</Text>
          </Pressable>
        )}

        <Spacer size={24} />

        {/* Your items here — surfaces the post-visit ratings the user gave. */}
        {myItems.length > 0 && (
          <>
            <Text style={type.micro}>YOUR ITEMS HERE</Text>
            <Spacer size={8} />
            {myItems.slice(0, 6).map((m) => (
              <View key={m.item.id} style={styles.itemRow}>
                <Text style={styles.itemName} numberOfLines={1}>{m.item.name}</Text>
                <View style={[styles.ratingPill, ratingPillStyle(m.rating)]}>
                  <Text style={[styles.ratingPillText, ratingPillTextStyle(m.rating)]}>
                    {ratingLabel(m.rating)}
                  </Text>
                </View>
              </View>
            ))}
            <Spacer size={20} />
          </>
        )}

        {/* What people loved here — aggregate signal across all users. */}
        {topItems.length > 0 && (
          <>
            <Text style={type.micro}>WHAT PEOPLE LOVED</Text>
            <Spacer size={8} />
            {topItems.slice(0, 5).map((it) => (
              <View key={it.id} style={styles.itemRow}>
                <Text style={styles.itemName} numberOfLines={1}>{it.name}</Text>
                <Text style={styles.lovedCount}>
                  ♥ {it.loved_count}
                </Text>
              </View>
            ))}
            <Spacer size={20} />
          </>
        )}

        {/* Your visits */}
        <Text style={type.micro}>YOUR HISTORY HERE</Text>
        <Spacer size={8} />
        {visits.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyGlyph}>◎</Text>
            <Text style={styles.emptyLine}>No visits here yet.</Text>
            {/* A dead end until now: the screen stated a fact about you and
                offered no way to change it. Passive capture only catches
                places you go while carrying the phone with location on, so
                "I have been here" is a normal thing to want to say — and
                every visit logged here is a real signal into the taste graph,
                which is the thing running short. */}
            <Spacer size={12} />
            <Pressable onPress={logBeenHere} disabled={logging} style={styles.beenHere} accessibilityRole="button">
              <Text style={styles.beenHereText}>{logging ? "Adding…" : "I've been here"}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Text style={styles.visitCount}>
              {visits.length} visit{visits.length === 1 ? "" : "s"}
            </Text>
            {visits.map((v) => (
              <Pressable
                key={v.id}
                onPress={() => router.push(`/visit/${v.id}`)}
                style={styles.visitRow}
              >
                {v.photo_url ? (
                  <Image source={{ uri: v.photo_url }} style={styles.visitThumb} />
                ) : (
                  <View style={styles.visitDot} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.visitDate}>
                    {new Date(v.visited_at).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}
                  </Text>
                  <Text style={[type.small, { marginTop: 2 }]}>
                    {new Date(v.visited_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                    {" · "}{cap(v.meal_type)}
                  </Text>
                  {v.notes && <Text style={styles.visitNote} numberOfLines={2}>"{v.notes}"</Text>}
                </View>
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>

      <CuisinePicker
        visible={cuisinePickerOpen}
        current={r.cuisine_type}
        onPick={(c) => { void submitCuisineOverride(c); }}
        onClose={() => setCuisinePickerOpen(false)}
      />
    </SafeAreaView>
  );
}

// Translate raw Supabase/PostgREST errors into something a non-technical
// user can act on. The default just returns the error message — we
// override only for codes/messages we've actually seen surface in the app.
function humanizeSupabaseError(err: { message?: string; code?: string } | null | undefined): string {
  if (!err) return "Something went wrong. Try again.";
  const msg = (err.message ?? "").toLowerCase();
  if (err.code === "42501" || msg.includes("permission") || msg.includes("rls")) {
    return "You don't have permission to do that.";
  }
  if (msg.includes("network") || msg.includes("failed to fetch") || msg.includes("timeout")) {
    return "Couldn't reach Palate. Check your connection and try again.";
  }
  if (msg.includes("duplicate") || msg.includes("conflict")) {
    return "This correction already exists. Refresh and try again.";
  }
  return err.message ?? "Something went wrong. Try again.";
}

// Maps the classifier's machine reason codes to a single-line user-facing
// note. Returns null when the place IS eligible for discovery — caller
// hides the slot in that case.
function ineligibilityHint(
  r: EligibilityInput & { ineligibility_reason?: string | null },
): string | null {
  if (r.recommendation_eligibility == null || r.recommendation_eligibility > 0) {
    // Classifier says eligible — or hasn't run. The shared gate may still
    // exclude this venue (name-matched national chain, DB chain flag, non-gem
    // café), and this screen must agree with what discovery actually does.
    // Disagreeing is the bug a tester hit: Home recommended Domino's while
    // this screen called it a national chain.
    return ineligibilityReason(r);
  }
  switch (r.ineligibility_reason) {
    case "airport":         return "Inside an airport. Not surfaced in discovery.";
    case "lounge_gated":    return "Members only or airport lounge. Not surfaced in discovery.";
    case "lounge":          return "Lounge. Not surfaced in discovery.";
    case "fast_food":       return "Fast food. Not surfaced in discovery.";
    case "hotel":
    case "hotel_generic":   return "Hotel restaurant. Not surfaced in discovery.";
    case "national_chain":  return "National chain. Not surfaced in discovery.";
    default:                return "Not surfaced in discovery.";
  }
}

function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1).replace(/_/g, " ") : s;
}

function ratingLabel(r: "loved" | "ok" | "not_for_me"): string {
  if (r === "loved") return "Loved";
  if (r === "ok") return "OK";
  return "Not for me";
}

function ratingPillStyle(r: "loved" | "ok" | "not_for_me") {
  if (r === "loved") return { backgroundColor: colors.redTint, borderColor: colors.redTintBorder };
  if (r === "ok") return { backgroundColor: colors.faint, borderColor: colors.line };
  return { backgroundColor: colors.paper, borderColor: colors.line };
}

function ratingPillTextStyle(r: "loved" | "ok" | "not_for_me") {
  if (r === "loved") return { color: colors.red };
  if (r === "ok") return { color: colors.mute };
  return { color: colors.mute };
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderBottomColor: colors.line, borderBottomWidth: 1,
  },
  closeBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: "center", justifyContent: "center", backgroundColor: colors.faint,
  },
  closeText: { fontSize: 18, fontWeight: "700", color: colors.ink },
  body: { padding: spacing.lg, paddingBottom: 80 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg },

  // A near-black slab on a light page is the single most template-looking
  // thing in the app. The hero is now the same white card as everything
  // else; ink fills are reserved for the tab bar and one primary CTA.
  heroCard: {
    // No padding — the art is full-bleed; the blocks below carry their own.
    paddingBottom: card.padding,
    borderRadius: card.radius,
    overflow: "hidden",
    backgroundColor: colors.faint,
    ...shadow.card,
  },
  heroTopRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  heroBody: { paddingHorizontal: card.padding, paddingTop: card.padding },
  heroName: {
    flex: 1, ...type.display, color: colors.ink,
  },
  heroSub: { ...type.small, marginTop: 8 },
  heroCuisineMuted: {
    color: colors.mute, fontStyle: "italic",
  },
  cuisineCorrect: {
    ...type.small, marginTop: 6,
    textDecorationLine: "underline",
  },
  correctedRow: {
    flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8,
  },
  correctedBadge: {
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6,
    backgroundColor: colors.paper,
  },
  correctedBadgeText: { color: colors.ink, fontSize: 11, fontWeight: "700" },
  heroRating: { ...type.small, marginTop: 6 },
  heroBlurb: {
    ...type.body, color: colors.inkDim, marginTop: 12, fontStyle: "italic",
  },
  heroBlurbLoading: {
    ...type.small, marginTop: 12, fontStyle: "italic",
  },
  ineligibleHint: {
    ...type.small, marginTop: 10,
  },
  // Red earns attention here (the match number) and on the primary CTA.
  // Nowhere else on this screen.
  matchBadge: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    backgroundColor: colors.redTint, borderWidth: 1, borderColor: colors.redTintBorder,
  },
  matchBadgeText: { color: colors.redText, fontSize: 12, fontWeight: "800" },
  // "New to you" is a fact, not a call to action — neutral outline.
  newBadge: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line,
  },
  newBadgeText: { color: colors.mute, fontSize: 12, fontWeight: "700" },
  reasonRow: { marginTop: 12, gap: 4 },
  reasonText: { ...type.small, color: colors.inkDim },

  actions: { flexDirection: "row", gap: 8, marginTop: 14 },
  actionBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: "center",
  },
  actionBtnDone: { backgroundColor: colors.faint, borderWidth: 1, borderColor: colors.line },
  actionBtnText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  actionBtnTextDone: { color: colors.mute },
  actionGhost: {
    paddingHorizontal: 12, paddingVertical: 12, borderRadius: 14,
    backgroundColor: colors.faint, borderWidth: 1, borderColor: colors.line,
  },
  actionGhostText: { fontSize: 13, fontWeight: "700", color: colors.ink },
  similarBtn: {
    marginTop: 12,
    backgroundColor: colors.ink,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: "center",
  },
  similarBtnText: { color: "#fff", fontSize: 15, fontWeight: "700" },

  // Admin-only maintenance. It was a red bordered pill, which put it at the
  // same visual weight as Save — a plain text link is the correct altitude.
  blacklistBtn: {
    marginTop: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  blacklistBtnText: { color: colors.mute, fontSize: 13, fontWeight: "600", textDecorationLine: "underline" },

  emptyState: { alignItems: "center", paddingVertical: spacing.lg, gap: 6 },
  emptyGlyph: { fontSize: 22, color: colors.line },
  beenHere: {
    paddingVertical: 10, paddingHorizontal: 20, borderRadius: 999,
    backgroundColor: colors.primaryFill,
  },
  beenHereText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  emptyLine: { ...type.small },
  visitCount: { ...type.subtitle, marginBottom: 10 },
  visitRow: {
    flexDirection: "row", alignItems: "center", gap: 12,
    paddingVertical: 12,
    borderBottomColor: colors.line, borderBottomWidth: 1,
  },
  visitThumb: { width: 44, height: 44, borderRadius: 10, backgroundColor: colors.faint },
  visitDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.mute },
  visitDate: { fontSize: 15, fontWeight: "700", color: colors.ink },
  visitNote: { fontSize: 13, color: colors.mute, marginTop: 4, fontStyle: "italic", lineHeight: 18 },

  itemRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomColor: colors.line, borderBottomWidth: 1,
    gap: 12,
  },
  itemName: { flex: 1, fontSize: 14, fontWeight: "700", color: colors.ink },
  ratingPill: {
    paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  ratingPillText: { fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  lovedCount: { fontSize: 12, fontWeight: "700", color: colors.red },
});
