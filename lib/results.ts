import { createClient } from "@supabase/supabase-js";
import type { Analysis } from "./analysis";

const client = () => {
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
};

/** 共有ページ用に結果を残す。写真は残さない。残せなくても、採点の結果は画面に出す */
export const saveResult = async (result: Analysis): Promise<string | null> => {
  const { data, error } =
    (await client()
      ?.from("room_scores")
      .insert({
        total_score: result.totalScore,
        sleep_type: result.sleepType,
        one_line_advice: result.oneLineAdvice,
        categories: result.categories,
        improvements: result.improvements,
      })
      .select("id")
      .single()) ?? {};
  if (error) console.error("room_scores insert failed", error.message);
  return data?.id ?? null;
};

export const findResult = async (id: string) =>
  (await client()?.from("room_scores").select("*").eq("id", id).maybeSingle())?.data ?? null;
