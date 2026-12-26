const test = require("node:test");
const assert = require("node:assert/strict");
const { recentReplies } = require("../.test-build/lib/recent-replies.js");

test("reply expires at the exact deadline even if a timer is delayed", t => {
  let now = 100_000;
  t.mock.method(Date, "now", () => now);
  const cache = recentReplies();
  const reply = Promise.resolve("body");
  cache.remember("one", reply);
  now += 59_999;
  assert.equal(cache.get("one"), reply);
  now++;
  assert.equal(cache.get("one"), undefined);
});

test("at capacity the oldest entry is discarded and anonymous calls do not enter the cache", () => {
  const cache = recentReplies(2);
  const reply = Promise.resolve("body");
  cache.remember("first", reply);
  cache.remember("second", reply);
  cache.remember(null, reply);
  assert.equal(cache.get(null), undefined);
  assert.equal(cache.get("first"), reply);
  cache.remember("third", reply);
  assert.equal(cache.get("first"), undefined);
  assert.equal(cache.get("second"), reply);
  assert.equal(cache.get("third"), reply);
});

test("unexpected exceptions are discarded without losing a newer entry", async () => {
  const cache = recentReplies();
  const failed = Promise.reject(new Error("failure"));
  const current = Promise.resolve("ok");
  cache.remember("one", failed);
  cache.remember("two", failed);
  cache.remember("two", current);
  await assert.rejects(failed, /failure/);
  assert.equal(cache.get("one"), undefined);
  assert.equal(cache.get("two"), current);
});
