const test = require("node:test");
const assert = require("node:assert/strict");
const { isResult, requestScore } = require("../.test-build/lib/analysis-response.js");

const part = { name: "光環境", icon: "💡", score: 80, comment: "例" };
const tip = { priority: "高", title: "例", detail: "説明", product: "" };
const good = {
  totalScore: 0, id: null, sleepType: "例", oneLineAdvice: "確認用",
  categories: [part], improvements: [tip],
};

function check(value, expected) {
  const before = structuredClone(value);
  assert.equal(isResult(value), expected, JSON.stringify(value));
  assert.deepEqual(value, before);
}

test("zero and 100, no saved id, empty lists, extra fields", () => {
  check(good, true);
  check({ ...good, id: "abc", totalScore: 100, categories: [], improvements: [], other: true }, true);
  for (const priority of ["高", "中", "低"]) {
    check({ ...good, improvements: [{ ...tip, priority, title: "", detail: "" }],
      categories: [{ name: "", icon: "", comment: "", score: 0 }, { ...part, score: 100 }] }, true);
  }
});

test("invalid success bodies do not become shareable results", () => {
  for (const value of [null, 0, "error", true, {}, [], { error: "stop" }, [good]]) check(value, false);
  for (const key of Object.keys(good)) {
    const value = { ...good };
    delete value[key];
    check(value, false);
  }
});

test("ids and labels are not coerced from other values", () => {
  for (const key of ["sleepType", "oneLineAdvice", "id"]) {
    for (const value of ["", "\t　 \n", 0, false, {}, []]) check({ ...good, [key]: value }, false);
    if (key !== "id") check({ ...good, [key]: null }, false);
    check({ ...good, [key]: "   valid   " }, true);
  }
});

test("scores are integer numbers in the inclusive range 0 to 100", () => {
  for (const score of [-1, 0, 0.5, 1, 55, 99, 100, 101, "90", true, false, [], null]) {
    const valid = [0, 1, 55, 99, 100].includes(score);
    check({ ...good, totalScore: score }, valid);
    check({ ...good, categories: [part, { ...part, score }] }, valid);
  }
});

test("both lists and every item are checked, including middle items", () => {
  for (const [key, row] of [["categories", part], ["improvements", tip]]) {
    for (const value of [null, true, {}, 1, "item"]) check({ ...good, [key]: value }, false);
    for (const bad of [null, [], false, "text", 42, {}]) check({ ...good, [key]: [row, bad, row] }, false);
    for (const field of Object.keys(row)) {
      const bad = { ...row };
      delete bad[field];
      check({ ...good, [key]: [row, bad, row] }, false);
      check({ ...good, [key]: [row, { ...row, [field]: {} }] }, false);
    }
  }
  for (const priority of ["高め", "低 ", "", "中高", ["高"]])
    check({ ...good, improvements: [{ ...tip, priority }] }, false);
});

test("request sends the current JPEG and cancellation signal, accepts an unsaved score", async t => {
  const { signal } = new AbortController();
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json(good));
  assert.deepEqual(await requestScore("data:image/jpeg;base64,dGVzdA==", signal), good);
  assert.equal(mock.mock.calls.length, 1);
  const [url, options] = mock.mock.calls[0].arguments;
  assert.equal(url, "/api/analyze");
  assert.equal(options.method, "POST");
  assert.equal(options.signal, signal);
  assert.deepEqual(JSON.parse(options.body), { image: "dGVzdA==", mediaType: "image/jpeg" });
});

test("bad success or error responses never become shareable, no internal reason shown", async t => {
  const mock = t.mock.method(globalThis, "fetch", async () => new Response("<h1>no data</h1>"));
  const get = () => requestScore("data:image/jpeg;base64,dGVzdA==", new AbortController().signal);
  await assert.rejects(get, /採点結果を読み取れませんでした/);
  for (const body of [null, {}, { ...good, categories: [null] }]) {
    mock.mock.mockImplementation(async () => Response.json(body));
    await assert.rejects(get, /採点結果を読み取れませんでした/);
  }
  for (const status of [400, 413, 422, 429, 502, 503]) {
    mock.mock.mockImplementation(async () =>
      Response.json({ error: "画面用メッセージ", reason: "internal" }, { status }));
    await assert.rejects(get, { message: "画面用メッセージ" });
  }
  mock.mock.mockImplementation(async () => Response.json({ error: {} }, { status: 502 }));
  await assert.rejects(get, /採点できませんでした/);
  mock.mock.mockImplementation(async () => { throw new TypeError("network"); });
  await assert.rejects(get, /通信できませんでした/);
});
