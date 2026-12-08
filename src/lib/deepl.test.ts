import { test } from "node:test";
import assert from "node:assert/strict";
import { fromXml, toXml } from "./deepl-xml";

test("formatting goes to DeepL as tags and comes back as it was", () => {
  const t = "Ring på {phone}.\n\n- **Fed** og *kursiv* med [et link](https://x.dk/a?b=1&c=2) & <mere>";
  const { xml, links } = toXml(t);
  assert.ok(!xml.includes("https://"), "the link's address is not sent");
  assert.ok(xml.includes("<x>{phone}</x>"));
  assert.equal(fromXml(xml, links), t);
});

test("a translated answer keeps the link and the placeholder", () => {
  const { links } = toXml("Se [prisen](https://x.dk/priser) for {name}");
  assert.equal(fromXml('See <a i="0">the price</a> for <x>{name}</x>', links), "See [the price](https://x.dk/priser) for {name}");
});
