import { Sound } from './sound.js';
import { saveGame, fetchRecent, dbEnabled, playerCode, setPlayerCode } from './db.js';
import { Room, netEnabled, makeRoomCode, cleanCode } from './net.js';

// ================= 기본 설정 =================
const W = 400, HH = 240;
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
let G = ctx; // 현재 그리는 대상 (배경 프리렌더 시 교체)
const sfx = new Sound();

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const TEAMS = [
  { name: '번개 펭귄스', abbr: '펭귄', main: '#24348f', accent: '#ffd23f' },
  { name: '불꽃 드래곤즈', abbr: '드래곤', main: '#c62a2a', accent: '#ff9f1c' },
  { name: '은하 로켓츠', abbr: '로켓', main: '#6a3fb5', accent: '#e0e0ff' },
  { name: '파도 돌핀스', abbr: '돌핀', main: '#0f8b8d', accent: '#e8f7ff' },
  { name: '숲속 여우단', abbr: '여우', main: '#2f7d32', accent: '#ff8c42' },
  { name: '강철 로보츠', abbr: '로봇', main: '#56606e', accent: '#3de0ff' },
  { name: '구름 유니콘스', abbr: '유니콘', main: '#d9478f', accent: '#fff3a0' },
  { name: '사막 스콜피온스', abbr: '전갈', main: '#a8742d', accent: '#3b1f0e' },
  { name: '별빛 올빼미스', abbr: '별빛', main: '#1b1f4b', accent: '#ffe066' },
  { name: '바위 버팔로스', abbr: '바위', main: '#7a2e1f', accent: '#f4d35e' },
];
const short2 = (n) => Array.from(n.replace(/\s/g, '')).slice(0, 2).join('');
TEAMS.forEach((t) => (t.abbr = short2(t.name)));
const SKINS = ['#f2c79a', '#e0a878', '#c68a5a', '#8d5a3b', '#f7d7b5'];
const HAIRS = ['#2b1d14', '#111111', '#5a3a1e', '#c98d3a', '#6b6b6b'];
const SKIN = '#f0c08e';

// 필드 좌표 (포수 뒤에서 바라본 시점)
const HP = { x: 200, y: 206 }, B1 = { x: 240, y: 176 }, B2 = { x: 200, y: 148 }, B3 = { x: 160, y: 176 };
const BASES = [HP, B1, B2, B3, HP];
const MOUND = { x: 200, y: 180 };
const REL = { x: 196, y: 168 };
const ZONE = { x0: 194, x1: 206, y0: 186, y1: 198 };
const WALL_Y = 52;
const LEAD = 0.07; // 버튼을 누른 뒤 배트가 공에 닿기까지 걸리는 시간
const INNINGS = 5;
const WINDUP = 0.85; // 투구 동작 시간
const RUN_SPEED = 1.15; // 주자 속도 (베이스/초)

// 관중석 (좌: 3루 / 우: 1루) — 왼쪽 기준으로 만들고 오른쪽은 좌우 반전
const SU = { x: 138 / Math.hypot(138, 166), y: 166 / Math.hypot(138, 166) };
const SN = { x: -SU.y, y: SU.x };
const standPoint = (t, d) => ({ x: SU.x * t + SN.x * d, y: 74 + SU.y * t + SN.y * d });
const mirror = (p, side) => (side === 'L' ? p : { x: W - p.x, y: p.y });
const BANNER = { x: 6, y: 164, w: 68, h: 13 };
const PODIUM = { x: 96, y: 222, w: 20, h: 8 };
const rectFor = (r, side) => (side === 'L' ? r : { ...r, x: W - r.x - r.w });
const inRect = (p, r, pad = 0) => p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad + 8;

const FPOS = {
  P: { x: 200, y: 180 },
  '1B': { x: 233, y: 170 }, '2B': { x: 219, y: 154 }, SS: { x: 181, y: 154 }, '3B': { x: 167, y: 170 },
  LF: { x: 122, y: 100 }, CF: { x: 200, y: 84 }, RF: { x: 278, y: 100 },
};

// ================= 상태 =================
const S = {
  screen: 'title', my: TEAMS[0], opp: TEAMS[1],
  inning: 1, half: 'top', outs: 0, balls: 0, strikes: 0,
  score: { my: 0, opp: 0 }, line: { my: [], opp: [] },
  runners: [], fans: [], fielders: [], particles: [], bubbles: [],
  phase: 'attract', pt: 0, wait: 0,
  pitch: null, swing: null, flight: null, ball: null,
  batterP: -1, batterHold: 0, batterVisible: true, pitcherP: 0, mitt: { x: 200, y: 194 },
  ex: { L: 0.2, R: 0.2 }, wave: null, nextWave: 12, time: 0,
  msg: null, pitchType: 'fast', history: [], info: '', pendingEnd: false,
};

const userBatting = () => S.half === 'bottom';
const humanBats = () => userBatting() || !!S.online;
const humanPitches = () => !userBatting() || !!S.online;
// 이 기기에서 조작하는 쪽: 혼자 하기·방장은 홈팀(말 공격·초 투구), 온라인 참가자는 원정팀(초 공격·말 투구)
const isGuest = () => S.online?.role === 'guest';
const localBats = () => (isGuest() ? S.half === 'top' : userBatting());
const localPitches = () => (isGuest() ? S.half === 'bottom' : !userBatting());
const batKey = () => (S.half === 'top' ? 'opp' : 'my');
const batTeam = () => (S.half === 'top' ? S.opp : S.my);
const fieldTeam = () => (S.half === 'top' ? S.my : S.opp);
const sideOf = (key) => (key === 'my' ? 'R' : 'L');

// ================= 픽셀 그리기 도우미 =================
function R(x, y, w, h, c) { G.fillStyle = c; G.fillRect(Math.round(x), Math.round(y), w, h); }
function line(x0, y0, x1, y1, c, th = 1) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  G.fillStyle = c;
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  const o = Math.floor(th / 2);
  for (let i = 0; i < 3000; i++) {
    G.fillRect(x0 - o, y0 - o, th, th);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
function poly(pts, c) {
  G.fillStyle = c;
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  minY = Math.max(0, Math.floor(minY)); maxY = Math.min(HH - 1, Math.ceil(maxY));
  for (let y = minY; y <= maxY; y++) {
    const yc = y + 0.5, xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + ((yc - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.round(xs[k]), xb = Math.round(xs[k + 1]);
      if (xb > xa) G.fillRect(xa, y, xb - xa, 1);
    }
  }
}
function ellipse(cx, cy, rx, ry, c) {
  G.fillStyle = c;
  for (let dy = -ry; dy <= ry; dy++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))));
    G.fillRect(Math.round(cx - w), Math.round(cy + dy), w * 2 + 1, 1);
  }
}
function txt(s, x, y, o = {}) {
  const size = o.size || 12;
  G.font = `${size}px ${o.font || 'Galmuri11'}, monospace`;
  G.textAlign = o.align || 'center';
  G.textBaseline = 'top';
  x = Math.round(x); y = Math.round(y);
  if (o.outline !== false) {
    G.fillStyle = o.outline || '#000';
    const w = o.thick || 1;
    for (let dx = -w; dx <= w; dx++) for (let dy = -w; dy <= w; dy++) if (dx || dy) G.fillText(s, x + dx, y + dy);
  }
  G.fillStyle = o.color || '#fff';
  G.fillText(s, x, y);
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => clamp(Math.round(v + amt), 0, 255);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

// ================= 배경 (팀이 바뀔 때만 다시 그림) =================
const bg = document.createElement('canvas');
bg.width = W; bg.height = HH;

function renderBackground() {
  G = bg.getContext('2d');
  G.clearRect(0, 0, W, HH);
  // 밤하늘
  R(0, 0, W, 14, '#0b0e28'); R(0, 14, W, 14, '#10143a'); R(0, 28, W, 24, '#161b4a');
  for (let i = 0; i < 40; i++) R(rand(0, W), rand(0, 26), 1, 1, Math.random() < 0.3 ? '#ffffff' : '#7f86c9');
  // 조명탑
  for (const x of [26, 370]) {
    R(x + 3, 12, 2, 34, '#4b5170');
    R(x - 6, 4, 20, 9, '#2c3150');
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) R(x - 5 + i * 5, 5 + j * 4, 3, 3, '#fff6c4');
    G.fillStyle = 'rgba(255,246,196,0.08)'; G.fillRect(x - 16, 0, 40, 26);
  }
  // 외야 관중석(멀리)
  R(0, 32, W, 12, '#262a52');
  for (let x = 0; x < W; x += 2) for (let y = 33; y < 43; y += 3) {
    if (Math.random() < 0.75) R(x, y, 1, 2, pick(['#6b6fa8', '#9a5d7a', '#5d8a9a', '#a89a5d', '#7a7a7a']));
  }
  // 외야 펜스와 광고판
  R(0, 44, W, 8, '#1f5d3a'); R(0, 44, W, 1, '#ffd23f');
  const ads = ['#e94f37', '#3bb273', '#3f88c5', '#ffd23f', '#9b5de5', '#f15bb5'];
  for (let x = 8, i = 0; x < W - 20; x += 48, i++) { R(x, 46, 32, 5, ads[i % ads.length]); R(x + 3, 48, 26, 1, '#ffffff'); }
  // 잔디 줄무늬 (원근감)
  let y = WALL_Y, h = 3, k = 0;
  while (y < HH) { R(0, y, W, Math.ceil(h), k % 2 ? '#3b8a3e' : '#45a049'); y += Math.ceil(h); h += 0.7; k++; }
  R(0, WALL_Y, W, 5, '#b07a45'); // 워닝 트랙
  // 내야
  ellipse(200, 176, 60, 40, '#c08a55');
  poly([[200, 200], [232, 177], [200, 156], [168, 177]], '#45a049');
  ellipse(200, 180, 9, 4, '#cf9f6c'); R(197, 178, 6, 1, '#ffffff');
  ellipse(200, 208, 16, 8, '#c08a55');
  // 파울 라인
  line(HP.x, HP.y, HP.x - 205, WALL_Y, '#f4f4f4');
  line(HP.x, HP.y, HP.x + 205, WALL_Y, '#f4f4f4');
  R(1, 26, 2, 26, '#ffd23f'); R(W - 3, 26, 2, 26, '#ffd23f'); // 폴
  // 베이스 & 홈플레이트 & 타석
  for (const b of [B1, B2, B3]) { R(b.x - 2, b.y - 1, 5, 3, '#ffffff'); R(b.x - 2, b.y + 2, 5, 1, '#9a9a9a'); }
  R(196, 204, 9, 2, '#ffffff'); R(197, 206, 7, 1, '#ffffff'); R(199, 207, 3, 1, '#ffffff');
  G.fillStyle = 'rgba(255,255,255,0.7)';
  for (const bx of [182, 208]) { G.fillRect(bx, 199, 10, 1); G.fillRect(bx, 213, 10, 1); G.fillRect(bx, 199, 1, 14); G.fillRect(bx + 9, 199, 1, 14); }
  // 관중석
  for (const side of ['L', 'R']) {
    const team = side === 'R' ? S.my : S.opp;
    const M = (p) => mirror(p, side);
    const pts = side === 'L' ? [[0, 74], [138, 240], [0, 240]] : [[W, 74], [W - 138, 240], [W, 240]];
    poly(pts, '#272b47');
    for (let r = 0; r < 16; r++) {
      const d = 8 + r * 9;
      const a = M(standPoint(1.2 * d - 6, d)), b = M(standPoint(420, d));
      line(a.x, a.y, b.x, b.y, r % 2 ? '#3a4170' : '#444c80', 3);
      const a2 = M(standPoint(1.2 * d - 6, d - 3)), b2 = M(standPoint(420, d - 3));
      line(a2.x, a2.y, b2.x, b2.y, '#1d2038', 1);
    }
    const a = M(standPoint(-30, 1)), b = M(standPoint(260, 1));
    line(a.x, a.y, b.x, b.y, team.main, 4);
    const c = M(standPoint(-30, -2)), d = M(standPoint(260, -2));
    line(c.x, c.y, d.x, d.y, team.accent, 1);
  }
  drawDugoutBg('L'); drawDugoutBg('R');
  G = ctx;
}

// ================= 벤치 클리어링 =================
// 덕아웃: 관중석 맨 앞(그라운드 쪽) 아래를 파고 들어간 형태. 관중석 좌표(t: 관중석 가장자리 방향, d: 안쪽 깊이)로 배치
const DUG_T0 = 48, DUG_T1 = 100, DUG_D = 21;
const dugTeam = (side) => (side === 'R' ? S.my : S.opp);
const dugP = (side, t, d) => { const p = mirror(standPoint(t, d), side); return { x: Math.round(p.x), y: Math.round(p.y) }; };
const dugQuad = (side, t0, t1, d0, d1) => [dugP(side, t0, d0), dugP(side, t1, d0), dugP(side, t1, d1), dugP(side, t0, d1)].map((p) => [p.x, p.y]);
const dugSeat = (side, i) => dugP(side, DUG_T0 + 8 + i * 7, 12);
function drawDugoutBg(side) {
  const team = dugTeam(side);
  poly(dugQuad(side, DUG_T0, DUG_T1, -1, DUG_D), '#262a46'); // 안쪽
  poly(dugQuad(side, DUG_T0, DUG_T1, -1, 6), '#6d7290'); // 콘크리트 바닥
  poly(dugQuad(side, DUG_T0 + 1, DUG_T1 - 1, 15, DUG_D), '#1a1c30'); // 뒷벽 그늘
  poly(dugQuad(side, DUG_T0 + 2, DUG_T1 - 2, 12, 15), '#c98a4b'); // 나무 벤치
  for (let t = DUG_T0 + 6; t < DUG_T1 - 2; t += 9) { const p = dugP(side, t, 14); R(p.x, p.y, 1, 2, '#7a5530'); } // 벤치 다리
  // 지붕 = 바로 위 관중석 앞쪽 벽, 팀 색 광고판
  poly(dugQuad(side, DUG_T0 - 3, DUG_T1 + 3, DUG_D, DUG_D + 4), '#2a2d44');
  poly(dugQuad(side, DUG_T0 - 2, DUG_T1 + 2, DUG_D + 0.5, DUG_D + 3), team.main);
  const m1 = dugP(side, DUG_T0 - 2, DUG_D + 2), m2 = dugP(side, DUG_T1 + 2, DUG_D + 2);
  line(m1.x, m1.y, m2.x, m2.y, team.accent, 1);
  // 양쪽 옆벽
  for (const t of [DUG_T0, DUG_T1]) { const p = dugP(side, t, -1), q = dugP(side, t, DUG_D); line(p.x, p.y, q.x, q.y, '#3a3e66', 2); }
  // 그라운드 쪽 초록 난간 (사진처럼)
  const r1 = dugP(side, DUG_T0, 0), r2 = dugP(side, DUG_T1, 0);
  line(r1.x, r1.y - 4, r2.x, r2.y - 4, '#3bd16f', 1);
  line(r1.x, r1.y - 1, r2.x, r2.y - 1, '#2a9d55', 1);
  for (let t = DUG_T0; t <= DUG_T1; t += 8) { const p = dugP(side, t, 0); R(p.x, p.y - 4, 1, 4, '#3bd16f'); }
  // 계단 입구(그라운드로 나가는 길)
  const st = dugP(side, DUG_T1 - 4, -1);
  R(st.x - 2, st.y - 1, 4, 1, '#8a8fa8'); R(st.x - 1, st.y - 3, 4, 1, '#8a8fa8');
}
// 덕아웃 벤치에 앉아 있는 선수들 (평소)
function drawDugoutPlayers() {
  for (const side of ['L', 'R']) {
    const team = dugTeam(side);
    for (let i = 0; i < 6; i++) {
      const p = dugSeat(side, i);
      const up = S.ex[side] > 0.6 && Math.sin(S.time * 7 + i * 1.7) > 0.2; // 흥분하면 일어나 난간에 매달림
      const y = p.y - (up ? 3 : 0);
      R(p.x - 2, y - 4, 5, 5, '#f2f2f2'); R(p.x - 2, y - 4, 1, 2, team.main); R(p.x + 2, y - 4, 1, 2, team.main); // 흰 유니폼 + 팀 색 소매
      R(p.x - 1, y - 7, 3, 3, SKIN); R(p.x - 1, y - 8, 3, 1, team.main); R(p.x - 2, y - 7, 1, 1, team.main);
      if (up) { R(p.x - 3, y - 8, 1, 4, '#f2f2f2'); R(p.x + 3, y - 8, 1, 4, '#f2f2f2'); }
      else R(p.x - 2, y + 1, 5, 1, '#eeeeee'); // 앉은 다리
    }
  }
}

const BRAWL_WORDS = ['#@!', '뭐야!', '덤벼!', '이게!', '야!!', '왜 맞혀!', '그만해!', '비켜!'];
function startBrawl() {
  S.brawlPending = false;
  const C = { x: 200, y: 186 };
  const fieldT = fieldTeam(), batT = batTeam();
  const fieldSide = fieldKey() === 'my' ? 'R' : 'L', batSide = fieldSide === 'R' ? 'L' : 'R';
  const people = [];
  const add = (x, y, team, o = {}) => people.push({ x, y, ox: x, oy: y, team, delay: o.delay ?? rand(0.15, 1.1), spd: o.spd ?? rand(55, 80), ph: Math.random() * 6, lead: !!o.lead, ump: !!o.ump, gone: !!o.gone });
  // 그라운드에 있던 선수들
  for (const f of S.fielders) add(f.x, f.y, fieldT, { lead: f.role === 'P', delay: f.role === 'P' ? 0.1 : undefined });
  add(HOME_C.x, HOME_C.y + 2, fieldT, { delay: 0.2 });
  S.runners.forEach((r, i) => {
    const seg = Math.min(3, Math.floor(r.pos)), fr = r.pos - seg, a = BASES[seg], b = BASES[seg + 1];
    add(lerp(a.x, b.x, fr) + 3, lerp(a.y, b.y, fr) + 1, batT, { lead: i === 0 && r.base === 1, delay: r.base === 1 ? 0 : undefined, spd: r.base === 1 ? 85 : undefined });
  });
  // 덕아웃에서 뛰쳐나오는 선수들
  for (const [side, team] of [[fieldSide, fieldT], [batSide, batT]]) {
    for (let i = 0; i < 6; i++) { const p = dugSeat(side, i); add(p.x, p.y, team, { delay: rand(0.3, 1.4), gone: true }); }
  }
  // 심판들
  add(211, 236, null, { ump: true, delay: 0.9, spd: 45 });
  add(B1.x + 8, B1.y - 6, null, { ump: true, delay: 1.2, spd: 45 });
  // 자리 배정: 주동자 둘은 한가운데, 나머지는 주변으로 둘러쌈
  for (const p of people) {
    if (p.lead) { p.tx = C.x + (p.team === fieldT ? 3 : -3); p.ty = C.y; continue; }
    const a = Math.random() * Math.PI * 2, rr = p.ump ? 1.25 : Math.sqrt(Math.random()) * 0.95 + 0.2;
    p.tx = C.x + Math.cos(a) * 28 * rr; p.ty = C.y + Math.sin(a) * 9 * rr;
  }
  S.brawl = { t: 0, dur: 8, C, people, fx: [], fxT: 0, cheerT: 0 };
  S.batterVisible = false;
  setPhase('brawl');
  showMsg('벤치 클리어링!!', '양 팀 선수들이 모두 뛰쳐나왔다!', { color: '#ff5d5d', dur: 2.4 });
  excite('L', 1.6, '싸워!!'); excite('R', 1.6, '와아아!!');
  sfx.cheer(1); sfx.out();
}

function updateBrawl(dt) {
  const B = S.brawl;
  if (!B) return;
  B.t += dt;
  const back = B.t > 5.4;
  if (B.t > 4.9 && !B.calm) { B.calm = true; showMsg('심판들이 뜯어말리는 중…', '', { big: false, color: '#ffffff', dur: 1.6 }); }
  for (const p of B.people) {
    if (B.t < p.delay) continue;
    const tx = back ? p.ox : p.tx, ty = back ? p.oy : p.ty;
    const d = Math.hypot(tx - p.x, ty - p.y);
    const sp = back ? 40 : p.spd;
    if (d > 0.6) { const m = Math.min(d, sp * dt); p.x += ((tx - p.x) / d) * m; p.y += ((ty - p.y) / d) * m; p.moving = true; }
    else p.moving = false;
    p.arrived = !back && d < 3;
  }
  // 몸싸움 효과 (별·고함·먼지)
  const scuffle = B.t > 1.2 && B.t < 5.2;
  if (scuffle) {
    B.fxT -= dt;
    if (B.fxT <= 0) {
      B.fxT = rand(0.07, 0.16);
      const near = B.people.filter((p) => p.arrived && !p.ump);
      if (near.length) {
        const p = pick(near);
        B.fx.push(Math.random() < 0.6
          ? { kind: 'star', x: p.x + rand(-4, 4), y: p.y - rand(6, 12), t: 0, dur: 0.25 }
          : { kind: 'word', x: p.x + rand(-6, 6), y: p.y - 14, t: 0, dur: 0.7, text: pick(BRAWL_WORDS), c: pick(['#ffffff', '#ffd23f', '#ff8c8c']) });
      }
    }
    B.cheerT -= dt;
    if (B.cheerT <= 0) { B.cheerT = 1.1; sfx.cheer(0.8); excite(Math.random() < 0.5 ? 'L' : 'R', 0.4); }
  }
  for (const f of B.fx) f.t += dt;
  B.fx = B.fx.filter((f) => f.t < f.dur);
  if (B.t >= B.dur) {
    S.brawl = null;
    showMsg('양 팀 모두 경고!', '경기를 재개합니다', { color: '#ffd23f', dur: 1.6 });
    afterPlay();
  }
}

function drawBrawlPerson(p) {
  const B = S.brawl;
  if (p.gone && B.t < p.delay) return; // 아직 덕아웃 안
  const scuffle = p.arrived && B.t > 1.2 && B.t < 5.4;
  const jx = scuffle ? Math.round(Math.sin(B.t * 16 + p.ph) * 1.5) : 0;
  const x = Math.round(p.x + jx), y = Math.round(p.y);
  if (p.ump) {
    R(x - 2, y - 1, 2, 1, '#151515'); R(x + 1, y - 1, 2, 1, '#151515');
    R(x - 2, y - 3, 2, 2, '#6d6d6d'); R(x + 1, y - 3, 2, 2, '#6d6d6d');
    R(x - 2, y - 7, 5, 4, '#1d2340');
    R(x - 1, y - 10, 3, 3, SKIN); R(x - 1, y - 11, 3, 1, '#111111');
    const w = Math.sin(B.t * 12 + p.ph) > 0 ? 1 : 0; // 양팔 벌려 말리기
    R(x - 7, y - 8 - w, 5, 1, '#1d2340'); R(x + 3, y - 8 + w, 5, 1, '#1d2340');
    return;
  }
  smallPlayer(x, y, p.team, { helmet: true, running: p.moving });
  if (scuffle) {
    const main = p.team.main, f = Math.sin(B.t * 20 + p.ph * 3);
    if (f > 0.3) { R(x - 4, y - 11, 1, 4, main); R(x + 4, y - 11, 1, 4, main); R(x - 4, y - 12, 1, 1, SKIN); R(x + 4, y - 12, 1, 1, SKIN); } // 팔 번쩍
    else if (f < -0.4) { const d = Math.sin(p.ph) > 0 ? 1 : -1; R(x + d * 3, y - 7, d * 4, 1, main); R(x + d * 7, y - 8, 1, 2, SKIN); } // 밀치기
  }
}

function drawBrawlFx() {
  const B = S.brawl;
  if (!B) return;
  if (B.t > 1.3 && B.t < 5.3) {
    // 뿌연 흙먼지 구름
    G.save();
    G.globalAlpha = 0.35;
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + B.t * 1.5;
      ellipse(B.C.x + Math.cos(a) * 18, B.C.y - 4 + Math.sin(a * 1.3) * 4, 7 + (i % 3) * 2, 4, '#d8b080');
    }
    G.restore();
  }
  for (const f of B.fx) {
    if (f.kind === 'star') {
      const x = Math.round(f.x), y = Math.round(f.y), s = f.t < 0.12 ? 2 : 1;
      R(x - s - 1, y, s * 2 + 3, 1, '#ffffff'); R(x, y - s - 1, 1, s * 2 + 3, '#ffffff');
      R(x - 1, y - 1, 3, 3, '#ffd23f');
    } else txt(f.text, f.x, f.y - f.t * 8, { size: 8, font: 'Galmuri7', color: f.c });
  }
}

// ================= 관중 =================
function genFans() {
  S.fans = [];
  for (const side of ['L', 'R']) {
    const team = side === 'R' ? S.my : S.opp;
    const banner = rectFor(BANNER, side), podium = rectFor(PODIUM, side);
    for (let r = 0; r < 16; r++) {
      const d = 8 + r * 9;
      for (let t = 1.2 * d + 3; t < 440; t += 5.5 + Math.random() * 2) {
        const p = standPoint(t, d);
        if (p.y > HH + 9 || p.x > W / 2 - 20) break;
        if (d < DUG_D + 12 && t > DUG_T0 - 4 && t < DUG_T1 + 4) continue; // 덕아웃과 지붕 자리
        const m = mirror({ x: Math.round(p.x + rand(-1, 1)), y: Math.round(p.y) }, side);
        if (inRect(m, podium, 4)) continue;
        if (Math.random() < 0.06) continue; // 빈자리
        const c = Math.random(), it = Math.random();
        S.fans.push({
          x: m.x, y: m.y, side, u: t,
          shirt: c < 0.6 ? team.main : c < 0.8 ? team.accent : '#e8e8e8',
          skin: pick(SKINS), hair: pick(HAIRS), ph: Math.random() * Math.PI * 2,
          item: it < 0.13 ? 'flag' : it < 0.27 ? 'stick' : null,
          hidden: inRect(m, banner, 1),
        });
      }
    }
  }
  S.fans.sort((a, b) => a.y - b.y);
}

function waveHit(f) {
  if (!S.wave) return false;
  const g = f.side === 'L' ? f.u : 760 - f.u;
  return Math.abs(g - S.wave.pos) < 14;
}

function drawFan(f) {
  const ex = S.ex[f.side];
  let j = 0, up = false;
  if (waveHit(f)) { j = 3; up = true; }
  else if (Math.sin(S.time * 7 + f.ph) > 1.05 - ex * 0.8) {
    j = Math.round(Math.abs(Math.sin(S.time * 13 + f.ph)) * (1 + ex * 1.6)); up = true;
  } else if (Math.sin(S.time * 2 + f.ph * 3) > 0.97) j = 1;
  const x = f.x, y = f.y - j;
  R(x - 2, y - 5, 5, 4, f.shirt);
  R(x - 2, y - 5, 5, 1, shade(f.shirt.startsWith('#') ? f.shirt : '#888888', 25));
  R(x - 1, y - 8, 3, 3, f.skin);
  R(x - 1, y - 8, 3, 1, f.hair);
  const flip = Math.sin(S.time * 10 + f.ph) > 0;
  const team = f.side === 'R' ? S.my : S.opp;
  if (up) {
    R(x - 3, y - 8, 1, 3, f.skin); R(x + 3, y - 8, 1, 3, f.skin);
    if (f.item === 'flag') {
      line(x + 3, y - 9, x + 3, y - 14, '#dddddd');
      R(x + 4, y - 14 + (flip ? 0 : 1), 4, 3, team.accent); R(x + 4, y - 14 + (flip ? 0 : 1), 4, 1, team.main);
    } else if (f.item === 'stick') {
      line(x - 3, y - 9, x - 4 + (flip ? 0 : 2), y - 14, team.accent, 1);
      line(x + 3, y - 9, x + 4 - (flip ? 0 : 2), y - 14, team.accent, 1);
    }
  } else {
    R(x - 3, y - 5, 1, 3, f.shirt); R(x + 3, y - 5, 1, 3, f.shirt);
    if (f.item === 'flag') { line(x + 3, y - 4, x + 3, y - 10, '#dddddd'); R(x + 4, y - 10, 3, 2, team.accent); }
  }
}

function drawBanner(side) {
  const team = side === 'R' ? S.my : S.opp;
  const r = rectFor(BANNER, side);
  const bob = S.ex[side] > 0.6 && Math.sin(S.time * 12) > 0 ? -1 : 0;
  // 현수막을 든 팔
  R(r.x + 4, r.y + bob - 3, 1, 4, SKIN); R(r.x + r.w - 5, r.y + bob - 3, 1, 4, SKIN);
  R(r.x, r.y + bob, r.w, r.h, team.main);
  R(r.x, r.y + bob, r.w, 1, team.accent); R(r.x, r.y + r.h - 1 + bob, r.w, 1, team.accent);
  // 수식어 팀은 현수막 문구가 가끔(7초 중 3초) "무적 엘지!"로 바뀜
  const bp = teamPrefix(team), banner = bp && S.time % 7 > 4 ? `${bp} ${team.abbr}!` : `${team.abbr} 파이팅!`;
  txt(banner, r.x + r.w / 2, r.y + 2 + bob, { size: 10, font: 'Galmuri9', color: team.accent === '#3b1f0e' ? '#fff' : team.accent, outline: '#000' });
}

