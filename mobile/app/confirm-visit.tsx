import { useMemo, useRef, useState } from "react";
import { View, StyleSheet, Alert, FlatList, Pressable } from "react-native";
import { Text } from "../components/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Button, Spacer } from "../components/Button";
import { colors, spacing, type } from "../theme";
import { saveVisit, recordPromptDecision, rewardCopy } from "../lib/visits";
import { track } from "../lib/analytics";
import { confirmationTime } from "../lib/confirmation-time";
import { accountWriteSession, assertAccountWriteSession } from "../lib/account-write";
import { removeFromInbox , stopOf } from "../lib/passive-confirm";
import { openInAppleMaps, openInGoogleMaps } from "../lib/maps";
import { FirstVisitCelebration } from "../components/FirstVisitCelebration";
import { VisitCelebration } from "../components/VisitCelebration";
import type { Restaurant } from "../lib/places";

export default function ConfirmVisit() {
  const router = useRouter();
  const owner = useRef(accountWriteSession()).current;
  const params = useLocalSearchParams<{
    place_id: string;
    name: string;
    address?: string;
    alternates?: string;
    confidence?: "high" | "medium" | "low";
    inbox_id?: string;
    // Detection characteristics, for outcome analytics only.
    dwell_min?: string;
    accuracy_m?: string;
    detect_source?: string;
    confidence_score?: string;
    candidate_count?: string;
  }>();


  // The detection characteristics behind this prompt, attached to every outcome
  // so thresholds can be tuned from what people actually accept. No
  // coordinates — place_id identifies a venue, not the user's position.
  const detectionProps = {
    dwell_min: params.dwell_min ? Number(params.dwell_min) : null,
    accuracy_m: params.accuracy_m ? Number(params.accuracy_m) : null,
    detect_source: (params.detect_source as string) || null,
    // The calibration pair: what we claimed, against what actually happened.
    // The calibration pair: what we claimed, against what actually happened.
    confidence: params.confidence_score ? Number(params.confidence_score) : null,
    confidence_band: (params.confidence as string) || null,
    candidate_count: params.candidate_count ? Number(params.candidate_count) : null,
  };

  // Clear the source inbox entry (if this confirmation came from one) and log
  // the passive-capture funnel event.
  async function clearInboxIfNeeded(outcome: "confirmed" | "dismissed" = "confirmed") {
    if (params.inbox_id) {
      await removeFromInbox(params.inbox_id as string).catch(() => {});
      void track(outcome === "confirmed" ? "inbox_confirmed" : "inbox_dismissed", { place_id: params.place_id, inbox_id: params.inbox_id, outcome_version: 2, ...detectionProps });
    }
  }

  const [showAlts, setShowAlts] = useState(false);
  const [busy, setBusy] = useState(false);
  // Synchronous guard: state alone cannot stop two taps before a rerender.
  const saveStarted = useRef(false);
  const [burst, setBurst] = useState(0);
  const [celebration, setCelebration] = useState<{
    name: string;
    restaurantId: string;
    visitId: string;
  } | null>(null);

  // Guard the parse: a malformed `alternates` param would otherwise throw
  // during render and white-screen the app (not a catchable handler). Memoized
  // so it doesn't re-parse on every render.
  const alternates: Restaurant[] = useMemo(() => {
    try {
      return params.alternates ? JSON.parse(params.alternates as string) : [];
    } catch {
      return [];
    }
  }, [params.alternates]);

  async function handleYes() {
    if (saveStarted.current) return;
    saveStarted.current = true;
    let persisted = false;
    setBusy(true);
    try {
      const visitedAt = params.inbox_id
        ? await confirmationTime(params.inbox_id, params.place_id, params.place_id, owner)
        : undefined; // Existing foreground proximity flow has no stored encounter.
      assertAccountWriteSession(owner);
      const result = await saveVisit({ googlePlaceId: params.place_id as string, source: "auto", visitedAt });
      persisted = true;
      await recordPromptDecision(params.place_id as string, "confirmed", await stopOf({ inboxId: params.inbox_id }));
      void track("confirm_yes", { place_id: params.place_id, ...detectionProps });
      await clearInboxIfNeeded();
      if (result.isFirstVisit) {
        setCelebration({
          name: params.name as string,
          restaurantId: result.restaurant_id,
          visitId: result.id,
        });
      } else {
        // Light celebration before we hand off to rate-items.
        setBurst((k) => k + 1);
        setTimeout(() => {
          router.replace({
            pathname: "/rate-items",
            params: {
              restaurant_id: result.restaurant_id,
              visit_id: result.id,
              name: params.name as string,
              place_id: params.place_id as string,
            },
          });
        }, 1100);
      }
    } catch (e: any) {
      if (!persisted) saveStarted.current = false;
      Alert.alert(persisted ? "Visit saved" : "Couldn't save", persisted ? "Your visit was saved, but we couldn’t finish updating this screen. You can close it safely." : (e.message ?? "Try again"));
    } finally {
      setBusy(false);
    }
  }

  async function handleNotNow() {
    if (saveStarted.current) return;
    await recordPromptDecision(params.place_id as string, "dismissed", await stopOf({ inboxId: params.inbox_id }));
    void track("confirm_no", { place_id: params.place_id, inbox_id: params.inbox_id, outcome_version: 2, ...detectionProps });
    await clearInboxIfNeeded("dismissed");
    router.back();
  }

  async function handleSkipToday() {
    if (saveStarted.current) return;
    await recordPromptDecision(params.place_id as string, "skip_today", await stopOf({ inboxId: params.inbox_id }));
    router.back();
  }

  async function handleWrong() {
    if (saveStarted.current) return;
    await recordPromptDecision(params.place_id as string, "wrong_place", await stopOf({ inboxId: params.inbox_id }));
    void track("confirm_correction_started", { place_id: params.place_id, inbox_id: params.inbox_id, outcome_version: 2, ...detectionProps });
    setShowAlts(true);
  }

  async function pickAlternate(p: Restaurant) {
    if (saveStarted.current) return;
    saveStarted.current = true;
    let persisted = false;
    setBusy(true);
    try {
      const visitedAt = params.inbox_id
        ? await confirmationTime(params.inbox_id, params.place_id, p.google_place_id, owner)
        : undefined; // Preserve the active foreground proximity flow.
      assertAccountWriteSession(owner);
      const result = await saveVisit({ googlePlaceId: p.google_place_id, source: "auto", visitedAt });
      persisted = true;
      await recordPromptDecision(p.google_place_id, "confirmed", await stopOf({ inboxId: params.inbox_id }));
      void track("confirm_corrected", { place_id: params.place_id, corrected_place_id: p.google_place_id, visit_id: result.id, inbox_id: params.inbox_id, outcome_version: 2, ...detectionProps });
      await clearInboxIfNeeded();
      if (result.isFirstVisit) {
        setCelebration({
          name: p.name,
          restaurantId: result.restaurant_id,
          visitId: result.id,
        });
      } else {
        setBurst((k) => k + 1);
        setTimeout(() => {
          router.replace({
            pathname: "/rate-items",
            params: {
              restaurant_id: result.restaurant_id,
              visit_id: result.id,
              name: p.name,
              place_id: p.google_place_id,
            },
          });
        }, 1100);
      }
    } catch (e: any) {
      if (!persisted) saveStarted.current = false;
      Alert.alert(persisted ? "Visit saved" : "Couldn't save", persisted ? "Your visit was saved, but we couldn’t finish updating this screen. You can close it safely." : (e.message ?? "Try again"));
    } finally {
      setBusy(false);
    }
  }

  if (showAlts) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.body}>
          <Text style={type.micro}>WRONG PLACE</Text>
          <Text style={styles.h1}>Pick the right one</Text>
          <Spacer />
          <FlatList
            data={alternates}
            keyExtractor={(it) => it.google_place_id}
            renderItem={({ item }) => (
              <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel={`Log visit at ${item.name}`} accessibilityState={{ disabled: busy, busy }} onPress={() => pickAlternate(item)} style={styles.altRow}>
                <View style={{ flex: 1 }}>
                  <Text style={type.subtitle}>{item.name}</Text>
                  {item.address && <Text style={type.small}>{item.address}</Text>}
                </View>
                <Text style={styles.altPick}>Pick</Text>
              </Pressable>
            )}
            ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.line }} />}
            ListEmptyComponent={<Text style={[type.body, { color: colors.mute }]}>No other nearby spots found.</Text>}
          />
          <Spacer />
          <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => { if (!busy) router.back(); }} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.body}>
        <Text style={type.micro}>
          {params.confidence === "medium" ? "POSSIBLE STOP" : "CHECK THIS STOP"}
        </Text>
        <Spacer size={6} />
        <Text style={styles.h1}>{params.name}</Text>
        {params.address && <Text style={[type.body, { color: colors.mute, marginTop: 6 }]}>{params.address}</Text>}

        <Spacer size={32} />
        <Text style={[type.body, { color: colors.ink }]}>
          {params.confidence === "medium"
            ? `Did you get food or a drink at ${params.name}, or were you just nearby?`
            : `Did you get food or a drink at ${params.name}?`}
        </Text>
        <Spacer />
        <Button title="Yes, log visit" onPress={handleYes} loading={busy} />
        {params.confidence === "medium" && (
          <>
            <Spacer size={8} />
            {/* "…or just nearby?" asked a two-way question with one button. */}
            <Button title="Just nearby" variant="ghost" disabled={busy} onPress={handleNotNow} />
          </>
        )}
        <Spacer />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable onPress={() => openInAppleMaps(params.name as string, { address: params.address as string | undefined })} style={styles.mapsBtn}>
            <Text style={styles.mapsBtnText}>Apple Maps</Text>
          </Pressable>
          <Pressable onPress={() => openInGoogleMaps(params.name as string, { address: params.address as string | undefined })} style={styles.mapsBtn}>
            <Text style={styles.mapsBtnText}>Google Maps</Text>
          </Pressable>
        </View>
        <Spacer />
        <Button title="Not here" variant="ghost" disabled={busy} onPress={handleNotNow} />
        <Spacer size={8} />
        {/* Both answers are data. Someone who only ever taps Yes, or only ever
            closes the prompt, teaches the scorer nothing about its misses. */}
        <Text style={[type.small, { color: colors.mute, textAlign: "center" }]}>
          Yes or no, your answer makes Palate more accurate.
        </Text>
        <Spacer />
        <Button title="Wrong restaurant" variant="ghost" disabled={busy} onPress={handleWrong} />
        <Spacer />
        <Button title="Don't ask again today for this place" variant="ghost" disabled={busy} onPress={handleSkipToday} />
      </View>
      <FirstVisitCelebration
        visible={!!celebration}
        restaurantName={celebration?.name ?? ""}
        onDismiss={() => {
          const c = celebration;
          setCelebration(null);
          if (c) {
            router.replace({
              pathname: "/rate-items",
              params: { restaurant_id: c.restaurantId, visit_id: c.visitId, name: c.name },
            });
          } else {
            router.back();
          }
        }}
      />
      <VisitCelebration fire={burst} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  body: { flex: 1, padding: spacing.lg, paddingTop: spacing.xxl },
  h1: { ...type.display },
  altRow: { flexDirection: "row", alignItems: "center", paddingVertical: 14 },
  altPick: { color: colors.red, fontWeight: "700" },
  mapsBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 14,
    backgroundColor: colors.faint, borderWidth: 1, borderColor: colors.line,
    alignItems: "center",
  },
  mapsBtnText: { fontSize: 14, fontWeight: "700", color: colors.ink },
});
