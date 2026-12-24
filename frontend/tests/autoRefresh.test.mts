import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_AUTO_REFRESH_SECONDS,
  MAX_AUTO_REFRESH_SECONDS,
  MIN_AUTO_REFRESH_SECONDS,
  formatAutoRefreshCountdown,
  normalizeAutoRefreshSeconds,
  readAutoRefreshPrefs,
  requestAutoRefresh,
  subscribeToAutoRefresh,
  subscribeToAutoRefreshPrefs,
  writeAutoRefreshPrefs,
} from "../src/lib/autoRefresh.ts";

test("auto-refresh requests report their source and unsubscribe cleanly", () => {
  const target = new EventTarget();
  const sources: string[] = [];
  const unsubscribe = subscribeToAutoRefresh(target, (source) => sources.push(source));

  requestAutoRefresh(target, "automatic");
  requestAutoRefresh(target, "manual");
  unsubscribe();
  requestAutoRefresh(target, "manual");

  assert.deepEqual(sources, ["automatic", "manual"]);
});

test("auto-refresh prefs normalize intervals, format countdowns, persist, and broadcast", () => {
  assert.equal(normalizeAutoRefreshSeconds(undefined), DEFAULT_AUTO_REFRESH_SECONDS);
  assert.equal(normalizeAutoRefreshSeconds("bad"), DEFAULT_AUTO_REFRESH_SECONDS);
  assert.equal(normalizeAutoRefreshSeconds(2), MIN_AUTO_REFRESH_SECONDS);
  assert.equal(normalizeAutoRefreshSeconds(99999), MAX_AUTO_REFRESH_SECONDS);
  assert.equal(normalizeAutoRefreshSeconds("120"), 120);

  assert.equal(formatAutoRefreshCountdown(0), "00:00");
  assert.equal(formatAutoRefreshCountdown(29), "00:29");
  assert.equal(formatAutoRefreshCountdown(60), "01:00");
  assert.equal(formatAutoRefreshCountdown(125), "02:05");

  const backing = new Map<string, string>();
  const storage = {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => {
      backing.set(key, value);
    },
  };
  const target = new EventTarget();
  const updates: Array<{ enabled: boolean; intervalSeconds: number }> = [];
  const unsubscribe = subscribeToAutoRefreshPrefs(target, (prefs) => updates.push(prefs));

  assert.deepEqual(readAutoRefreshPrefs(storage), {
    enabled: false,
    intervalSeconds: DEFAULT_AUTO_REFRESH_SECONDS,
  });

  const saved = writeAutoRefreshPrefs({ enabled: true, intervalSeconds: 60 }, storage, target);
  assert.deepEqual(saved, { enabled: true, intervalSeconds: 60 });
  assert.deepEqual(readAutoRefreshPrefs(storage), { enabled: true, intervalSeconds: 60 });
  assert.deepEqual(updates, [{ enabled: true, intervalSeconds: 60 }]);

  unsubscribe();
  writeAutoRefreshPrefs({ enabled: false }, storage, target);
  assert.equal(updates.length, 1);
  assert.deepEqual(readAutoRefreshPrefs(null), {
    enabled: false,
    intervalSeconds: DEFAULT_AUTO_REFRESH_SECONDS,
  });
});