function drawLeader(side) {
  const team = side === 'R' ? S.my : S.opp;
  const r = rectFor(PODIUM, side);
  R(r.x, r.y, r.w, r.h, '#20233a'); R(r.x, r.y, r.w, 2, team.accent);
  const x = r.x + r.w / 2, y = r.y;
  const ex = S.ex[side];
  const beat = Math.sin(S.time * (5 + ex * 6)) > 0;
  const j = ex > 0.5 && beat ? 2 : 0;
  R(x - 3, y - 4 - j, 2, 4, '#ffffff'); R(x + 1, y - 4 - j, 2, 4, '#ffffff');
  R(x - 3, y - 11 - j, 6, 7, team.main); R(x - 3, y - 11 - j, 6, 1, team.accent);
  R(x - 2, y - 15 - j, 4, 4, SKIN); R(x - 2, y - 16 - j, 4, 2, team.accent);
  // 팔 흔들기
  const la = beat ? -2.4 : -1.9, ra = beat ? -1.2 : -0.7;
  line(x - 3, y - 10 - j, x - 3 + Math.cos(la) * 6, y - 10 - j + Math.sin(la) * 6, SKIN);
  line(x + 2, y - 10 - j, x + 2 + Math.cos(ra) * 6, y - 10 - j + Math.sin(ra) * 6, SKIN);
  R(x + 2 + Math.cos(ra) * 6 - 1, y - 10 - j + Math.sin(ra) * 6 - 2, 3, 3, team.accent); // 응원봉
}

const CHEERS = (t) => {
  const p = teamPrefix(t);
  const base = [`${t.abbr} 파이팅!`, '가자!!', `${p || '최강'} ${t.abbr}!`, '안타! 안타!', '홈런 가자!', '와아아!', '♪♪♪', '할 수 있다!', `${t.abbr} 날려버려!`];
  return p ? [...base, `${p} ${t.abbr} 파이팅!`, `${p} ${t.abbr}!`] : base;
};
// 떼창 음원이 있는 약칭: 기본 10팀 + 토너먼트 랜덤 이름 앞말 20개 + 자주 쓰는 프로야구 약칭 9개 (assets/chant/cN_종류.wav)
const CHANT_ABBRS = [
  '번개', '불꽃', '은하', '파도', '숲속', '강철', '구름', '사막', '별빛', '바위',
  '태풍', '번쩍', '용감', '황금', '은빛', '푸른', '붉은', '검은', '하늘', '바다',
  '산들', '무적', '달빛', '햇살', '폭풍', '눈꽃', '천둥', '불새', '새벽', '초원',
  '기아', '삼성', 'LG', '두산', '롯데', '한화', '키움', 'NC', 'KT', '엘지', '엘쥐',
];
// 팀 이름에 이 단어가 들어가면 응원석 문구·육성 응원에 가끔 수식어를 붙임 (전광판은 그대로)
function teamPrefix(t) {
  const n = (t?.name || '').replace(/\s/g, '');
  const p = /엘지|엘쥐|LG/i.test(n) ? '무적' : /한화|기아|KIA|삼성|두산|롯데/i.test(n) ? '최강' : null;
  return p && p !== t.abbr ? p : null;
}
// 수식어 붙은 떼창 음원이 있는 약칭
const PFX_ABBRS = ['엘지', '엘쥐', 'LG', '한화', '기아', '삼성', '두산', '롯데'];
const PFX_KINDS = ['fight', 'go', 'win', 'hr', 'hit', 'blast'];
// 약칭이 목록에 있으면 그 떼창 음원 파일 앞부분(c0 → c0_fight.wav 등), 없으면 null (음성 + 박수)
function chantKey(team) {
  const i = CHANT_ABBRS.indexOf(team.abbr);
  return i >= 0 ? `c${i}` : null;
}
const CHANT_TEXT = {
  fight: (a) => `${a} 화이팅!`,
  best: (a, p) => `${p || '최강'} ${a}!`,
  blast: (a) => `${a} 날려버려!`,
  hr: (a) => `${a} 홈런!`,
  hit: (a) => `${a} 안타!`,
  go: (a) => `가자 가자 ${a}!`,
  win: (a) => `${a} 승리!`,
  run: (a) => `${a} 득점!`,
  k: () => '삼진 아웃!',
};
// 응원석 한쪽이 다 같이 구호 (말풍선 + 떼창): fight 화이팅 / best 최강 / go 가자 / win 승리 / hr 홈런 / hit 안타 / run 득점 / blast 날려버려 / k 삼진
function chant(side, kind = 'fight') {
  const team = side === 'R' ? S.my : S.opp;
  const p = teamPrefix(team);
  // 수식어 팀이면 가끔(45%) "무적 엘지 화이팅!"처럼 앞에 붙임
  const usePfx = p && PFX_KINDS.includes(kind) && Math.random() < 0.45;
  const text = usePfx ? CHANT_TEXT[kind](`${p} ${team.abbr}`) : CHANT_TEXT[kind](team.abbr, p);
  let fileKind = usePfx && PFX_ABBRS.includes(team.abbr) ? 'p' + kind : usePfx ? null : kind;
  if (kind === 'best' && p === '무적' && !PFX_ABBRS.includes(team.abbr)) fileKind = null; // 음원은 "최강 OO!"라 음성으로
  S.ex[side] = Math.min(1.6, S.ex[side] + 0.7);
  S.bubbles = S.bubbles.filter((b) => b.side !== side);
  for (let i = 0; i < 3; i++) addBubble(side, text);
  S.lastChant = side;
  sfx.chant(text, side === 'R', fileKind ? chantKey(team) : null, fileKind || kind);
}
function queueChant(side, kind, delay) { S.chantQ = { side, kind, t: delay }; }

function addBubble(side, text) {
  if (S.bubbles.filter((b) => b.side === side).length >= 3) return;
  const cands = S.fans.filter((f) => f.side === side && !f.hidden && f.y > 100 && f.y < 230);
  if (!cands.length) return;
  const f = pick(cands);
  const team = side === 'R' ? S.my : S.opp;
  S.bubbles.push({ side, f, text: text || pick(CHEERS(team)), t: 0, dur: 1.6 });
}
function drawBubble(b) {
  G.font = '10px Galmuri9, monospace';
  const w = Math.ceil(G.measureText(b.text).width) + 6;
  let x = clamp(b.f.x - w / 2, 1, W - w - 1);
  const y = b.f.y - 24 - Math.min(3, b.t * 10);
  R(x, y, w, 13, '#ffffff'); R(x - 1, y + 1, w + 2, 11, '#ffffff');
  R(b.f.x, y + 13, 2, 2, '#ffffff');
  txt(b.text, x + w / 2, y + 2, { size: 10, font: 'Galmuri9', color: '#111', outline: false });
}

function excite(side, amt, text) {
  S.ex[side] = Math.min(1.6, S.ex[side] + amt);
  const n = Math.round(amt * 2);
  for (let i = 0; i < n; i++) addBubble(side, i === 0 ? text : undefined);
  if (amt >= 0.8) confetti(side, Math.round(amt * 25));
}

function confetti(side, n) {
  const team = side === 'R' ? S.my : S.opp;
  for (let i = 0; i < n; i++) {
    const p = mirror(standPoint(rand(80, 300), rand(10, 90)), side);
    S.particles.push({ x: p.x, y: p.y - 10, vx: rand(-15, 15), vy: rand(-60, -20), g: 60, life: rand(1, 1.8), c: pick([team.main, team.accent, '#ffffff']) });
  }
}
function fireworks(x, y) {
  for (let k = 0; k < 3; k++) {
    const cx = x + rand(-60, 60), cy = y + rand(-10, 15), col = pick(['#ffd23f', '#ff5d8f', '#5de2ff', '#9bff5d', '#ffffff']);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2, s = rand(30, 55);
      S.particles.push({ x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 25, life: rand(0.8, 1.4) + k * 0.2, c: col, delay: k * 0.25 });
    }
  }
}

// ================= 선수 그리기 =================
function smallPlayer(x, y, team, o = {}) {
  x = Math.round(x); y = Math.round(y);
  if (o.lead && o.big) {
    // 과장된 리드: 더 넓게 벌린 다리, 더 낮게 웅크림, 빠른 옆걸음, 팔 쫙 벌림, 발밑 흙먼지
    const ph = S.time * 9 + x, sh = Math.sin(ph) > 0.3 ? 1 : 0, jx = Math.round(Math.sin(ph) * 1);
    x += jx;
    R(x - 5, y - 1, 2, 1, '#151515'); R(x + 4, y - 1, 2, 1, '#151515');
    R(x - 4, y - 2 - sh, 2, 2, '#eeeeee'); R(x + 3, y - 2, 2, 2, '#eeeeee'); R(x - 3, y - 3, 7, 1, '#eeeeee');
    R(x - 2, y - 6, 5, 3, team.main);
    R(x - 5, y - 6, 3, 1, team.main); R(x + 3, y - 6, 3, 1, team.main); R(x - 6, y - 7, 1, 2, SKIN); R(x + 6, y - 7, 1, 2, SKIN);
    R(x - 1, y - 9, 3, 3, SKIN);
    R(x - 1, y - 10, 3, 2, team.main); R(x - 2, y - 9, 1, 1, team.accent);
    if (sh) R(x - 7, y - 1, 2, 1, '#d8b080');
    return;
  }
  if (o.lead) {
    // 리드: 무릎 굽히고 다리 벌린 채 양팔 벌려 옆걸음 (가끔 한 발짝씩 들썩)
    const sh = Math.sin(S.time * 5 + x) > 0.7 ? 1 : 0;
    R(x - 4, y - 1, 2, 1, '#151515'); R(x + 3, y - 1, 2, 1, '#151515');
    R(x - 3, y - 3 - sh, 2, 2, '#eeeeee'); R(x + 2, y - 3, 2, 2, '#eeeeee');
    R(x - 2, y - 6, 5, 3, team.main);
    R(x - 4, y - 5, 2, 1, team.main); R(x + 3, y - 5, 2, 1, team.main); R(x - 5, y - 5, 1, 1, SKIN); R(x + 5, y - 5, 1, 1, SKIN);
    R(x - 1, y - 9, 3, 3, SKIN);
    R(x - 1, y - 10, 3, 2, team.main); R(x - 2, y - 9, 1, 1, team.accent);
    return;
  }
  const run = o.running ? Math.sin(S.time * 20) > 0 : false;
  R(x - 2, y - 1, 2, 1, '#151515'); R(x + 1, y - 1, 2, 1, '#151515');
  if (run) { R(x - 3, y - 3, 2, 2, '#eeeeee'); R(x + 2, y - 3, 2, 2, '#eeeeee'); }
  else { R(x - 2, y - 3, 2, 2, '#eeeeee'); R(x + 1, y - 3, 2, 2, '#eeeeee'); }
  R(x - 2, y - 7, 5, 4, team.main);
  R(x - 3, y - 7, 1, 3, team.main); R(x + 3, y - 7, 1, 3, team.main);
  R(x - 1, y - 10, 3, 3, SKIN);
  R(x - 1, y - 11, 3, 1, team.main); R(x - 2, y - 10, 1, 1, team.accent);
  if (o.glove) R(x + 3, y - 5, 2, 2, '#7b4a1e');
  if (o.helmet) R(x - 1, y - 11, 3, 2, team.main);
}

// 수비수: 자세(pose)에 따라 다르게 그림 — 준비/달리기/다이빙/점프/포구/송구/베이스 커버
function drawFielder(f, team) {
  const x = Math.round(f.x), y = Math.round(f.y);
  const main = team.main, GL = '#7b4a1e', SH = '#151515', PA = '#eeeeee';
  const pose = f.pose || (f.moving ? 'run' : 'ready');
  const t = f.poseT || 0;
  G.fillStyle = 'rgba(0,0,0,0.28)'; G.fillRect(x - 3, y, 7, 1); // 그림자

  if (pose === 'dive') {
    const d = f.dir || 1;
    const air = t < 0.25 ? Math.round(Math.sin((t / 0.25) * Math.PI) * 3) : 0;
    const yy = y - 1 - air;
    const rr = (dx, dy, w, h, c) => (d > 0 ? R(x + dx, yy + dy, w, h, c) : R(x - dx - w + 1, yy + dy, w, h, c));
    rr(-8, -2, 1, 2, SH); rr(-7, -2, 3, 2, PA);
    rr(-4, -3, 6, 3, main); rr(-2, -3, 2, 1, team.accent);
    rr(2, -4, 3, 3, SKIN); rr(2, -5, 3, 1, main);
    rr(5, -3, 3, 1, main); rr(8, -4, 2, 2, GL);
    if (f.hasBall) rr(9, -4, 1, 1, '#ffffff');
    if (t < 0.4 && air === 0) { R(x - 6 * d, y, 2, 1, '#d8b080'); R(x - 9 * d, y - 1, 1, 1, '#d8b080'); } // 흙먼지
    return;
  }
  if (pose === 'ready') {
    const bob = Math.sin(S.time * 5 + x) > 0.6 ? -1 : 0;
    const yy = y + bob;
    R(x - 4, y - 1, 2, 1, SH); R(x + 3, y - 1, 2, 1, SH);
    R(x - 3, yy - 3, 2, 2, PA); R(x + 2, yy - 3, 2, 2, PA);
    R(x - 2, yy - 6, 5, 3, main);
    R(x - 1, yy - 9, 3, 3, SKIN); R(x - 1, yy - 10, 3, 1, main); R(x - 2, yy - 9, 1, 1, team.accent);
    R(x - 3, yy - 5, 1, 2, main); R(x + 3, yy - 5, 1, 2, main);
    R(x + 2, yy - 4, 2, 2, GL);
    return;
  }
  if (pose === 'tag') {
    const d = f.dir || 1;
    const show = t > 0.45; // 태그 후 공 들어 보이기
    const yy = show ? y : y + 1; // 태그 순간엔 몸을 낮춤
    R(x - 3, y - 1, 2, 1, SH); R(x + 2, y - 1, 2, 1, SH);
    R(x - 3, yy - 3, 2, 2, PA); R(x + 2, yy - 3, 2, 2, PA);
    R(x - 2, yy - 7, 5, 4, main); R(x - 1, yy - 6, 2, 2, team.accent);
    R(x - 1, yy - 10, 3, 3, SKIN); R(x - 1, yy - 11, 3, 1, main); R(x - 2, yy - 10, 1, 1, team.accent);
    if (!show) {
      line(x + d, yy - 6, x + d * 6, yy - 2, main);
      R(x + d * 7 - 1, yy - 3, 2, 2, GL); R(x + d * 7, yy - 3, 1, 1, '#ffffff');
      if (Math.sin(t * 40) > 0) { R(x + d * 9, yy - 4, 1, 1, '#ffffff'); R(x + d * 9, yy - 1, 1, 1, '#ffffff'); } // 탁! 효과
    } else {
      R(x - 3, yy - 7, 1, 3, main);
      line(x + 2, yy - 7, x + 3, yy - 14, main);
      R(x + 2, yy - 16, 2, 2, GL); R(x + 3, yy - 17, 1, 1, '#ffffff');
    }
    return;
  }
  let lift = 0;
  if (pose === 'jump') lift = Math.max(0, Math.round(Math.sin(clamp(t / 0.55, 0, 1) * Math.PI) * 6));
  const yy = y - lift;
  const run = pose === 'run';
  const step = Math.sin(S.time * 22) > 0;
  R(x - 2, yy - 1, 2, 1, SH); R(x + 1, yy - 1, 2, 1, SH);
  if (pose === 'stretch') { R(x - 5, yy - 2, 4, 1, PA); R(x + 2, yy - 2, 4, 1, PA); R(x + 5, yy - 1, 1, 1, SH); }
  else if (run && step) { R(x - 3, yy - 3, 2, 2, PA); R(x + 2, yy - 3, 2, 2, PA); }
  else { R(x - 2, yy - 3, 2, 2, PA); R(x + 1, yy - 3, 2, 2, PA); }
  const by = pose === 'stretch' ? 1 : 0;
  R(x - 2, yy - 7 + by, 5, 4, main); R(x - 1, yy - 6 + by, 2, 2, team.accent);
  R(x - 1, yy - 10 + by, 3, 3, SKIN); R(x - 1, yy - 11 + by, 3, 1, main); R(x - 2, yy - 10 + by, 1, 1, team.accent);
  if (run) {
    // 팔을 힘차게 흔들며 달리기
    if (step) { R(x - 3, yy - 9, 1, 3, main); R(x + 3, yy - 6, 1, 2, main); R(x + 3, yy - 5, 2, 2, GL); }
    else { R(x - 3, yy - 6, 1, 2, main); R(x + 3, yy - 9, 1, 3, main); R(x + 3, yy - 10, 2, 2, GL); }
  } else if (pose === 'jump') {
    R(x - 3, yy - 7, 1, 3, main); R(x + 3, yy - 13, 1, 5, main); R(x + 3, yy - 15, 2, 2, GL);
    if (f.hasBall) R(x + 4, yy - 15, 1, 1, '#ffffff');
  } else if (pose === 'throw') {
    if (t < 0.18) { line(x - 2, yy - 7, x - 5, yy - 12, main); R(x - 6, yy - 13, 1, 1, '#ffffff'); }
    else line(x + 2, yy - 7, x + 6, yy - 8, main);
    R(x + 3, yy - 6, 2, 2, GL);
  } else if (pose === 'stretch') {
    const d = f.dir || -1;
    line(x, yy - 5, x + d * 6, yy - 7, main); R(x + d * 7 - 1, yy - 8, 2, 2, GL);
    if (f.hasBall) R(x + d * 7, yy - 8, 1, 1, '#ffffff');
  } else { // catch / 기본
    R(x - 3, yy - 7, 1, 3, main); R(x + 3, yy - 7, 1, 2, main);
    R(x + 1, yy - 7, 2, 2, GL);
    if (f.hasBall) R(x + 2, yy - 7, 1, 1, '#ffffff');
  }
  if (pose === 'jump') { G.fillStyle = 'rgba(0,0,0,0.28)'; G.fillRect(x - 3, y, 7, 1); }
}

function drawPitcher(team, p) {
  const x = MOUND.x, y = MOUND.y;
  const kick = p > 0.25 && p < 0.65;
  R(x - 3, y - 1, 2, 1, '#151515');
  R(x - 3, y - 6, 2, 5, '#eeeeee');
  if (kick) R(x + 1, y - 9, 3, 2, '#eeeeee'); else { R(x + 1, y - 6, 2, 5, '#eeeeee'); R(x + 1, y - 1, 2, 1, '#151515'); }
  R(x - 3, y - 12, 7, 6, team.main); R(x - 3, y - 7, 7, 1, '#222222');
  R(x - 2, y - 16, 5, 4, SKIN);
  R(x - 2, y - 17, 5, 2, team.main); R(x - 2, y - 15, 5, 1, shade(team.main, -40));
  // 글러브 팔
  R(x + 4, y - 11, 1, 3, team.main); R(x + 4, y - 9, 2, 2, '#7b4a1e');
  // 던지는 팔
  const ang = ((110 + 310 * clamp(p, 0, 1)) * Math.PI) / 180;
  const hx = x - 3 + Math.cos(ang) * 6, hy = y - 11 + Math.sin(ang) * 6;
  line(x - 3, y - 11, hx, hy, team.main);
  R(hx, hy, 1, 1, SKIN);
  if (S.phase === 'windup' || (S.phase === 'aim' && p === 0)) R(hx - 1, hy - 1, 2, 2, '#ffffff');
}

function drawBatter(team) {
  const x = 186, y = 213;
  R(x - 5, y - 1, 3, 1, '#151515'); R(x + 2, y - 1, 3, 1, '#151515');
  R(x - 4, y - 7, 2, 6, '#eeeeee'); R(x + 2, y - 7, 2, 6, '#eeeeee');
  R(x - 4, y - 3, 2, 2, team.accent); R(x + 2, y - 3, 2, 2, team.accent);
  R(x - 4, y - 9, 8, 2, '#eeeeee'); R(x - 4, y - 9, 8, 1, '#222222');
  R(x - 3, y - 16, 7, 7, team.main); R(x - 3, y - 16, 7, 1, shade(team.main, 30));
  R(x - 1, y - 14, 3, 3, team.accent); // 등번호
  R(x - 2, y - 21, 5, 5, SKIN);
  R(x - 3, y - 23, 6, 3, team.main); R(x - 3, y - 23, 6, 1, shade(team.main, 40));
  R(x + 3, y - 21, 2, 1, team.main); R(x - 3, y - 20, 2, 2, team.main);
  if (S.bunt && S.batterP < 0) {
    // 번트 자세: 배트를 수평으로 내밀기
    line(x - 2, y - 15, x + 4, y - 15, team.main); line(x + 3, y - 15, x + 8, y - 15, team.main);
    line(x + 2, y - 15, x + 13, y - 16, '#d9a066', 1);
    line(x + 9, y - 16, x + 13, y - 16, '#c8864b', 2);
    R(x + 3, y - 16, 2, 2, SKIN); R(x + 8, y - 16, 2, 2, SKIN);
    return;
  }
  // 팔 + 배트 (스윙 진행도 p)
  const p = S.batterP;
  let hx = x + 1, hy = y - 15, ang = -125;
  if (p >= 0) {
    if (p < 0.5) { const q = Math.pow(p / 0.5, 1.3); ang = -125 - 235 * q; hx = lerp(x + 1, x + 5, q); hy = lerp(y - 15, y - 12, q); }
    else { const q = (p - 0.5) / 0.5; ang = -360 - 120 * Math.min(1, q); hx = lerp(x + 5, x + 2, Math.min(1, q)); hy = lerp(y - 12, y - 17, Math.min(1, q)); }
  }
  const a = (ang * Math.PI) / 180;
  const L = 13 * (0.55 + 0.45 * Math.abs(Math.cos(a)));
  line(x - 2, y - 15, hx, hy, team.main); line(x + 3, y - 15, hx, hy, team.main);
  const ex = hx + Math.cos(a) * L, ey = hy + Math.sin(a) * L;
  line(hx, hy, ex, ey, '#d9a066', 1);
  line(lerp(hx, ex, 0.45), lerp(hy, ey, 0.45), ex, ey, '#c8864b', 2);
  R(hx - 1, hy - 1, 2, 2, SKIN);
}

function drawCatcher(team) {
  const x = 200, y = 220;
  R(x - 5, y - 5, 10, 4, '#dddddd');
  R(x - 5, y - 1, 3, 1, '#151515'); R(x + 2, y - 1, 3, 1, '#151515');
  R(x - 4, y - 12, 8, 7, team.main);
  R(x - 1, y - 11, 2, 3, team.accent);
  R(x - 3, y - 16, 6, 4, '#2a2a2a'); R(x - 3, y - 16, 6, 1, '#4a4a4a');
  const m = S.mitt;
  line(x + 3, y - 11, m.x, m.y, team.main);
  R(m.x - 2, m.y - 2, 5, 4, '#7b4a1e'); R(m.x - 1, m.y - 1, 3, 2, '#5d3714');
}

// 베이스 심판: call = null(대기) / 'out'(주먹 들어 내리치기) / 'safe'(양팔 벌리기)
function drawBaseUmp(x, y, call, t) {
  x = Math.round(x); y = Math.round(y);
  const NV = '#1d2340', PT = '#6d6d6d';
  R(x - 2, y - 1, 2, 1, '#151515'); R(x + 1, y - 1, 2, 1, '#151515');
  R(x - 2, y - 3, 2, 2, PT); R(x + 1, y - 3, 2, 2, PT);
  R(x - 2, y - 7, 5, 4, NV);
  R(x - 1, y - 10, 3, 3, SKIN); R(x - 1, y - 11, 3, 1, '#111111'); R(x - 2, y - 10, 1, 1, '#111111');
  if (call === 'out') {
    const ph = t % 0.5;
    R(x - 3, y - 7, 1, 3, NV);
    if (t > 1.2 || ph < 0.28) { R(x + 3, y - 13, 1, 6, NV); R(x + 3, y - 15, 2, 2, SKIN); } // 주먹 위로
    else { line(x + 3, y - 8, x + 6, y - 10, NV); R(x + 6, y - 11, 2, 2, SKIN); } // 망치질
  } else if (call === 'safe') {
    const w = t < 0.4 && Math.sin(t * 30) > 0 ? 1 : 0;
    R(x - 7, y - 7 - w, 5, 1, NV); R(x + 3, y - 7 - w, 5, 1, NV);
    R(x - 8, y - 7 - w, 1, 1, SKIN); R(x + 8, y - 7 - w, 1, 1, SKIN);
  } else {
    R(x - 3, y - 7, 1, 3, NV); R(x + 3, y - 7, 1, 3, NV); // 손을 무릎에 두고 대기
  }
}
// 슬라이딩하는 주자 (d: 진행 방향 -1=왼쪽)
function drawSlider(x, y, team, d) {
  x = Math.round(x); y = Math.round(y);
  const rr = (dx, dy, w, h, c) => (d > 0 ? R(x + dx, y + dy, w, h, c) : R(x - dx - w + 1, y + dy, w, h, c));
  rr(4, -2, 3, 2, '#eeeeee'); rr(7, -2, 1, 2, '#151515');
  rr(-1, -3, 5, 3, team.main);
  rr(-4, -5, 3, 3, SKIN); rr(-4, -6, 3, 2, team.main);
  rr(-2, -6, 1, 2, team.main);
  if (Math.sin(S.time * 30) > 0) { rr(-7, -1, 2, 1, '#d8b080'); rr(-9, 0, 1, 1, '#d8b080'); } // 흙먼지
}

function drawUmpire() {
  const x = 211, y = 236;
  R(x - 4, y - 5, 8, 5, '#6d6d6d');
  R(x - 4, y - 14, 8, 9, '#1d2340');
  R(x - 2, y - 19, 5, 5, SKIN); R(x - 2, y - 19, 5, 2, '#111111'); R(x - 2, y - 15, 5, 1, '#111111');
}

// ================= 게임 진행 =================
function setPhase(name, wait = 0) { S.phase = name; S.pt = 0; S.wait = wait; updateControls(); }

function showMsg(text, sub = '', o = {}) {
  S.msg = { text, sub, t: 0, dur: o.dur || 1.3, big: o.big !== false, color: o.color || '#ffd23f' };
}

function makeFielders() {
  S.fielders = Object.entries(FPOS).map(([role, p]) => ({ role, home: { ...p }, x: p.x, y: p.y, target: null, speed: 40 }));
}

