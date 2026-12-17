import test from "node:test";
import assert from "node:assert/strict";
import { formatDateTime } from "../src/lib/dateTime.ts";

test("formatDateTime uses a stable locale and timezone", () => {
  assert.equal(formatDateTime("2026-12-17T15:18:28.000Z"), "12/17/2026, 3:18:28 PM");
});

test("formatDateTime preserves invalid date handling", () => {
  assert.equal(formatDateTime("not-a-date"), "Invalid Date");
});
