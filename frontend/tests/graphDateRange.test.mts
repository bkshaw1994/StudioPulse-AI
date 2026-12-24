import assert from "node:assert/strict";
import test from "node:test";
import {
  filterDayEntriesByDateRange,
  filterVideosByDateRange,
  getGraphDateRangeLabel,
} from "../src/lib/graphDateRange.ts";

const NOW_MS = Date.parse("2026-12-17T12:00:00Z");

test("filterVideosByDateRange filters to 7d, 28d, and all", () => {
  const videos = [
    { id: "today", publishedAt: "2026-12-17T08:00:00Z" },
    { id: "day6", publishedAt: "2026-12-11T12:00:00Z" },
    { id: "day15", publishedAt: "2026-12-02T12:00:00Z" },
    { id: "day40", publishedAt: "2026-11-07T12:00:00Z" },
    { id: "missing", publishedAt: "" },
    { id: "invalid", publishedAt: "not-a-date" },
  ];

  assert.deepEqual(
    filterVideosByDateRange(videos, "7d", NOW_MS).map((v) => v.id),
    ["today", "day6"]
  );
  assert.deepEqual(
    filterVideosByDateRange(videos, "28d", NOW_MS).map((v) => v.id),
    ["today", "day6", "day15"]
  );
  assert.equal(filterVideosByDateRange(videos, "all", NOW_MS).length, 6);
});

test("filterDayEntriesByDateRange filters calendar keys to 7d, 28d, and all", () => {
  const days = [
    { dateKey: "2026-11-01" },
    { dateKey: "2026-11-20" },
    { dateKey: "2026-12-11" },
    { dateKey: "2026-12-17" },
  ];

  assert.deepEqual(
    filterDayEntriesByDateRange(days, "7d", NOW_MS).map((d) => d.dateKey),
    ["2026-12-11", "2026-12-17"]
  );
  assert.deepEqual(
    filterDayEntriesByDateRange(days, "28d", NOW_MS).map((d) => d.dateKey),
    ["2026-11-20", "2026-12-11", "2026-12-17"]
  );
  assert.equal(filterDayEntriesByDateRange(days, "all", NOW_MS).length, 4);
});

test("getGraphDateRangeLabel returns human-readable labels", () => {
  assert.equal(getGraphDateRangeLabel("7d"), "Last 7 Days");
  assert.equal(getGraphDateRangeLabel("28d"), "Last 28 Days");
  assert.equal(getGraphDateRangeLabel("all"), "All Time");
});
