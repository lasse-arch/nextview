import { test } from "node:test";
import assert from "node:assert/strict";
import { contractTerm, periodEndAt } from "./contract-term";
import { contractedMonths } from "./labels";

const start = new Date("2024-01-01T00:00:00Z");
const iso = (d: Date) => d.toISOString().slice(0, 10);

test("periods: 36 months' binding, then 12 at a time - or 36 when nothing else is said", () => {
  assert.equal(iso(periodEndAt(start, 36, 12, 1)), "2027-01-01");
  assert.equal(iso(periodEndAt(start, 36, 12, 2)), "2028-01-01");
  assert.equal(iso(periodEndAt(start, 36, null, 2)), "2030-01-01");
});

test("the running period and the notice deadline follow the renewal's own length", () => {
  const t = contractTerm({ billingStartDate: start, bindingMonths: 36, renewalMonths: 12, autoRenew: true, noticePeriodMonths: 3, terminationNoticeAt: null, contractEndDate: null }, new Date("2027-03-01T00:00:00Z"));
  assert.equal(t.kind, "renews");
  if (t.kind !== "renews") return;
  assert.equal(iso(t.periodEnd), "2028-01-01");
  assert.equal(iso(t.noticeBy), "2027-10-01");
  assert.equal(t.months, 12);
});

test("sold value counts the binding and the renewals started", () => {
  const d = { bindingMonths: 36, billingStartDate: start, liveAt: start, churnedAt: null, contractEndDate: null };
  assert.equal(contractedMonths({ ...d, renewalMonths: 12 }, new Date("2026-06-01T00:00:00Z")), 36);
  assert.equal(contractedMonths({ ...d, renewalMonths: 12 }, new Date("2027-03-01T00:00:00Z")), 48);
  assert.equal(contractedMonths(d, new Date("2027-03-01T00:00:00Z")), 72); // as before: another 36
});
