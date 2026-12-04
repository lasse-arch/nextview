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
  // May is all renewal (the binding is January-April) - none of its days are lost at the split.
  assert.deepEqual(amounts, [3000, 1000, 1000, 1500]);
  // And with the same price throughout, the months after the binding are full months too.
  assert.deepEqual(computePeriodAmounts(1000 * 4, periods, start, 4), [3000, 1000, 2000, 3000]);
});

test("a binding starting mid-month: the renewal starts on the day the binding ends, no day lost", () => {
  const s15 = new Date(2024, 1, 15); // 15 Feb, 12 months -> binding until 14 Feb 2025
  const periods = computeBillingPeriods(s15, 12, new Date(2025, 2, 31));
  const amounts = computePeriodAmounts(1000 * 12, periods, s15, 12, 600);
  // The binding's periods add up to exactly 12 months.
  const binding = periods.map((p, i) => (p.startDate < new Date(2025, 1, 15) ? amounts[i] : 0)).reduce((a, b) => a + b, 0);
  assert.equal(binding, 12000);
  // 15-28 Feb 2025 (14 of 28 days) and all of March at 600.
  assert.equal(amounts[amounts.length - 1], 300 + 600);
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

import { renewalPriceOf, renewalPriceProblem, RENEWAL_PRICE_TEXT_APPROVED, type ContractProducts } from "./contract-template-data";

const products = (over: Partial<ContractProducts>): ContractProducts =>
  ({
    nextviewTour: { selected: true, setupFee: 0, price: 1200 },
    hjemmeside: { selected: false, setupFee: 0, price: 0 },
    droneOptagelse: { selected: false, setupFee: 0 },
    visitkort: { selected: false, setupFee: 0, quantity: 1 },
    bindingMonths: 36,
    noticeMonths: 3,
    additionalTerms: "",
    language: "da",
    ...over,
  }) as ContractProducts;

test("contract: a renewal price only counts when it differs, the contract renews, and there's a monthly price", () => {
  assert.equal(renewalPriceOf(products({ renewalPrice: 900 })), 900);
  assert.equal(renewalPriceOf(products({ renewalPrice: 1200 })), null);
  assert.equal(renewalPriceOf(products({})), null);
  assert.equal(renewalPriceOf(products({ renewalPrice: 900, autoRenew: false })), null);
  assert.equal(renewalPriceOf(products({ renewalPrice: 900, nextviewTour: { selected: false, setupFee: 0, price: 0 } as never })), null);
});

test("contract: a bad renewal price is refused, and a different one waits for the approved wording", () => {
  assert.match(renewalPriceProblem(products({ renewalPrice: 0 }))!, /gyldig/);
  assert.match(renewalPriceProblem(products({ renewalPrice: 12.5 }))!, /gyldig/);
  assert.equal(renewalPriceProblem(products({ renewalPrice: 1200 })), null);
  assert.equal(renewalPriceProblem(products({ renewalPrice: 0, autoRenew: false })), null);
  if (!RENEWAL_PRICE_TEXT_APPROVED) assert.match(renewalPriceProblem(products({ renewalPrice: 900 }))!, /godkendelse/);
});
