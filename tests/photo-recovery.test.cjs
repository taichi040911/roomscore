const test = require("node:test");
const assert = require("node:assert/strict");
const { createFlow } = require("../.test-build/lib/photo-flow.js");
const { requestScore } = require("../.test-build/lib/analysis-response.js");

// Use the actual request/response code. Only the file reader and HTTP are simulated.
const A = "data:image/jpeg;base64,QQ==";
const B = "data:image/jpeg;base64,Qg==";
const result = {
  id: null, totalScore: 63, sleepType: "例", oneLineAdvice: "確認用",
  categories: [], improvements: [],
};

function setup(t, fetch) {
  const events = [];
  const network = t.mock.method(globalThis, "fetch", fetch);
  const flow = createFlow(async file => file, requestScore, state => events.push(state));
  return { flow, events, calls: () => network.mock.calls };
}

for (const status of [200, 422]) {
  test(`replacing A with B ignores A's delayed HTTP ${status} even if abort is ignored`, async t => {
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const { flow, events, calls } = setup(t, () => pending);
    await flow.select(A);
    const first = flow.analyze();
    assert.equal(calls().length, 1);
    const options = calls()[0].arguments[1];
    assert.equal(JSON.parse(options.body).image, "QQ==");
    assert.equal(options.signal.aborted, false);
    await flow.select(B);
    assert.equal(options.signal.aborted, true);
    const count = events.length;
    release(Response.json(status === 200 ? result : { error: "古い写真の失敗" }, { status }));
    await first;
    assert.equal(calls().length, 1);
    assert.equal(events.length, count);
    assert.deepEqual(events.at(-1), { phase: "ready", photo: B, result: null, error: null });
  });
}

test("HTTP 200 with HTML leaves B without a shareable result until the user retries and gets a valid score", async t => {
  let count = 0;
  const { flow, events, calls } = setup(t, async () =>
    ++count === 1 ? new Response("<h1>not a score</h1>") : Response.json(result)
  );
  await flow.select(B);
  await flow.analyze();
  assert.equal(events.at(-1).phase, "score-error");
  assert.equal(events.at(-1).result, null);
  assert.equal(events.at(-1).photo, B);
  assert.match(events.at(-1).error.message, /読み取れませんでした/);
  assert.equal(calls().length, 1);
  await flow.analyze();
  assert.equal(calls().length, 2);
  for (const call of calls()) assert.equal(JSON.parse(call.arguments[1].body).image, "Qg==");
  assert.deepEqual(events.at(-1), { phase: "done", photo: B, result, error: null });
});
