import { test } from "node:test";
import assert from "node:assert/strict";
import { rankDrop } from "./report-shared";

const days = (start: string, positions: (number | null)[]) =>
  positions.map((position, i) => ({ day: new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10), position }));

test("a steady word that falls two days in a row after the move is a fall", () => {
  const h = [...days("2027-01-01", [4, 5, 4, 4, 5, 4, 4]), ...days("2027-01-09", [5, 12, 13])];
  assert.deepEqual(rankDrop(h, "2027-01-08", "2027-01-11"), { base: 4, now: 13, limit: 3 });
});

test("one bad day is noise", () => {
  const h = [...days("2027-01-01", [4, 5, 4, 4, 5, 4, 4]), ...days("2027-01-09", [5, 5, 14])];
  assert.equal(rankDrop(h, "2027-01-08", "2027-01-11"), null);
});

test("a word that always jumps around needs a bigger fall", () => {
  const h = [...days("2027-01-01", [5, 12, 6, 14, 5, 13, 6]), ...days("2027-01-09", [13, 14])];
  assert.equal(rankDrop(h, "2027-01-08", "2027-01-10"), null);
});

test("falling out of the first 30 counts", () => {
  const h = [...days("2027-01-01", [8, 8, 9, 8]), ...days("2027-01-09", [null, null])];
  assert.deepEqual(rankDrop(h, "2027-01-08", "2027-01-10"), { base: 8, now: 31, limit: 3 });
});

test("a word we were never found on can't fall", () => {
  const h = [...days("2027-01-01", [null, null, null]), ...days("2027-01-09", [null, null])];
  assert.equal(rankDrop(h, "2027-01-08", "2027-01-10"), null);
});

test("without a starting point the reference is two weeks back", () => {
  const h = days("2027-02-01", [3, 3, 4, 3, 3, 3, 4, 3, 3, 3, 3, 3, 9, 10]);
  assert.deepEqual(rankDrop(h, null, "2027-02-14"), { base: 3, now: 10, limit: 3 });
});
