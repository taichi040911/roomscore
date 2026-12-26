import type { Analysis } from "./analysis";

export type Result = Analysis & { id: string | null };

const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const points = (v: unknown) =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100;

const category = (v: unknown) =>
  record(v) && points(v.score) && typeof v.name === "string" &&
  typeof v.icon === "string" && typeof v.comment === "string";

const improvement = (v: unknown) =>
  record(v) && (v.priority === "高" || v.priority === "中" || v.priority === "低") &&
  typeof v.title === "string" && typeof v.detail === "string" && typeof v.product === "string";

/** HTTP 200 でも、表示・共有に必要な値が揃わない場合は結果として使わない。 */
export function isResult(value: unknown): value is Result {
  return record(value) && (value.id === null || text(value.id)) &&
    points(value.totalScore) && text(value.sleepType) && text(value.oneLineAdvice) &&
    Array.isArray(value.categories) && value.categories.every(category) &&
    Array.isArray(value.improvements) && value.improvements.every(improvement);
}

export async function requestScore(photo: string, signal: AbortSignal): Promise<Result> {
  const response = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: photo.split(",")[1], mediaType: "image/jpeg" }),
    signal,
  }).catch(() => {
    throw new Error("通信できませんでした。電波のよい所でお試しください。");
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = record(body) && typeof body.error === "string" && body.error.trim()
      ? body.error
      : "採点できませんでした。もう一度お試しください。";
    throw new Error(message);
  }
  if (!isResult(body)) throw new Error("採点結果を読み取れませんでした。もう一度お試しください。");
  return body;
}
