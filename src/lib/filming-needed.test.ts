import { test } from "node:test";
import assert from "node:assert/strict";
import { needsFilming } from "./filming-needed";

const off = { selected: false, setupFee: 0, price: 0 };

test("a website-only contract has nothing to film", () => {
  assert.equal(needsFilming({ nextviewTour: off, hjemmeside: { selected: true, setupFee: 10000, price: 500 }, droneOptagelse: { selected: false, setupFee: 0 } }), false);
});
test("a tour or a drone filming does", () => {
  assert.equal(needsFilming({ nextviewTour: { ...off, selected: true }, hjemmeside: off }), true);
  assert.equal(needsFilming({ hjemmeside: { ...off, selected: true }, droneOptagelse: { selected: true, setupFee: 5000 } }), true);
});
test("without a contract, the deal's products decide", () => {
  assert.equal(needsFilming(null, [{ productType: "Hjemmeside" }]), false);
  assert.equal(needsFilming(null, [{ productType: "Nextview360 Tour" }]), true);
  assert.equal(needsFilming(null, []), false);
});
