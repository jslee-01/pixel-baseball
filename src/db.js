// Supabase REST(PostgREST)로 경기 기록 저장/조회 (라이브러리 없이 fetch 사용)
// 기록은 "기록 코드"별로 나뉨: 요청 헤더 x-player-id의 코드와 같은 기록만 보이고(RLS), 저장할 때도 그 코드로 저장.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const dbEnabled = Boolean(SUPABASE_URL && SUPABASE_KEY);

const CODE_KEY = 'pb_player';
const CODE_RE = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 0·O·1·I 제외

function newCode() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  const s = Array.from(b, (x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}
// 이 기기의 기록 코드 (처음이면 새로 만듦)
export function playerCode() {
  let c = null;
  try { c = localStorage.getItem(CODE_KEY); } catch (e) { /* 무시 */ }
  if (!c || !CODE_RE.test(c)) {
    c = newCode();
    try { localStorage.setItem(CODE_KEY, c); } catch (e) { /* 무시 */ }
  }
  return c;
}
// 다른 기기의 코드를 입력해 같은 기록을 보게 함. 형식이 맞으면 저장하고 정리된 코드를 돌려줌
export function setPlayerCode(input) {
  const raw = String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length !== 12) return null;
  const c = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
  if (!CODE_RE.test(c)) return null;
  try { localStorage.setItem(CODE_KEY, c); } catch (e) { /* 무시 */ }
  return c;
}

function headers(extra = {}) {
  const h = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', 'x-player-id': playerCode(), ...extra };
  // 레거시 anon(JWT) 키라면 Authorization 헤더도 필요
  if (SUPABASE_KEY.startsWith('eyJ')) h.Authorization = `Bearer ${SUPABASE_KEY}`;
  return h;
}

export async function saveGame(rec) {
  if (!dbEnabled) throw new Error('Supabase 설정이 없습니다');
  const res = await fetch(`${SUPABASE_URL}/rest/v1/games`, {
    method: 'POST',
    headers: headers({ Prefer: 'return=minimal' }),
    body: JSON.stringify({ ...rec, player_id: playerCode() }),
  });
  if (!res.ok) throw new Error(`저장 실패 (${res.status})`);
}

export async function fetchRecent(limit = 8) {
  if (!dbEnabled) return [];
  const code = encodeURIComponent(playerCode());
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/games?select=my_team,opponent,my_score,opp_score,result,created_at&player_id=eq.${code}&order=created_at.desc&limit=${limit}`,
    { headers: headers() },
  );
  if (!res.ok) throw new Error(`조회 실패 (${res.status})`);
  return res.json();
}
