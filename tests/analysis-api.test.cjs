const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const analysis = require("../.test-build/lib/analysis.js");
const storage = require("../.test-build/lib/results.js");
const { requestScore } = require("../.test-build/lib/analysis-response.js");
const { POST } = require("../.test-build/app/api/analyze/route.js");

// Run the actual POST handler. Neither photo analysis nor the DB may leave this test.
function mockServices(t, analyze) {
  const ai = t.mock.method(analysis, "analyzeRoom", analyze ?? (async image => ({ totalScore: image === "B" ? 90 : 10 })));
  const db = t.mock.method(storage, "saveResult", async () => randomUUID());
  return () => [ai.mock.calls.length, db.mock.calls.length];
}

function post(sender, id, image = "A", mediaType = "image/jpeg") {
  const headers = { "x-forwarded-for": sender, "content-type": "application/json" };
  if (id) headers["x-analysis-id"] = id;
  return POST(new Request("http://localhost/api/analyze", {
    method: "POST", headers, body: JSON.stringify({ image, mediaType }),
  }));
}

test("each deliberate send uses a new operation ID, including retries of the same photo", async t => {
  const keys = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    keys.push(new Headers(options.headers).get("x-analysis-id"));
    return new Response("", { status: 502 });
  });
  for (let i = 0; i < 2; i++)
    await assert.rejects(requestScore("data:image/jpeg;base64,QQ==", new AbortController().signal));
  assert.equal(keys.length, 2);
  for (const key of keys) assert.match(key, /^[a-f0-9-]{36}$/i);
  assert.notEqual(keys[0], keys[1]);
});

test("a lost response is replayed without another score or save", async t => {
  const calls = mockServices(t);
  const key = randomUUID();
  const first = await post("lost", key);
  const second = await post("lost", key);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.deepEqual(calls(), [1, 1]);
  assert.deepEqual(await first.json(), await second.json());
});

test("simultaneous deliveries share the work and return separately readable responses", async t => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const calls = mockServices(t, () => pending);
  const key = randomUUID();
  const results = Promise.all(Array.from({ length: 4 }, () => post("same", key)));
  await new Promise(resolve => setImmediate(resolve));
  const waiting = calls();
  finish({ totalScore: 90 });
  const responses = await results;
  assert.deepEqual(waiting, [1, 0]);
  assert.deepEqual(calls(), [1, 1]);
  const data = await Promise.all(responses.map(r => r.json()));
  for (const body of data) assert.deepEqual(body, data[0]);
});

test("a different operation, photo, content type or sender never inherits another response", async t => {
  const calls = mockServices(t);
  const key = randomUUID();
  const responses = [
    await post("isolation", key), await post("isolation", randomUUID()),
    await post("isolation", key, "B"), await post("isolation", key, "A", "image/png"),
    await post("another", key),
  ];
  const data = await Promise.all(responses.map(r => r.json()));
  assert.deepEqual(calls(), [5, 5]);
  assert.equal(new Set(data.map(item => item.id)).size, 5);
  assert.equal(data[2].totalScore, 90);
});

test("replayed analysis errors keep their status without an extra chargeable call", async t => {
  const calls = mockServices(t, async () => { throw new analysis.AnalysisError("別の写真"); });
  const key = randomUUID();
  for (let i = 0; i < 2; i++) {
    const response = await post("unsuitable", key);
    assert.equal(response.status, 422);
    assert.deepEqual(await response.json(), { error: "別の写真" });
  }
  assert.deepEqual(calls(), [1, 0]);
});

test("one delivery consumes one slot, an identical repeat does not bypass the 10-operation limit", async t => {
  const calls = mockServices(t);
  const key = randomUUID();
  for (let i = 0; i < 3; i++) assert.equal((await post("limit", key)).status, 200);
  for (let i = 0; i < 9; i++) assert.equal((await post("limit", randomUUID())).status, 200);
  assert.equal((await post("limit", randomUUID())).status, 429);
  assert.equal((await post("limit", key)).status, 200);
  assert.deepEqual(calls(), [10, 10]);
});

test("missing or malformed IDs keep the old behavior, invalid photos never call the service", async t => {
  const calls = mockServices(t);
  for (const key of [undefined, undefined, "bad", "bad"])
    assert.equal((await post("legacy", key)).status, 200);
  assert.equal((await post("legacy", randomUUID(), "")).status, 400);
  assert.equal((await post("legacy", randomUUID(), "A", "text/plain")).status, 400);
  assert.equal((await post("legacy", randomUUID(), "A".repeat(2_000_001))).status, 413);
  assert.deepEqual(calls(), [4, 4]);
});

test("a score is still available without database storage", async t => {
  t.mock.method(analysis, "analyzeRoom", async () => ({ totalScore: 0 }));
  const save = t.mock.method(storage, "saveResult", async () => null);
  const key = randomUUID();
  for (let i = 0; i < 2; i++) {
    const response = await post("no-db", key);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { totalScore: 0, id: null });
  }
  assert.equal(save.mock.calls.length, 1);
});

test("an unavailable service and a transient error keep their different messages and reasons", async t => {
  const Anthropic = require("@anthropic-ai/sdk");
  t.mock.method(console, "error", () => {});
  const calls = mockServices(t, async image => {
    if (image === "A") throw new Anthropic.AnthropicError("test only");
    throw new Error("test only");
  });
  const paused = await post("paused", randomUUID(), "A");
  assert.equal(paused.status, 503);
  const pauseBody = await paused.json();
  assert.equal(pauseBody.reason, "ai:no-key");
  assert.match(pauseBody.error, /お休み/);
  const transient = await post("transient", randomUUID(), "B");
  assert.equal(transient.status, 502);
  const retryBody = await transient.json();
  assert.equal(retryBody.reason, "server");
  assert.match(retryBody.error, /もう一度/);
  assert.deepEqual(calls(), [2, 0]);
});

test("invalid JSON and null are not treated as valid photos", async t => {
  const calls = mockServices(t);
  for (const body of ["null", "{}", "{"]) {
    const response = await POST(new Request("http://localhost/api/analyze", { method: "POST", body }));
    assert.equal(response.status, 400);
  }
  assert.deepEqual(calls(), [0, 0]);
});
