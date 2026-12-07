import { test } from "node:test";
import assert from "node:assert/strict";
import { channelOf, deviceOf, countryOf } from "./arrivals";

test("channels", () => {
  assert.equal(channelOf({ from: "www.google.dk" }), "google");
  assert.equal(channelOf({ from: "google.com", ad: true }), "annonce");
  assert.equal(channelOf({ from: "chatgpt.com" }), "ai");
  assert.equal(channelOf({ from: "", source: "chatgpt.com" }), "ai");
  assert.equal(channelOf({ from: "l.facebook.com" }), "social");
  assert.equal(channelOf({ from: "", source: "nyhedsbrev", medium: "email" }), "mail");
  assert.equal(channelOf({ from: "" }), "direkte");
  assert.equal(channelOf({ from: "krak.dk" }), "henvisning");
  assert.equal(channelOf({ from: "duckduckgo.com" }), "bing");
});

test("devices and countries", () => {
  assert.equal(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148"), "mobil");
  assert.equal(deviceOf("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)"), "tablet");
  assert.equal(deviceOf("Mozilla/5.0 (Linux; Android 14; SM-X200)"), "tablet");
  assert.equal(deviceOf("Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile"), "mobil");
  assert.equal(deviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"), "computer");
  assert.equal(countryOf("DK"), "DK");
  assert.equal(countryOf("dk"), "andet");
  assert.equal(countryOf(null), "andet");
});
