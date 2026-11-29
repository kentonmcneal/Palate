import React from 'react';
const TestRenderer = require('react-test-renderer');
const {act} = TestRenderer;
import { Impression, ImpressionScrollView, resetImpressionsForTest } from '../../components/Impressions';

// Match RN0.86's host contract: a numeric tag never reaches either callback.
const mockInner = { nativeHost: true };
const mockMeasure = jest.fn();
const mockState = { currentState: "active", listeners: new Set<(state: string) => void>() };
function appState(state: string) { mockState.currentState = state; for (const fn of mockState.listeners) fn(state); }
jest.mock('react-native', () => {
  const React = require('react');
  return Object.create(jest.requireActual('react-native'), Object.getOwnPropertyDescriptors({
    AppState: { get currentState() { return mockState.currentState; }, addEventListener: (_: string, fn: (state: string) => void) => { mockState.listeners.add(fn); return { remove: () => mockState.listeners.delete(fn) }; } },
    ScrollView: React.forwardRef((props: any, ref: any) => {
      React.useImperativeHandle(ref, () => ({
        getInnerViewNode: () => 17,
        getInnerViewRef: () => mockInner,
      }));
      return React.createElement('ScrollHost', props, props.children);
    }),
    View: React.forwardRef((props: any, ref: any) => {
      React.useImperativeHandle(ref, () => ({ measureLayout: mockMeasure }));
      return React.createElement('CardHost', props, props.children);
    }),
  }));
});
let tree: any;
let seen: jest.Mock;
let cardY: number;
async function mount(id = 'place') {
  await act(async () => { tree = TestRenderer.create(
    <ImpressionScrollView><Impression id={id} surface="home" onSeen={seen} /></ImpressionScrollView>,
  ); });
  act(() => {
    tree.root.findByType('ScrollHost' as any).props.onLayout({nativeEvent:{layout:{height:800}}});
    tree.root.findByType('CardHost' as any).props.onLayout({nativeEvent:{layout:{height:200}}});
  });
}
beforeEach(() => {
  jest.useFakeTimers(); jest.setSystemTime(new Date('2026-10-18T12:00:00Z'));
  mockState.currentState = "active"; mockState.listeners.clear();
  resetImpressionsForTest(); seen = jest.fn(); cardY = 100;
  mockMeasure.mockReset().mockImplementation((ancestor, success) => {
    if (ancestor === mockInner) success(0, cardY, 200, 200);
  });
});
afterEach(() => { if (tree) act(() => tree.unmount()); jest.useRealTimers(); });
test('measures against native content ref and fires only after visible dwell', async () => {
  await mount();
  expect(mockMeasure.mock.calls.every(([ancestor]) => ancestor === mockInner)).toBe(true);
  act(() => jest.advanceTimersByTime(499)); expect(seen).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(1)); expect(seen).toHaveBeenCalledTimes(1);
});
test('an offscreen card is not an impression', async () => {
  cardY=1000; await mount(); act(() => jest.advanceTimersByTime(1000)); expect(seen).not.toHaveBeenCalled();
});
test('scrolling out before dwell cancels the impression', async () => {
  await mount(); act(() => jest.advanceTimersByTime(250));
  act(() => tree.root.findByType('ScrollHost' as any).props.onScroll({nativeEvent:{contentOffset:{y:1000},layoutMeasurement:{height:800}}}));
  act(() => jest.advanceTimersByTime(1000)); expect(seen).not.toHaveBeenCalled();
});
test('unmount cancels pending dwell and remount can record actual exposure', async () => {
  await mount(); act(() => jest.advanceTimersByTime(250)); act(() => tree.unmount());
  act(() => jest.advanceTimersByTime(1000)); expect(seen).not.toHaveBeenCalled();
  await mount(); act(() => jest.advanceTimersByTime(500)); expect(seen).toHaveBeenCalledTimes(1);
});
test('failed measurement never becomes an impression', async () => {
  mockMeasure.mockImplementation(() => {}); await mount();
  act(() => jest.advanceTimersByTime(1000)); expect(seen).not.toHaveBeenCalled();
});

test('backgrounding cancels dwell and foreground requires a fresh full dwell', async () => {
  await mount(); act(() => jest.advanceTimersByTime(250));
  act(() => appState('background')); act(() => jest.advanceTimersByTime(1000));
  expect(seen).not.toHaveBeenCalled();
  act(() => appState('active')); act(() => jest.advanceTimersByTime(499));
  expect(seen).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(1)); expect(seen).toHaveBeenCalledTimes(1);
});
test.each(['inactive','background','unknown'])('does not count layout while %s', async state => {
  mockState.currentState=state; await mount(); act(() => jest.advanceTimersByTime(1000));
  expect(seen).not.toHaveBeenCalled();
});
test('late pre-background measurement cannot start a new dwell after resume', async () => {
  const callbacks: any[]=[]; mockMeasure.mockImplementation((_ancestor,success)=>callbacks.push(success));
  await mount(); const stale=callbacks.slice();
  act(() => appState('background')); act(() => appState('active'));
  act(() => stale.forEach(cb=>cb(0,100,200,200)));
  act(() => jest.advanceTimersByTime(1000)); expect(seen).not.toHaveBeenCalled();
  act(() => callbacks[callbacks.length-1](0,100,200,200));
  act(() => jest.advanceTimersByTime(500)); expect(seen).toHaveBeenCalledTimes(1);
});
test('unmount removes app-state subscription and rejects late measurement', async () => {
  const callbacks: any[]=[]; mockMeasure.mockImplementation((_ancestor,success)=>callbacks.push(success));
  await mount(); act(() => tree.unmount()); expect(mockState.listeners.size).toBe(0);
  act(() => callbacks.forEach(cb=>cb(0,100,200,200)));
  act(() => jest.advanceTimersByTime(1000)); expect(seen).not.toHaveBeenCalled();
});
