import type { Result } from "./analysis-response";

export type PhotoState =
  | { phase: "empty" | "reading" | "read-error"; photo: null; result: null; error: unknown }
  | { phase: "ready" | "scoring" | "score-error"; photo: string; result: null; error: unknown }
  | { phase: "done"; photo: string; result: Result; error: null };

export const EMPTY = { phase: "empty", photo: null, result: null, error: null } as const;

/** 1画面につき1つ。ファイル名や内容が同じでも、選ぶたびに別の処理として扱う。 */
export function createFlow(
  read: (file: File) => Promise<string>,
  score: (photo: string, signal: AbortSignal) => Promise<Result>,
  emit: (state: PhotoState) => void,
) {
  let state: PhotoState = EMPTY;
  let active: AbortController | null = null;

  function begin(next: PhotoState) {
    const previous = active;
    const job = new AbortController();
    active = job;
    state = next;
    previous?.abort();
    if (!job.signal.aborted) emit(next);
    return job.signal;
  }

  function finish(signal: AbortSignal, next: PhotoState) {
    // 画像のデコードや、すでに返ってきた応答は中止できない場合がある。
    if (signal.aborted) return;
    active = null;
    state = next;
    emit(next);
  }

  async function select(file: File | null) {
    if (file === null) return;
    const signal = begin({ ...EMPTY, phase: "reading" });
    if (signal.aborted) return;
    let photo: string;
    try {
      photo = await read(file);
    } catch (error) {
      finish(signal, { ...EMPTY, phase: "read-error", error });
      return;
    }
    finish(signal, { phase: "ready", photo, result: null, error: null });
  }

  async function analyze() {
    if (state.phase !== "ready" && state.phase !== "score-error") return;
    const photo = state.photo;
    const signal = begin({ phase: "scoring", photo, result: null, error: null });
    if (signal.aborted) return;
    let result: Result;
    try {
      result = await score(photo, signal);
    } catch (error) {
      finish(signal, { phase: "score-error", photo, result: null, error });
      return;
    }
    finish(signal, { phase: "done", photo, result, error: null });
  }

  function dispose() {
    const previous = active;
    active = null;
    state = EMPTY;
    previous?.abort();
  }

  function reset() {
    dispose();
    if (state === EMPTY) emit(EMPTY);
  }

  return { select, analyze, reset, dispose };
}