// ================= 투수: 특성·체력·교체 =================
// 팀마다 선발 1명 + 불펜 2명. 특성은 강속구(직구 +5km) / 변화구 장인(커브·슬라이더·포크 꺾임 ↑) / 없음
const PTRAITS = { fire: '강속구', brk: '변화구 장인' };
const PTRAIT_SHORT = { fire: '강속구', brk: '변화구' };
function rollPTrait() { const r = Math.random(); return r < 0.4 ? 'fire' : r < 0.75 ? 'brk' : null; }
function makeStaff() {
  const mk = (role, a, b) => ({ role, trait: rollPTrait(), stam: Math.round(rand(a, b)), n: 0, k: 0, outs: 0, ra: 0 });
  return [mk('선발', 55, 70), mk('불펜1', 28, 38), mk('불펜2', 28, 38)];
}
function curPitcher(k) {
  if (!S.staff || !S.pIdx) return null;
  const key = k || fieldKey();
  return S.staff[key]?.[S.pIdx[key]] || null;
}
// 0 = 쌩쌩, 1 = 완전히 지침 (투구 수가 체력의 60%를 넘으면 지치기 시작)
function fatigue(pc) { return pc ? clamp((pc.n - 0.6 * pc.stam) / (0.5 * pc.stam), 0, 1) : 0; }
// 선발 투수가 지치면 공이 손에서 빠져 타자 몸으로 가는 일이 잦아짐 (완전히 지치면 투구의 14%)
function tiredSlip() {
  const pc = curPitcher();
  return !!pc && pc.role === '선발' && Math.random() < 0.14 * fatigue(pc);
}
function autoPitchChange() {
  const k = fieldKey(), pc = curPitcher();
  if (!pc) return false;
  const left = S.pIdx[k] < S.staff[k].length - 1;
  if (humanPitches()) {
    if (left && fatigue(pc) >= 0.6 && !pc.warned) { pc.warned = true; showMsg('투수가 지쳤어요!', 'P 투수 교체 버튼으로 바꿀 수 있어요', { big: false, color: '#ffd23f', dur: 1.8 }); }
    return false;
  }
  // 컴퓨터 팀은 타석이 바뀔 때 많이 지쳐 있으면 교체
  if (left && S.balls === 0 && S.strikes === 0 && fatigue(pc) >= 0.7) { startPitchChange(); return true; }
  return false;
}
function requestPitchChange(remote = false) {
  if (isGuest()) { if (S.screen === 'play' && localPitches()) netInput({ a: 'pchange' }); return; }
  if (!(S.screen === 'play' && (remote ? !localPitches() : localPitches())) || !S.staff) return;
  if (!['between', 'aim'].includes(S.phase)) return;
  const k = fieldKey();
  if (S.pIdx[k] >= S.staff[k].length - 1) { showMsg('남은 불펜 투수가 없어요', '', { big: false, color: '#cfd3ff', dur: 1 }); return; }
  startPitchChange();
}
// 투수 코치가 덕아웃에서 공을 들고 마운드로 → "고생했어" → 공을 새 투수에게 → 바뀐 투수는 덕아웃으로
function startPitchChange() {
  const k = fieldKey(), side = sideOf(k), team = fieldTeam();
  S.fielders.forEach((f) => Object.assign(f, { target: null, pose: null, plan: null, hasBall: false, diveAt: null, diving: false, x: f.home.x, y: f.home.y }));
  S.ball = null; S.post = null; S.var = null;
  for (const r of S.runners) { r.rate = null; r.frozen = false; r.pos = r.target; r.base = r.target; r.lead = 0; }
  S.cpuStealPlan = false;
  S.closeHold = false;
  const D = dugP(side, DUG_T0 + 26, -3);
  const C = { x: Math.round(lerp(HP.x, D.x, 0.45)), y: Math.round(lerp(HP.y + 8, D.y, 0.45)) }; // 포수 뒤쪽과 덕아웃 사이
  S.pchg = { t: 0, k, side, team, D, C, M: { x: FPOS.P.x, y: FPOS.P.y }, said: false };
  showMsg('투수 교체', `${team.abbr} 투수 코치가 마운드로 올라갑니다`, { big: false, color: '#ffffff', dur: 1.6 });
  setPhase('pchange');
}
function updatePitchChange(dt) {
  const c = S.pchg;
  c.t += dt;
  if (c.t > 1.8 && !c.said) { c.said = true; excite(c.side, 0.7, '수고했어!'); sfx.cheer(0.6); }
  if (c.t >= 5.6) {
    S.pIdx[c.k]++;
    S.pchg = null;
    const pc = curPitcher();
    showMsg('새 투수 등판!', `${pc.role}${pc.trait ? ' · ' + PTRAITS[pc.trait] : ''}`, { color: '#7ee081', dur: 1.6 });
    excite(c.side, 0.8, '힘내라!');
    setPhase('between', 1.2);
  }
}
function pchgPos() {
  const c = S.pchg, t = c.t, D = c.D, M = c.M, C = c.C || c.D;
  const L2 = (a, b, u) => ({ x: lerp(a.x, b.x, clamp(u, 0, 1)), y: lerp(a.y, b.y, clamp(u, 0, 1)) });
  const MC = { x: M.x - 7, y: M.y + 2 }, MN = { x: M.x + 7, y: M.y + 1 };
  return {
    coach: { ...(t < 1.8 ? L2(C, MC, t / 1.8) : t < 3.4 ? MC : L2(MC, C, (t - 3.4) / 1.8)), run: t < 1.8 || (t > 3.4 && t < 5.2), ball: t < 3.0, show: t < 5.3 },
    old: { ...(t < 3.4 ? M : L2(M, D, (t - 3.4) / 2.0)), run: t > 3.4 && t < 5.4, show: t < 5.4 },
    neu: { ...(t < 3.2 ? L2(D, MN, (t - 1.2) / 2.0) : t < 3.6 ? MN : L2(MN, M, (t - 3.6) / 0.8)), run: (t > 1.2 && t < 3.2) || (t > 3.6 && t < 4.4), ball: t >= 3.0, show: t > 1.2 },
  };
}
function pushPitchChangeActors(actors) {
  const team = S.pchg.team, p = pchgPos();
  const coachT = { main: '#2b2d42', accent: team.main };
  if (p.coach.show) actors.push({ y: p.coach.y, draw: () => {
    const { x, y } = p.coach;
    smallPlayer(x, y, coachT, { running: p.coach.run });
    R(Math.round(x) - 1, Math.round(y) - 11, 3, 1, team.main); // 팀 모자
    if (p.coach.ball) R(Math.round(x) + 3, Math.round(y) - 6, 2, 2, '#ffffff');
  } });
  if (p.old.show) actors.push({ y: p.old.y, draw: () => smallPlayer(p.old.x, p.old.y, team, { glove: true, running: p.old.run }) });
  if (p.neu.show) actors.push({ y: p.neu.y, draw: () => {
    smallPlayer(p.neu.x, p.neu.y, team, { glove: true, running: p.neu.run });
    if (p.neu.ball) R(Math.round(p.neu.x) - 4, Math.round(p.neu.y) - 6, 2, 2, '#ffffff');
  } });
}
// 투수 코치 머리 위 말풍선
function drawCoachBubble() {
  const t = S.pchg.t;
  if (t < 1.8 || t > 3.9) return;
  const p = pchgPos().coach, x = Math.round(p.x), y = Math.round(p.y);
  R(x - 22, y - 26, 44, 12, '#14141c'); R(x - 21, y - 25, 42, 10, '#ffffff');
  R(x - 1, y - 14, 3, 2, '#ffffff'); R(x, y - 12, 1, 1, '#ffffff');
  txt('고생했어', x, y - 25, { size: 9, font: 'Galmuri9', color: '#111111', outline: false });
}
// 왼쪽 상자 아래: 지금 투수 · 투구 수 · 체력 막대
function drawPitcherHUD() {
  const pc = curPitcher();
  if (!pc) return;
  const f = fatigue(pc);
  R(3, 43, 64, 15, 'rgba(12,12,20,0.85)');
  txt(`${pc.role}${pc.trait ? ' ' + PTRAIT_SHORT[pc.trait] : ''}`, 6, 44, { size: 8, font: 'Galmuri7', color: pc.trait === 'fire' ? '#ff9f6b' : pc.trait === 'brk' ? '#b69cff' : '#ffffff', align: 'left', outline: false });
  txt(`${pc.n}구`, 64, 44, { size: 8, font: 'Galmuri7', color: '#cfd3ff', align: 'right', outline: false });
  R(6, 54, 58, 2, '#3a3a3a');
  R(6, 54, Math.max(1, Math.round(58 * (1 - f))), 2, f < 0.35 ? '#7ee081' : f < 0.7 ? '#ffd23f' : '#ff6b6b');
}

// ================= 선수 기록 (MVP · 통산) =================
function newStats() {
  const mk = () => Array.from({ length: 9 }, () => ({ ab: 0, h: 0, hr: 0, rbi: 0, k: 0 }));
  return { my: mk(), opp: mk() };
}
function statK() {
  const bk = batKey();
  if (S.stats) S.stats[bk][S.order[bk]].k++;
  const pc = curPitcher();
  if (pc) pc.k++;
}
function showMVP() {
  const el = $('end-mvp');
  el.classList.add('hidden');
  if (!S.stats || !S.staff) return;
  const win = S.score.my >= S.score.opp ? 'my' : 'opp';
  const team = win === 'my' ? S.my : S.opp;
  let best = null;
  S.stats[win].forEach((st, i) => {
    const sc = st.h * 2 + st.hr * 3 + st.rbi * 2 - st.k * 0.3;
    if (st.h + st.rbi > 0 && (!best || sc > best.sc)) best = { sc, i, st };
  });
  S.staff[win].forEach((pc) => {
    if (!pc.n) return;
    const sc = pc.k * 1.2 + pc.outs * 0.4 - pc.ra * 1.5;
    if (!best || sc > best.sc) best = { sc, pc };
  });
  if (!best) return;
  const who = '';
  let line, detail;
  if (best.pc) {
    const pc = best.pc, ip = `${Math.floor(pc.outs / 3)}${pc.outs % 3 ? ` ${pc.outs % 3}/3` : ''}`;
    line = `${pc.role} 투수${pc.trait ? ` (${PTRAITS[pc.trait]})` : ''}`;
    detail = `${ip}이닝 · ${pc.k}탈삼진 · ${pc.ra}실점 · ${pc.n}구`;
  } else {
    const st = best.st;
    line = batterLabel(S.roster[win][best.i], true);
    detail = `${st.ab}타수 ${st.h}안타${st.hr ? ` · ${st.hr}홈런` : ''}${st.rbi ? ` · ${st.rbi}타점` : ''}`;
  }
  el.innerHTML = `<b>⭐ 오늘의 MVP ⭐</b><br>${escapeHtml(who + team.name)} · ${line}<br><small>${detail}</small>`;
  el.classList.remove('hidden');
}
const CAREER_KEY = 'pb_career';
function loadCareer() {
  try { const c = JSON.parse(localStorage.getItem(CAREER_KEY) || 'null'); if (c && c.v === 1) return c; } catch (e) { /* 무시 */ }
  return { v: 1, g: 0, w: 0, l: 0, d: 0, ab: 0, h: 0, hr: 0, k: 0, pk: 0 };
}
// 끝까지 마친 경기마다 내 팀 기록을 더함 (이 기기에 저장)
function addCareer(result) {
  if (!S.stats || !S.staff) return;
  const c = loadCareer();
  c.g++; c[result === 'win' ? 'w' : result === 'lose' ? 'l' : 'd']++;
  for (const st of S.stats.my) { c.ab += st.ab; c.h += st.h; c.hr += st.hr; c.k += st.k; }
  for (const pc of S.staff.my) c.pk += pc.k;
  try { localStorage.setItem(CAREER_KEY, JSON.stringify(c)); } catch (e) { /* 저장 불가 환경 */ }
}
function showCareer() {
  const el = $('career');
  if (!el) return;
  const c = loadCareer();
  const f3 = (v) => v.toFixed(3).replace(/^0/, '');
  el.textContent = !c.g ? '📊 통산 기록: 아직 끝까지 마친 경기가 없어요'
    : `📊 통산 ${c.g}경기 ${c.w}승 ${c.l}패${c.d ? ` ${c.d}무` : ''} · 승률 ${c.w + c.l ? f3(c.w / (c.w + c.l)) : '-'} · 타율 ${c.ab ? f3(c.h / c.ab) : '-'} · 홈런 ${c.hr} · 삼진 ${c.k} · 탈삼진 ${c.pk}`;
}

// ================= 카메라 (홈런·끝내기·투수 교체 때 넓은 화면을 확대해서 따라감) =================
function runnerXY(r) {
  const vp = Math.min(3.999, r.pos);
  const seg = Math.floor(vp), fr = vp - seg, a = BASES[seg], b = BASES[seg + 1];
  return { x: lerp(a.x, b.x, fr), y: lerp(a.y, b.y, fr) };
}
function camTarget() {
  const def = { x: W / 2, y: HH / 2, z: 1 };
  if (S.screen !== 'play') return def;
  if (S.phase === 'flight' && S.flight?.res.kind === 'HR' && S.ball) return { x: S.ball.x, y: S.ball.y, z: 1.8 };
  if (S.wo) return { x: HP.x, y: HP.y - 16, z: 2 };
  if (S.hrCele) {
    if (!S.hrCele.home && S.runners.includes(S.hrCele.runner)) { const p = runnerXY(S.hrCele.runner); return { x: p.x, y: p.y - 6, z: 1.7 }; }
    return { x: HP.x, y: HP.y - 16, z: 1.9 };
  }
  if (S.pchg) return { x: FPOS.P.x - 10, y: FPOS.P.y - 20, z: 1.35 };
  return def;
}
function updateCam(dt) {
  if (!S.cam) S.cam = { x: W / 2, y: HH / 2, z: 1 };
  const c = S.cam, t = camTarget(), k = Math.min(1, dt * 3.5);
  c.z += (t.z - c.z) * k; c.x += (t.x - c.x) * k; c.y += (t.y - c.y) * k;
  if (Math.abs(c.z - 1) < 0.005 && t.z === 1) { c.z = 1; c.x = W / 2; c.y = HH / 2; }
  const hw = W / (2 * c.z), hh = HH / (2 * c.z);
  c.x = clamp(c.x, hw, W - hw); c.y = clamp(c.y, hh, HH - hh);
}
// 홈런: 동료 4명이 덕아웃에서 나와 홈에서 맞아주며 방방 / 끝내기: 팀 전체가 몰려나와 물세례
function pushCeleActors(actors) {
  if (S.hrCele) {
    const c = S.hrCele;
    // 먼저 들어온 주자들: 홈 옆에서 손뼉 치며 기다리다가, 타자가 들어오면 같이 방방
    const spots = [[-11, -3], [11, -3], [0, -12]];
    const nHome = Math.min(3, (c.mates || 0) - S.runners.filter((r) => r.hrMate).length);
    for (let i = 0; i < nHome; i++) {
      const [ox, oy] = spots[i];
      const x = HP.x + ox, y = HP.y + oy - (c.home ? Math.abs(Math.sin(S.time * 10 + i * 1.3)) * 4 : Math.sin(S.time * 6 + i) > 0.6 ? 1 : 0);
      actors.push({ y: HP.y + oy, draw: () => {
        smallPlayer(x, y, c.team, { helmet: true });
        if (!c.home && Math.sin(S.time * 8 + i) > 0) R(Math.round(x) - 1, Math.round(y) - 13, 3, 2, '#ffffff'); // 손뼉
      } });
    }
    // 홈런 타자: 솔로포면 혼자 크게 뛰며 하늘로 주먹, 주자가 있었으면 동료들과 함께
    if (c.home) {
      const solo = !c.mates;
      const y = HP.y - 5 - Math.abs(Math.sin(S.time * (solo ? 7 : 9))) * (solo ? 6 : 4);
      actors.push({ y: HP.y - 5, draw: () => {
        smallPlayer(HP.x, y, c.team, { helmet: true });
        if (solo) { R(HP.x + 3, Math.round(y) - 13, 1, 5, SKIN); R(HP.x + 2, Math.round(y) - 14, 3, 2, SKIN); } // 하늘로 주먹
      } });
    }
  }
  if (S.wo) {
    const w = S.wo, D = dugP(w.side, DUG_T0 + 26, -3), g = clamp(w.t / 1.1, 0, 1);
    for (let i = 0; i < 8; i++) {
      const an = (i / 8) * Math.PI * 2, ex = HP.x + Math.cos(an) * 13, ey = HP.y - 10 + Math.sin(an) * 6;
      const x = lerp(D.x + (i % 4) * 4, ex, g), y = lerp(D.y + Math.floor(i / 4) * 3, ey, g) - (g >= 1 ? Math.abs(Math.sin(S.time * 11 + i)) * 4 : 0);
      actors.push({ y, draw: () => smallPlayer(x, y, w.team, { running: g < 1 }) });
    }
    const hy = HP.y - 10 - (w.t > 1.1 ? Math.abs(Math.sin(S.time * 8)) * 5 : 0);
    actors.push({ y: HP.y - 10, draw: () => smallPlayer(HP.x, hy, w.team, { helmet: true }) });
  }
}

// ================= 온라인 대전 (초대 코드) =================
// 방장 기기가 경기를 진행하고 1초에 12번 화면 상태를 보냄. 참가자 기기는 그 상태를 부드럽게 이어 그리고,
// 자기 차례의 입력(투구·스윙·번트·도루·투수 교체)만 방장에게 보냄. 타이밍 판정은 참가자 화면 기준.
const NET_HZ = 12, INTERP_MS = 130, SILENT_MS = 3500, LOST_MS = 30000;
const STATIC_KEYS = ['my', 'opp', 'roster', 'defense', 'stats'];
const LOCAL_KEYS = ['fans', 'online', 'screen', 'particles', 'tourMatch', 'lvl', 'pitchType'];
const FX = ['hit', 'mitt', 'swing', 'cheer', 'out', 'fanfare', 'charge', 'chant'];
let room = null;
const N = { role: null, code: '', peer: null, lastHeard: 0, pingAcc: 0, snapAcc: 0, staticAcc: 9, fxQ: [], snaps: [], offset: null,
  inGame: false, pitchId: null, pitchT: 0, swungId: null, passId: null, sentPitchAt: 0, lastSwingAt: 0, bp: -1, ptype: null, ctlKey: '', helloT: 0 };

// 방장이 내는 소리를 참가자 기기에서도 똑같이
for (const m of FX) {
  const orig = sfx[m].bind(sfx);
  sfx[m] = (...a) => {
    if (N.role === 'host' && room && N.inGame) N.fxQ.push({ m, a });
    return orig(...a);
  };
}

function netInput(o) { room?.send({ t: 'in', ...o }); }
const peerSilent = () => !!N.peer && performance.now() - N.lastHeard > SILENT_MS;

function openOnline() {
  sfx.init();
  for (const id of ['title', 'resume', 'end']) $(id).classList.add('hidden');
  $('online').classList.remove('hidden');
  $('ol-code-box').classList.add('hidden'); $('ol-start').classList.add('hidden');
  $('ol-create').disabled = false; $('ol-join').disabled = false;
  const t = myTeamFromUI();
  $('ol-team').textContent = t.name;
  $('ol-msg').textContent = netEnabled ? '' : '온라인 연결 설정이 없어요';
}
function olMsg(t) { $('ol-msg').textContent = t; }
function netOpen(code, role) {
  if (room) netLeave();
  N.role = role; N.code = code; N.peer = null; N.lastHeard = performance.now(); N.inGame = false; N.fxQ = [];
  room = new Room(code, onNetMsg, onNetState);
  $('ol-create').disabled = true; $('ol-join').disabled = true;
}
function netCreate() {
  if (!netEnabled) return;
  netOpen(makeRoomCode(), 'host');
  $('ol-code').textContent = N.code;
  $('ol-code-box').classList.remove('hidden');
  olMsg('연결 중…');
}
function netJoin() {
  if (!netEnabled) return;
  const code = cleanCode($('ol-input').value);
  $('ol-input').value = code;
  if (code.length !== 4) { olMsg('초대 코드 4자리를 넣어 주세요'); return; }
  netOpen(code, 'guest');
  N.helloT = 0;
  olMsg(`${code} 방에 연결 중…`);
}
function netLeave() {
  if (room) { room.send({ t: 'bye' }); const r = room; setTimeout(() => r.close(), 150); }
  room = null; N.role = null; N.peer = null; N.inGame = false; N.snaps = []; N.offset = null;
  S.online = null;
}
// 상대가 나갔거나 연결이 끊김 → 처음 화면 + 온라인 창에 안내
function netLost(text) {
  if (room) { room.close(); room = null; }
  N.role = null; N.peer = null; N.inGame = false;
  S.online = null;
  goTitle();
  openOnline();
  olMsg(text);
}
function onNetState(st) {
  if (st === 'joined') {
    if (N.role === 'host') olMsg(N.peer ? '' : '친구를 기다리는 중… 코드나 링크를 알려 주세요');
    if (N.role === 'guest' && !N.peer) sendHello();
  } else if (st === 'lost' || st === 'error') {
    if (S.online) netLost('연결이 끊겼어요'); else olMsg('연결에 실패했어요. 잠시 후 다시 해 주세요');
  } else if (st === 'retry' && !S.online) olMsg('다시 연결하는 중…');
}
function sendHello() {
  room?.send({ t: 'hello', team: myTeamFromUI(), lineup: myLineup });
}

