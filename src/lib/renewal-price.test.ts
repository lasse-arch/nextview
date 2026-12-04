import { test } from "node:test";
import assert from "node:assert/strict";
import { computeBillingPeriods, computePeriodAmounts } from "./invoice-schedule";
import { monthlyPriceOn } from "./contract-term";
import { contractedContractValue } from "./labels";

// Local dates, as the billing code works in them.
const start = new Date(2024, 0, 1);

test("invoicing: the binding's quarters at its price, the quarters after it at the renewal price", () => {
  const periods = computeBillingPeriods(start, 12, new Date(2025, 11, 31));
  const amounts = computePeriodAmounts(1200 * 12, periods, start, 12, 900);
  assert.deepEqual(amounts, [3600, 3600, 3600, 3600, 2700, 2700, 2700, 2700]);
  // Without a renewal price nothing changes.
  assert.deepEqual(computePeriodAmounts(1200 * 12, periods, start, 12), Array(8).fill(3600));
});

test("invoicing: a binding ending mid-quarter splits the quarter, each part at its own price", () => {
  const periods = computeBillingPeriods(start, 4, new Date(2024, 8, 30)); // binding Jan-Apr, then May-Sep
  const amounts = computePeriodAmounts(1000 * 4, periods, start, 4, 500);
  // (The split day, 1 May, is counted in the binding period, so May's renewal part is 30/31 of a month.)
  assert.deepEqual(amounts, [3000, 1000, 984, 1500]);
});

test("the monthly price runs at the binding's price until the binding is over, then the renewal price", () => {
  const d = { saleAmount: 1200, renewalAmount: 900, billingStartDate: start, bindingMonths: 36 };
  assert.equal(monthlyPriceOn(d, new Date(2026, 11, 31)), 1200);
  assert.equal(monthlyPriceOn(d, new Date(2027, 0, 1)), 900);
  assert.equal(monthlyPriceOn({ ...d, renewalAmount: null }, new Date(2028, 0, 1)), 1200);
});

test("contracted value: the binding at its price, the renewal months at the renewal price", () => {
  const d = { saleAmount: 1200, renewalAmount: 900, bindingMonths: 36, renewalMonths: 12, billingStartDate: start, liveAt: start, churnedAt: null, contractEndDate: null };
  // Inside the binding: 36 x 1200.
  assert.equal(contractedContractValue(d, new Date(2025, 5, 1)), 36 * 1200);
  // In the first renewal: 36 x 1200 + 12 x 900.
  assert.equal(contractedContractValue(d, new Date(2027, 2, 1)), 36 * 1200 + 12 * 900);
});
