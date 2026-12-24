-- RoomScore: 分析結果保存テーブル
create table if not exists public.room_scores (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  total_score int not null check (total_score between 0 and 100),
  sleep_type text not null,
  one_line_advice text not null,
  categories jsonb not null,
  improvements jsonb not null,
  image_path text,
  user_agent text, -- 使っていない（2026-12 から保存をやめた）
  referrer text    -- 同上
);

-- 読み書きはサーバ（service_role）だけが行う。決まりを作らないので、ほかからは読めない
alter table public.room_scores enable row level security;
drop policy if exists "Anyone can insert" on public.room_scores;
drop policy if exists "Anyone can read own" on public.room_scores;

-- Index for analytics
create index idx_room_scores_created on public.room_scores (created_at desc);
create index idx_room_scores_total on public.room_scores (total_score);
