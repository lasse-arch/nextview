import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAvailability, type ParsedAvailability } from "./availability-parse";

// The window: Tuesday 1 Dec 2026 and 14 weeks on.
const W = { today: "2026-12-01", last: "2027-03-09" };
const ok = (s: string) => {
  const r = parseAvailability(s, W);
  assert.ok(!("error" in r), `"${s}": ${"error" in r ? r.error : ""}`);
  return r as ParsedAvailability;
};

test("the example: a week, only 11-20, not Saturday and Sunday", () => {
  const r = ok("uge 50, kun fra 11-20 hver dag, dog ikke lørdag og søndag");
  assert.deepEqual(r.dates, ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
  assert.deepEqual(r.span, { fromMin: 660, toMin: 1200 });
});

test("weeks across new year, and week ranges", () => {
  assert.deepEqual(ok("uge 1").dates[0], "2027-01-04");
  assert.equal(ok("uge 50-51 hverdage").dates.length, 10);
  assert.equal(ok("uge 50 og 52 weekend").dates.length, 4);
});

test("weekdays in a month, with a time and a word", () => {
  const r = ok("hverdage i december 8.30-16");
  assert.ok(r.dates.every((d) => d.startsWith("2026-12")));
  assert.equal(r.dates.length, 23); // Tue 1 - Thu 31 Dec, weekends out
  assert.deepEqual(r.span, { fromMin: 510, toMin: 960 });
  assert.deepEqual(ok("man-ons i januar formiddag").span, { fromMin: 480, toMin: 720 });
  assert.equal(ok("man-ons i januar formiddag").dates.length, 12);
});

test("a range of days, one day, and leaving some out", () => {
  assert.equal(ok("1.-15. dec").dates.length, 15);
  assert.deepEqual(ok("24. dec").dates, ["2026-12-24"]);
  assert.equal(ok("fra 28. dec til 3. jan undtagen 1/1").dates.length, 6);
  assert.equal(ok("alle dage undtagen weekender").dates.filter((d) => [0, 6].includes(new Date(d).getUTCDay())).length, 0);
});

test("not available, and relative weeks", () => {
  const r = ok("næste uge ikke ledig");
  assert.equal(r.span, null);
  assert.deepEqual(r.dates[0], "2026-12-07");
  assert.equal(r.dates.length, 7);
  assert.equal(ok("denne uge").dates.length, 6); // Tue-Sun: Monday has passed
});

test("nonsense says so", () => {
  assert.ok("error" in parseAvailability("uge 30", W));
  assert.ok("error" in parseAvailability("uge 50 20-11", W));
});