// 상대가 보낸 팀·라인업은 그대로 믿지 않고 정리
function cleanTeam(t) {
  const hex = (c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
  const name = (typeof t?.name === 'string' ? t.name.trim().slice(0, 12) : '') || '친구 팀';
  const base = TEAMS.find((x) => x.name === name);
  return { name, abbr: base ? base.abbr : short2(name), main: hex(t?.main) ? t.main : '#1f7a8c', accent: hex(t?.accent) ? t.accent : '#ffffff' };
}
function cleanLineup(v) {
  if (Array.isArray(v) && v.length === 9 && new Set(v.map((x) => x?.pos)).size === 9 && v.every((x) => POS.includes(x.pos) && Array.isArray(x.traits))) {
    return v.map((x) => ({ pos: x.pos, traits: x.traits.filter((t) => TRAITS[t] && !(x.pos === 'DH' && t === 'def')).slice(0, MAX_TRAITS) }));
  }
  return DEFAULT_LINEUP.map((x) => ({ pos: x.pos, traits: [...x.traits] }));
}
// 두 팀이 같으면(또는 색이 같으면) 참가자 팀 색을 다른 팀 색으로 바꿔서 구분되게
function peerTeam(my) {
  const t = { ...N.peer.team };
  if (t.name === my.name || t.main.toLowerCase() === my.main.toLowerCase()) {
    const alt = TEAMS.find((x) => x.name !== my.name && x.main.toLowerCase() !== my.main.toLowerCase());
    t.main = alt.main; t.accent = alt.accent;
    if (t.name === my.name) { t.name = (t.name + ' 2').slice(0, 13); }
  }
  return t;
}

function onNetMsg(m) {
  if (!m || typeof m.t !== 'string') return;
  if (m.to && room && m.to !== room.id) return;
  if (N.peer && m.from !== N.peer.id && m.t !== 'hello') return;
  N.lastHeard = performance.now();
  if (N.role === 'host') onHostMsg(m); else if (N.role === 'guest') onGuestMsg(m);
}
function onHostMsg(m) {
  switch (m.t) {
    case 'hello':
      if (N.peer && N.peer.id !== m.from) { room.send({ t: 'full', to: m.from }); return; }
      N.peer = { id: m.from, team: cleanTeam(m.team), lineup: cleanLineup(m.lineup) };
      N.lastHeard = performance.now();
      room.send({ t: 'welcome', to: m.from, team: myTeamFromUI() });
      if (!S.online) { olMsg(`🙌 ${N.peer.team.name} 입장! 경기 시작을 누르세요`); $('ol-start').classList.remove('hidden'); }
      break;
    case 'in': if (S.online) onRemoteInput(m); break;
    case 'bye':
      if (S.online) netLost('상대가 나갔어요');
      else { N.peer = null; $('ol-start').classList.add('hidden'); olMsg('친구가 나갔어요. 다시 기다리는 중…'); }
      break;
  }
}
function onRemoteInput(m) {
  if (S.screen !== 'play') return;
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  switch (m.a) {
    case 'pitch':
      if (S.phase === 'aim' && !localPitches()) doPitch({ x: clamp(num(m.x, 200), 180, 220), y: clamp(num(m.y, 192), 175, 210) }, PITCH_NAMES[m.type] ? m.type : 'fast');
      break;
    case 'swing':
      if (S.phase === 'pitch' && !localBats() && !S.swing && S.pitch && m.id === S.pitch.id) doSwing(clamp(num(m.diff, 0), -1, 1));
      break;
    case 'pass': if (S.pitch && m.id === S.pitch.id) S.pitch.passOk = true; break;
    case 'bunt': toggleBunt(true); break;
    case 'steal': requestSteal(true); break;
    case 'pchange': requestPitchChange(true); break;
  }
}
function onGuestMsg(m) {
  switch (m.t) {
    case 'welcome':
      N.peer = { id: m.from };
      olMsg(`✅ ${cleanTeam(m.team).name} 방에 들어왔어요! 방장이 경기를 시작하면 바로 시작돼요`);
      break;
    case 'full': netLost('이 방은 이미 두 명이 있어요'); break;
    case 'start': guestStart(m); break;
    case 'snap': if (S.online) onSnap(m); break;
    case 'fx': if (S.online) (m.fx || []).forEach(playFx); break;
    case 'end': if (S.online) guestEnd(m); break;
    case 'bye': netLost(S.online ? '방장이 나갔어요' : '방장이 방을 닫았어요'); break;
  }
}

// ---- 방장: 화면 상태 보내기
const round2 = (k, v) => (v === undefined ? null : typeof v === 'number' ? Math.round(v * 100) / 100 : v);
function snapPayload(withStatic) {
  const d = {};
  for (const k of Object.keys(S)) if (!STATIC_KEYS.includes(k) && !LOCAL_KEYS.includes(k)) d[k] = S[k];
  const o = { t: 'snap', ht: Math.round(performance.now()), d, p: S.particles.slice(-90) };
  if (withStatic) { o.s = {}; for (const k of STATIC_KEYS) o.s[k] = S[k]; }
  if (N.fxQ.length) { o.fx = N.fxQ; N.fxQ = []; }
  return JSON.parse(JSON.stringify(o, round2));
}
function netTick(dt) {
  N.pingAcc += dt;
  const now = performance.now();
  if (N.role === 'host' && S.online && S.screen === 'play') {
    N.snapAcc += dt; N.staticAcc += dt;
    if (N.snapAcc >= 1 / NET_HZ) {
      N.snapAcc = 0;
      const st = N.staticAcc >= 2; if (st) N.staticAcc = 0;
      room.send(snapPayload(st)); N.pingAcc = 0;
    }
  } else if (N.role === 'host' && N.fxQ.length) { room.send({ t: 'fx', fx: N.fxQ }); N.fxQ = []; }
  if (N.role === 'guest' && !N.peer && room?.joined) {
    // 방장 대답이 올 때까지 2초마다 다시 인사, 10초 넘게 대답 없으면 방이 없는 것
    N.helloT += dt;
    if (N.helloT > 2 && Math.floor(N.helloT / 2) !== Math.floor((N.helloT - dt) / 2)) sendHello();
    if (N.helloT > 10) { netLost(`${N.code} 방을 찾지 못했어요. 코드를 확인해 주세요`); return; }
  }
  if (N.pingAcc >= 2) { N.pingAcc = 0; room?.send({ t: 'ping' }); }
  if (N.peer && now - N.lastHeard > LOST_MS) {
    if (S.online || N.role === 'guest') netLost('상대와 연결이 끊겼어요');
    else { N.peer = null; $('ol-start').classList.add('hidden'); olMsg('친구와 연결이 끊겼어요. 다시 기다리는 중…'); }
  }
}

// ---- 참가자: 경기 시작·화면 받기·입력 보내기
function guestStart(m) {
  S.online = { role: 'guest' };
  S.tourMatch = null; S.lvl = 0;
  S.my = cleanTeam(m.my); S.opp = cleanTeam(m.opp); S.roster = m.roster;
  S.line = { my: [], opp: [] }; S.score = { my: 0, opp: 0 }; S.particles = []; S.fielders = []; S.runners = []; S.msg = null;
  S.screen = 'intro'; S.phase = 'attract';
  N.snaps = []; N.offset = null; N.pitchId = null; N.swungId = null; N.ptype = 'fast'; N.ctlKey = '';
  renderBackground(); genFans();
  for (const t of [S.my, S.opp]) sfx.preloadChants(chantKey(t), !!teamPrefix(t) && PFX_ABBRS.includes(t.abbr));
  try { $('intro-lu-away').innerHTML = lineupText(S.roster.opp); $('intro-lu-home').innerHTML = lineupText(S.roster.my); } catch (e) { /* 무시 */ }
  $('intro-away').textContent = S.opp.name; $('intro-home').textContent = S.my.name;
  $('intro-note').textContent = `🌐 온라인 대전 · 내 팀 ${S.opp.abbr} = 원정(3루) · 초: 내가 타격 / 말: 내가 투구`;
  for (const id of ['title', 'online', 'end', 'lineup', 'resume', 'tour']) $(id).classList.add('hidden');
  $('intro').classList.remove('hidden');
  updateControls();
}
function onSnap(m) {
  if (!m.d || typeof m.ht !== 'number') return;
  if (m.s) for (const k of STATIC_KEYS) if (m.s[k]) S[k] = k === 'my' || k === 'opp' ? cleanTeam(m.s[k]) : m.s[k];
  const lag = performance.now() - m.ht;
  N.offset = N.offset == null ? lag : Math.min(N.offset + 0.02, lag); // 가장 빨리 온 것 기준(아주 천천히 풀어 줌)
  if (N.snaps.length && m.ht <= N.snaps[N.snaps.length - 1].ht) return;
  N.snaps.push(m); if (N.snaps.length > 8) N.snaps.shift();
  if (Array.isArray(m.p)) S.particles = m.p;
  if (Array.isArray(m.fx)) m.fx.forEach(playFx);
  if (S.screen !== 'play') { S.screen = 'play'; $('intro').classList.add('hidden'); }
}
function playFx(f) {
  if (!f || !FX.includes(f.m)) return;
  if (f.m === 'swing' && performance.now() - N.lastSwingAt < 900) return; // 내가 휘두른 소리는 이미 냄
  try { sfx[f.m](...(Array.isArray(f.a) ? f.a : [])); } catch (e) { /* 무시 */ }
}
// 숫자는 두 장면 사이를 이어 주고(위치·시간), 정수끼리나 크게 튄 값은 그대로
function lerpDeep(a, b, u) {
  if (typeof b === 'number') return typeof a === 'number' && !(Number.isInteger(a) && Number.isInteger(b)) && Math.abs(b - a) < 60 ? a + (b - a) * u : b;
  if (Array.isArray(b)) return Array.isArray(a) && a.length === b.length ? b.map((x, i) => lerpDeep(a[i], x, u)) : b.map((x) => lerpDeep(x, x, 1));
  if (b && typeof b === 'object') { const o = {}; const ok = a && typeof a === 'object' && !Array.isArray(a); for (const k in b) o[k] = lerpDeep(ok ? a[k] : b[k], b[k], u); return o; }
  return b;
}
function guestUpdate(dt) {
  const now = performance.now();
  if (S.screen === 'play' && N.snaps.length) {
    const ht = now - N.offset - INTERP_MS;
    const sn = N.snaps;
    let a = sn[sn.length - 1], b = a, u = 1;
    if (ht <= sn[0].ht) { a = b = sn[0]; }
    else for (let i = sn.length - 1; i > 0; i--) if (sn[i - 1].ht <= ht) { a = sn[i - 1]; b = sn[i]; u = clamp((ht - a.ht) / Math.max(1, b.ht - a.ht), 0, 1); break; }
    const st = lerpDeep(a.d, b.d, u);
    for (const k of Object.keys(st)) S[k] = st[k];
    S.pitchType = N.ptype || 'fast';
    // 내가 타자일 때: 공은 내 기기 시계로 움직임 → 내가 본 그대로 타이밍 판정
    if (S.phase === 'pitch' && S.pitch) {
      if (N.pitchId !== S.pitch.id) { N.pitchId = S.pitch.id; N.pitchT = S.pitch.t; } else N.pitchT += dt;
      if (localBats()) {
        S.pitch.t = Math.max(S.pitch.t, N.pitchT); S.ballNow = ballPos(S.pitch);
        if (N.swungId !== S.pitch.id && N.passId !== S.pitch.id && !S.bunt && S.pitch.t >= S.pitch.dur + 0.1) { N.passId = S.pitch.id; netInput({ a: 'pass', id: S.pitch.id }); }
      }
    }
    if (now - N.lastSwingAt < 900) S.batterP = N.bp;
    const key = [S.phase, S.half, S.bunt, S.stealReq, !!S.steal, S.pIdx?.my, S.pIdx?.opp].join('|');
    if (key !== N.ctlKey) { N.ctlKey = key; updateControls(); }
  }
  if (N.bp >= 0) { N.bp += dt / (N.bp < 0.5 ? LEAD * 2 : 0.4); if (N.bp >= 1.6) N.bp = -1; }
  S.time += S.screen === 'play' ? 0 : dt;
  for (const p of S.particles) {
    if (p.delay > 0) { p.delay -= dt; continue; }
    p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
  }
  S.particles = S.particles.filter((p) => p.life > 0);
  if (S.msg && S.screen !== 'play') { S.msg.t += dt; if (S.msg.t > S.msg.dur) S.msg = null; }
  sfx.setCrowd(Math.max(S.ex.L, S.ex.R) / 1.6);
}
function guestAction() {
  const now = performance.now();
  if (S.phase === 'aim' && localPitches()) {
    if (now - N.sentPitchAt < 1500) return;
    N.sentPitchAt = now;
    const a = aimPos();
    netInput({ a: 'pitch', type: S.pitchType, x: Math.round(a.x * 100) / 100, y: Math.round(a.y * 100) / 100 });
  } else if (S.phase === 'pitch' && localBats() && S.pitch && N.swungId !== S.pitch.id && N.passId !== S.pitch.id && !S.swing) {
    N.swungId = S.pitch.id;
    netInput({ a: 'swing', id: S.pitch.id, diff: Math.round((S.pitch.t + LEAD - S.pitch.dur) * 1000) / 1000 });
    N.bp = 0; N.lastSwingAt = now; sfx.swing();
  }
}
function guestEnd(m) {
  for (const k of ['score', 'line', 'stats', 'staff', 'pIdx', 'roster']) if (m[k]) S[k] = m[k];
  S.screen = 'end'; N.snaps = [];
  updateControls();
  const { my, opp } = S.score;
  const result = opp > my ? 'win' : opp < my ? 'lose' : 'draw'; // 참가자 = 원정팀(opp)
  $('end-title').textContent = { win: '🏆 승리!', lose: '패배…', draw: '무승부' }[result];
  showMVP();
  endButtons();
  $('end-score').textContent = `${S.opp.name} ${opp} : ${my} ${S.my.name}`;
  $('end-save').textContent = '방장이 「한 판 더」를 누르면 바로 다시 시작해요';
  $('end').classList.remove('hidden');
  if (result === 'win') { fireworks(200, 60); sfx.fanfare(); }
}
function endButtons() {
  const on = !!S.online;
  $('again-btn').textContent = on ? '한 판 더 (같은 친구와)' : '새 상대와 다시';
  $('menu-btn').textContent = on ? '나가기' : '팀 다시 고르기';
  if (on) { $('again-btn').classList.toggle('hidden', isGuest()); $('tour-try-btn').classList.add('hidden'); $('tour-next-btn').classList.add('hidden'); }
}
// 상대 연결이 잠깐 끊겼을 때 화면 안내
function drawNetWait() {
  if (!(S.online && S.screen === 'play')) return;
  const silent = isGuest() ? performance.now() - N.lastHeard > SILENT_MS : peerSilent();
  if (!silent) return;
  R(110, 106, 180, 26, 'rgba(10,10,20,0.85)');
  txt('📶 상대 연결을 기다리는 중…', 200, 113, { size: 12, font: 'Galmuri9', color: '#ffd23f', outline: false });
}

function startGame() {
  S.inning = 1; S.half = 'top'; S.score = { my: 0, opp: 0 }; S.line = { my: [], opp: [] };
  S.hbpCount = 0; S.brawl = null; S.brawlPending = false;
  S.history = []; S.pendingEnd = false; S.particles = []; S.bubbles = [];
  if (!S.roster) S.roster = { my: makeRoster(myLineup), opp: makeRoster(randomLineup()) };
  S.order = { my: 0, opp: 0 }; S.paDone = false;
  // 토너먼트 라운드가 올라갈수록(S.lvl 0~3) 상대 수비도 조금씩 좋아짐
  const oppDef = rosterDefense(S.roster.opp);
  for (const k in oppDef) oppDef[k] *= 1 + 0.04 * (S.lvl || 0);
  S.defense = { my: rosterDefense(S.roster.my), opp: oppDef };
  S.staff = { my: makeStaff(), opp: makeStaff() }; S.pIdx = { my: 0, opp: 0 };
  S.stats = newStats(); S.paWalk = false; S.hrCele = null; S.wo = null; S.pchg = null;
  makeFielders();
  S.screen = 'play';
  startHalf();
}

function startHalf() {
  S.outs = 0; S.balls = 0; S.strikes = 0; S.runners = []; S.flight = null; S.ball = null;
  S.closeHold = false; S.impact = null; S.post = null; S.var = null; S.hbpFx = null;
  S.steal = null; S.stealReq = false; S.bunt = false; S.bump = null; S.cs = null;
  S.batterSpd = curBatter()?.spd ?? rollSpeed();
  S.line[batKey()][S.inning - 1] = 0;
  S.batterVisible = true; S.batterP = -1;
  for (const f of S.fielders) { f.x = f.home.x; f.y = f.home.y; f.target = null; }
  const label = `${S.inning}회${S.half === 'top' ? '초' : '말'}`;
  showMsg(label, S.online ? `${batTeam().abbr} 공격 · ${fieldTeam().abbr} 투구` : userBatting() ? '공격! 공이 오면 타이밍 맞춰 스윙' : '수비! 구종 고르고 클릭해서 투구', { dur: 2 });
  S.ex[sideOf(batKey())] += 0.5;
  sfx.charge();
  setPhase('between', 2.6);
}

function nextBatter() { S.balls = 0; S.strikes = 0; S.batterVisible = true; S.batterP = -1; S.batterSpd = curBatter()?.spd ?? rollSpeed(); }
// 타석이 끝났으면 다음 타순으로 (도루 실패로 이닝이 끝나면 같은 타자가 다음 이닝 선두)
function advanceOrder() {
  if (!S.paDone) return;
  S.paDone = false;
  const k = batKey();
  if (!S.paWalk && S.stats) S.stats[k][S.order[k]].ab++; // 볼넷·몸에 맞는 공은 타수 아님
  S.paWalk = false;
  S.order[k] = (S.order[k] + 1) % 9;
}

const inZone = (p) => p.x >= ZONE.x0 - 1 && p.x <= ZONE.x1 + 1 && p.y >= ZONE.y0 - 1 && p.y <= ZONE.y1 + 1;
const PITCH_NAMES = { fast: '직구', curve: '커브', change: '체인지업', slider: '슬라이더', fork: '포크볼' };
const HBP_X = 191.5; // 이보다 몸쪽이면 타자 몸에 맞음
// 조준점은 계속 흔들림. 투수가 지치면 더 크게 흔들려 존에 넣기 어려워짐
const aimPos = () => { const w = 1 + 0.5 * (S.screen === 'play' ? fatigue(curPitcher()) : 0); return { x: 199.5 + 11 * w * Math.sin(S.time * 1.25), y: 192 + 8.5 * w * Math.sin(S.time * 1.7 + 1) }; };

function makePitch(type, to, hbp = false) {
  const base = {
    fast: { v: [138, 152], dur: 0.9, brk: 0, drop: 0 },
    curve: { v: [112, 124], dur: 1.15, brk: -10, drop: -8 },
    change: { v: [122, 132], dur: 1.05, brk: 4, drop: -3 },
    // 늦게 꺾이는 공 (late): 슬라이더는 몸쪽처럼 오다 끝에서 바깥으로, 포크볼은 직구처럼 오다 끝에서 뚝 떨어짐
    slider: { v: [128, 137], dur: 1.0, brk: 7, drop: 1, late: true },
    fork: { v: [130, 140], dur: 0.98, brk: 0, drop: 8, late: true },
  }[type];
  // 투수 특성(강속구: 직구 +5km / 변화구 장인: 꺾임 ↑)과 체력(지치면 느려지고 덜 꺾임)
  const pc = curPitcher(), f = fatigue(pc);
  const spec = { ...base };
  const bk = (pc?.trait === 'brk' && type !== 'fast' && type !== 'change' ? 1.35 : 1) * (1 - 0.35 * f);
  spec.brk = base.brk * bk; spec.drop = base.drop * bk;
  let speed = Math.round(rand(base.v[0], base.v[1]));
  if (pc?.trait === 'fire' && type === 'fast') speed += 5;
  speed -= Math.round(8 * f);
  const dur = base.dur - (type === 'fast' ? (speed - 138) * 0.005 : 0) + 0.08 * f;
  if (pc) pc.n++;
  S.pitch = { type, speed, dur, to, from: { ...REL }, brk: hbp ? 0 : spec.brk, drop: hbp ? 0 : spec.drop, late: !!spec.late && !hbp, t: 0, inZone: !hbp && inZone(to), hbp };
  S.pitchId = (S.pitchId || 0) + 1; S.pitch.id = S.pitchId;
  S.swing = null;
  S.ball = null;
  S.info = humanBats() ? '...' : `${PITCH_NAMES[type]} ${speed}km`;
  S.pitcherP = 0;
  setPhase('windup');
}

function cpuPitch() {
  const type = pick(['fast', 'fast', 'fast', 'curve', 'change', 'slider', 'fork']);
  let tx, ty;
  const tired = fatigue(curPitcher()); // 지치면 제구가 흔들림
  if (Math.random() < 0.62 - 0.2 * tired) { tx = rand(195, 205); ty = rand(187, 197); }
  else {
    const s = Math.random();
    if (s < 0.35) { tx = rand(191.8, 192.8); ty = rand(185, 200); }
    else if (s < 0.7) { tx = rand(208, 213); ty = rand(185, 200); }
    else { tx = rand(194, 206); ty = Math.random() < 0.5 ? rand(179, 184) : rand(201, 205); }
  }
  const slip = tiredSlip();
  if (slip || Math.random() < 0.02 + 0.03 * tired) { makePitch('fast', { x: rand(184, 189), y: rand(188, 197) }, true); S.pitch.slip = slip; }
  else makePitch(type, { x: tx, y: ty });
  // 내가 요청한 도루는 투구 동작과 함께 스타트
  if (S.stealReq) { S.stealReq = false; const c = stealCandidate(); if (c) beginSteal(c); updateControls(); }
}

function userContact(diff, zoneOk, p) {
  // 2스트라이크 포크볼: 타이밍이 맞아도 공이 방망이 밑으로 뚝 떨어져 헛스윙하기 쉬움
  if (p && p.type === 'fork' && S.strikes >= 2 && Math.random() < (zoneOk ? 0.3 : 0.5)) return { kind: 'miss', fork: true };
  const ad = (Math.abs(diff) / (batterHas('con') ? 1.3 : 1)) * (1 + 0.07 * (S.lvl || 0)); // 난이도가 오를수록 타이밍 판정이 엄격
  const pw = batterHas('pow');
  let tier = ad < 0.04 ? 3 : ad < 0.085 ? 2 : ad < 0.14 ? 1 : 0;
  if (!zoneOk) tier = Math.max(0, tier - 1);
  if (tier === 0) return { kind: 'miss' };
  let a = clamp(diff / 0.11, -1.4, 1.4) + rand(-0.15, 0.15);
  const r = Math.random();
  if (tier === 1 && r < 0.45) return { kind: 'FOUL', a: Math.abs(a) > 1 ? a : (a < 0 ? -1 : 1) * rand(1.1, 1.4) };
  if (Math.abs(a) > 1) return { kind: 'FOUL', a };
  if (tier === 3 && pw) return { kind: r < 0.46 ? 'HR' : r < 0.66 ? '2B' : r < 0.9 ? '1B' : 'FO', a };
  if (tier === 2 && pw) return { kind: r < 0.13 ? 'HR' : r < 0.3 ? '2B' : r < 0.52 ? '1B' : r < 0.8 ? 'FO' : 'GO', a };
  if (tier === 3) return { kind: r < 0.26 ? 'HR' : r < 0.5 ? '2B' : r < 0.57 ? '3B' : r < 0.9 ? '1B' : 'FO', a };
  if (tier === 2) return { kind: r < 0.04 ? 'HR' : r < 0.16 ? '2B' : r < 0.48 ? '1B' : r < 0.74 ? 'FO' : 'GO', a };
  return { kind: r < 0.6 ? '1B' : r < 0.8 ? 'GO' : 'FO', a };
}

function cpuDecide(p) {
  const d = Math.max(Math.abs((p.to.x - 200) / 6), Math.abs((p.to.y - 192) / 6));
  const recent = S.history.slice(-3).filter((t) => t === p.type).length;
  const guess = Math.random() < 0.32 + recent * 0.2;
  S.history.push(p.type);
  if (p.hbp) return null;
  // 무사에 주자가 있으면 가끔 희생번트
  if (S.outs === 0 && S.runners.some((r) => r.base === 1 || r.base === 2) && !batterHas('pow') && Math.random() < 0.2) {
    S.bunt = true;
    return { contactAt: p.dur, res: buntResult(p), cpu: true, animated: true, done: false, bunt: true };
  }
  // 존 밖 유인구: 존에 가까울수록, 변화구일수록, 2스트라이크일수록 잘 속아서 따라 나옴 (교타자는 덜 속음)
  const off = Math.max(0, d - 1); // 존 밖으로 벗어난 정도 (0 = 존 경계)
  let chase = off < 0.5 ? 0.55 : off < 1 ? 0.4 : 0.2;
  if (p.type !== 'fast') chase *= 1.25;
  if (p.type === 'slider' || p.type === 'fork') chase *= 1.12; // 늦게 꺾이는 공은 더 잘 속음
  if (S.strikes >= 2) chase += 0.15;
  if (S.balls >= 3) chase -= 0.15;
  if (batterHas('con')) chase -= 0.08;
  if (p.type === 'fork' && S.strikes >= 2) chase += 0.12; // 2스트라이크 포크볼은 더 잘 따라 나옴
  chase = clamp(chase - 0.02 * (S.lvl || 0), 0.05, 0.8); // 토너먼트 난이도가 오르면 조금 덜 속음
  if (Math.random() > (p.inZone ? 0.78 : chase)) return null;
  // 따라 나온 유인구는 대부분 헛스윙, 맞혀도 파울·빗맞은 타구
  let contactP = p.inZone ? 0.86 - 0.3 * Math.min(d, 1) : Math.max(0.08, 0.3 - off * 0.2);
  if (guess) contactP += 0.08; else if (p.type !== 'fast') contactP -= 0.06;
  if (batterHas('con')) contactP += 0.1;
  contactP += 0.035 * (S.lvl || 0); // 토너먼트 난이도
  if (p.type === 'fork' && S.strikes >= 2) contactP -= 0.2; // 2스트라이크 포크볼은 헛스윙이 잘 나옴
  const pw = batterHas('pow');
  let res;
  if (Math.random() > contactP) res = { kind: 'miss' };
  else if (Math.random() < 0.27) res = { kind: 'FOUL', a: (Math.random() < 0.5 ? -1 : 1) * rand(1.1, 1.4) };
  else {
    const q = Math.random() + 0.03 * (S.lvl || 0) + (guess ? 0.14 : 0) + (p.inZone ? (1 - Math.min(d, 1)) * 0.12 : -0.2);
    const a = rand(-0.9, 0.9);
    res = q > (pw ? 0.97 : 1.08) ? { kind: 'HR', a } : q > (pw ? 0.86 : 0.92) ? { kind: Math.random() < 0.15 ? '3B' : '2B', a } : q > 0.66 ? { kind: '1B', a } : { kind: Math.random() < 0.5 ? 'GO' : 'FO', a };
  }
  const err = res.kind === 'miss' ? (Math.random() < 0.5 ? -1 : 1) * rand(0.09, 0.16) : rand(-0.03, 0.03);
  return { contactAt: p.dur + err, res, cpu: true, animated: false, done: false };
}

function ballPos(p) {
  const u = clamp(p.t / p.dur, 0, 1);
  const bulge = 4 * u * (1 - u);
  if (p.t <= p.dur && p.late) {
    const k = u * u * u - u; // 처음엔 다른 곳을 향하다 끝에서 목표 지점으로 꺾임
    return { x: lerp(p.from.x, p.to.x, u) + p.brk * k, y: lerp(p.from.y, p.to.y, u) + p.drop * k, r: 0.6 + 2 * u };
  }
  if (p.t <= p.dur) {
    return { x: lerp(p.from.x, p.to.x, u) + p.brk * bulge * 0.5, y: lerp(p.from.y, p.to.y, u) + p.drop * bulge, r: 0.6 + 2 * u };
  }
  const v = clamp((p.t - p.dur) / 0.08, 0, 1);
  return { x: lerp(p.to.x, S.mitt.x, v), y: lerp(p.to.y, S.mitt.y, v), r: 2.6 };
}

function userAction() {
  sfx.init();
  if (S.screen !== 'play') return;
  if (isGuest()) return guestAction();
  if (S.phase === 'aim' && localPitches()) doPitch(aimPos(), S.pitchType);
  else if (S.phase === 'pitch' && localBats() && !S.swing) doSwing(S.pitch.t + LEAD - S.pitch.dur);
}
function doPitch(a0, type) {
  let a = a0, hbp = a.x < HBP_X, slip = false;
  if (!hbp && tiredSlip()) { hbp = true; slip = true; a = { x: rand(185, 189), y: a.y }; }
  makePitch(type, hbp ? { x: Math.min(a.x, 189), y: a.y } : { x: a.x, y: a.y }, hbp);
  S.pitch.slip = slip;
  if (S.online) {
    // 온라인: 타자도 사람. 타자가 미리 요청한 도루는 투구와 함께 스타트
    S.cpuSwing = null;
    if (S.stealReq) { S.stealReq = false; const c = stealCandidate(); if (c) beginSteal(c); updateControls(); }
  } else {
    S.cpuSwing = cpuDecide(S.pitch);
    // 상대 주자의 도루 시도
    const c = stealCandidate();
    if (c && S.cpuStealPlan && !S.cpuSwing?.bunt) beginSteal(c);
  }
  S.cpuStealPlan = false;
}
// diff: 배트가 공에 닿는 순간 - 공이 홈에 오는 순간 (음수면 빠름)
function doSwing(diff) {
  S.bunt = false;
  const p = S.pitch;
  S.swing = { contactAt: p.dur + diff, diff, res: p.hbp ? { kind: 'miss' } : userContact(diff, p.inZone, p), done: false };
  S.batterP = 0;
  sfx.swing();
}

// --- 타구 비행
const THL = Math.atan2(B3.y - HP.y, B3.x - HP.x), THR = Math.atan2(B1.y - HP.y, B1.x - HP.x);
function wallDist(th) {
  let d = (HP.y - WALL_Y - 3) / -Math.sin(th);
  const c = Math.cos(th);
  if (c < 0) d = Math.min(d, (HP.x - 8) / -c); else if (c > 0) d = Math.min(d, (W - 8 - HP.x) / c);
  return d;
}
function landing(a, frac, extra = 0) {
  const th = lerp(THL, THR, (a + 1) / 2);
  const d = wallDist(th) * frac + extra;
  return { x: HP.x + Math.cos(th) * d, y: HP.y + Math.sin(th) * d };
}

const PACE = 1.35; // 타구 비행 시간 배율 (클수록 느긋하게)
const byRole = (r) => S.fielders.find((f) => f.role === r);
function setPose(f, pose, extra = {}) { f.pose = pose; f.poseT = 0; Object.assign(f, extra); }
function shortOf(f, to, by) {
  const d = dist(f, to) || 1;
  return { x: to.x - ((to.x - f.x) / d) * by, y: to.y - ((to.y - f.y) / d) * by };
}

// ================= 라인업 (1~9번 타자: 포지션 + 특징) =================
const POS = ['DH', 'C', '1B', '2B', 'SS', '3B', 'LF', 'CF', 'RF']; // 투수는 타석에 서지 않음 (지명타자 DH)
const POS_NAME = { DH: '지명타자', P: '투수', C: '포수', '1B': '1루수', '2B': '2루수', SS: '유격수', '3B': '3루수', LF: '좌익수', CF: '중견수', RF: '우익수' };
const TRAITS = { spd: '발 빠름', def: '수비 좋음', pow: '홈런 타자', con: '교타자' };
const TRAIT_SHORT = { spd: '빠름', def: '수비', pow: '홈런', con: '교타' };
const TRAIT_COLOR = { spd: '#ffd23f', def: '#7ee081', pow: '#ff8c8c', con: '#9ad1ff' };
const MAX_TRAITS = 2;
const DEFAULT_LINEUP = [
  { pos: 'CF', traits: ['spd'] },
  { pos: '2B', traits: ['con', 'def'] },
  { pos: 'RF', traits: ['spd', 'pow'] },
  { pos: 'DH', traits: ['pow'] },
  { pos: '1B', traits: ['pow', 'con'] },
  { pos: '3B', traits: ['con'] },
  { pos: 'LF', traits: ['spd'] },
  { pos: 'C', traits: ['def'] },
  { pos: 'SS', traits: ['def', 'spd'] },
];
// 타순에 어울리는 특징을 확률적으로 골라 무작위 라인업 생성 (상대 팀, 랜덤 버튼)
function randomLineup() {
  const pos = [...POS].sort(() => Math.random() - 0.5);
  const favor = (i) => (i < 2 ? ['spd', 'spd', 'con', 'con', 'def'] : i < 6 ? ['pow', 'pow', 'con', 'spd', 'def'] : ['def', 'def', 'spd', 'con', 'pow']);
  return pos.map((p, i) => {
    const n = Math.random() < 0.2 ? 0 : Math.random() < 0.65 ? 1 : 2;
    const traits = [];
    // 지명타자는 수비를 안 하니 공격 특징만
    const pool = p === 'DH' ? ['pow', 'pow', 'con', 'spd'] : favor(i);
    while (traits.length < n) { const t = pick(pool); if (!traits.includes(t)) traits.push(t); }
    return { pos: p, traits };
  });
}
function loadLineup() {
  try {
    const v = JSON.parse(localStorage.getItem('pb_lineup') || 'null');
    if (Array.isArray(v) && v.length === 9 && new Set(v.map((x) => x.pos)).size === 9 && v.every((x) => POS.includes(x.pos) && Array.isArray(x.traits))) {
      return v.map((x) => ({ pos: x.pos, traits: x.traits.filter((t) => TRAITS[t] && !(x.pos === 'DH' && t === 'def')).slice(0, MAX_TRAITS) }));
    }
  } catch (e) { /* 저장된 값이 깨졌으면 기본값 */ }
  return DEFAULT_LINEUP.map((x) => ({ pos: x.pos, traits: [...x.traits] }));
}
function saveLineup(l) { try { localStorage.setItem('pb_lineup', JSON.stringify(l)); } catch (e) { /* 저장 불가 환경 */ } }

// 경기용 선수 능력치로 변환: 주력 spd, 수비력 def (1.0 = 평균)
function makeRoster(lineup) {
  return lineup.map((x, i) => {
    const has = (t) => x.traits.includes(t);
    return {
      num: i + 1, pos: x.pos, traits: [...x.traits],
      spd: has('spd') ? rand(1.18, 1.3) : rand(0.9, 1.06),
      def: has('def') ? rand(1.18, 1.3) : rand(0.9, 1.05),
    };
  });
}
// 투수(P)는 타순에 없으니 수비력은 따로 정함, 지명타자는 수비 안 함
const rosterDefense = (roster) => ({ P: rand(0.92, 1.08), ...Object.fromEntries(roster.filter((p) => p.pos !== 'DH').map((p) => [p.pos, p.def])) });
const curBatter = () => (S.order ? S.roster?.[batKey()]?.[S.order[batKey()]] : null);
const batterHas = (t) => !!curBatter()?.traits.includes(t);
function batterLabel(b, long = false) {
  if (!b) return '';
  return `${b.num}번 ${long ? POS_NAME[b.pos] : POS_NAME[b.pos].replace(/수$/, '')}`;
}

// --- 선수 능력치: 타자 주력(spd), 수비수 수비력(def). 1.0이 평균
function rollSpeed() {
  const r = Math.random();
  return r < 0.22 ? rand(1.15, 1.32) : r < 0.42 ? rand(0.78, 0.9) : rand(0.93, 1.1);
}
function makeDefense() {
  const d = {};
  for (const role of [...Object.keys(FPOS), 'C']) d[role] = Math.random() < 0.25 ? rand(1.12, 1.3) : rand(0.85, 1.1);
  return d;
}
const fieldKey = () => (S.half === 'top' ? 'my' : 'opp');
const defOf = (f) => (S.defense?.[fieldKey()]?.[f.role]) || 1;
const HOME_C = { x: HP.x + 5, y: HP.y - 1, role: 'C' }; // 홈 송구를 받는 포수 위치

function startFlight(res) {
  const from = { ...S.ballNow };
  let to, h, dur, a = res.a ?? 0;
  const avgDef = S.fielders.reduce((s, f) => s + defOf(f), 0) / S.fielders.length;
  // 수비가 좋으면 펜스 앞 장타를 잡아내거나 홈런을 훔치기도 함
  if (res.kind === 'HR' && Math.abs(a) < 0.8 && Math.random() < 0.08 * avgDef) { res.kind = 'FO'; res.robbed = true; }
  else if (res.kind === '2B' && Math.random() < 0.16 * avgDef) { res.kind = 'FO'; res.wall = true; }
  switch (res.kind) {
    case 'GO': a = clamp(a, -0.85, 0.85); to = landing(a, 0, rand(30, 44)); h = 3; dur = 0.55; break;
    case 'BUNT': a = clamp(a, -0.8, 0.8); to = landing(a, 0, rand(18, 28)); h = 2; dur = 0.65; break;
    case 'FO':
      if (res.robbed) { to = landing(a, 1, -1); h = 62; dur = 1.6; }
      else if (res.wall) { to = landing(a, rand(0.93, 0.98)); h = 34; dur = 1.25; }
      else { to = landing(a, rand(0.5, 0.88)); h = rand(45, 60); dur = 1.5; }
      break;
    case '1B': to = landing(a, rand(0.38, 0.55)); h = 12; dur = 0.75; break;
    case '2B': to = landing(a, rand(0.9, 0.99)); h = 24; dur = 1.05; res.toWall = true; break;
    case '3B': a = (a < 0 ? -1 : 1) * rand(0.75, 0.95); to = landing(a, 0.99); h = 26; dur = 1.2; res.toWall = true; break;
    case 'HR': to = landing(a, 1, rand(14, 22)); h = 70; dur = 1.7; break;
    default: { // FOUL → 관중석으로
      const side = a < 0 ? 'L' : 'R';
      if (res.bunt) { to = { x: HP.x + (a < 0 ? -1 : 1) * rand(30, 42), y: HP.y - rand(2, 10) }; h = 5; dur = 0.6; }
      else { to = mirror(standPoint(rand(100, 220), rand(15, 55)), side); h = 40; dur = 1.0; }
      res.side = side;
    }
  }
  dur *= PACE;
  const k = res.kind;
  let fielder = null, cover = null, cover2 = null;
  // 도루 중이던 주자: 뜬공·파울이면 귀루, 안타면 그대로 진루 계산
  if (S.steal) {
    const r = S.steal.runner;
    r.frozen = false;
    if (k === 'GO' || k === 'BUNT') { r.target = S.steal.to; }
    else { r.rate = null; if (k === 'FO' || k === 'FOUL') { r.pos = r.base; r.target = r.base; } }
    S.steal = null;
  }
  S.bunt = false;
  if (!['HR', 'FOUL'].includes(k)) {
    const pool = k === 'BUNT' ? S.fielders.filter((f) => ['P', '1B', '3B'].includes(f.role))
      : k === 'GO' ? S.fielders : S.fielders.filter((f) => f.role !== 'P');
    fielder = pool.reduce((best, f) => (dist(f, to) < dist(best, to) ? f : best), pool[0]);
    const d = dist(fielder, to), df = defOf(fielder);
    fielder.dir = Math.sign(to.x - fielder.x) || 1;
    if (k === 'FO') {
      fielder.plan = res.robbed || res.wall || to.y < 76 ? 'jump' : d > 40 * df ? 'dive' : 'catch';
      fielder.target = fielder.plan === 'dive' ? shortOf(fielder, to, 9) : { ...to };
      fielder.speed = Math.max(22, dist(fielder, fielder.target) / (dur * 0.85));
    } else if (k === 'BUNT') {
      fielder.plan = 'field';
      fielder.target = { ...to };
      fielder.speed = Math.max(30, dist(fielder, to) / (dur * 0.95));
      cover = fielder.role === '1B' ? byRole('2B') : byRole('1B');
      cover.target = { x: B1.x - 3, y: B1.y }; cover.speed = 50; cover.dir = -1;
    } else if (k === 'GO') {
      fielder.plan = d > 15 ? 'dive' : 'field';
      fielder.target = fielder.plan === 'dive' ? shortOf(fielder, to, 8) : { ...to };
      fielder.speed = Math.max(22, dist(fielder, fielder.target) / (dur * 0.9));
      cover = fielder.role === '1B' ? byRole('P') : byRole('1B');
      cover.target = { x: B1.x - 3, y: B1.y }; cover.speed = 45; cover.dir = -1;
      // 병살 대비 2루 커버
      if (S.runners.some((r) => r.base === 1 && r.pos === 1)) {
        cover2 = fielder.role === 'SS' ? byRole('2B') : byRole('SS');
        cover2.target = { x: B2.x + 3, y: B2.y + 1 }; cover2.speed = 50;
      }
    } else {
      // 외야수는 담장까지 전력 질주
      fielder.plan = 'chase';
      fielder.target = { ...to }; fielder.speed = 36 * df;
      cover = fielder.role === 'SS' ? byRole('2B') : byRole('SS');
      cover.target = { x: B2.x + 3, y: B2.y + 1 }; cover.speed = 40;
      if (res.toWall) {
        // 옆 외야수도 백업하러 담장 쪽으로
        const helper = ['LF', 'CF', 'RF'].map(byRole).filter((f) => f !== fielder).reduce((b, f) => (dist(f, to) < dist(b, to) ? f : b));
        helper.target = { x: lerp(helper.x, to.x, 0.6), y: lerp(helper.y, to.y, 0.6) + 6 }; helper.speed = 30;
      }
      if (k === '1B' || k === '2B') {
        const pp = { x: lerp(from.x, to.x, 0.32), y: lerp(from.y, to.y, 0.32) };
        const inf = S.fielders.filter((f) => ['1B', '2B', 'SS', '3B'].includes(f.role) && f !== fielder && f !== cover)
          .reduce((b, f) => (!b || dist(f, pp) < dist(b, pp) ? f : b), null);
        if (inf && dist(inf, pp) < 30) {
          inf.target = shortOf(inf, pp, 7); inf.speed = 55; inf.diveAt = dur * 0.26;
          inf.dir = Math.sign(pp.x - inf.x) || 1;
        }
      }
    }
  }
  if (k !== 'FOUL') S.paDone = true;
  S.flight = { res, from, to, h, dur, t: 0, fielder, cover, cover2 };
  S.batterVisible = k === 'FOUL';
  if (k !== 'FOUL') S.batterRunner = { pos: 0, speed: (k === 'GO' ? 0.56 : k === 'BUNT' ? 0.6 : 0.8) * S.batterSpd, spd: S.batterSpd };
  setPhase('flight');
}

// 단타: 2루 주자 홈 쇄도 (빠른 1루 주자는 3루까지), 2루타: 1루 주자 홈 쇄도
function advance(n, team) {
  for (const r of S.runners) {
    const extra = (n === 1 && r.base >= 2) || (n === 2 && r.base >= 1) || (n === 1 && r.base === 1 && r.spd > 1.12) ? 1 : 0;
    r.target = Math.min(4, r.base + n + extra);
    r.extra = extra === 1 && r.target === 4;
  }
  const br = S.batterRunner;
  S.runners.push({ base: 0, pos: br ? Math.min(br.pos, n) : 0, target: n, team, spd: S.batterSpd });
  S.batterRunner = null;
}
function walk(team) {
  const occ = (b) => S.runners.find((r) => r.base === b);
  if (occ(1)) { if (occ(2)) { if (occ(3)) occ(3).target = 4; occ(2).target = 3; } occ(1).target = 2; }
  S.runners.push({ base: 0, pos: 0, target: 1, team, spd: S.batterSpd });
}

// --- 플레이 후속 동작 (포구 → 송구 → 판정 → VAR)을 순서대로 실행
function runPost(steps) { S.post = { steps, i: 0, t: 0 }; }
function pushSteps(...steps) { if (S.post) S.post.steps.splice(S.post.i + 1, 0, ...steps); }
function updatePost(dt) {
  // 즉시 끝나는 단계(call)는 같은 프레임에 이어서 처리해 판정 타이밍이 프레임 속도에 흔들리지 않게 함
  for (let n = 0; n < 8; n++) {
    const P = S.post;
    if (!P) return;
    const i = P.i;
    updatePostStep(n === 0 ? dt : 0);
    if (!S.post || S.post !== P || P.i === i || P.steps[P.i]?.type !== 'call') return;
  }
}
function updatePostStep(dt) {
  const P = S.post;
  if (!P) return;
  const st = P.steps[P.i];
  if (!st) { S.post = null; return; }
  P.t += dt;
  let done = false;
  if (st.type === 'wait') done = P.t >= st.dur;
  else if (st.type === 'call') { st.fn(); done = true; }
  else if (st.type === 'roll') {
    if (S.ball) { S.ball.x = clamp(S.ball.x + st.vx * dt, 6, W - 6); S.ball.y = clamp(S.ball.y + st.vy * dt, WALL_Y + 3, HH - 30); }
    done = P.t >= st.dur;
  } else if (st.type === 'chase') {
    const f = st.f;
    if (S.ball) { f.target = { x: S.ball.x, y: S.ball.y + 1 }; f.speed = 40 * defOf(f); }
    if (!S.ball || dist(f, f.target) < 2.5) { f.hasBall = true; S.ball = null; f.target = null; done = true; }
  } else if (st.type === 'throw') {
    const { from, to } = st;
    if (!st.started) {
      st.started = true; from.hasBall = false; setPose(from, 'throw');
      if (to.role === '1B' || st.stretch) setPose(to, 'stretch', { dir: Math.sign(from.x - to.x) || -1 });
      st.a = { x: from.x, y: from.y - 7 };
      if (st.armed) st.dur = clamp(dist(from, to) / (st.armed * defOf(from)), 0.3, 1.0);
    }
    const u = Math.min(1, P.t / st.dur);
    const b = { x: to.x, y: to.y - 7 };
    const arc = Math.min(14, dist(st.a, b) * 0.12);
    S.ball = { x: lerp(st.a.x, b.x, u), y: lerp(st.a.y, b.y, u) - 4 * u * (1 - u) * arc, sx: lerp(st.a.x, b.x, u), sy: lerp(st.a.y + 7, b.y + 7, u), r: 1 };
    if (u >= 1) { S.ball = null; to.hasBall = true; done = true; }
  } else if (st.type === 'var') {
    if (!S.var) { S.var = { t: 0, dur: 3.8, play: st.play, out: st.out, orig: Math.random() < 0.55 ? st.out : !st.out, team: st.team }; sfx.charge(); }
    done = S.var.t >= S.var.dur;
    if (done) S.var = null;
  }
  if (done) { P.i++; P.t = 0; }
}

// 송구와 주자 중 누가 먼저? margin>0 이면 공이 먼저(아웃). |margin|이 작으면 VAR
const CLOSE = 0.08;
function judgeSteps(play, out, margin, onOut, onSafe) {
  const steps = [];
  const team = batTeam();
  if (Math.abs(margin) < CLOSE) {
    steps.push({ type: 'call', fn: () => showMsg('애매한 판정!', 'VAR 판독에 들어갑니다', { color: '#ffffff', dur: 1.2 }) });
    steps.push({ type: 'wait', dur: 0.8 });
    steps.push({ type: 'var', play, out, team });
  }
  steps.push({ type: 'call', fn: out ? onOut : onSafe });
  return steps;
}

function onFlightLanded() {
  const f = S.flight, k = f.res.kind, fl = f.fielder;
  const bk = batKey(), team = batTeam();
  const bs = sideOf(bk), fs = sideOf(bk === 'my' ? 'opp' : 'my');
  if (k === 'FOUL') {
    excite(f.res.side, 0.4, '잡았다!');
    S.flight = null;
    return resolveCount(f.res.bunt ? 'buntFoul' : 'foul');
  }
  if (k === 'FO') {
    S.ball = null; S.flight = null; fl.hasBall = true; fl.target = null;
    let text = '플라이 아웃';
    if (f.res.robbed) { text = '홈런 강탈!!!'; excite(fs, 1.6, '홈런을 훔쳤다!!'); sfx.fanfare(); queueChant(fs, 'best', 1.4); }
    else if (f.res.wall) { text = '펜스 앞 호수비!'; excite(fs, 1.1, '나이스 캐치!!'); queueChant(fs, 'best', 1); }
    else if (fl.plan === 'dive') { if (fl.pose !== 'dive') setPose(fl, 'dive'); text = '다이빙 캐치!!'; excite(fs, 1, '호수비!!'); queueChant(fs, 'best', 1); }
    else if (fl.plan === 'jump') { text = '점프 캐치!'; excite(fs, 0.8, '나이스 캐치!'); }
    else setPose(fl, 'catch');
    recordOut(text);
    const cut = ['SS', '2B'].map(byRole).reduce((b, x) => (dist(x, fl) < dist(b, fl) ? x : b));
    runPost([
      { type: 'wait', dur: 0.6 },
      { type: 'call', fn: () => setPose(fl, null) },
      { type: 'throw', from: fl, to: cut, dur: 0.7 },
      { type: 'wait', dur: 0.3 },
      { type: 'call', fn: afterPlay },
    ]);
    return setPhase('post');
  }
  if (k === 'GO' || k === 'BUNT') {
    S.ball = null; S.flight = null; fl.hasBall = true; fl.target = null;
    const dive = fl.plan === 'dive';
    if (!dive) setPose(fl, 'catch'); else if (fl.pose !== 'dive') setPose(fl, 'dive');
    const df = defOf(fl);
    const bunt = k === 'BUNT';
    const occ = (b) => S.runners.find((r) => r.base === b && r.pos === b);
    const r1 = occ(1);
    // 주자 진루: 번트는 모든 주자 한 베이스, 땅볼은 밀려나는(포스) 주자만
    if (bunt) {
      for (const r of S.runners) { r.target = Math.min(4, r.base + 1); r.rate = 0.62 * (r.spd || 1); }
    } else if (r1) {
      const r2 = occ(2), r3 = occ(3);
      r1.target = 2; r1.rate = 0.6 * (r1.spd || 1);
      if (r2) { r2.target = 3; r2.rate = 0.6 * (r2.spd || 1); if (r3) { r3.target = 4; r3.rate = 0.6 * (r3.spd || 1); } }
    }
    const dp = !bunt && r1 && S.outs < 2;
    const steps = [
      { type: 'wait', dur: (dive ? 0.55 : dp ? 0.16 : 0.28) / df },
      { type: 'call', fn: () => setPose(fl, null) },
    ];
    const hadRunners = S.runners.length > 0;
    if (dp) {
      // 병살: 2루 포스아웃 → 1루 송구
      const c2 = f.cover2;
      steps.push({ type: 'throw', from: fl, to: c2, dur: 0.4, armed: 230 });
      steps.push({ type: 'call', fn: () => {
        S.runners = S.runners.filter((r) => r !== r1);
        forceOut('2루 포스아웃!');
      } });
      steps.push({ type: 'wait', dur: 0.05 / defOf(c2) });
      steps.push({ type: 'throw', from: c2, to: f.cover, dur: 0.45, stretch: true, armed: 260 });
      steps.push({ type: 'call', fn: judge1B('병살! 더블 아웃!!', '1루 세이프!', true) });
    } else {
      steps.push({ type: 'throw', from: fl, to: f.cover, dur: 0.5, stretch: true, armed: 150 });
      const outText = bunt ? (hadRunners ? '희생번트 성공!' : '번트 아웃') : dive ? '호수비! 땅볼 아웃' : '땅볼 아웃';
      steps.push({ type: 'call', fn: judge1B(outText, bunt ? '번트 안타!' : '내야안타!', false, dive) });
    }
    runPost(steps);
    return setPhase('post');
  }
  const names = { '1B': '안타!', '2B': '2루타!', '3B': '3루타!', HR: '홈런!!' };
  const n = { '1B': 1, '2B': 2, '3B': 3, HR: 4 }[k];
  if (S.stats) { const st = S.stats[bk][S.order[bk]]; st.h++; if (k === 'HR') st.hr++; }
  if (k === 'HR') {
    fireworks(f.to.x, 30);
    sfx.fanfare();
    excite(bs, 1.6, '홈런!!!');
    showMsg('홈런!!', `${team.abbr}의 대포!`, { dur: 2.2, color: '#ff5d8f' });
    S.ball = null;
    S.runners.forEach((r) => (r.hrMate = true)); // 홈런 전에 루에 있던 주자들 → 먼저 들어와 홈에서 기다림
    const mates = S.runners.length;
    advance(n, team);
    queueChant(bs, 'hr', 1.3);
    // 홈런 타자가 베이스를 도는 동안 카메라가 따라가고, 홈에 들어오면 세리머니
    S.hrCele = { runner: S.runners[S.runners.length - 1], mates, side: bs, team, home: false, greet: 0 };
  } else {
    excite(bs, 0.6 + n * 0.25, names[k]);
    queueChant(bs, 'hit', 0.6);
    showMsg(names[k], f.res.toWall ? '담장까지 굴러갑니다!' : '', { color: '#7ee081' });
    S.ball = { x: f.to.x, y: f.to.y };
    advance(n, team);
    const d = dist(f.from, f.to) || 1;
    const ux = (f.to.x - f.from.x) / d, uy = (f.to.y - f.from.y) / d;
    // 담장에 맞으면 튕겨 나옴, 아니면 조금 더 굴러감
    const roll = f.res.toWall
      ? { type: 'roll', dur: 0.45, vx: -ux * 26, vy: -uy * 26 }
      : { type: 'roll', dur: 0.5, vx: ux * 28, vy: uy * 28 };
    if (f.res.toWall) sfx.mitt();
    // 홈으로 쇄도하는 주자가 있으면 홈 송구로 승부
    const racer = S.runners.find((r) => r.extra);
    const steps = [roll, { type: 'chase', f: fl }, { type: 'wait', dur: 0.2 / defOf(fl) }];
    if (racer && k !== '3B') {
      steps.push({ type: 'throw', from: fl, to: HOME_C, dur: 0.8, armed: 140 });
      steps.push({ type: 'call', fn: () => {
        const scored = racer.scoredAt != null;
        const margin = scored ? racer.scoredAt - S.time : (4 - racer.pos) / (RUN_SPEED * racer.spd);
        const out = margin > 0;
        racer.frozen = true; // 판정 동안 멈춤
        pushSteps(...judgeSteps('홈', out, margin,
          () => {
            S.runners = S.runners.filter((r) => r !== racer);
            excite(fs, 1.1, '보살!!');
            recordOut(Math.abs(margin) < CLOSE ? 'VAR 판독: 아웃!' : '홈에서 태그 아웃!');
          },
          () => {
            racer.frozen = false;
            if (Math.abs(margin) < CLOSE) { showMsg('VAR 판독: 세이프!', '득점 인정!', { color: '#7ee081' }); excite(bs, 1.2, '세이프!!'); }
          }));
      } });
    } else {
      steps.push({ type: 'throw', from: fl, to: f.cover, dur: 0.8 });
    }
    runPost(steps);
  }
  sfx.cheer(k === 'HR' ? 1.5 : 0.8);
  S.flight = null;
  setPhase('running');
}

// --- VAR 판독 화면
function drawCaught() {
  const c = S.cs;
  if (!c) return;
  const t = c.t;
  const fade = Math.min(1, t / 0.12, (c.dur - t) / 0.15);
  G.save(); G.globalAlpha = Math.max(0, fade);
  G.fillStyle = 'rgba(5,6,20,0.85)'; G.fillRect(0, 0, W, HH);
  R(56, 34, 288, 160, '#2a2d4a'); R(60, 38, 280, 152, '#45a049'); R(60, 140, 280, 50, '#c08a55');
  const bx = 214, by = 160;
  R(bx - 12, by - 4, 24, 9, '#ffffff'); R(bx - 12, by + 5, 24, 2, '#9a9a9a');
  const team = c.team, fieldT = fieldTeam();
  // 주자: 왼쪽에서 미끄러져 들어옴
  const rx = lerp(110, bx - 10, Math.min(1, t / 0.35));
  G.save(); G.beginPath(); G.rect(60, 38, 280, 152); G.clip();
  drawBigSlider(rx + 14, by + 4, team, 3, t < 0.5);
  // 수비수: 태그 → 공 들어 보이기 (4배 확대)
  drawBigTagger(bx + 12, by - 3 - Math.max(0, Math.min(1, (t - 0.9) / 0.2)) * 4, fieldT, true, 3);
  G.restore();
  // 심판: 주먹 들어 아웃 콜 (3배)
  if (t > 0.55) bigSprite(() => drawBaseUmp(12, 21, 'out', t - 0.55), 0, 0, 24, 24, 312 - 36, by - 63 - 8, 3);
  if (t > 0.3 && t < 0.5) txt('탁!', bx + 2, by - 40, { size: 16, color: '#ffffff', thick: 2 });
  R(60, 38, 280, 16, 'rgba(0,0,0,0.6)');
  txt(`◆ ${c.by === 'P' ? '투수 견제' : '포수 도루 저지'} · ${c.base}루${c.var ? ' · VAR 판독' : ''}`, 200, 41, { size: 10, font: 'Galmuri9', color: '#ffd23f', outline: false });
  if (t > 0.7) {
    const pop = 1 + Math.max(0, 0.25 - (t - 0.7)) * 2;
    txt('아웃!!', 292, 64, { size: Math.round(22 * pop), color: '#ff6b6b', thick: 2 });
  }
  G.restore();
}


// ---- 리플레이(VAR·도루 저지 클로즈업)용 도트 스프라이트: 한 글자 = 한 칸. 검은 테두리로 머리·팔·손·다리·신발을 또렷하게
// K 테두리, S 피부, R 입, M 팀색, A 포인트색, L 벨트, W 바지, B 신발, G/g 글러브, o 공
const SPR = {
  runA: [
    '.......KKKKKK',
    '......KMMMMMMK',
    '.....KMMMMMMMMKKK',
    '.....KMMMMMMMMMMMK',
    '.....KMKSSSSKSSKK',
    '.....KMKSSSSKSSK',
    '......KSSSSSSSSSK',
    '......KSSSSSRRSK',
    '.......KKSSSSKK',
    '......KMMMMMMMK',
    '.....KMMMMAAMMMKK',
    '...KKMMMMMAAMMMMSK',
    '..KSSKMMMMMMMMKKSSK',
    '..KSSKMMMMMMMK..KK',
    '...KK.KLLLLLLK',
    '......KWWWWWWWK',
    '.....KWWWKKWWWWK',
    '....KWWWK..KWWWWK',
    '...KWWWK....KKWWWK',
    '..KAAAK.......KAAK',
    '.KAAAK........KAAK',
    'KBBBK.........KBBBBK',
    'KKKK..........KKKKKK',
  ],
  runB: [
    '.......KKKKKK',
    '......KMMMMMMK',
    '.....KMMMMMMMMKKK',
    '.....KMMMMMMMMMMMK',
    '.....KMKSSSSKSSKK',
    '.....KMKSSSSKSSK',
    '......KSSSSSSSSSK',
    '......KSSSSSRRSK',
    '.......KKSSSSKK',
    '......KMMMMMMMK',
    '.....KMMMMAAMMMK',
    '.....KMMMMAAMMMK',
    '.....KSKMMMMMKSK',
    '.....KSKMMMMMKSK',
    '......KKLLLLLKK',
    '.......KWWWWWK',
    '.......KWWWWWWK',
    '........KWWKWWK',
    '........KWWKWWWK',
    '........KAAKKAAK',
    '........KAAK.KAAK',
    '.......KBBBBKKBBBK',
    '.......KKKKKKKKKKK',
  ],
  // 발부터 미끄러져 들어오는 주자 (발끝이 오른쪽)
  slide: [
    '...KKKKKK...KKK',
    '..KMMMMMMK.KSSSK',
    '.KMMMMMMMMKKSSSK',
    '.KMMMMMMMMMKMMK...........KKKK',
    '.KMKSSSSKSSKMMK..........KWWWWK',
    '.KMKSSSSKSSKMMK.........KWWWWWWK',
    '..KKSSSSSSSKMMK........KWWWWWWWWK',
    '...KSSSRRSKMMMKKKKKKKKKWWWKKKWWWWK',
    '....KKSSSKMMMMMMMMMMMKWWWK...KAAAK',
    '......KKMMMMMAAMMMMMLKWWWKKKKKBBBBK..KKKK',
    '.......KMMMMMAAMMMMMLWWWWWWWWWWWWWKAABBBBK',
    '........KMMMMMMMMMMMLWWWWWWWWWWWWWKAABBBBK',
    '.........KMMMMMMMMMMLWWWWWWWWWWWWWKAABBBBK',
    '...........KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK',
  ],
  // 글러브를 내밀어 태그하는 수비수 (왼쪽을 봄)
  tag: [
    '..........KKKKKK',
    '.........KMMMMMMK',
    '......KKKMMMMMMMMK',
    '.....KMMMMMMMMMMMK',
    '......KKSSKSSSSSSK',
    '.......KSSKSSSSSK',
    '......KSSSSSSSSSK',
    '.......KSRRSSSSK',
    '........KKSSSSKK',
    '.......KMMMMMMMMKK',
    '......KMMMMMAAMMMMK',
    '.....KSKMMMMAAMMMMK',
    '....KSSKMMMMMMMMMMK',
    '..KKSSK.KMMMMMMMMKSK',
    '.KGGGGK..KMMMMMMMKSSK',
    'KGGooGGK..KLLLLLLK.KK',
    'KGgooGGK..KWWWWWWWK',
    'KGGGGGGK.KWWWKKWWWWK',
    '.KGGGGK.KWWWK..KWWWK',
    '..KKKK.KWWWK....KWWK',
    '......KAAAK.....KAAK',
    '......KAAAK.....KAAK',
    '.....KBBBBK....KBBBBK',
    '.....KKKKKK....KKKKKK',
  ],
};
function drawSpr(rows, ox, oy, u, team, opt = {}) {
  const pal = { K: '#14141c', S: SKIN, R: '#a0523d', M: team.main, A: team.accent, L: '#4a2f17', W: '#eeeeee', B: '#2a2a2a', G: '#8a5526', g: '#5a3412', o: opt.ball === false ? '#8a5526' : '#ffffff' };
  ox = Math.round(ox); oy = Math.round(oy);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = pal[row[x]];
      if (c) R(ox + x * u, oy + y * u, u, u, c);
    }
  });
}
// 달려오는 주자: (x = 몸 가운데, y = 발바닥)
function drawBigRunner(x, y, team, u = 4) {
  drawSpr(Math.sin(S.time * 14) > 0 ? SPR.runA : SPR.runB, x - 10 * u, y - 23 * u, u, team);
}
// 미끄러지는 주자: (x = 발끝, y = 바닥)
function drawBigSlider(x, y, team, u = 4, dust = true) {
  if (dust) for (let i = 0; i < 6; i++) R(x - 40 * u - i * 5 * u, y - (2 + ((i * 7 + Math.floor(S.time * 30)) % 5)) * u, 3 * u, 2 * u, '#d8b080');
  drawSpr(SPR.slide, x - 42 * u, y - 14 * u, u, team);
}
// 태그하는 수비수: (gx, gy = 글러브 가운데)
function drawBigTagger(gx, gy, team, ball = true, u = 4) {
  drawSpr(SPR.tag, gx - 4 * u, gy - 16.5 * u, u, team, { ball });
}

