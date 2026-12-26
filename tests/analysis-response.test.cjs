const test = require("node:test");
const assert = require("node:assert/strict");
const { isResult } = require("../.test-build/analysis-response.js");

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
