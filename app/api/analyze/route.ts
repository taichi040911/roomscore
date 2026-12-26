import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";
import { AnalysisError, analyzeRoom, MEDIA_TYPES, type MediaType } from "../../../lib/analysis";
import { saveResult } from "../../../lib/results";
import { recentReplies, replyKey } from "../../../lib/recent-replies";

export const maxDuration = 60;

/** 小さくした写真は 1MB を超えない。それより大きい物は、画面以外から送られている */
const MAX_BASE64 = 2_000_000;
/** 1 人が 10 分に採点できる回数。1 台のサーバの中だけの数なので、費用の上限は別に決めておく */
const LIMIT = 10;
const WINDOW_MS = 10 * 60 * 1000;
const recent = new Map<string, number[]>();

const isTooFrequent = (ip: string): boolean => {
  const now = Date.now();
  const times = (recent.get(ip) ?? []).filter((time) => now - time < WINDOW_MS);
  if (times.length >= LIMIT) return true;
  if (recent.size > 5000) recent.clear();
  recent.set(ip, [...times, now]);
  return false;
};

const fail = (error: string, status: number, reason?: string) =>
  NextResponse.json({ error, reason }, { status });

/** どこで止まったかの短い印。画面には出さない。鍵や写真のことは入れない */
const reasonOf = (error: unknown): string => {
  if (error instanceof Anthropic.APIError) {
    return ["ai", error.status ?? "network", error.errorCode ?? error.type ?? "unknown"].join(":");
  }
  return error instanceof Anthropic.AnthropicError ? "ai:no-key" : "server";
};
/** 待っても直らない止まり方（鍵、支払い、モデルの終了）。「少し待って」と案内しない */
const NEEDS_OWNER = /^ai:(no-key|40[1-4]:)|credit|billing/;

async function score(image: string, mediaType: MediaType) {
  try {
    const result = await analyzeRoom(image, mediaType);
    return { status: 200, body: { ...result, id: await saveResult(result) } };
  } catch (error) {
    if (error instanceof AnalysisError) return { status: 422, body: { error: error.message } };
    const reason = reasonOf(error);
    console.error("analysis failed", reason, error);
    return NEEDS_OWNER.test(reason)
      ? { status: 503, body: { error: "いま、採点をお休みしています。再開まで、しばらくお待ちください。", reason } }
      : { status: 502, body: { error: "いま採点できません。少し待ってから、もう一度お試しください。", reason } };
  }
}

const replies = recentReplies<Awaited<ReturnType<typeof score>>>();

export async function POST(req: NextRequest) {
  const { image, mediaType = "image/jpeg" } = (await req.json().catch(() => null)) ?? {};
  if (typeof image !== "string" || !image || !MEDIA_TYPES.includes(mediaType)) {
    return fail("写真を選んでください。", 400);
  }
  if (image.length > MAX_BASE64) return fail("写真が大きすぎます。別の写真でお試しください。", 413);
  const sender = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const key = replyKey(sender, req.headers.get("x-analysis-id"), mediaType, image);
  let pending = replies.get(key);
  if (!pending) {
    if (isTooFrequent(sender)) {
      return fail("続けて採点できる回数を超えました。10分ほど待ってからお試しください。", 429);
    }
    pending = score(image, mediaType);
    replies.remember(key, pending);
  }
  // レスポンス本体は一度しか読めないので、受信ごとに作り直す。
  const { status, body } = await pending;
  return NextResponse.json(body, { status });
}
