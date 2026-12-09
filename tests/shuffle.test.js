import { test } from "node:test";
import assert from "node:assert/strict";
import { seededShuffle, parseSeed, mulberry32 } from "../lib/shuffle.js";

const ids = Array.from({ length: 202 }, (_, i) => i + 1);

test("same seed gives the same order; different seeds give different orders", () => {
  assert.deepEqual(seededShuffle(ids, 12345), seededShuffle(ids, 12345));
  assert.notDeepEqual(seededShuffle(ids, 12345), seededShuffle(ids, 54321));
});

test("result is a permutation: every product exactly once, input untouched", () => {
  const copy = [...ids];
  const out = seededShuffle(ids, 99);
  assert.deepEqual(ids, copy);
  assert.equal(new Set(out).size, ids.length);
  assert.deepEqual([...out].sort((a, b) => a - b), ids);
});

test("paging 20 then 8 at a time never repeats or skips a product", () => {
  const order = seededShuffle(ids, 7);
  const seen = [];
  for (let offset = 0, size = 20; offset < order.length; offset += size, size = 8) seen.push(...order.slice(offset, offset + size));
  assert.equal(seen.length, ids.length);
  assert.equal(new Set(seen).size, ids.length);
});

test("PRNG output is uniform enough: each decile gets 10% ± 1.5% of 100k draws", () => {
  const random = mulberry32(2026);
  const buckets = new Array(10).fill(0);
  for (let i = 0; i < 100000; i++) buckets[Math.floor(random() * 10)] += 1;
  for (const b of buckets) assert.ok(Math.abs(b - 10000) < 1500, `bucket ${b}`);
});

test("seed parsing rejects junk", () => {
  assert.equal(parseSeed("42"), 42);
  for (const bad of [null, "", "0", "-5", "abc", "99999999999"]) assert.equal(parseSeed(bad), null);
});
