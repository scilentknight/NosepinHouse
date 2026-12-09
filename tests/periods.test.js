import { test } from "node:test";
import assert from "node:assert/strict";
import { resolvePeriod, bucketKeys, percentChange, PeriodError } from "../lib/dashboard/periods.js";

// 2026-12-07 12:00 in Kathmandu (+05:45) = 06:15 UTC
const now = new Date("2026-12-07T06:15:00Z");
const opts = { now, offset: "+05:45" };

test("today starts at local midnight, not UTC midnight", () => {
  const p = resolvePeriod("today", {}, opts);
  assert.equal(p.from.toISOString(), "2026-12-06T18:15:00.000Z");
  assert.equal(p.to.toISOString(), "2026-12-07T18:15:00.000Z");
  assert.equal(p.days, 1);
  assert.equal(p.previous.from.toISOString(), "2026-12-05T18:15:00.000Z");
});

test("last 7 days includes today and compares with the 7 days before", () => {
  const p = resolvePeriod("7d", {}, opts);
  assert.equal(p.fromDate, "2026-12-01");
  assert.equal(p.toDate, "2026-12-07");
  assert.equal(bucketKeys(p).length, 7);
  assert.equal(p.previous.to.getTime(), p.from.getTime());
});

test("last month is the whole previous calendar month", () => {
  const p = resolvePeriod("last_month", {}, opts);
  assert.equal(p.fromDate, "2026-11-01");
  assert.equal(p.toDate, "2026-11-30");
  assert.equal(p.days, 30);
});

test("this year buckets by month", () => {
  const p = resolvePeriod("this_year", {}, opts);
  assert.equal(p.bucket, "month");
  assert.deepEqual(bucketKeys(p), ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
});

test("custom range is inclusive and validated", () => {
  const p = resolvePeriod("custom", { from: "2026-11-10", to: "2026-11-12" }, opts);
  assert.equal(p.days, 3);
  assert.deepEqual(bucketKeys(p), ["2026-11-10", "2026-11-11", "2026-11-12"]);
  assert.throws(() => resolvePeriod("custom", { from: "2026-11-12", to: "2026-11-10" }, opts), PeriodError);
  assert.throws(() => resolvePeriod("custom", { from: "2026-02-30", to: "2026-03-02" }, opts), PeriodError);
  assert.throws(() => resolvePeriod("custom", { from: "2027-01-01", to: "2027-01-02" }, opts), PeriodError);
  assert.throws(() => resolvePeriod("custom", { from: "2024-01-01", to: "2026-01-02" }, opts), PeriodError);
  assert.throws(() => resolvePeriod("bogus", {}, opts), PeriodError);
});

test("percent change is null without a baseline", () => {
  assert.equal(percentChange(100, 0), null);
  assert.equal(percentChange(150, 100), 50);
  assert.equal(percentChange(50, 100), -50);
});
