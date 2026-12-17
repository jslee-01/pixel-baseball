// Supabase REST(PostgREST)로 경기 기록 저장/조회 (라이브러리 없이 fetch 사용)
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const dbEnabled = Boolean(SUPABASE_URL && SUPABASE_KEY);

function headers(extra = {}) {
  const h = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...extra };
  // 레거시 anon(JWT) 키라면 Authorization 헤더도 필요
  if (SUPABASE_KEY.startsWith('eyJ')) h.Authorization = `Bearer ${SUPABASE_KEY}`;
  return h;
}

export async function saveGame(rec) {
  if (!dbEnabled) throw new Error('Supabase 설정이 없습니다');
  const res = await fetch(`${SUPABASE_URL}/rest/v1/games`, {
    method: 'POST',
    headers: headers({ Prefer: 'return=minimal' }),
    body: JSON.stringify(rec),
  });
  if (!res.ok) throw new Error(`저장 실패 (${res.status})`);
}

export async function fetchRecent(limit = 8) {
  if (!dbEnabled) return [];
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/games?select=my_team,opponent,my_score,opp_score,result,created_at&order=created_at.desc&limit=${limit}`,
    { headers: headers() },
  );
  if (!res.ok) throw new Error(`조회 실패 (${res.status})`);
  return res.json();
}
