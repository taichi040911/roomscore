const test = require("node:test");
const assert = require("node:assert/strict");
const { requestScore } = require("../.test-build/lib/analysis-response.js");

for (const [status, action] of [
  [400, "change"], [413, "change"], [422, "change"],
  [429, "later"], [503, "later"], [502, "retry"],
]) {
  test(`HTTP ${status} recommends ${action} without disclosing the internal reason`, async t => {
    const network = t.mock.method(globalThis, "fetch", async () =>
      Response.json({ error: "利用者用の案内", reason: "hidden" }, { status }));
    await assert.rejects(requestScore("data:image/jpeg;base64,QQ==", new AbortController().signal),
      { message: "利用者用の案内", action });
    assert.equal(network.mock.calls.length, 1);
  });
}

test("without a server message a rejected photo still asks for another photo", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("", { status: 422 }));
  await assert.rejects(requestScore("data:image/jpeg;base64,QQ==", new AbortController().signal),
    { message: "この写真は採点できませんでした。別の写真を選んでください。", action: "change" });
});
