import { test } from "node:test";
import assert from "node:assert/strict";
import { milestones, season } from "./celebration-rules";

const d = (s: string) => new Date(s);

test("a seller's million, and the team's from 2 million", () => {
  const m = milestones([
    { sellerId: "g", at: d("2026-10-01"), value: 600_000 },
    { sellerId: "v", at: d("2026-11-01"), value: 900_000 },
    { sellerId: "g", at: d("2026-12-07"), value: 450_000 },
  ]);
  assert.deepEqual(
    m.map((x) => [x.who, x.amount, x.at.toISOString().slice(0, 10)]),
    [["g", 1_000_000, "2026-12-07"]],
  );
  const more = milestones([
    { sellerId: "g", at: d("2026-10-01"), value: 1_200_000 },
    { sellerId: "v", at: d("2026-11-01"), value: 900_000 },
  ]);
  assert.deepEqual(more.map((x) => [x.who, x.amount]), [["g", 1_000_000], ["team", 2_000_000]]);
});

test("one big sale passes several millions at once", () => {
  assert.deepEqual(milestones([{ sellerId: "g", at: d("2026-01-01"), value: 3_100_000 }]).map((x) => [x.who, x.amount]), [["g", 1_000_000], ["g", 2_000_000], ["g", 3_000_000], ["team", 2_000_000], ["team", 3_000_000]]);
});

test("Christmas 20-24 December and New Year's Eve, in Danish time", () => {
  assert.equal(season(d("2026-12-19T22:59:00Z")), null);
  assert.equal(season(d("2026-12-19T23:30:00Z")), "jul");
  assert.equal(season(d("2026-12-24T12:00:00Z")), "jul");
  assert.equal(season(d("2026-12-25T12:00:00Z")), null);
  assert.equal(season(d("2026-12-31T12:00:00Z")), "nytaar");
  assert.equal(season(d("2027-01-01T12:00:00Z")), null);
});