function drawVAR() {
  const v = S.var;
  if (!v) return;
  const t = v.t;
  G.fillStyle = 'rgba(5,6,20,0.9)'; G.fillRect(0, 0, W, HH);
  // 모니터 프레임
  // 모니터를 크게 (폰에서도 인물이 또렷하게)
  R(26, 20, 348, 192, '#2a2d4a'); R(30, 24, 340, 184, '#45a049');
  R(30, 150, 340, 58, '#c08a55');
  for (let y = 24; y < 208; y += 3) { G.fillStyle = 'rgba(0,0,0,0.1)'; G.fillRect(30, y, 340, 1); } // 주사선
  const bx = 236, by = 178;
  if (v.play === '홈') poly([[bx - 14, by - 4], [bx + 14, by - 4], [bx + 14, by + 2], [bx, by + 8], [bx - 14, by + 2]], '#f4f4f4');
  else { R(bx - 12, by - 4, 24, 9, '#ffffff'); R(bx - 12, by + 5, 24, 2, '#9a9a9a'); }
  // 느린 화면 리플레이 (반복)
  const cyc = 1.8, rt = Math.min(1, (t % cyc) / (cyc * 0.85));
  const tFoot = v.out ? 0.86 : 0.78, tGlove = v.out ? 0.78 : 0.86;
  const runner = { x: lerp(60, bx - 6, Math.min(1, rt / tFoot)) };
  const glove = { x: lerp(390, bx + 14, Math.min(1, rt / tGlove)) };
  const sliding = rt > tFoot - 0.25;
  const team = v.team || S.my;
  G.save(); G.beginPath(); G.rect(30, 24, 340, 184); G.clip(); // 모니터 밖으로 안 나가게
  const fieldT = fieldTeam();
  if (sliding) drawBigSlider(runner.x + 14, by + 6, team);
  else drawBigRunner(runner.x, by + 4, team);
  drawBigTagger(glove.x, by - 4, fieldT, true);
  G.restore();
  // 상단 표시
  R(30, 24, 340, 16, 'rgba(0,0,0,0.6)');
  if (Math.sin(t * 8) > 0) R(38, 29, 6, 6, '#ff3b3b');
  txt('REPLAY', 48, 27, { size: 10, font: 'Galmuri9', color: '#ffffff', outline: false, align: 'left' });
  txt(`📺 VAR 판독 중 · ${v.play}`, 290, 27, { size: 10, font: 'Galmuri9', color: '#ffd23f', outline: false });
  txt(`원심: ${v.orig ? '아웃' : '세이프'}`, 200, 214, { size: 12, color: '#cfd3ff' });
  if (t > v.dur - 1.6) {
    const changed = v.orig !== v.out;
    R(90, 82, 220, 54, 'rgba(10,10,20,0.85)');
    txt(v.out ? '아웃!' : '세이프!', 200, 86, { size: 28, color: v.out ? '#ff6b6b' : '#7ee081', thick: 2 });
    txt(changed ? '판정 번복!' : '원심 유지', 200, 120, { size: 12, color: changed ? '#ffd23f' : '#ffffff' });
  }
}

// --- 1루 승부 판정 (땅볼·번트·병살 마지막 송구)
function judge1B(outText, safeText, dp, dive) {
  return () => {
    const bk = batKey(), team = batTeam();
    const bs = sideOf(bk), fs = sideOf(bk === 'my' ? 'opp' : 'my');
    const br = S.batterRunner || { pos: 1, arrivedAt: S.time, speed: 1 };
    const margin = br.pos >= 1 ? (br.arrivedAt ?? S.time) - S.time : (1 - br.pos) / br.speed;
    const out = margin > 0;
    const close = Math.abs(margin) < CLOSE;
    pushSteps(...judgeSteps('1루', out, margin,
      () => {
        if (dp) { excite(fs, 1.3, '병살!!'); sfx.fanfare(); }
        else if (dive) excite(fs, 0.9, '호수비!!');
        recordOut(close ? (dp ? 'VAR 판독: 병살!' : 'VAR 판독: 아웃!') : outText);
        pushSteps({ type: 'wait', dur: 0.5 }, { type: 'call', fn: () => setPhase('running') });
      },
      () => {
        showMsg(close ? 'VAR 판독: 세이프!' : safeText, S.batterSpd > 1.12 ? '빠른 발로 살았다!' : '', { color: '#7ee081' });
        excite(bs, close ? 1.1 : 0.8, '세이프!!');
        S.runners.push({ base: 0, pos: Math.min(1, br.pos), target: 1, team, spd: S.batterSpd });
        S.batterRunner = null;
        S.post = null;
        setPhase('running');
      }));
  };
}

// 타자 주자는 살려둔 채 아웃카운트만 올림 (병살의 첫 번째 아웃 등)
function forceOut(text) {
  S.outs++;
  sfx.out();
  excite(sideOf(S.half === 'top' ? 'my' : 'opp'), 0.6, '아웃!');
  showMsg(text, `${S.outs} 아웃`, { color: '#ff8c8c', dur: 1 });
}

// 주자 이동 (running/post 단계). r.rate가 있으면 그 속도(도루·땅볼 진루), 아니면 전력질주
function moveRunners(dt) {
  let moving = false;
  for (const r of S.runners) {
    if (r.pos < r.target) {
      moving = true;
      if (!r.frozen && !S.var) { r.pos = Math.min(r.target, r.pos + dt * (r.rate || RUN_SPEED * (r.spd || 1))); r.base = Math.floor(r.pos); }
    }
  }
  for (const r of S.runners.filter((r) => r.pos >= 4)) { r.scoredAt = S.time; if (S.outs < 3) scoreRun(r); }
  S.runners = S.runners.filter((r) => r.pos < 4);
  return moving;
}

