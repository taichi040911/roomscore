const test = require("node:test");
const assert = require("node:assert/strict");
const { createFlow } = require("../.test-build/lib/photo-flow.js");

// Resolve in an explicit order, including responses that ignore an abort.
const settle = () => new Promise(resolve => setImmediate(resolve));
function pending() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

function session() {
  const events = [], reads = [], requests = [];
  const flow = createFlow(
    file => {
      const job = { file, ...pending() };
      reads.push(job);
      return job.promise;
    },
    (photo, signal) => {
      const job = { photo, signal, ...pending() };
      requests.push(job);
      return job.promise;
    },
    event => events.push({ ...event })
  );
  async function ready(file = "A", photo = "preview A") {
    flow.select(file);
    await settle();
    reads.at(-1).resolve(photo);
    await settle();
  }
  async function send() {
    flow.analyze();
    await settle();
    return requests.at(-1);
  }
  function expect(phase, photo = null, result = null, error = null) {
    const event = events.at(-1);
    assert.deepEqual(event, { phase, photo, result, error });
    assert.equal(event.error, error);
  }
  return { flow, events, reads, requests, ready, send, expect };
}

test("nothing sent until a photo is ready, one request per click burst", async () => {
  const s = session();
  s.flow.analyze();
  s.flow.select(null);
  assert.equal(s.events.length, 0);
  s.flow.select("A");
  s.expect("reading");
  s.flow.analyze();
  await settle();
  assert.equal(s.requests.length, 0);
  assert.equal(s.reads[0].file, "A");
  s.reads[0].resolve("preview A");
  await settle();
  s.expect("ready", "preview A");
  s.flow.analyze();
  s.expect("scoring", "preview A");
  const req = await s.send();
  assert.equal(req.photo, "preview A");
  assert.equal(req.signal.aborted, false);
  req.resolve({ totalScore: 0 });
  await settle();
  s.expect("done", "preview A", { totalScore: 0 });
  s.flow.analyze();
  await settle();
  assert.equal(s.requests.length, 1);
  assert.deepEqual(s.events.map(e => e.phase), ["reading", "ready", "scoring", "done"]);
  s.flow.reset();
  s.expect("empty");
});

for (const outcome of ["resolve", "reject"]) {
  test("older read cannot " + outcome + " over the newest preview", async () => {
    const s = session();
    await s.ready();
    s.flow.select("B");
    s.expect("reading");
    s.flow.analyze();
    await settle();
    assert.equal(s.requests.length, 0);
    await s.ready("C", "preview C");
    const count = s.events.length;
    s.reads[1][outcome]("obsolete B");
    await settle();
    assert.equal(s.events.length, count);
    s.expect("ready", "preview C");
  });

  test("aborted score cannot " + outcome + " over a new request", async () => {
    const s = session();
    await s.ready();
    const old = await s.send();
    await s.ready("B", "preview B");
    assert.equal(old.signal.aborted, true);
    const current = await s.send();
    const count = s.events.length;
    old[outcome]("obsolete A");
    await settle();
    assert.equal(s.events.length, count);
    s.expect("scoring", "preview B");
    assert.equal(current.signal.aborted, false);
    current.resolve("score B");
    await settle();
    s.expect("done", "preview B", "score B");
  });

  test("reset during reading or scoring blocks late " + outcome, async () => {
    const s = session();
    s.flow.select("A");
    await settle();
    s.flow.reset();
    const count = s.events.length;
    s.reads[0][outcome]("old read");
    await settle();
    assert.equal(s.events.length, count);
    s.expect("empty");
    await s.ready();
    const req = await s.send();
    s.flow.reset();
    assert.equal(req.signal.aborted, true);
    const end = s.events.length;
    req[outcome]("old score");
    await settle();
    assert.equal(s.events.length, end);
    s.expect("empty");
  });
}

test("independent sessions and a cancelled picker do not abort active scoring", async () => {
  const a = session(), b = session();
  await a.ready();
  const req = await a.send();
  const count = a.events.length;
  a.flow.select(null);
  await b.ready("B", "preview B");
  b.flow.reset();
  assert.equal(req.signal.aborted, false);
  assert.equal(a.events.length, count);
  req.resolve("score A");
  await settle();
  a.expect("done", "preview A", "score A");
});

test("same file picked again is a new selection even if preview data is identical", async () => {
  const s = session();
  await s.ready();
  const req = await s.send();
  await s.ready();
  req.resolve("old");
  await settle();
  s.expect("ready", "preview A");
  assert.equal(req.signal.aborted, true);
});

test("errors clear old data, keep a retryable photo only for a score error", async () => {
  const s = session();
  const error = new Error("unreadable");
  s.flow.select("bad file");
  await settle();
  s.reads[0].reject(error);
  await settle();
  s.expect("read-error", null, null, error);
  s.flow.analyze();
  await settle();
  assert.equal(s.requests.length, 0);
  await s.ready();
  const first = await s.send();
  first.reject(error);
  await settle();
  s.expect("score-error", "preview A", null, error);
  const retry = await s.send();
  assert.equal(s.requests.length, 2);
  s.expect("scoring", "preview A");
  retry.resolve("score A");
  await settle();
  s.expect("done", "preview A", "score A");
  s.flow.select("B");
  s.expect("reading");
});

test("synchronous exceptions are reported to the current selection", async () => {
  const events = [];
  const error = new Error("busy");
  const fail = () => { throw error; };
  const flow = createFlow(file => file === "bad" ? fail() : Promise.resolve(file),
    fail, event => events.push({ ...event }));
  await flow.select("bad");
  await settle();
  assert.deepEqual(events.at(-1), { phase: "read-error", photo: null, result: null, error });
  await flow.select("A");
  await settle();
  await flow.analyze();
  await settle();
  assert.deepEqual(events.at(-1), { phase: "score-error", photo: "A", result: null, error });
});

test("unmount cancels the request without publishing a new state", async () => {
  const s = session();
  await s.ready();
  const req = await s.send();
  const n = s.events.length;
  s.flow.dispose();
  assert.equal(req.signal.aborted, true);
  req.resolve("too late");
  await settle();
  assert.equal(s.events.length, n);
  // React may run effect cleanup and setup again in development.
  await s.ready("B", "preview B");
  s.expect("ready", "preview B");
});
