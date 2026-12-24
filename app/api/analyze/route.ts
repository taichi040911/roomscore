import { NextRequest, NextResponse } from "next/server";
import { AnalysisError, analyzeRoom, MEDIA_TYPES, type MediaType } from "@/lib/analysis";
import { saveResult } from "@/lib/results";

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

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  const { image, mediaType = "image/jpeg" } = await req.json().catch(() => ({}));
  if (typeof image !== "string" || !image || !MEDIA_TYPES.includes(mediaType)) {
    return fail("写真を選んでください。", 400);
  }
  if (image.length > MAX_BASE64) return fail("写真が大きすぎます。別の写真でお試しください。", 413);
  if (isTooFrequent(req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown")) {
    return fail("続けて採点できる回数を超えました。10分ほど待ってからお試しください。", 429);
  }

  try {
    const result = await analyzeRoom(image, mediaType as MediaType);
    return NextResponse.json({ ...result, id: await saveResult(result) });
  } catch (error) {
    if (error instanceof AnalysisError) return fail(error.message, 422);
    console.error("analysis failed", error);
    return fail("いま採点できません。少し待ってから、もう一度お試しください。", 502);
  }
}