// --- 도루
function stealCandidate() {
  const at = (b) => S.runners.find((r) => r.base === b && r.pos === b);
  if (at(2) && !at(3)) return { runner: at(2), to: 3 };
  if (at(1) && !at(2)) return { runner: at(1), to: 2 };
  return null;
}
function beginSteal(c) {
  S.steal = { runner: c.runner, to: c.to, t: 0, go: true, rate: 0.5 * (c.runner.spd || 1) };
  c.runner.target = c.to;
  c.runner.rate = S.steal.rate;
  c.runner.frozen = true; // 투수 동작 중 스타트 전까지는 멈춤
  showMsg('도루 시도!', `${c.to}루로 달립니다`, { big: false, color: '#ffd23f', dur: 1.2 });
  excite(sideOf(batKey()), 0.5, '뛰어!!');
}
// 도루 승부 (포수 송구 또는 투수 견제 공통): 결과를 먼저 정하고 주자 속도를 맞춰 화면과 판정이 일치하게.
// 아슬아슬하면(|m| < CLOSE) VAR 판독, 아웃이면 VAR 뒤에도 태그·심판 아웃 콜 클로즈업.
function stealPlay({ r, to, from, delay, armBase, pSafe, by, next, wasStrikeout = false }) {
  r.pos = Math.min(to - 0.05, r.pos + (r.lead || 0)); r.lead = 0; r.returning = false;
  r.frozen = false;
  r.stealing = true;
  r.target = to;
  const cover = to === 3 ? byRole('3B') : Math.random() < 0.5 ? byRole('SS') : byRole('2B');
  const bb = to === 3 ? B3 : B2;
  S.bump = { x: bb.x - 9, y: bb.y - 7, call: null, t: 0 };
  cover.target = to === 3 ? { x: B3.x + 3, y: B3.y } : { x: B2.x + 3, y: B2.y + 1 };
  cover.speed = 60;
  const throwDur = clamp(dist(from, cover.target) / armBase, 0.3, 0.65);
  const safe = Math.random() < pSafe;
  // 공 도착과 주자 도착의 차이(초). 30%는 아슬아슬해서 VAR
  const m = (safe ? -1 : 1) * (Math.random() < 0.3 ? rand(0.02, 0.07) : rand(0.1, 0.28));
  r.rate = Math.max(0.05, to - r.pos) / Math.max(0.15, delay + throwDur + m);
  const label = by === 'P' ? '견제' : '도루 저지';
  setPhase('post');
  runPost([
    { type: 'wait', dur: delay },
    { type: 'throw', from, to: cover, dur: throwDur },
    { type: 'call', fn: () => {
      cover.target = null;
      setPose(cover, 'tag', { dir: Math.sign(to === 3 ? B2.x - B3.x : B1.x - B2.x) || 1, hasBall: true });
      sfx.mitt();
      const bs = sideOf(batKey()), fs = sideOf(batKey() === 'my' ? 'opp' : 'my');
      const close = Math.abs(m) < CLOSE;
      r.frozen = true;
      pushSteps(...judgeSteps(`${to}루`, !safe, m,
        () => {
          S.bump.call = 'out'; S.bump.t = 0;
          excite(fs, 1, by === 'P' ? '견제 성공!!' : '도루 저지!!');
          queueChant(fs, 'best', 2.2);
          const finish = () => {
            S.cs = null;
            S.runners = S.runners.filter((x) => x !== r);
            if (wasStrikeout) { S.outs++; sfx.out(); showMsg('삼진 더블아웃!', `${S.outs} 아웃`, { color: '#ff8c8c' }); }
            else recordOutKeepBatter(close ? `VAR 판독: ${label} 아웃!` : `${label} 아웃!`);
            pushSteps({ type: 'wait', dur: 1.0 }, { type: 'call', fn: () => { S.bump = null; r.stealing = false; S.outs >= 3 ? afterPlay() : next(); } });
          };
          // 태그 → 공 들어 보이기 → 심판 아웃 콜 클로즈업 (VAR 뒤에도)
          S.cs = { t: 0, dur: 1.9, base: to, team: batTeam(), by, var: close };
          sfx.out();
          pushSteps({ type: 'wait', dur: 1.9 }, { type: 'call', fn: finish });
        },
        () => {
          r.frozen = false; r.pos = to; r.base = to; r.rate = null; r.stealing = false;
          S.bump.call = 'safe'; S.bump.t = 0;
          excite(bs, 1, '도루 성공!!');
          showMsg(close ? 'VAR 판독: 세이프!' : '도루 성공!', by === 'P' ? '견제를 뚫고 진루!' : '', { color: '#7ee081', dur: 1.1 });
          pushSteps({ type: 'wait', dur: 1.0 }, { type: 'call', fn: () => { S.bump = null; next(); } });
        }));
    } },
  ]);
}
// 공이 포수 미트에 들어간 뒤: 도루가 있으면 포수 송구로 승부 후 next 실행
// 성공 확률: 평균 주자 약 65%, 준족 약 85~90%, 느린 주자 약 55% (포수 어깨가 좋으면 ↓). 견제까지 합친 실제 저지율은 평균 주자 약 40%
function stealOr(next, wasStrikeout = false) {
  const st = S.steal;
  if (!st || !st.go || !S.runners.includes(st.runner)) { S.steal = null; return next(); }
  S.steal = null;
  const r = st.runner, spd = r.spd || 1, arm = S.defense?.[fieldKey()]?.C || 1;
  const catcher = { ...HOME_C, role: 'C', x: HOME_C.x, y: HOME_C.y, hasBall: true };
  stealPlay({
    r, to: st.to, from: catcher, delay: 0.22, armBase: 175 * arm, by: 'C', next, wasStrikeout,
    pSafe: clamp(0.66 + (spd - 1) * 1.3 - (arm - 1) * 1.0, 0.2, 0.9),
  });
}
// 주자 리드: 투구 전후로 베이스에서 몇 걸음 나와 있음. 도루하려는 주자는 더 크게(투수가 눈치챌 수 있음)
function stealIntent() { return humanBats() ? !!S.stealReq : !!S.cpuStealPlan; }
function updateLeads(dt) {
  const leadPhase = S.screen === 'play' && ['between', 'aim', 'windup', 'pitch'].includes(S.phase) && !S.brawl;
  for (const r of S.runners) {
    if (r.returning) { r.lead = Math.max(0, (r.lead || 0) - dt * r.retRate); continue; }
    if (r.pos < r.target || r.stealing) {
      // 달리기 시작하면 리드한 만큼 앞에서 출발
      if (r.lead) { r.pos = Math.min(r.target, r.pos + r.lead); r.lead = 0; }
      continue;
    }
    // 준족이 도루 준비 중이거나 타석에 홈런 타자가 있으면 크게·과장된 자세로 리드
    const fast = (r.spd || 1) > 1.12, intent = stealIntent() && r.base === 1, pow = batterHas('pow');
    r.leadBig = leadPhase && (r.base === 1 || r.base === 2) && ((fast && intent) || pow);
    let goal = !leadPhase ? 0 : r.base === 1 ? (intent ? 0.15 : 0.09) : r.base === 2 ? 0.08 : 0;
    if (leadPhase && goal) { if (fast && intent) goal += 0.08; if (pow) goal += 0.05; }
    const cur = r.lead || 0;
    r.lead = goal > cur ? Math.min(goal, cur + dt * 0.09) : Math.max(goal, cur - dt * 0.3);
  }
}
// 투구 직전 가끔 1루 견제구: 주자는 헤드퍼스트로 귀루, 대부분 세이프. 도루하려고 크게 나와 있으면 잡힐 수도. 애매하면 VAR
function tryThrowOver() {
  const r = S.runners.find((x) => x.base === 1 && x.pos === 1 && x.target === 1);
  if (!r || S.outs >= 3 || (r.lead || 0) < 0.05) return false;
  const key = `${S.inning}${S.half}${S.order[batKey()]}`;
  if (S.toKey !== key) { S.toKey = key; S.toCount = 0; }
  if (S.toCount >= 2) return false; // 한 타석에 두 번까지
  const intent = stealIntent();
  if (Math.random() >= (intent ? 0.3 : 0.14) + (r.leadBig ? 0.08 : 0)) return false;
  S.toCount++;
  const P = byRole('P'), F = byRole('1B');
  P.hasBall = true; P.target = null;
  F.target = { x: B1.x + 2, y: B1.y + 2 }; F.speed = 90; // 1루수가 베이스로 붙음
  const spd = r.spd || 1;
  const out = Math.random() < (intent ? 0.25 : 0.05) * (spd > 1.12 ? 0.7 : 1);
  const close = Math.random() < 0.35;
  const m = (out ? 1 : -1) * (close ? rand(0.02, 0.07) : rand(0.1, 0.25));
  const delay = 0.3;
  const throwDur = clamp(dist(P, F.target) / (230 * (S.defense?.[fieldKey()]?.P || 1)), 0.25, 0.5);
  r.returning = true;
  r.retRate = (r.lead || 0.1) / Math.max(0.1, delay + throwDur + m);
  S.bump = { x: B1.x + 8, y: B1.y - 7, call: null, t: 0 };
  showMsg('견제구!', '1루 주자를 묶어 둡니다', { big: false, color: '#ffd23f', dur: 0.9 });
  excite(sideOf(batKey()), 0.3, '돌아와!!');
  setPhase('post');
  const bs = sideOf(batKey()), fs = sideOf(batKey() === 'my' ? 'opp' : 'my');
  runPost([
    { type: 'wait', dur: delay },
    { type: 'throw', from: P, to: F, dur: throwDur },
    { type: 'call', fn: () => {
      F.target = null;
      setPose(F, 'tag', { dir: -1, hasBall: true });
      sfx.mitt();
      r.lead = 0; r.returning = false; r.frozen = true;
      pushSteps(...judgeSteps('1루 견제', out, m,
        () => {
          S.bump.call = 'out'; S.bump.t = 0;
          S.stealReq = false; S.cpuStealPlan = false;
          excite(fs, 1, '견제 성공!!');
          queueChant(fs, 'best', 2.2);
          S.cs = { t: 0, dur: 1.9, base: 1, team: batTeam(), by: 'P', var: close };
          sfx.out();
          pushSteps({ type: 'wait', dur: 1.9 }, { type: 'call', fn: () => {
            S.cs = null;
            S.runners = S.runners.filter((x) => x !== r);
            recordOutKeepBatter(close ? 'VAR 판독: 견제 아웃!' : '견제 아웃!');
            pushSteps({ type: 'wait', dur: 1.0 }, { type: 'call', fn: () => { S.bump = null; S.outs >= 3 ? afterPlay() : setPhase('between', 0.8); } });
          } });
        },
        () => {
          r.frozen = false;
          S.bump.call = 'safe'; S.bump.t = 0;
          showMsg(close ? 'VAR 판독: 세이프!' : '세이프!', '1루 귀루', { big: false, color: '#7ee081', dur: 0.9 });
          pushSteps({ type: 'wait', dur: 0.8 }, { type: 'call', fn: () => { S.bump = null; F.pose = null; setPhase('between', 0.7); } });
        }));
    } },
  ]);
  updateControls();
  return true;
}
// 투구 직전: 도루하려는 주자를 투수가 눈치채고 다음 베이스로 견제 송구 (양 팀 공통)
const PICKOFF_RATE = 0.15;
function tryPickoff() {
  const c = stealCandidate();
  if (!c || S.outs >= 3) return false;
  const intent = humanBats() ? S.stealReq : S.cpuStealPlan;
  if (!intent || Math.random() >= PICKOFF_RATE) return false;
  S.stealReq = false; S.cpuStealPlan = false;
  const r = c.runner, spd = r.spd || 1;
  const P = byRole('P');
  P.hasBall = true; P.target = null; // 투수가 공을 든 채 돌아서 견제
  showMsg('견제!', '투수가 뛰는 주자를 봤어요!', { big: false, color: '#ffd23f', dur: 1.1 });
  excite(sideOf(batKey()), 0.4, '돌아와!!');
  stealPlay({
    r, to: c.to, from: P, delay: 0.35, armBase: 210 * (S.defense?.[fieldKey()]?.P || 1), by: 'P',
    next: () => setPhase('between', 1.0),
    pSafe: clamp(0.35 + (spd - 1) * 1.2, 0.15, 0.6), // 견제에 걸리면 대부분 아웃, 발 빠르면 살아남기도
  });
  updateControls();
  return true;
}
// 주자 아웃이지만 타석은 계속되는 경우
function recordOutKeepBatter(text) {
  S.outs++;
  if (curPitcher()) curPitcher().outs++;
  sfx.out();
  showMsg(text, S.outs >= 3 ? '' : `${S.outs} 아웃`, { color: '#ff8c8c' });
}

// --- 번트
function buntResult(p) {
  const okP = p.inZone ? 0.85 : 0.35;
  if (Math.random() > okP) return { kind: 'miss', bunt: true };
  if (Math.random() < 0.28) return { kind: 'FOUL', a: (Math.random() < 0.5 ? -1 : 1) * 1.2, bunt: true };
  return { kind: 'BUNT', a: rand(-0.75, 0.75), bunt: true };
}
function toggleBunt(remote = false) {
  if (isGuest()) { if (S.screen === 'play' && localBats()) netInput({ a: 'bunt' }); return; }
  if (!(S.screen === 'play' && (remote ? !localBats() : localBats()))) return;
  if (!['between', 'windup', 'pitch'].includes(S.phase) || S.swing) return;
  S.bunt = !S.bunt;
  updateControls();
}
function requestSteal(remote = false) {
  if (isGuest()) { if (S.screen === 'play' && localBats()) netInput({ a: 'steal' }); return; }
  if (!(S.screen === 'play' && (remote ? !localBats() : localBats()))) return;
  if (!['between', 'windup'].includes(S.phase) || S.steal) return;
  const c = stealCandidate();
  if (!c) { showMsg('도루할 주자가 없어요', '', { big: false, color: '#cfd3ff', dur: 0.9 }); return; }
  S.stealReq = !S.stealReq;
  updateControls();
}

function recordOut(text) {
  S.outs++;
  if (curPitcher()) curPitcher().outs++;
  sfx.out();
  S.batterRunner = null;
  const fs = sideOf(S.half === 'top' ? 'my' : 'opp');
  excite(fs, 0.5, '나이스!');
  showMsg(text, S.outs >= 3 ? '' : `${S.outs} 아웃`, { color: '#ff8c8c' });
}

function resolveCount(kind) {
  const p = S.pitch;
  const userB = humanBats();
  const fs = sideOf(S.half === 'top' ? 'my' : 'opp');
  S.bunt = false;
  const stealDone = () => { const st = S.steal; if (st) { st.runner.target = Math.max(st.runner.target, st.to); st.runner.rate = null; st.runner.frozen = false; S.steal = null; } for (const r of S.runners) { r.frozen = false; r.rate = null; } };
  if (kind === 'hbp') {
    stealDone();
    sfx.mitt(); sfx.out();
    S.paDone = true; S.paWalk = true;
    S.hbpCount = (S.hbpCount || 0) + 1;
    if (S.hbpCount >= 2) S.brawlPending = true;
    showMsg('몸에 맞는 공!', S.hbpCount >= 2 ? `오늘만 벌써 ${S.hbpCount}번째 데드볼!` : p && p.slip ? '지친 선발의 공이 손에서 빠졌다!' : '데드볼 · 1루로 걸어갑니다', { color: '#ff9f1c', dur: 1.8 });
    excite(sideOf(batKey()), 0.7, '괜찮아?!');
    walk(batTeam());
    S.batterVisible = false;
    return setPhase('running');
  }
  if (kind === 'ball') {
    S.balls++;
    if (S.balls >= 4) {
      S.paDone = true; S.paWalk = true;
      showMsg('볼넷!', '1루로 걸어갑니다', { color: '#9ad1ff' });
      walk(batTeam());
      stealDone();
      excite(sideOf(batKey()), 0.4);
      S.batterVisible = false;
      return setPhase('running');
    }
    showMsg('볼', '', { big: false, color: '#9ad1ff', dur: 0.8 });
  } else if (kind === 'foul') {
    if (S.strikes < 2) S.strikes++;
    showMsg('파울', '', { big: false, color: '#ffffff', dur: 0.9 });
  } else if (kind === 'buntFoul' && S.strikes >= 2) {
    S.strikes = 3; S.paDone = true; statK();
    excite(fs, 0.9, '삼진!!'); queueChant(fs, 'k', 0.5);
    recordOut('스리번트 파울 삼진!');
    return afterPlay();
  } else if (kind === 'buntFoul') {
    S.strikes++;
    showMsg('번트 파울', '', { big: false, color: '#ffffff', dur: 0.9 });
  } else {
    S.strikes++;
    const look = kind === 'strike';
    if (S.strikes >= 3) {
      S.paDone = true;
      excite(fs, 0.9, '삼진!!'); queueChant(fs, 'k', 0.5);
      statK();
      recordOut(look ? '루킹 삼진!' : p && p.type === 'fork' ? '포크볼 헛스윙 삼진!' : '헛스윙 삼진!');
      return stealOr(() => afterPlay(), true);
    }
    let sub = '';
    if (!look && userB && S.swing && S.swing.res.kind === 'miss') {
      sub = S.swing.res.fork ? '포크볼이 뚝 떨어졌어요!' : !p.inZone && Math.abs(S.swing.diff) < 0.13 ? '볼에 속았어요' : S.swing.diff < 0 ? '너무 빨랐어요' : '너무 늦었어요';
    } else if (!look && !userB && !p.inZone) {
      sub = '유인구에 속았다!';
      excite(fs, 0.5, '속았다!');
    }
    showMsg(look ? '스트라이크!' : '헛스윙!', sub, { big: false, color: '#ffd23f', dur: 1 });
  }
  S.closeHold = true; // 같은 타석이 이어지면 클로즈업 유지
  stealOr(() => setPhase('between', 1.3));
}

function scoreRun(r) {
  const k = batKey();
  S.score[k]++;
  if (S.stats) S.stats[k][S.order[k]].rbi++;
  if (curPitcher()) curPitcher().ra++;
  S.line[k][S.inning - 1] = (S.line[k][S.inning - 1] || 0) + 1;
  excite(sideOf(k), 0.7, '득점!!');
  if (S.chantQ?.kind !== 'hr') queueChant(sideOf(k), 'run', 0.7);
  sfx.cheer(1);
}

function afterPlay() {
  advanceOrder();
  S.hrCele = null;
  S.closeHold = false;
  S.bump = null; S.cs = null;
  S.bunt = false; S.stealReq = false; S.steal = null;
  for (const r of S.runners) { r.rate = null; r.frozen = false; }
  S.post = null;
  // 끝내기 체크
  if (S.half === 'bottom' && S.inning >= INNINGS && S.score.my > S.score.opp) {
    showMsg('끝내기!!', `${S.my.abbr} 승리! 물세례!`, { dur: 3.2, color: '#ff5d8f' });
    fireworks(200, 40); excite('R', 1.6, '끝내기!!');
    S.wo = { t: 0, team: S.my, side: 'R' };
    S.closeHold = false;
    return setPhase('walkoff');
  }
  if (S.outs >= 3) return endHalf();
  nextBatter();
  setPhase('between', 1.5);
}

function endHalf() {
  const topDone = S.half === 'top';
  if (topDone && S.inning >= INNINGS && S.score.my > S.score.opp) return gameOver(1.6);
  // 토너먼트는 무승부 없이 연장전
  const tieBreak = S.tourMatch && S.score.my === S.score.opp;
  if (!topDone && S.inning >= INNINGS && !tieBreak) return gameOver(1.6);
  if (!topDone && S.inning >= INNINGS) setTimeout(() => showMsg('연장전!', `${S.inning + 1}회로 갑니다`, { color: '#ff9f1c', dur: 1.6 }), 2900);
  setTimeout(() => showMsg('공수 교대', '', { color: '#ffffff', dur: 1.2 }), 900);
  S.pendingHalf = true;
  setPhase('change', 2.8);
}

function gameOver(delay) {
  setPhase('over', delay);
  S.overShown = false;
}

// ================= 업데이트 =================
function update(dt) {
  S.time += dt;
  S.pt += dt;

  updateLeads(dt);
  // 관중 흥분도 & 파도타기
  for (const s of ['L', 'R']) {
    const base = S.screen === 'play' && sideOf(batKey()) === s ? 0.3 : 0.12;
    S.ex[s] = Math.max(base, S.ex[s] - dt * 0.35);
  }
  sfx.setCrowd(Math.max(S.ex.L, S.ex.R) / 1.6);
  // 간헐적인 응원 구호 "OO 화이팅!"
  if (S.screen === 'play' && !S.brawl && !S.var && !S.cs) {
    if (S.chantQ) {
      // 안타·홈런·호수비 직후 예약된 구호
      S.chantQ.t -= dt;
      if (S.chantQ.t <= 0) { chant(S.chantQ.side, S.chantQ.kind); S.chantQ = null; S.chantT = Math.max(S.chantT ?? 0, rand(7, 10)); }
    }
    S.chantT = (S.chantT ?? rand(6, 10)) - dt;
    if (S.chantT <= 0) {
      S.chantT = rand(9, 15);
      const bat = sideOf(batKey());
      // 지난번과 다른 쪽 응원석이 외치는 게 기본 → 상대 응원석 구호도 고르게 들림
      const side = S.lastChant ? (Math.random() < 0.8 ? (S.lastChant === 'L' ? 'R' : 'L') : bat) : bat;
      // 앞서고 있으면(3회 이후) 가끔 "OO 승리!", 공격 중이면 "가자 가자 OO!"도
      const k = side === 'R' ? 'my' : 'opp', lead = S.score[k] - S.score[k === 'my' ? 'opp' : 'my'];
      const kinds = ['fight', 'fight', 'best', 'best'];
      if (side === bat) kinds.push('go', 'go', 'blast', 'blast');
      if (side === bat && batterHas('pow')) kinds.push('blast', 'blast', 'blast'); // 홈런 타자 타석이면 "날려버려!" 자주
      if (lead > 0 && S.inning >= 3) kinds.push('win', 'win');
      chant(side, pick(kinds));
    }
  }
  S.nextWave -= dt;
  if (!S.wave && S.nextWave <= 0) { S.wave = { pos: -20 }; S.nextWave = rand(18, 30); }
  if (S.wave) { S.wave.pos += dt * 170; if (S.wave.pos > 800) S.wave = null; }
  if (Math.random() < dt * (0.4 + (S.ex.L + S.ex.R) * 0.5)) addBubble(Math.random() < 0.5 ? 'L' : 'R');
  for (const b of S.bubbles) b.t += dt;
  S.bubbles = S.bubbles.filter((b) => b.t < b.dur);
  for (const p of S.particles) {
    if (p.delay > 0) { p.delay -= dt; continue; }
    p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
  }
  S.particles = S.particles.filter((p) => p.life > 0);
  if (S.msg) { S.msg.t += dt; if (S.msg.t > S.msg.dur) S.msg = null; }
  if (S.impact) { S.impact.t += dt; if (S.impact.t > 0.4) S.impact = null; }
  if (S.hbpFx) { S.hbpFx.t += dt; if (S.hbpFx.t > 0.9) S.hbpFx = null; }
  if (S.cut > 0) S.cut -= dt;
  updateCam(dt);

  // 수비수 이동
  for (const f of S.fielders) {
    if (f.pose) f.poseT += dt;
    if (f.pose === 'dive') {
      if (f.poseT < 0.25) f.x += f.dir * 28 * dt; // 몸을 날리는 동안 미끄러짐
      if (f.diving && f.poseT > 0.9) { setPose(f, null); f.diving = false; } // 놓친 다이빙 후 일어남
      f.moving = false; continue;
    }
    if (['catch', 'throw', 'stretch', 'tag'].includes(f.pose) && !f.target) { f.moving = false; if (f.pose === 'throw' && f.poseT > 0.45) setPose(f, null); continue; }
    const tgt = f.target || f.home;
    const d = dist(f, tgt);
    const sp = f.target ? f.speed : 26;
    if (d > 0.5) { const m = Math.min(d, sp * dt); f.x += ((tgt.x - f.x) / d) * m; f.y += ((tgt.y - f.y) / d) * m; f.moving = true; }
    else f.moving = false;
  }
  updatePost(dt);

  // 타자 스윙 애니메이션
  if (S.batterP >= 0) {
    S.batterP += dt / (S.batterP < 0.5 ? LEAD * 2 : 0.4);
    if (S.batterP >= 1.6) S.batterP = -1;
  }
  // 포수 미트
  const mt = S.pitch && (S.phase === 'windup' || S.phase === 'pitch') ? S.pitch.to : { x: 200, y: 194 };
  S.mitt.x = lerp(S.mitt.x, mt.x, Math.min(1, dt * 8));
  S.mitt.y = lerp(S.mitt.y, mt.y, Math.min(1, dt * 8));

  if (S.screen === 'attract') {
    S.pitcherP = (S.time * 0.4) % 1.6;
    return;
  }
  if (S.screen !== 'play') return;

  if (S.var) S.var.t += dt;
  if (S.cs) S.cs.t += dt;
  if (S.bump) S.bump.t += dt;
  if (S.steal) { S.steal.t += dt; if (S.steal.t > 0.45 && S.steal.runner.frozen) S.steal.runner.frozen = false; }
  const br = S.batterRunner;
  if (br && !S.var && (S.phase === 'flight' || S.phase === 'post')) {
    br.pos = Math.min(1, br.pos + dt * br.speed);
    if (br.pos >= 1 && br.arrivedAt == null) br.arrivedAt = S.time;
  }
  switch (S.phase) {
    case 'between':
      if (S.pt > 0.4) S.pitcherP = 0;
      if (S.pt >= S.wait) {
        S.fielders.forEach((f) => Object.assign(f, { target: null, pose: null, plan: null, hasBall: false, diveAt: null, diving: false }));
        S.ball = null; S.post = null; S.var = null;
        for (const r of S.runners) { r.rate = null; r.frozen = false; r.pos = r.target; r.base = r.target; }
        saveLive(); // 투구마다 경기 상태 저장
        // 상대 주자의 이번 투구 도루 결심 (준족 35%, 보통 10%)
        if (!humanBats()) {
          const c = stealCandidate();
          S.cpuStealPlan = !!c && S.outs < 2 && Math.random() < ((c.runner.spd || 1) > 1.12 ? 0.35 : 0.1);
        }
        if (autoPitchChange()) break; // 상대(컴퓨터) 투수가 지치면 투수 교체
        if (tryThrowOver()) break; // 1루 견제구 (가끔)
        if (tryPickoff()) break; // 투수 견제
        if (humanPitches()) setPhase('aim'); else cpuPitch();
      }
      break;
    case 'windup':
      if (S.steal) moveRunners(dt);
      S.pitcherP = S.pt / WINDUP;
      if (S.pt >= WINDUP) { S.pitcherP = 1; S.pitch.t = 0; setPhase('pitch'); }
      break;
    case 'pitch': {
      const p = S.pitch;
      p.t += dt;
      if (S.online && !localBats() && !S.swing && !p.passOk && !p.hbp && p.t > p.dur - 0.012) {
        p.hold = (p.hold || 0) + dt;
        if (p.hold < 2) p.t = p.dur - 0.012; else p.passOk = true;
      }
      if (S.steal) moveRunners(dt);
      // 번트 자세면 공이 오는 순간 자동으로 갖다 댐
      if (humanBats() && S.bunt && !S.swing && p.t >= p.dur - 0.02) S.swing = { contactAt: p.t, diff: 0, res: p.hbp ? { kind: 'miss', bunt: true } : buntResult(p), done: false, bunt: true };
      if (p.t >= p.dur) S.info = `${PITCH_NAMES[p.type]} ${p.speed}km`;
      S.ballNow = ballPos(p);
      if (p.hbp && p.t >= p.dur * 0.9) {
        const bb = bigBallPos(p);
        S.hbpFx = { t: 0, x: bb.x, y: bb.y };
        S.cpuSwing = null;
        resolveCount('hbp');
        break;
      }
      const sw = humanBats() ? S.swing : S.cpuSwing;
      if (sw && sw.cpu && !sw.animated && p.t >= sw.contactAt - LEAD) { sw.animated = true; S.batterP = 0; sfx.swing(); S.swing = sw; }
      if (sw && !sw.done && p.t >= sw.contactAt) {
        sw.done = true;
        if (sw.res.kind !== 'miss') {
          const bb = bigBallPos(p);
          S.impact = { t: 0, x: bb.x, y: bb.y, dir: clamp(sw.res.a ?? 0, -1.4, 1.4), bunt: !!sw.res.bunt };
          sfx.hit(); startFlight(sw.res); break;
        }
      }
      let endT = p.dur + 0.1;
      if (sw && !sw.done && sw.res.kind !== 'miss') endT = Math.max(endT, sw.contactAt + 0.001);
      if (p.t >= endT) {
        sfx.mitt();
        const swung = sw && (sw.cpu ? sw.animated : true);
        S.cpuSwing = null;
        resolveCount(swung ? 'swingMiss' : p.inZone ? 'strike' : 'ball');
      }
      break;
    }
    case 'flight': {
      const f = S.flight;
      f.t += dt;
      const rem = f.dur - f.t, fl = f.fielder;
      if (fl && fl.plan === 'dive' && rem < 0.25 && fl.pose !== 'dive') { setPose(fl, 'dive'); fl.target = null; }
      if (fl && fl.plan === 'jump' && rem < 0.3 && fl.pose !== 'jump') setPose(fl, 'jump');
      for (const x of S.fielders) if (x.diveAt != null && f.t >= x.diveAt) { x.diveAt = null; x.target = null; x.diving = true; setPose(x, 'dive'); }
      const u = Math.min(1, f.t / f.dur);
      S.ball = { x: lerp(f.from.x, f.to.x, u), y: lerp(f.from.y, f.to.y, u) - f.h * 4 * u * (1 - u), sx: lerp(f.from.x, f.to.x, u), sy: lerp(f.from.y, f.to.y, u), r: f.res.kind === 'HR' ? Math.max(0.6, 2 - u * 1.4) : 1.5 };
      if (u >= 1) onFlightLanded();
      break;
    }
    case 'running': {
      const moving = moveRunners(dt);
      if (S.hrCele) { if (!S.runners.includes(S.hrCele.runner)) S.hrCele.home = true; if (S.hrCele.home) S.hrCele.greet += dt; }
      if (!moving && !S.post && S.pt > 0.8 && !(S.hrCele && S.hrCele.greet < (S.hrCele.mates ? 2.2 : 1.7))) { if (S.brawlPending) startBrawl(); else afterPlay(); }
      break;
    }
    case 'brawl':
      updateBrawl(dt);
      break;
    case 'post':
      moveRunners(dt);
      break;
    case 'change':
      if (S.pt >= S.wait) {
        if (S.half === 'top') S.half = 'bottom'; else { S.half = 'top'; S.inning++; }
        startHalf();
      }
      break;
    case 'over':
      if (S.pt >= S.wait && !S.overShown) { S.overShown = true; finishGame(); }
      break;
    case 'walkoff':
      S.wo.t += dt;
      // 물세례: 영웅(타자) 머리 위로 물방울
      if (S.wo.t > 1.3 && S.wo.t < 3.4) for (let i = 0; i < 3; i++) S.particles.push({ x: HP.x + rand(-7, 7), y: HP.y - rand(22, 30), vx: rand(-12, 12), vy: rand(10, 40), g: 260, life: 0.5, c: Math.random() < 0.5 ? '#7fd3ff' : '#c9f0ff' });
      if (S.wo.t > 1.2 && S.wo.t - dt <= 1.2) { sfx.cheer(1.5); confetti('R', 30); }
      if (S.wo.t >= 4.2) { S.wo = null; gameOver(0.2); }
      break;
    case 'pchange':
      updatePitchChange(dt);
      break;
  }
}

