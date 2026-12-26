import type { Analysis } from "./analysis";

export type Result = Analysis & { id: string | null };

/** エラー本文の文言が変わっても、次の操作は HTTP ステータスで決める。 */
export class ScoreRequestError extends Error {
  readonly action: "change" | "later" | "retry";

  constructor(status: number, message?: string) {
    const change = status === 400 || status === 413 || status === 422;
    const later = status === 429 || status === 503;
    const fallback = change ? "この写真は採点できませんでした。別の写真を選んでください。" :
      later ? "いま採点できません。時間をおいてお試しください。" :
        "採点できませんでした。もう一度お試しください。";
    super(message || fallback);
    this.action = change ? "change" : later ? "later" : "retry";
  }
}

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
  // ボタンを押すたびに新規作成。通信層が同じリクエストを再送するときだけ同じ番号になる。
  const operation = globalThis.crypto?.randomUUID?.();
  const response = await fetch("/api/analyze", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(operation ? { "X-Analysis-Id": operation } : {}),
    },
    body: JSON.stringify({ image: photo.split(",")[1], mediaType: "image/jpeg" }),
    signal,
  }).catch(() => {
    throw new Error("通信できませんでした。電波のよい所でお試しください。");
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = record(body) && typeof body.error === "string" ? body.error.trim() : undefined;
    throw new ScoreRequestError(response.status, message);
  }
  if (!isResult(body)) throw new Error("採点結果を読み取れませんでした。もう一度お試しください。");
  return body;
}
