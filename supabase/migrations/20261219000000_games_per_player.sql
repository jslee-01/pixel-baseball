-- 경기 기록을 "기록 코드"(player_id)별로 나눔.
-- 브라우저가 요청 헤더 x-player-id로 자기 코드를 보내고, 같은 코드의 기록만 보고 추가할 수 있음.
-- 같은 코드를 폰과 PC에 넣으면 두 기기가 같은 기록을 봄. 코드가 없는 예전 기록은 아무에게도 안 보임.
alter table public.games
  add column if not exists player_id text check (player_id ~ '^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$');

create index if not exists games_player_created_idx on public.games (player_id, created_at desc);

drop policy if exists "games are viewable by everyone" on public.games;
drop policy if exists "anyone can add a game" on public.games;

create policy "players see only their own games"
  on public.games for select
  to anon, authenticated
  using (
    player_id is not null
    and player_id = (current_setting('request.headers', true)::json ->> 'x-player-id')
  );

create policy "players add games with their own code"
  on public.games for insert
  to anon, authenticated
  with check (
    player_id is not null
    and player_id = (current_setting('request.headers', true)::json ->> 'x-player-id')
  );
