-- 픽셀 베이스볼 경기 기록
create table if not exists public.games (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  my_team text not null check (char_length(my_team) between 1 and 20),
  opponent text not null check (char_length(opponent) between 1 and 20),
  my_score smallint not null check (my_score between 0 and 99),
  opp_score smallint not null check (opp_score between 0 and 99),
  result text not null check (result in ('win', 'lose', 'draw'))
);

alter table public.games enable row level security;

-- 누구나 기록을 보고(select) 새 기록을 추가(insert)할 수 있음. 수정/삭제는 불가.
create policy "games are viewable by everyone"
  on public.games for select
  to anon, authenticated
  using (true);

create policy "anyone can add a game"
  on public.games for insert
  to anon, authenticated
  with check (true);

grant select, insert on public.games to anon, authenticated;

create index if not exists games_created_at_idx on public.games (created_at desc);