// 투수가 마운드에 가만히 있으면 큰 투수 그림, 수비하러 움직이면 수비수 그림
function pitcherIdle() {
  if (S.pchg) return false;
  const pf = S.fielders.find((f) => f.role === 'P');
  return !pf || (!pf.pose && !pf.target && !pf.hasBall && Math.hypot(pf.x - pf.home.x, pf.y - pf.home.y) < 1.5);
}

// ================= 그리기 =================
// --- 타자 시점 클로즈업 (투구·스윙 순간)
const spr = document.createElement('canvas');
spr.width = 64; spr.height = 64;
const sctx = spr.getContext('2d');
// 작은 도트 스프라이트를 오프스크린에 그린 뒤 정수배로 확대해서 찍는다 (도트 느낌 유지)
function bigSprite(drawFn, sx, sy, w, h, dx, dy, scale) {
  sctx.clearRect(0, 0, 64, 64);
  const prev = G;
  G = sctx;
  sctx.save(); sctx.translate(-sx, -sy); drawFn(); sctx.restore();
  G = prev;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(spr, 0, 0, w, h, Math.round(dx), Math.round(dy), w * scale, h * scale);
}
const PSC = { sx: 188, sy: 158, dx: 164, dy: 59, s: 3 }; // 투수 확대 배치
const BSC = { sx: 170, sy: 178, dx: 28, dy: 48, s: 5 }; // 타자 확대 배치
const ZB = { cx: 188, cy: 154, sx: 76 / 12, sy: 84 / 12 }; // 확대된 스트라이크 존
const mapZ = (p) => ({ x: ZB.cx + (p.x - 200) * ZB.sx, y: ZB.cy + (p.y - 192) * ZB.sy });
const HAND = { x: PSC.dx + (REL.x - PSC.sx) * PSC.s, y: PSC.dy + (REL.y - PSC.sy) * PSC.s };

function bigBallPos(p) {
  const u = clamp(p.t / p.dur, 0, 1);
  const uu = u * u * 0.6 + u * 0.4; // 가까워질수록 빨라 보이게
  const to = mapZ(p.to);
  if (p.t > p.dur) { const m = mapZ(S.mitt); return { x: m.x, y: m.y, r: 9 }; }
  const bulge = 4 * u * (1 - u);
  if (p.late) {
    const k = uu * uu * uu * uu - uu; // 타자 눈앞에서 급하게 꺾임
    return { x: lerp(HAND.x, to.x, uu) + p.brk * k * 9, y: lerp(HAND.y, to.y, uu) + p.drop * k * 7, r: 1.5 + 7.5 * uu };
  }
  return {
    x: lerp(HAND.x, to.x, uu) + p.brk * bulge * 3,
    y: lerp(HAND.y, to.y, uu) + p.drop * bulge * 5,
    r: 1.5 + 7.5 * uu,
  };
}

function isClose() {
  if (S.screen !== 'play') return false;
  if (S.impact) return true;
  if (S.hbpFx) return true;
  if (['aim', 'windup', 'pitch'].includes(S.phase)) return true;
  return S.phase === 'between' && S.closeHold;
}

function drawBigBall(x, y, r) {
  const rr = Math.max(1, Math.round(r));
  ellipse(x, y + 1, rr, rr, '#9aa0b5');
  ellipse(x, y, rr, rr, '#ffffff');
  if (rr >= 3) {
    for (let i = -rr + 1; i < rr; i += 2) {
      R(x - Math.round(rr * 0.45) + Math.round(Math.abs(i) * 0.25), y + i, 1, 1, '#e94f37');
      R(x + Math.round(rr * 0.45) - Math.round(Math.abs(i) * 0.25), y + i, 1, 1, '#e94f37');
    }
  }
}

function renderClose() {
  const fieldT = fieldTeam(), batT = batTeam();
  // 하늘 + 뒤쪽 관중석 (왼쪽 3루 / 오른쪽 1루)
  R(0, 0, W, 16, '#0b0e28');
  R(0, 14, W, 34, '#262a52');
  for (let row = 0; row < 4; row++) {
    for (let x = 2 + (row % 2) * 2; x < W; x += 5) {
      const side = x < W / 2 ? 'L' : 'R';
      const team = side === 'R' ? S.my : S.opp;
      const h = (x * 7 + row * 13) % 10;
      const col = h < 6 ? team.main : h < 8 ? team.accent : '#dddddd';
      const j = Math.sin(S.time * 8 + x * 0.7 + row) > 1.05 - S.ex[side] * 0.8 ? 2 : 0;
      const y = 18 + row * 7 - j;
      R(x, y + 2, 3, 3, col); R(x + 1, y, 1, 2, SKINS[h % 5]);
    }
  }
  // 펜스, 잔디, 내야
  R(0, 46, W, 12, '#1f5d3a'); R(0, 46, W, 2, '#ffd23f');
  let y = 58, h = 4, k = 0;
  while (y < HH) { R(0, y, W, Math.ceil(h), k % 2 ? '#3b8a3e' : '#45a049'); y += Math.ceil(h); h += 1.6; k++; }
  ellipse(200, 150, 240, 46, '#c08a55');
  ellipse(200, 128, 52, 11, '#cf9f6c');
  R(186, 123, 28, 3, '#ffffff');
  ellipse(188, 252, 190, 44, '#c08a55');
  poly([[148, 224], [228, 224], [228, 231], [188, 242], [148, 231]], '#f4f4f4');

  // 투수 (3배)
  bigSprite(() => drawPitcher(fieldT, S.pitcherP), PSC.sx, PSC.sy, 24, 24, PSC.dx, PSC.dy, PSC.s);

  // 스트라이크 존
  const z0 = mapZ({ x: ZONE.x0, y: ZONE.y0 }), z1 = mapZ({ x: ZONE.x1, y: ZONE.y1 });
  G.fillStyle = 'rgba(255,255,255,0.08)';
  G.fillRect(Math.round(z0.x), Math.round(z0.y), Math.round(z1.x - z0.x), Math.round(z1.y - z0.y));
  G.fillStyle = 'rgba(255,255,255,0.55)';
  for (let x = z0.x; x <= z1.x; x += 4) { G.fillRect(Math.round(x), Math.round(z0.y), 2, 1); G.fillRect(Math.round(x), Math.round(z1.y), 2, 1); }
  for (let yy = z0.y; yy <= z1.y; yy += 4) { G.fillRect(Math.round(z0.x), Math.round(yy), 1, 2); G.fillRect(Math.round(z1.x), Math.round(yy), 1, 2); }

  // 타자 (5배) — 스윙 애니메이션 포함
  const shake = S.hbpFx ? Math.round(Math.sin(S.hbpFx.t * 60) * 3) - Math.min(8, S.hbpFx.t * 30) : 0;
  if (S.batterVisible || S.impact || S.hbpFx) bigSprite(() => drawBatter(batT), BSC.sx, BSC.sy, 40, 36, BSC.dx + shake, BSC.dy, BSC.s);
  if (S.hbpFx) {
    const t = S.hbpFx.t;
    if (t < 0.12) ellipse(S.hbpFx.x, S.hbpFx.y, 12, 12, '#ffb3b3');
    drawBigBall(S.hbpFx.x + 20 * t, S.hbpFx.y + 90 * t * t, 7);
    txt('퍽!', S.hbpFx.x + 10, S.hbpFx.y - 34, { size: 24, color: '#ff9f1c', thick: 2 });
  }
  // 타자 주력 표시
  if (S.batterVisible && S.phase !== 'flight') {
    const b = curBatter();
    if (b) {
      R(4, HH - 30, 122, 26, 'rgba(12,12,20,0.8)'); R(4, HH - 30, 3, 26, batT.main);
      txt(`${b.num}번 타자`, 11, HH - 28, { size: 12, color: '#ffffff', align: 'left', outline: false });
      txt(POS_NAME[b.pos], 72, HH - 27, { size: 10, font: 'Galmuri9', color: '#a5a9c9', align: 'left', outline: false });
      let tx = 11;
      if (!b.traits.length) txt('평범한 타자', tx, HH - 15, { size: 8, font: 'Galmuri7', color: '#a5a9c9', align: 'left', outline: false });
      for (const t of b.traits) {
        const w = TRAITS[t].length * 8 + 6;
        R(tx, HH - 16, w, 10, TRAIT_COLOR[t]);
        txt(TRAITS[t], tx + w / 2, HH - 15, { size: 8, font: 'Galmuri7', color: '#111111', outline: false });
        tx += w + 3;
      }
    }
  }

  // 조준점
  if (S.phase === 'aim' && localPitches()) {
    const a = mapZ(aimPos());
    const c = inZone(aimPos()) ? '#ffd23f' : '#ff5d5d';
    R(a.x - 12, a.y - 1, 8, 2, c); R(a.x + 5, a.y - 1, 8, 2, c);
    R(a.x - 1, a.y - 12, 2, 8, c); R(a.x - 1, a.y + 5, 2, 8, c);
    R(a.x - 1, a.y - 1, 2, 2, c);
  }

  // 포수 미트 + 공
  const pitchOn = S.phase === 'pitch' && S.pitch;
  const u = pitchOn ? S.pitch.t / S.pitch.dur : 0;
  if (pitchOn && u > 0.55) {
    const m = mapZ(S.mitt);
    ellipse(m.x, m.y + 2, 11, 10, '#7b4a1e'); ellipse(m.x, m.y + 1, 6, 5, '#5d3714');
  }
  if (pitchOn && !S.impact) { const b = bigBallPos(S.pitch); drawBigBall(b.x, b.y, b.r); }

  // 타격 순간: 번쩍 + 공이 날아감
  if (S.impact) {
    const t = S.impact.t, ix = S.impact.x, iy = S.impact.y;
    if (t < 0.09) { ellipse(ix, iy, 16, 16, '#fff6c4'); ellipse(ix, iy, 10, 10, '#ffffff'); }
    const bt = S.impact.bunt;
    const bx = ix + S.impact.dir * (bt ? 60 : 320) * t, by = bt ? iy + 160 * t : iy - 420 * t;
    drawBigBall(bx, by, Math.max(1, 7 - t * 20));
    txt(bt ? '툭!' : '딱!', ix + 18, iy - 34, { size: 24, color: '#ffd23f', thick: 2 });
  }
}

function render() {
  G = ctx;
  ctx.imageSmoothingEnabled = false;
  const close = isClose();
  if (close !== S.lastView) { S.cut = 0.12; S.lastView = close; }
  const cam = !close && S.cam && S.cam.z > 1.01;
  if (cam) { G.save(); G.translate(W / 2, HH / 2); G.scale(S.cam.z, S.cam.z); G.translate(-S.cam.x, -S.cam.y); }
  if (close) renderClose(); else renderWide();

  for (const p of S.particles) if (!(p.delay > 0)) R(p.x, p.y, 2, 2, p.c);
  if (!close) for (const b of S.bubbles) drawBubble(b);
  if (cam) G.restore();
  drawHUD();
  if (S.var) drawVAR(); else if (S.cs) drawCaught(); else drawMsg();
  if (S.cut > 0) { G.fillStyle = `rgba(0,0,0,${Math.min(1, S.cut / 0.12)})`; G.fillRect(0, 0, W, HH); }
  drawNetWait();
}

function renderWide() {
  ctx.drawImage(bg, 0, 0);

  // 관중
  for (const f of S.fans) if (!f.hidden) drawFan(f);
  for (const s of ['L', 'R']) { drawBanner(s); drawLeader(s); }

  const fieldT = S.screen === 'play' ? fieldTeam() : S.opp;
  const batT = S.screen === 'play' ? batTeam() : S.my;

  if (!S.brawl) drawDugoutPlayers();
  // 수비수 / 주자 (y 순서로)
  const actors = [];
  if (S.brawl) for (const p of S.brawl.people) actors.push({ y: p.y, draw: () => drawBrawlPerson(p) });
  else {
  for (const f of S.fielders) if (!(f.role === 'P' && (pitcherIdle() || S.pchg))) actors.push({ y: f.y, draw: () => drawFielder(f, fieldT) });
  if (S.pchg) pushPitchChangeActors(actors);
  if (S.hrCele || S.wo) pushCeleActors(actors);
  for (const r of S.runners) {
    const vp = r.pos + (r.lead || 0);
    const seg = Math.min(3, Math.floor(vp)), fr = vp - seg;
    const a = BASES[seg], b = BASES[seg + 1];
    const x = lerp(a.x, b.x, fr) + 3, y = lerp(a.y, b.y, fr) + 1;
    const slide = r.stealing && r.target - r.pos < 0.3;
    if (r.returning) actors.push({ y, draw: () => drawSlider(x, y, batT, Math.sign(a.x - b.x) || 1) }); // 견제에 헤드퍼스트 귀루
    else if (slide) actors.push({ y, draw: () => drawSlider(x, y, batT, Math.sign(b.x - a.x) || -1) });
    else if ((r.lead || 0) > 0.025 && r.pos >= r.target) actors.push({ y, draw: () => smallPlayer(x, y, batT, { helmet: true, lead: true, big: r.leadBig }) });
    else actors.push({ y, draw: () => smallPlayer(x, y, batT, { helmet: true, running: r.pos < r.target }) });
  }
  if (S.batterRunner) {
    const x = lerp(HP.x, B1.x, S.batterRunner.pos) + 3, y = lerp(HP.y, B1.y, S.batterRunner.pos) + 1;
    actors.push({ y, draw: () => smallPlayer(x, y, batT, { helmet: true, running: true }) });
  }
  }
  if (S.bump) actors.push({ y: S.bump.y, draw: () => drawBaseUmp(S.bump.x, S.bump.y, S.bump.call, S.bump.t) });
  actors.sort((a, b) => a.y - b.y).forEach((a) => a.draw());
  if (S.pchg) drawCoachBubble();

  if (S.brawl) drawBrawlFx();
  else if (pitcherIdle()) drawPitcher(fieldT, S.screen === 'attract' ? Math.min(1, S.pitcherP) : S.pitcherP);

  // 스트라이크 존 & 조준점
  const showZone = S.screen === 'play' && ['between', 'windup', 'pitch', 'aim'].includes(S.phase);
  if (showZone) {
    G.fillStyle = 'rgba(255,255,255,0.35)';
    G.fillRect(ZONE.x0, ZONE.y0, ZONE.x1 - ZONE.x0 + 1, 1); G.fillRect(ZONE.x0, ZONE.y1, ZONE.x1 - ZONE.x0 + 1, 1);
    G.fillRect(ZONE.x0, ZONE.y0, 1, ZONE.y1 - ZONE.y0); G.fillRect(ZONE.x1, ZONE.y0, 1, ZONE.y1 - ZONE.y0);
  }

  if (S.batterVisible) drawBatter(batT);
  if (!S.brawl) { drawCatcher(fieldT); drawUmpire(); }

  if (S.phase === 'aim' && localPitches()) {
    const a = aimPos();
    const ok = inZone(a);
    const c = ok ? '#ffd23f' : '#ff5d5d';
    R(a.x - 4, a.y, 3, 1, c); R(a.x + 2, a.y, 3, 1, c); R(a.x, a.y - 4, 1, 3, c); R(a.x, a.y + 2, 1, 3, c);
  }

  // 공
  if (S.phase === 'pitch' && S.ballNow) {
    const b = S.ballNow;
    ellipse(b.x, b.y, Math.round(b.r), Math.round(b.r), '#ffffff');
    if (b.r > 1.5) R(b.x - 1, b.y, 1, 1, '#e94f37');
  } else if (S.ball) {
    if (S.ball.sx !== undefined) { G.fillStyle = 'rgba(0,0,0,0.35)'; G.fillRect(Math.round(S.ball.sx) - 1, Math.round(S.ball.sy), 3, 1); }
    const r = S.ball.r ?? 1.5;
    ellipse(S.ball.x, S.ball.y, Math.max(1, Math.round(r)), Math.max(1, Math.round(r)), '#ffffff');
  }

}

function drawMsg() {
  if (S.msg) {
    const m = S.msg;
    const pop = Math.min(1, m.t * 8);
    const y = 96 - (1 - pop) * 6;
    if (m.big) txt(m.text, W / 2, y, { size: 24, color: m.color, thick: 2 });
    else txt(m.text, W / 2, y + 6, { size: 16, color: m.color, thick: 1 });
    if (m.sub) txt(m.sub, W / 2, y + 30, { size: 12, color: '#ffffff' });
  }
}

function dots(x, y, n, on, color) {
  for (let i = 0; i < n; i++) { R(x + i * 7, y, 5, 5, '#111111'); R(x + i * 7 + 1, y + 1, 3, 3, i < on ? color : '#3a3a3a'); }
}

function drawHUD() {
  // 중앙 전광판
  const x0 = 128, y0 = 3;
  R(x0, y0, 144, 38, '#0c0c14'); R(x0, y0, 144, 1, '#ffd23f'); R(x0, y0 + 37, 144, 1, '#ffd23f');
  R(x0, y0, 1, 38, '#ffd23f'); R(x0 + 143, y0, 1, 38, '#ffd23f');
  const cols = Array.from({ length: INNINGS }, (_, i) => 184 + i * 13);
  const off = Math.max(0, (S.inning || 1) - INNINGS); // 연장전이면 최근 5이닝만
  cols.forEach((cx, i) => txt(String(i + 1 + off), cx, y0 + 3, { size: 10, font: 'Galmuri9', color: '#9ad1ff', outline: false }));
  txt('R', 256, y0 + 3, { size: 10, font: 'Galmuri9', color: '#ff8c8c', outline: false });
  const rows = [['opp', S.opp], ['my', S.my]];
  rows.forEach(([k, t], i) => {
    const y = y0 + 14 + i * 11;
    const active = S.screen === 'play' && batKey() === k;
    R(x0 + 3, y + 1, 3, 8, t.main);
    txt((active ? '▶' : ' ') + t.abbr, x0 + 8, y, { size: 10, font: 'Galmuri9', align: 'left', color: active ? '#ffd23f' : '#ffffff', outline: false });
    for (let n = 0; n < INNINGS; n++) {
      const v = S.line[k][n + off];
      txt(v === undefined ? '-' : String(v), cols[n], y, { size: 10, font: 'Galmuri9', color: '#ffffff', outline: false });
    }
    txt(String(S.score[k]), 256, y, { size: 10, font: 'Galmuri9', color: '#ffd23f', outline: false });
  });

  if (S.screen !== 'play') return;
  // 전광판 아래: 지금 타석의 타자
  const cb = curBatter();
  if (cb && !isClose()) {
    R(x0, y0 + 39, 144, 12, 'rgba(12,12,20,0.85)');
    const tag = cb.traits.map((t) => TRAIT_SHORT[t]).join('·');
    txt(`${batterLabel(cb, true)}${tag ? '  ' : ''}`, x0 + 5, y0 + 40, { size: 10, font: 'Galmuri9', color: '#ffffff', align: 'left', outline: false });
    if (tag) txt(tag, x0 + 139, y0 + 40, { size: 10, font: 'Galmuri9', color: TRAIT_COLOR[cb.traits[0]], align: 'right', outline: false });
  }
  // 왼쪽: 이닝 & 카운트
  R(3, 3, 64, 38, 'rgba(12,12,20,0.85)');
  txt(`${S.inning}회${S.half === 'top' ? '초 ▲' : '말 ▼'}`, 35, 5, { size: 10, font: 'Galmuri9', color: '#ffffff', outline: false });
  txt('B', 8, 16, { size: 8, font: 'Galmuri7', color: '#7ee081', outline: false, align: 'left' }); dots(16, 17, 3, S.balls, '#7ee081');
  txt('S', 8, 24, { size: 8, font: 'Galmuri7', color: '#ffd23f', outline: false, align: 'left' }); dots(16, 25, 2, S.strikes, '#ffd23f');
  txt('O', 8, 32, { size: 8, font: 'Galmuri7', color: '#ff6b6b', outline: false, align: 'left' }); dots(16, 33, 2, S.outs, '#ff6b6b');
  // 주자 상황 (다이아몬드)
  const occ = (b) => S.runners.some((r) => r.pos === r.target && r.base === b);
  const dm = (x, y, on) => { const c = on ? '#ffd23f' : '#55597a'; R(x - 2, y, 5, 1, c); R(x, y - 2, 1, 5, c); R(x - 1, y - 1, 3, 3, c); };
  dm(55, 22, occ(2)); dm(61, 28, occ(1)); dm(49, 28, occ(3));
  drawPitcherHUD();
  // 오른쪽: 상황 안내
  R(W - 79, 3, 76, 38, 'rgba(12,12,20,0.85)');
  txt(localBats() ? '⚾ 공격' : '🧤 수비', W - 41, 5, { size: 10, font: 'Galmuri9', color: localBats() ? '#ff8c8c' : '#9ad1ff', outline: false });
  const line2 = S.phase === 'aim' ? (localPitches() ? `구종: ${PITCH_NAMES[S.pitchType]}` : '투수 준비 중…') : S.info;
  txt(line2 || '', W - 41, 17, { size: 10, font: 'Galmuri9', color: '#ffffff', outline: false });
  const hint = S.phase === 'aim' ? '클릭=투구' : humanBats() ? (S.bunt ? '번트 자세!' : S.stealReq || S.steal ? '도루 준비!' : 'B번트 S도루') : '';
  txt(hint, W - 41, 29, { size: 10, font: 'Galmuri9', color: '#a5a9c9', outline: false });
}

// ================= UI (오버레이) =================
const $ = (id) => document.getElementById(id);
let selected = 0;
// --- 라인업 설정 화면
let myLineup = loadLineup();
function buildLineupUI() {
  const box = $('lineup-rows');
  box.innerHTML = '';
  myLineup.forEach((p, i) => {
    const row = document.createElement('div');
    row.className = 'lu-row';
    const num = document.createElement('span');
    num.className = 'lu-num'; num.textContent = `${i + 1}번`;
    const sel = document.createElement('select');
    sel.className = 'lu-pos';
    for (const k of POS) { const o = document.createElement('option'); o.value = k; o.textContent = POS_NAME[k]; if (k === p.pos) o.selected = true; sel.appendChild(o); }
    sel.onchange = () => {
      // 포지션은 한 명씩: 이미 쓰는 타자와 서로 바꿈
      const other = myLineup.find((x, j) => j !== i && x.pos === sel.value);
      if (other) other.pos = p.pos;
      p.pos = sel.value;
      for (const x of myLineup) if (x.pos === 'DH') x.traits = x.traits.filter((t) => t !== 'def');
      saveLineup(myLineup); buildLineupUI();
    };
    row.append(num, sel);
    for (const [k, name] of Object.entries(TRAITS)) {
      const b = document.createElement('button');
      const on = p.traits.includes(k);
      b.className = 'lu-trait' + (on ? ' on' : '');
      if (k === 'def' && p.pos === 'DH') { b.disabled = true; b.title = '지명타자는 수비를 하지 않아요'; }
      b.style.setProperty('--tc', TRAIT_COLOR[k]);
      b.textContent = name;
      b.onclick = () => {
        if (on) p.traits = p.traits.filter((t) => t !== k);
        else { if (p.traits.length >= MAX_TRAITS) p.traits.shift(); p.traits.push(k); }
        saveLineup(myLineup); buildLineupUI();
      };
      row.appendChild(b);
    }
    box.appendChild(row);
  });
}
function openLineup() {
  sfx.init();
  if (!S.tourMatch) S.my = myTeamFromUI();
  $('lineup-team').textContent = S.my.name;
  buildLineupUI();
  $('title').classList.add('hidden');
  $('lineup').classList.remove('hidden');
}
function lineupText(roster) {
  return roster.map((p) => `<li><b>${p.num}</b> ${POS_NAME[p.pos]}${p.traits.length ? ' · ' + p.traits.map((t) => `<i style="color:${TRAIT_COLOR[t]}">${TRAITS[t]}</i>`).join(' ') : ''}</li>`).join('');
}


function buildTeamGrid() {
  const grid = $('team-grid');
  grid.innerHTML = '';
  TEAMS.forEach((t, i) => {
    const b = document.createElement('button');
    b.className = 'team' + (i === selected ? ' selected' : '');
    b.style.setProperty('--main', t.main);
    b.style.setProperty('--accent', t.accent);
    b.textContent = t.name;
    b.onclick = () => { selected = i; buildTeamGrid(); buildCustomColors(); setDecor(); };
    grid.appendChild(b);
  });
}

// ===== 직접 입력 팀 색깔 (KBO 10개 구단 색 위주) =====
const CUSTOM_MAINS = [
  ['#d2232a', 'KIA 레드'], ['#1e376f', 'KIA 네이비'], ['#0f4f9e', '삼성 블루'], ['#be0737', 'LG 레드'], ['#1d1d1b', 'LG 블랙'],
  ['#131230', '두산 네이비'], ['#ed1c24', '두산 레드'], ['#ec090a', 'KT 레드'], ['#231f20', 'KT 블랙'], ['#ce0e2d', 'SSG 레드'],
  ['#002857', '롯데 네이비'], ['#dd0230', '롯데 레드'], ['#f37321', '한화 오렌지'], ['#1e467d', 'NC 블루'], ['#061d3e', 'NC 네이비'],
  ['#820024', '키움 버건디'], ['#706f6f', 'LG 그레이'], ['#444444', 'KT 그레이'], ['#2f7d32', '초록'], ['#6a3fb5', '보라'],
];
const CUSTOM_ACCENTS = [
  ['#ffffff', '화이트'], ['#c79f7b', 'NC 골드'], ['#cacaca', '키움 그레이'], ['#c1c1c1', '삼성 그레이'], ['#f18000', 'SK 오렌지'],
  ['#f37321', '한화 오렌지'], ['#ed1c24', '두산 레드'], ['#d2232a', 'KIA 레드'], ['#dd0230', '롯데 레드'], ['#e30021', 'SK 레드'],
  ['#0f4f9e', '삼성 블루'], ['#1e467d', 'NC 블루'], ['#1e376f', 'KIA 네이비'], ['#131230', '두산 네이비'], ['#820024', '키움 버건디'],
  ['#706f6f', 'LG 그레이'], ['#000000', '블랙'], ['#ffd23f', '노랑'], ['#3de0ff', '하늘'], ['#7cfc8a', '연두'],
];
// 우리 팀(my) / 상대 팀(opp) 입력칸과 색 고르기
const CC = {
  my: { input: 'custom-name', box: 'custom-colors', main: 'cc-main', accent: 'cc-accent', pv: 'cc-preview', store: 'pb_custom_color', ph: '우리 팀' },
  opp: { input: 'opp-name', box: 'opp-colors', main: 'opp-main', accent: 'opp-accent', pv: 'opp-preview', store: 'pb_opp_color', ph: '상대 팀' },
};
const ccColor = {};
for (const side of ['my', 'opp']) {
  ccColor[side] = null; // 아직 안 고르면 기본 팀 색
  try {
    const v = JSON.parse(localStorage.getItem(CC[side].store) || 'null');
    if (v && CUSTOM_MAINS.some(([c]) => c === v.main) && CUSTOM_ACCENTS.some(([c]) => c === v.accent)) ccColor[side] = v;
  } catch (e) { /* 무시 */ }
}
const typedName = (side) => $(CC[side].input).value.trim().replace(/\s+/g, ' ');
function customName() { return typedName('my'); }
// 배경 장식용 기본 상대 팀 (우리 팀과 메인 색이 겹치지 않게)
function decorOpp(myMain) {
  const a = TEAMS[(selected + 1) % TEAMS.length];
  return a.main === myMain ? TEAMS[(selected + 2) % TEAMS.length] : a;
}
function effectiveColor(side) {
  if (ccColor[side]) return ccColor[side];
  const t = side === 'my' ? TEAMS[selected] : decorOpp(effectiveColor('my').main);
  return { main: t.main, accent: t.accent };
}
function effectiveCustomColor() { return effectiveColor('my'); }
function buildCustomColors() {
  for (const side of ['my', 'opp']) {
    const c = CC[side], name = typedName(side);
    $(c.box).classList.toggle('hidden', !name);
    const cur = effectiveColor(side);
    const fill = (boxId, list, key) => {
      const box = $(boxId);
      box.innerHTML = '';
      list.forEach(([col, label]) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (cur[key] === col ? ' on' : '');
        b.style.setProperty('--c', col);
        b.title = label;
        b.onclick = () => {
          ccColor[side] = { ...effectiveColor(side), [key]: col };
          try { localStorage.setItem(c.store, JSON.stringify(ccColor[side])); } catch (e) { /* 무시 */ }
          buildCustomColors(); setDecor();
        };
        box.appendChild(b);
      });
    };
    fill(c.main, CUSTOM_MAINS, 'main');
    fill(c.accent, CUSTOM_ACCENTS, 'accent');
    const pv = $(c.pv);
    pv.textContent = name || c.ph;
    pv.style.setProperty('--main', cur.main);
    pv.style.setProperty('--accent', cur.accent);
  }
}

function myTeamFromUI() {
  const base = TEAMS[selected];
  const custom = typedName('my');
  if (!custom) return { ...base };
  return { ...base, ...effectiveColor('my'), name: custom, abbr: short2(custom) };
}
// 상대 팀 이름을 적었으면 그 이름·색, 비워 두면 다른 팀 중 랜덤 (random=false면 장식용 고정 팀)
function oppTeamFromUI(my, random) {
  const custom = typedName('opp');
  if (custom) return { ...effectiveColor('opp'), name: custom, abbr: short2(custom) };
  return random ? chooseOpponent(my) : { ...decorOpp(my.main) };
}

function chooseOpponent(my) {
  const pool = TEAMS.filter((t, i) => i !== selected && t.name !== my.name);
  const diff = pool.filter((t) => t.main !== my.main); // 같은 색 팀끼리 붙지 않게
  return { ...pick(diff.length ? diff : pool) };
}

