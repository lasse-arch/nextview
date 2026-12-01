import { test } from "node:test";
import assert from "node:assert/strict";
import type Anthropic from "@anthropic-ai/sdk";
import { briefFromContent } from "./web-brief";

const content = [
  { type: "text", text: "Jeg søger efter dem." },
  { type: "server_tool_use", id: "s1", name: "web_search", input: { query: "salling efterskole" } },
  { type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", url: "https://skive-folkeblad.dk/a", title: "Ny forstander", encrypted_content: "", page_age: null }, { type: "web_search_result", url: "https://efterskolerne.dk/salling", title: "Salling Efterskole", encrypted_content: "", page_age: null }] },
  { type: "text", text: "## Det har de gang i\n- " },
  { type: "text", text: "Plads til 120 elever", citations: [{ type: "web_search_result_location", url: "https://efterskolerne.dk/salling", title: "Salling Efterskole", cited_text: "x", encrypted_index: "" }] },
  { type: "text", text: "\n- " },
  { type: "text", text: "Ny forstander fra august 2025\n", citations: [{ type: "web_search_result_location", url: "https://skive-folkeblad.dk/a", title: "Ny forstander", cited_text: "x", encrypted_index: "" }] },
  { type: "text", text: "## Vinklen\nVis værelserne." },
] as unknown as Anthropic.ContentBlock[];

test("the brief's passages from the web get [n] - n is the page's place in the sources", () => {
  const r = briefFromContent(content, { maxSources: 10 });
  assert.equal(r.sources[0].url, "https://efterskolerne.dk/salling"); // cited first
  assert.equal(r.sources[1].url, "https://skive-folkeblad.dk/a");
  assert.equal(r.body, "## Det har de gang i\n- Plads til 120 elever [1]\n- Ny forstander fra august 2025 [2]\n## Vinklen\nVis værelserne.");
  assert.ok(r.sources.every((s) => s.kind === "web"));
});

test("a follow-up answer: the whole text after the last search, no sections needed", () => {
  const r = briefFromContent([...content.slice(0, 3), { type: "text", text: "De har plads til 120.", citations: [{ type: "web_search_result_location", url: "https://efterskolerne.dk/salling", title: "S", cited_text: "x", encrypted_index: "" }] }] as unknown as Anthropic.ContentBlock[], { maxSources: 10, freeform: true });
  assert.equal(r.body, "De har plads til 120. [1]");
});
