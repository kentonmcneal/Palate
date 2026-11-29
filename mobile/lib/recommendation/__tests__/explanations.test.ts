import { assembleGraph, emptyVector } from "../taste-graph";
import { computeCompatibility } from "../compatibility";
import { explainCompatibility, explainRightNow } from "../explanations";

const place = { google_place_id: "unknown", name: "Unknown place" };
const unmatched = { s: 0.5, matched: false };
const parts = {
  taste: unmatched, behavior: unmatched, social: unmatched,
  quality: unmatched, novelty: unmatched, personalDelta: 0,
};
const unsupported = /well reviewed|nearby|familiar|usually like|flavor profile|close and highly compatible/i;

it.each([0, 12])("does not invent evidence for an unclassified place with %i visits", (visits) => {
  const vector = emptyVector();
  vector.visitCount = visits;
  const result = computeCompatibility(assembleGraph(vector, null), place);
  expect(result.reasons.length).toBeGreaterThan(0);
  expect(result.reasons.join(" ")).not.toMatch(unsupported);
  expect(result.reasons.join(" ")).toMatch(/estimate/i);
});

it("describes strong reviews without inventing familiarity or proximity", () => {
  const graph = assembleGraph(emptyVector(), null);
  const result = computeCompatibility(graph, { ...place, rating: 4.8, user_rating_count: 200 });
  expect(result.reasons.join(" ")).toMatch(/strong reviews/i);
  expect(result.reasons.join(" ")).not.toMatch(/nearby|familiar/i);
});

it("does not claim strong reviews from one rating", () => {
  const graph = assembleGraph(emptyVector(), null);
  const result = computeCompatibility(graph, { ...place, rating: 5, user_rating_count: 1 });
  expect(result.reasons.join(" ")).not.toMatch(/strong reviews|well reviewed/i);
});

it("preserves explicit feedback and friend evidence", () => {
  const graph = assembleGraph(emptyVector(), null);
  graph.itemSentimentByCuisine.set("thai", { loved: 2, not_for_me: 0 });
  graph.friendVisitsByPlace.set(place.google_place_id, 1);
  expect(explainCompatibility(graph, { ...place, cuisine_type: "thai" }, parts)).toEqual([
    "You've given positive feedback on Thai food.", "A friend has visited.",
  ]);
});

it("does not infer flavor compatibility from exploration alone", () => {
  const graph = assembleGraph(emptyVector(), null);
  graph.explorationRate = 0.8;
  const reasons = explainCompatibility(graph, place, { ...parts, novelty: { s: 0.8, matched: true } });
  expect(reasons.join(" ")).not.toMatch(/flavor profile/i);
});

it.each([false, true])("keeps a reasonless Right Now result honest (stretch=%s)", (isStretch) => {
  const compat = computeCompatibility(assembleGraph(emptyVector(), null), place);
  const result = explainRightNow({ compat: { ...compat, reasons: [] }, distanceKm: null, isStretch });
  expect(result.primary).not.toMatch(unsupported);
  expect(result.primary).toMatch(/estimate/i);
  expect(result.secondary).toBe(`${compat.score}% match`);
});

it('does not turn observed cuisine affinity into a preference claim',()=>{
 const graph=assembleGraph(emptyVector(),null);
 graph.cuisinesSubregion={thai:1,other:5};
 const reasons=explainCompatibility(graph,{...place,cuisine_subregion:'thai'}, {...parts,taste:{s:0.7,matched:true}});
 expect(reasons.join(' ')).not.toMatch(/preferences|love|like|dishes/i);
 expect(reasons.join(' ')).toMatch(/Thai/);
});