function setDecor() {
  S.my = myTeamFromUI();
  S.opp = oppTeamFromUI(S.my, false);
  renderBackground(); genFans();
}

async function loadRecords() {
  const list = $('record-list');
  $('my-code').textContent = playerCode();
  if (!dbEnabled) { list.innerHTML = '<li class="muted">기록 저장소(Supabase)가 설정되지 않았어요</li>'; return; }
  try {
    const rows = await fetchRecent(8);
    list.innerHTML = '';
    if (!rows.length) { list.innerHTML = '<li class="muted">아직 이 기록 코드로 한 경기가 없어요. 첫 경기를 해보세요!</li>'; return; }
    for (const r of rows) {
      const li = document.createElement('li');
      const d = new Date(r.created_at);
      const label = { win: '승', lose: '패', draw: '무' }[r.result];
      li.className = r.result;
      li.textContent = `${d.getMonth() + 1}/${d.getDate()} ${r.my_team} ${r.my_score} : ${r.opp_score} ${r.opponent}  [${label}]`;
      list.appendChild(li);
    }
  } catch (e) {
    list.innerHTML = '<li class="muted">기록을 불러오지 못했어요</li>';
  }
}

function beginMatch(keepTeam) {
  sfx.init();
  clearLive();
  if (!keepTeam) S.my = myTeamFromUI();
  if (S.tourMatch) {
    const me = tourMe(), m = S.tourMatch;
    S.my = { ...T.teams[me] }; S.opp = { ...T.teams[m.a === me ? m.b : m.a] };
  } else if (S.online && N.peer) { S.lvl = 0; S.opp = peerTeam(S.my); }
  else { S.lvl = 0; S.opp = oppTeamFromUI(S.my, true); }
  $('intro-note').textContent = S.tourMatch
    ? `🏆 토너먼트 ${ROUND_NAMES[T.rounds.length - 1]} · 5이닝(동점이면 연장) · 난이도 ${'★'.repeat(S.lvl + 1)}`
    : S.online ? `🌐 온라인 대전 · 내 팀 ${S.my.abbr} = 홈(1루) · 초: 내가 투구 / 말: 내가 타격`
    : '5이닝 경기 · 초: 내가 투구 / 말: 내가 타격';
  S.roster = { my: makeRoster(myLineup), opp: makeRoster(S.online && N.peer ? N.peer.lineup : randomLineup()) };
  if (S.online) { N.inGame = true; N.snapAcc = 0; N.staticAcc = 9; room?.send({ t: 'start', my: S.my, opp: S.opp, roster: S.roster }); }
  $('intro-lu-away').innerHTML = lineupText(S.roster.opp); $('intro-lu-home').innerHTML = lineupText(S.roster.my);
  renderBackground(); genFans();
  $('title').classList.add('hidden'); $('end').classList.add('hidden'); $('lineup').classList.add('hidden'); $('online').classList.add('hidden');
  $('intro-away').textContent = S.opp.name; $('intro-home').textContent = S.my.name;
  $('intro').classList.remove('hidden');
  S.screen = 'intro';
  S.line = { my: [], opp: [] }; S.score = { my: 0, opp: 0 };
  excite('L', 1, `${S.opp.abbr} 파이팅!`);
  for (const t of [S.my, S.opp]) sfx.preloadChants(chantKey(t), !!teamPrefix(t) && PFX_ABBRS.includes(t.abbr));
  S.chantQ = null;
  setTimeout(() => chant('R', 'fight'), 700); // 경기 시작 전 홈 응원석 구호
  setTimeout(() => chant('L', 'best'), 3200); // 이어서 원정 응원석도
  S.chantT = rand(9, 13);
  sfx.charge();
  setTimeout(() => { $('intro').classList.add('hidden'); startGame(); }, 4200);
}

async function finishGame() {
  S.screen = 'end';
  clearLive();
  updateControls();
  const { my, opp } = S.score;
  const result = my > opp ? 'win' : my < opp ? 'lose' : 'draw';
  $('end-title').textContent = { win: '🏆 승리!', lose: '패배…', draw: '무승부' }[result];
  if (S.online) {
    N.inGame = false;
    room?.send({ t: 'end', score: S.score, line: S.line, stats: S.stats, staff: S.staff, pIdx: S.pIdx, roster: S.roster });
  }
  showMVP();
  if (!S.online) addCareer(result);
  const inTour = !!S.tourMatch;
  if (inTour) {
    const roundName = ROUND_NAMES[T.rounds.length - 1];
    tourRecord(my, opp);
    S.tourMatch = null;
    $('end-title').textContent = T.champion === tourMe() ? '🏆🏆 토너먼트 우승!!' : result === 'win' ? `🏆 ${roundName} 승리! 다음 라운드 진출` : `패배… ${roundName}에서 탈락`;
  }
  $('tour-next-btn').classList.toggle('hidden', !inTour);
  $('again-btn').classList.toggle('hidden', inTour);
  $('tour-try-btn').classList.toggle('hidden', inTour);
  endButtons();
  $('end-score').textContent = `${S.my.name} ${my} : ${opp} ${S.opp.name}`;
  $('end').classList.remove('hidden');
  if (result === 'win') { excite('R', 1.6, '우승이다!!'); fireworks(200, 60); sfx.fanfare(); }
  else if (result === 'lose') excite('L', 1.6, '이겼다!!');
  const save = $('end-save');
  if (S.online) { save.textContent = '온라인 대전은 기록에 저장하지 않아요'; return; }
  if (!dbEnabled) { save.textContent = '(기록 저장소 미설정)'; return; }
  save.textContent = '기록 저장 중…';
  try {
    await saveGame({ my_team: S.my.name.slice(0, 20), opponent: S.opp.name.slice(0, 20), my_score: my, opp_score: opp, result });
    save.textContent = '✅ 경기 기록이 저장됐어요';
  } catch (e) {
    save.textContent = '기록 저장에 실패했어요';
  }
}

// ================= 경기 도중 저장 / 이어하기 =================
// 투구 직전마다 이닝·점수·아웃·볼카운트·주자·타순·라인업을 저장. 다시 들어오면 그 투구 직전부터 이어서.
const LIVE_KEY = 'pb_live';
function saveLive() {
  if (S.screen !== 'play' || S.brawl || S.pchg || S.online) return;
  const L = {
    v: 1, at: Date.now(), tour: !!S.tourMatch, lvl: S.lvl || 0,
    my: S.my, opp: S.opp, inning: S.inning, half: S.half, outs: S.outs, balls: S.balls, strikes: S.strikes,
    score: S.score, line: S.line, order: S.order, roster: S.roster, defense: S.defense, hbpCount: S.hbpCount || 0,
    staff: S.staff, pIdx: S.pIdx, stats: S.stats,
    runners: S.runners.map((r) => ({ base: r.base, spd: r.spd, k: r.team === S.my ? 'my' : 'opp' })),
  };
  try { localStorage.setItem(LIVE_KEY, JSON.stringify(L)); } catch (e) { /* 저장 불가 환경 */ }
}
function loadLive() {
  try {
    const L = JSON.parse(localStorage.getItem(LIVE_KEY) || 'null');
    if (L && L.v === 1 && L.my && L.opp && L.roster && L.score) return L;
  } catch (e) { /* 무시 */ }
  return null;
}
function clearLive() { try { localStorage.removeItem(LIVE_KEY); } catch (e) { /* 무시 */ } }
function liveSummary(L) {
  const bases = L.runners.map((r) => r.base).sort().join('·');
  return `${L.inning}회${L.half === 'top' ? '초' : '말'} ${L.my.abbr} ${L.score.my} : ${L.score.opp} ${L.opp.abbr} · ${L.outs}아웃${bases ? ` · 주자 ${bases}루` : ''}`;
}
function resumeLive(L) {
  sfx.init();
  for (const id of ['title', 'end', 'tour', 'resume', 'lineup', 'intro']) $(id).classList.add('hidden');
  S.tourMatch = L.tour && T && T.champion === null ? tourMyMatch() : null;
  S.lvl = S.tourMatch ? L.lvl : 0;
  S.my = L.my; S.opp = L.opp;
  S.inning = L.inning; S.half = L.half; S.score = { ...L.score };
  S.line = { my: [], opp: [] };
  S.hbpCount = L.hbpCount; S.brawl = null; S.brawlPending = false;
  S.history = []; S.pendingEnd = false; S.particles = []; S.bubbles = [];
  S.roster = L.roster; S.order = { ...L.order }; S.paDone = false; S.defense = L.defense;
  S.staff = L.staff || { my: makeStaff(), opp: makeStaff() }; S.pIdx = L.pIdx || { my: 0, opp: 0 };
  S.stats = L.stats || newStats(); S.online = null; S.paWalk = false; S.hrCele = null; S.wo = null; S.pchg = null;
  renderBackground(); genFans();
  makeFielders();
  S.screen = 'play';
  startHalf();
  // startHalf가 초기화한 것을 저장된 상태로 되돌림
  S.line = { my: [...L.line.my], opp: [...L.line.opp] };
  S.outs = L.outs; S.balls = L.balls; S.strikes = L.strikes;
  S.runners = L.runners.map((r) => ({ base: r.base, pos: r.base, target: r.base, team: r.k === 'my' ? S.my : S.opp, spd: r.spd }));
  S.batterSpd = curBatter()?.spd ?? rollSpeed();
  showMsg('이어서!', liveSummary(L), { dur: 2.2 });
  for (const t of [S.my, S.opp]) sfx.preloadChants(chantKey(t), !!teamPrefix(t) && PFX_ABBRS.includes(t.abbr));
  S.chantQ = null; S.chantT = rand(5, 9);
  setTimeout(() => chant(sideOf(batKey()), 'go'), 900);
  updateControls();
}

// ================= 토너먼트 (내 팀 포함 10팀) =================
// 와일드카드(4팀 → 2팀, 6팀 부전승) → 8강 → 4강 → 결승. 내 경기만 직접 하고 나머지는 자동 진행.
// 라운드마다 난이도(S.lvl)가 올라감. 경기 사이마다 localStorage에 저장해 나갔다 와도 이어서 진행.
const TOUR_KEY = 'pb_tour';
const ROUND_NAMES = ['와일드카드', '8강', '4강', '결승'];
const NAME_PRE = CHANT_ABBRS.slice(10, 30); // 떼창 음원이 있는 두 글자 앞말
const NAME_POST = ['호랑이단', '곰돌이스', '늑대스', '상어즈', '매스', '고래스', '표범스', '독수리단', '사자단', '부엉이스', '코뿔소스', '치타스', '펭귄즈', '코끼리스', '여우들', '거북이스', '용사들', '해적단'];
let T = null; // 진행 중인 토너먼트
let tourDefaults = []; // 설정 화면의 상대 9팀 (기본 색)

function tourLoad() {
  try {
    const v = JSON.parse(localStorage.getItem(TOUR_KEY) || 'null');
    if (v && v.v === 1 && Array.isArray(v.teams) && v.teams.length === 10 && Array.isArray(v.rounds)) return v;
  } catch (e) { /* 무시 */ }
  return null;
}
function tourSave() { try { localStorage.setItem(TOUR_KEY, JSON.stringify(T)); } catch (e) { /* 저장 불가 환경 */ } }
function tourClear() { T = null; try { localStorage.removeItem(TOUR_KEY); } catch (e) { /* 무시 */ } }
const tourMe = () => T.teams.findIndex((t) => t.me);
const tourCurRound = () => T.rounds[T.rounds.length - 1];
const tourMyMatch = () => (T && !T.champion ? tourCurRound().find((m) => m.w === null && (m.a === tourMe() || m.b === tourMe())) : null);
function tourEliminated() {
  const me = tourMe();
  return T.rounds.some((r) => r.some((m) => m.w !== null && (m.a === me || m.b === me) && m.w !== me));
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// 컴퓨터끼리 경기: 팀 전력(pw)에 따라 점수를 뽑고, 동점이면 연장에서 한 점
function simMatch(m) {
  const runs = (pw) => Math.max(0, Math.round(rand(0, 6.5) * pw - 0.6));
  let ra = runs(T.teams[m.a].pw), rb = runs(T.teams[m.b].pw);
  if (ra === rb) { if (Math.random() < T.teams[m.a].pw / (T.teams[m.a].pw + T.teams[m.b].pw)) ra++; else rb++; }
  m.s = [ra, rb]; m.w = ra > rb ? m.a : m.b;
}
// 내 경기가 아닌 경기는 자동 진행, 라운드가 끝나면 다음 라운드 대진을 만든다
function tourAdvance() {
  const me = tourMe();
  for (;;) {
    const cur = tourCurRound();
    // 내 경기가 남아 있으면 다른 경기 결과는 내 경기 뒤에 공개
    if (cur.some((m) => m.w === null && (m.a === me || m.b === me))) return;
    for (const m of cur) if (m.w === null) simMatch(m);
    if (cur.some((m) => m.w === null)) return; // 내 경기를 기다림
    const winners = cur.map((m) => m.w);
    if (cur.length === 1) { T.champion = winners[0]; return; }
    const entrants = T.rounds.length === 1 ? [...T.byes, ...winners] : winners;
    const next = [];
    for (let i = 0; i < entrants.length; i += 2) next.push({ a: entrants[i], b: entrants[i + 1], w: null, s: null });
    T.rounds.push(next);
  }
}

// --- 설정 화면
function tourTeamChip(t) { return `<span class="tour-chip" style="--main:${t.main};--accent:${t.accent}"></span>`; }
function openTourSetup() {
  sfx.init();
  const my = myTeamFromUI();
  tourDefaults = TEAMS.filter((t, i) => i !== selected);
  $('tour-me').innerHTML = `${tourTeamChip(my)} 내 팀: <b>${escapeHtml(my.name)}</b>`;
  const box = $('tour-teams');
  box.innerHTML = '';
  tourDefaults.forEach((t, i) => {
    const row = document.createElement('label');
    row.className = 'tour-row';
    row.innerHTML = `${tourTeamChip(t)}<input maxlength="12" data-i="${i}" value="${escapeHtml(t.name)}" />`;
    box.appendChild(row);
  });
  showTourPart('setup');
}
function randomTeamName(used) {
  for (let k = 0; k < 80; k++) {
    const pre = pick(NAME_PRE), post = pick(NAME_POST), n = `${pre} ${post}`;
    if (!used.has(pre) && !used.has(post)) { used.add(pre); used.add(post); return n; } // 앞말·뒷말 모두 겹치지 않게
  }
  return `${pick(NAME_PRE)} ${pick(NAME_POST)}`;
}
function tourRandomNames() {
  const used = new Set([myTeamFromUI().name]);
  const abbrs = new Set([myTeamFromUI().abbr]);
  document.querySelectorAll('#tour-teams input').forEach((inp) => {
    let n;
    for (let k = 0; k < 50; k++) { n = randomTeamName(used); if (!abbrs.has(short2(n))) break; }
    used.add(n); abbrs.add(short2(n)); inp.value = n;
  });
}
function tourStart() {
  const my = { ...myTeamFromUI(), me: true, pw: 1 };
  const others = [...document.querySelectorAll('#tour-teams input')].map((inp, i) => {
    const base = tourDefaults[i];
    const name = inp.value.trim().replace(/\s+/g, ' ') || base.name;
    return { name, abbr: short2(name), main: base.main, accent: base.accent, pw: rand(0.85, 1.15) };
  });
  const teams = [my, ...others];
  const order = shuffle([...teams.keys()]);
  T = {
    v: 1, teams,
    rounds: [[{ a: order[0], b: order[1], w: null, s: null }, { a: order[2], b: order[3], w: null, s: null }]],
    byes: order.slice(4), champion: null, inMatch: false,
  };
  tourAdvance();
  tourSave();
  showTourBoard();
}

// --- 대진표 화면
function showTourPart(part) {
  $('title').classList.add('hidden'); $('end').classList.add('hidden'); $('lineup').classList.add('hidden'); $('resume').classList.add('hidden');
  $('tour').classList.remove('hidden');
  $('tour-setup').classList.toggle('hidden', part !== 'setup');
  $('tour-board').classList.toggle('hidden', part !== 'board');
}
function tourTeamLine(i, m) {
  const t = T.teams[i];
  const cls = ['t-team'];
  if (m.w !== null) cls.push(m.w === i ? 'win' : 'lose');
  if (t.me) cls.push('me');
  const sc = m.s ? `<b>${m.a === i ? m.s[0] : m.s[1]}</b>` : '';
  return `<div class="${cls.join(' ')}">${tourTeamChip(t)}${escapeHtml(t.name)}${t.me ? ' (나)' : ''}${sc}</div>`;
}
function showTourBoard() {
  showTourPart('board');
  const me = tourMe();
  let html = '';
  T.rounds.forEach((r, ri) => {
    html += `<div class="t-col"><h3>${ROUND_NAMES[ri]}</h3>`;
    for (const m of r) html += `<div class="t-match${m.a === me || m.b === me ? ' mine' : ''}">${tourTeamLine(m.a, m)}${tourTeamLine(m.b, m)}</div>`;
    if (ri === 0) html += `<div class="t-bye">부전승: ${T.byes.map((i) => escapeHtml(T.teams[i].name) + (T.teams[i].me ? ' (나)' : '')).join(', ')}</div>`;
    html += '</div>';
  });
  if (T.champion !== null) html += `<div class="t-col"><h3>우승</h3><div class="t-champ">🏆<br>${tourTeamChip(T.teams[T.champion])} ${escapeHtml(T.teams[T.champion].name)}</div></div>`;
  $('tour-bracket').innerHTML = html;
  const mm = tourMyMatch();
  let status;
  if (T.champion === me) status = '🏆🏆 우승!! 우리 팀이 10팀 중 1등이에요!';
  else if (T.champion !== null) status = tourEliminated() ? `토너먼트 종료 · 우승: ${T.teams[T.champion].name}` : `우승: ${T.teams[T.champion].name}`;
  else if (mm) {
    const opp = T.teams[mm.a === me ? mm.b : mm.a];
    status = `다음 경기: ${ROUND_NAMES[T.rounds.length - 1]} · vs ${opp.name} (난이도 ${'★'.repeat(T.rounds.length)}${'☆'.repeat(4 - T.rounds.length)})`;
  } else status = '';
  $('tour-status').textContent = status;
  $('tour-play').textContent = mm ? '다음 경기 ▶' : '새 토너먼트';
}
function tourPlayNext() {
  S.online = null;
  const mm = tourMyMatch();
  if (!mm) { tourClear(); return openTourSetup(); }
  const me = tourMe();
  S.tourMatch = mm;
  S.lvl = T.rounds.length - 1;
  S.my = { ...T.teams[me] };
  S.opp = { ...T.teams[mm.a === me ? mm.b : mm.a] };
  T.inMatch = true; tourSave();
  $('tour').classList.add('hidden');
  openLineup();
}
// 내 경기 결과 반영 (finishGame에서 호출)
function tourRecord(myScore, oppScore) {
  const m = tourMyMatch();
  if (!m) return;
  const me = tourMe();
  m.s = m.a === me ? [myScore, oppScore] : [oppScore, myScore];
  m.w = myScore > oppScore ? me : m.a === me ? m.b : m.a;
  T.inMatch = false;
  tourAdvance();
  tourSave();
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function goTitle() {
  if (room) netLeave();
  S.tourMatch = null; S.lvl = 0;
  for (const id of ['end', 'tour', 'resume', 'lineup', 'online', 'intro']) $(id).classList.add('hidden');
  $('title').classList.remove('hidden');
  S.screen = 'attract'; S.fielders = []; S.runners = []; S.msg = null; setDecor(); loadRecords(); updateControls();
  updateTourBtn(); showCareer();
}
function updateTourBtn() {
  $('tour-btn').textContent = T && T.champion === null ? '🏆 토너먼트 이어하기' : '🏆 토너먼트 (10팀)';
}
// 처음 들어왔을 때 하던 경기(우선)나 진행 중인 토너먼트가 있으면 물어봄
let resumeMode = null;
function askResume() {
  const L = loadLive();
  if (L && (!L.tour || (T && T.champion === null))) {
    resumeMode = 'live';
    $('resume-info').textContent = `하던 경기가 저장돼 있어요${L.tour && T ? ` (토너먼트 ${ROUND_NAMES[T.rounds.length - 1]})` : ''} · ${liveSummary(L)}`;
    $('resume-no').textContent = L.tour ? '이 경기 처음부터' : '새로 시작';
    $('resume').classList.remove('hidden');
    return;
  }
  if (L) clearLive(); // 이미 끝난 토너먼트의 경기 기록
  if (!T || T.champion !== null) return;
  resumeMode = 'tour';
  $('resume-no').textContent = '새로 시작';
  const mm = tourMyMatch();
  const me = tourMe();
  const opp = mm ? T.teams[mm.a === me ? mm.b : mm.a].name : '';
  $('resume-info').textContent = `${T.teams[me].name}의 토너먼트가 저장돼 있어요 · ${ROUND_NAMES[T.rounds.length - 1]}${opp ? ` vs ${opp}` : ''}`
    + (T.inMatch ? ' (하던 경기는 처음부터 다시 시작해요)' : '');
  $('resume').classList.remove('hidden');
}

function updateControls() {
  const pitching = S.screen === 'play' && localPitches();
  $('pitch-pick').classList.toggle('hidden', !pitching);
  $('bat-pick').classList.toggle('hidden', !(S.screen === 'play' && localBats()));
  const canChange = S.screen === 'play' && pitching && S.staff && S.pIdx[fieldKey()] < S.staff[fieldKey()].length - 1;
  $('pchange-btn').classList.toggle('hidden', !canChange);
  $('bunt-btn').classList.toggle('active', !!S.bunt);
  $('steal-btn').classList.toggle('active', !!(S.stealReq || S.steal));
  document.querySelectorAll('.pitch').forEach((b) => b.classList.toggle('active', b.dataset.type === S.pitchType));
  $('help').textContent = S.screen !== 'play' ? '팀을 고르고 경기를 시작하세요'
    : localBats() ? '스페이스/클릭=스윙 · B=번트 자세 · S=도루'
      : '1~5로 구종 선택 → 조준점이 존 안에 있을 때 클릭!';
}

function setPitchType(t) { S.pitchType = t; N.ptype = t; updateControls(); }

// ================= 입력 & 루프 =================
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') { if (e.key === 'Enter' && e.target.id === 'ol-input') $('ol-join').click(); else if (e.key === 'Enter' && e.target.id === 'code-input') $('code-use').click(); else if (e.key === 'Enter' && !$('title').classList.contains('hidden')) $('start-btn').click(); return; }
  if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); userAction(); }
  if (e.key === '1') setPitchType('fast');
  if (e.key === '2') setPitchType('curve');
  if (e.key === '3') setPitchType('change');
  if (e.key === '4') setPitchType('slider');
  if (e.key === '5') setPitchType('fork');
  if (e.code === 'KeyB') toggleBunt();
  if (e.code === 'KeyS') requestSteal();
  if (e.code === 'KeyP') requestPitchChange();
});
cv.addEventListener('pointerdown', (e) => { e.preventDefault(); userAction(); });
document.querySelectorAll('.pitch').forEach((b) => b.addEventListener('click', () => { b.blur(); setPitchType(b.dataset.type); }));
$('bunt-btn').onclick = (e) => { e.currentTarget.blur(); toggleBunt(); };
$('steal-btn').onclick = (e) => { e.currentTarget.blur(); requestSteal(); };
$('pchange-btn').onclick = (e) => { e.currentTarget.blur(); requestPitchChange(); };
$('start-btn').onclick = () => { S.online = null; openLineup(); };
$('online-btn').onclick = () => openOnline();
$('ol-create').onclick = () => netCreate();
$('ol-join').onclick = () => netJoin();
$('ol-start').onclick = () => { if (N.role === 'host' && N.peer) { S.online = { role: 'host' }; S.tourMatch = null; beginMatch(false); } };
$('ol-copy').onclick = async () => {
  const url = `${location.origin}${location.pathname}?join=${N.code}`;
  try { await navigator.clipboard.writeText(url); $('ol-copy').textContent = '✅ 복사됨'; } catch (e) { prompt('이 링크를 친구에게 보내세요', url); }
  setTimeout(() => ($('ol-copy').textContent = '🔗 초대 링크 복사'), 1500);
};
$('ol-back').onclick = () => goTitle();
$('lineup-go').onclick = () => beginMatch(true);
$('lineup-back').onclick = () => { $('lineup').classList.add('hidden'); if (S.tourMatch) { S.tourMatch = null; showTourBoard(); } else $('title').classList.remove('hidden'); };
$('lineup-default').onclick = () => { myLineup = DEFAULT_LINEUP.map((x) => ({ pos: x.pos, traits: [...x.traits] })); saveLineup(myLineup); buildLineupUI(); };
$('lineup-random').onclick = () => { myLineup = randomLineup(); saveLineup(myLineup); buildLineupUI(); };
$('again-btn').onclick = () => { if (isGuest()) return; S.tourMatch = null; beginMatch(true); };
$('menu-btn').onclick = () => goTitle();
$('tour-btn').onclick = () => (S.online = null) || (T && T.champion === null ? showTourBoard() : openTourSetup());
$('tour-try-btn').onclick = () => { if (T && T.champion === null) showTourBoard(); else { goTitle(); openTourSetup(); } };
$('tour-next-btn').onclick = () => { S.screen = 'attract'; S.fielders = []; S.runners = []; S.msg = null; updateControls(); showTourBoard(); };
$('tour-back').onclick = () => goTitle();
$('tour-names-default').onclick = () => document.querySelectorAll('#tour-teams input').forEach((inp, i) => (inp.value = tourDefaults[i].name));
$('tour-names-random').onclick = () => tourRandomNames();
$('tour-draw').onclick = () => tourStart();
$('tour-play').onclick = () => tourPlayNext();
$('tour-menu').onclick = () => goTitle();
$('tour-quit').onclick = () => { if (confirm('토너먼트를 그만두면 저장된 진행 상황이 지워져요. 그만둘까요?')) { tourClear(); goTitle(); } };
$('resume-yes').onclick = () => {
  const L = resumeMode === 'live' ? loadLive() : null;
  if (L) resumeLive(L); else showTourBoard();
};
$('resume-no').onclick = () => {
  $('resume').classList.add('hidden');
  if (resumeMode === 'live') {
    const wasTour = loadLive()?.tour;
    clearLive();
    if (wasTour && T && T.champion === null) return showTourBoard(); // 토너먼트 경기는 처음부터 다시
    return askResume();
  }
  tourClear(); updateTourBtn();
};
// 화면 크기 (－/＋): 자동 맞춤 크기에 곱하는 배율, 브라우저에 저장
const ZOOMS = [0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75];
let zoomI = (() => { const v = parseFloat(localStorage.getItem('pb_zoom')); const i = ZOOMS.indexOf(v); return i >= 0 ? i : ZOOMS.indexOf(1); })();
function applyZoom() {
  document.documentElement.style.setProperty('--zoom', ZOOMS[zoomI]);
  $('zoom-out').disabled = zoomI === 0; $('zoom-in').disabled = zoomI === ZOOMS.length - 1;
  $('zoom-in').title = $('zoom-out').title = `화면 크기 ${Math.round(ZOOMS[zoomI] * 100)}%`;
  try { localStorage.setItem('pb_zoom', String(ZOOMS[zoomI])); } catch (e) { /* 무시 */ }
}
$('zoom-out').onclick = (e) => { e.currentTarget.blur(); zoomI = Math.max(0, zoomI - 1); applyZoom(); };
$('zoom-in').onclick = (e) => { e.currentTarget.blur(); zoomI = Math.min(ZOOMS.length - 1, zoomI + 1); applyZoom(); };
applyZoom();
// 기록 코드: 복사 / 다른 기기 코드로 연결
$('code-copy').onclick = async (e) => {
  e.currentTarget.blur();
  try { await navigator.clipboard.writeText(playerCode()); $('code-msg').textContent = '복사했어요! 다른 기기의 "폰·PC 같이 보기" 칸에 붙여 넣으세요.'; }
  catch (err) { $('code-msg').textContent = `코드: ${playerCode()} (직접 적어 두세요)`; }
};
$('code-use').onclick = (e) => {
  e.currentTarget.blur();
  const c = setPlayerCode($('code-input').value);
  if (!c) { $('code-msg').textContent = '코드 형식이 달라요. 예) AB12-CD34-EF56'; return; }
  $('code-input').value = '';
  $('code-msg').textContent = `${c} 코드로 연결했어요. 이제 이 기기 경기도 같은 기록에 쌓여요.`;
  loadRecords();
};
$('mute-btn').onclick = () => { sfx.init(); sfx.setMuted(!sfx.muted); $('mute-btn').textContent = sfx.muted ? '🔇' : '🔊'; };

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (isGuest()) guestUpdate(dt);
  else if (!(S.online && S.screen === 'play' && peerSilent())) update(dt);
  render();
  if (room) netTick(dt);
  requestAnimationFrame(frame);
}

S.screen = 'attract';
buildTeamGrid();
buildCustomColors();
for (const id of ['custom-name', 'opp-name']) $(id).addEventListener('input', () => { buildCustomColors(); setDecor(); });
makeFielders();
setDecor();
updateControls();
loadRecords();
showCareer();
T = tourLoad();
updateTourBtn();
const joinCode = cleanCode(new URLSearchParams(location.search).get('join'));
if (joinCode.length === 4) { history.replaceState(null, '', location.pathname); openOnline(); $('ol-input').value = joinCode; }
else askResume();
document.fonts?.load('12px Galmuri11').catch(() => {});
requestAnimationFrame(frame);

// 디버그/테스트용
window.__baseball = S;
