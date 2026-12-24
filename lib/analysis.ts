import Anthropic from "@anthropic-ai/sdk";

export const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

export type Analysis = {
  totalScore: number;
  sleepType: string;
  oneLineAdvice: string;
  categories: { name: string; score: number; icon: string; comment: string }[];
  improvements: { priority: string; title: string; detail: string; product: string }[];
};

const MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";

const CATEGORIES = [
  ["光環境", "💡"],
  ["温度・換気", "🌡️"],
  ["電子機器", "📱"],
  ["ベッド配置", "🛏️"],
  ["整理整頓", "✨"],
  ["色彩・雰囲気", "🎨"],
] as const;

const PROMPT = `あなたは睡眠環境に詳しいアドバイザーです。寝室の写真を見て、眠りやすさを採点してください。

- 写真から読み取れることだけで判断する。写らない物（温度、音、寝具の硬さなど）は、窓・エアコン・寝具の見た目から分かる範囲にとどめ、断定しない
- comment は、写真のどこを見てそう思ったかが分かる 1 文
- improvements は効果の大きい順に 4 つ。今日できることを 1 つ以上入れる
- product は品物の種類（例: 遮光カーテン）。商品名やメーカー名は書かない
- 病気の診断や、治る・効くという言い方はしない
- 寝室が写っていない時は、isBedroom を false にする`;

const text = (description: string) => ({ type: "string", description });
const object = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const SCHEMA = object({
  isBedroom: { type: "boolean" },
  totalScore: { type: "integer", description: "0〜100" },
  sleepType: text("寝室の特徴を表す短い名前。例: リラックス巣ごもり型"),
  oneLineAdvice: text("いちばん大事な改善を 1 文で"),
  categories: {
    type: "array",
    items: object({
      name: { type: "string", enum: CATEGORIES.map(([name]) => name) },
      score: { type: "integer", description: "0〜100" },
      comment: text("1 文"),
    }),
  },
  improvements: {
    type: "array",
    items: object({
      priority: { type: "string", enum: ["高", "中", "低"] },
      title: text("短い見出し"),
      detail: text("やり方を 1〜2 文で"),
      product: text("使う品物の種類。要らなければ空"),
    }),
  },
});

/** 画面にそのまま出せるエラー */
export class AnalysisError extends Error {}

const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n)));

export const analyzeRoom = async (image: string, mediaType: MediaType): Promise<Analysis> => {
  // サーバが止められる 60 秒より前に終わらせて、画面に案内を出せるようにする
  const message = await new Anthropic({ timeout: 25_000, maxRetries: 1 }).messages.create({
    model: MODEL,
    max_tokens: 2000,
    thinking: { type: "disabled" },
    output_config: { format: { type: "json_schema", schema: SCHEMA } },
    system: PROMPT,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
          { type: "text", text: "この写真を採点してください。" },
        ],
      },
    ],
  });
  // 考えた内容の部品が先に来ることがあるので、位置ではなく種類で選ぶ
  const answer = message.content.find((block) => block.type === "text");
  if (message.stop_reason !== "end_turn" || !answer) {
    throw new AnalysisError("この写真は採点できませんでした。別の写真でお試しください。");
  }

  const { isBedroom, ...result } = JSON.parse(answer.text) as Analysis & { isBedroom: boolean };
  if (!isBedroom) {
    throw new AnalysisError("寝室が写っていないようです。ベッドや布団が入るように撮ってください。");
  }
  return {
    ...result,
    totalScore: clamp(result.totalScore),
    categories: CATEGORIES.flatMap(([name, icon]) => {
      const found = result.categories.find((category) => category.name === name);
      return found ? [{ ...found, icon, score: clamp(found.score) }] : [];
    }),
  };
};
