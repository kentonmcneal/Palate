// Install in mobile/lib/__tests__/feedback-provenance.test.ts.
// Exercise the real ingestion and graph mapping; only external reads are mocked.
const mockRows: Record<string, unknown[]> = {};
const mockFrom = jest.fn((table: string) => {
  const query: any = {
    select: jest.fn(() => query),
    eq: jest.fn(() => query),
    then: (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: mockRows[table] ?? [], error: null }).then(resolve),
  };
  return query;
});
jest.mock('../supabase', () => ({ supabase: {
  auth: { getUser: jest.fn(async () => ({ data: { user: { id: 'fixture-user' } } })) },
  from: (...args: [string]) => mockFrom(...args),
} }));
jest.mock('../flags', () => ({ isFlagEnabled: jest.fn(async () => false) }));
jest.mock('../dislikes', () => ({
  EMPTY_DISLIKES: {},
  listDislikes: jest.fn(async () => []),
  buildDislikeProfile: jest.fn(() => ({})),
}));
// Vector loading is unrelated to rating provenance and must not perform I/O.
jest.mock('../taste-vector', () => ({ computeTasteVector: jest.fn() }));

import { loadPersonalSignal, invalidatePersonalSignal } from '../personal-signal';
import { assembleGraph, emptyVector } from '../recommendation/taste-graph';
import { explainCompatibility } from '../recommendation/explanations';

const restaurant = { google_place_id: 'thai-place', cuisine_type: 'thai' };
const candidate = { ...restaurant, name: 'Thai restaurant' };
const neutral = { s: 0.5, matched: false };
const parts = { taste: neutral, behavior: neutral, social: neutral,
  quality: neutral, novelty: neutral, personalDelta: 0 };
const visit = (rating: 'loved' | 'not_for_me' | 'ok' | null) => ({
  restaurant_id: 'restaurant-1', overall_rating: rating,
  visited_at: '2026-10-18T12:00:00Z', restaurant,
});
const dish = (rating: 'loved' | 'not_for_me') => ({
  rating, item: { restaurant_id: 'restaurant-1', restaurant },
});

beforeEach(() => {
  invalidatePersonalSignal(); mockFrom.mockClear();
  for (const key of Object.keys(mockRows)) delete mockRows[key];
});
afterEach(() => invalidatePersonalSignal());

async function explainLoaded() {
  const personal = await loadPersonalSignal();
  const graph = assembleGraph(emptyVector(), personal);
  return { personal, reasons: explainCompatibility(graph, candidate, parts) };
}

test('restaurant-only positive ratings do not invent rated dishes', async () => {
  mockRows.visits = [visit('loved'), visit('loved')];
  const { personal, reasons } = await explainLoaded();
  expect(personal.placeSentimentByPlaceId.get('thai-place')?.loved).toBe(2);
  expect(personal.itemSentimentByPlaceId.size).toBe(0);
  expect(reasons).toContain("You've given positive feedback on Thai food.");
  expect(reasons.join(' ')).not.toMatch(/\bdishes?\b|\b2\b/i);
});

test('mixed dish and visit feedback is not a count of distinct dishes or meals', async () => {
  mockRows.visits = [visit('loved')];
  mockRows.menu_item_ratings = [dish('loved')];
  const { personal, reasons } = await explainLoaded();
  expect(personal.itemSentimentByCuisine.get('thai')?.loved).toBe(2);
  expect(personal.itemSentimentByPlaceId.get('thai-place')?.loved).toBe(1);
  expect(reasons).toContain("You've given positive feedback on Thai food.");
  expect(reasons.join(' ')).not.toMatch(/\bdishes?\b|\bmeals?\b|\b2\b/i);
});

test('restaurant-only negative ratings do not invent disliked dishes', async () => {
  mockRows.visits = [visit('not_for_me'), visit('not_for_me')];
  const { personal, reasons } = await explainLoaded();
  expect(personal.itemSentimentByCuisine.get('thai')?.not_for_me).toBe(2);
  expect(personal.itemSentimentByPlaceId.size).toBe(0);
  expect(reasons).toContain("You've given negative feedback on Thai food.");
  expect(reasons.join(' ')).not.toMatch(/\bdishes?\b/i);
});

test('unrated visits remain history without becoming positive sentiment', async () => {
  mockRows.visits = [visit(null), visit(null)];
  const { personal, reasons } = await explainLoaded();
  expect(personal.visitsByPlaceId.get('thai-place')).toBe(2);
  expect(personal.placeSentimentByPlaceId.size).toBe(0);
  expect(personal.itemSentimentByCuisine.size).toBe(0);
  expect(reasons.join(' ')).not.toMatch(/positive feedback|loved|liked|dishes/i);
  expect(mockFrom).toHaveBeenCalledWith('visits');
  expect(mockFrom).toHaveBeenCalledWith('menu_item_ratings');
});
