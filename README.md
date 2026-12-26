# 🌙 RoomScore AI

寝室の写真をAIが分析して睡眠環境を100点満点でスコアリングするWebアプリ。

## Stack

- **Next.js 16** (App Router)
- **Supabase** (DB + Auth)
- **Claude API**（写真の採点。既定は `claude-haiku-5-5`。`ANTHROPIC_MODEL` で変えられる）
- **Tailwind CSS**
- **Vercel** (ホスティング)

## セットアップ

```bash
# 1. 依存パッケージインストール
npm install

# 2. 環境変数設定
cp .env.example .env.local
# → ANTHROPIC_API_KEY, Supabase URL/Keys を記入

# 3. Supabase テーブル作成
# Supabase Dashboard → SQL Editor で supabase/migration.sql を実行

# 4. 開発サーバー起動
npm run dev
```

## ローカルでの動作確認

Node.js 20.9 以降で `npm ci` の後に `npm test` を実行します。写真の選び直し、通信の失敗、重複した採点の防止まで、外部の採点APIとデータベースを使わず確認できます。画面での確認項目と制約は [NEXT.md](./NEXT.md) にあります。

## Vercel デプロイ

```bash
# Vercel CLIでデプロイ
npx vercel

# 環境変数をVercelに設定
npx vercel env add ANTHROPIC_API_KEY
npx vercel env add NEXT_PUBLIC_SUPABASE_URL
npx vercel env add SUPABASE_SERVICE_ROLE_KEY
npx vercel env add NEXT_PUBLIC_APP_URL
```

## 機能

- 📸 寝室写真アップロード
- 🤖 Claude APIで6カテゴリ分析
- 📊 100点満点スコア + カテゴリ別バー
- 💡 優先度付き改善提案 + おすすめ商品
- 🏷️ 睡眠タイプ診断
- 🖼️ OGP動的画像生成（SNSシェア時にスコア表示）
- 📋 結果コピー / X / LINE シェア
- 🔗 eSleepへの送客CTA
- 💾 分析結果をSupabaseに保存
- 🔗 結果共有ページ（/results/[id]）

## eSleep連携

RoomScoreはeSleep Clinic（esleep-clinic.jp）の集客ファネルとして機能:
1. SNSでRoomScoreがバイラル拡散
2. 結果ページからeSleep記事へ送客
3. eSleep記事内にRoomScore診断バナーを設置
4. 相互送客でトラフィック循環
