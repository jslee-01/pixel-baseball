// 온라인 대전 연결: Supabase Realtime의 broadcast 채널(데이터베이스에 아무것도 저장하지 않음)
// 방 코드 하나 = 채널 하나. 방장(홈팀)이 경기를 진행하고, 참가자(원정팀)는 화면 상태를 받아 그리며 자기 입력만 보냄.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const netEnabled = !!(SUPABASE_URL && SUPABASE_KEY);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const makeRoomCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);

// 받은 데이터의 문자열에서 HTML에 쓰일 수 있는 문자를 빼 둠 (상대가 보낸 값은 믿지 않음)
function scrub(v, depth = 0) {
  if (depth > 12) return null;
  if (typeof v === 'string') return v.replace(/[<>&"'`]/g, '').slice(0, 200);
  if (Array.isArray(v)) return v.slice(0, 400).map((x) => scrub(x, depth + 1));
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') o[k] = scrub(v[k], depth + 1);
    return o;
  }
  return typeof v === 'number' && !Number.isFinite(v) ? 0 : v;
}

export class Room {
  constructor(code, onMsg, onState) {
    this.code = code; this.topic = `realtime:pb-room-${code}`;
    this.onMsg = onMsg; this.onState = onState;
    this.ref = 0; this.joinRef = null; this.joined = false; this.closed = false; this.tries = 0;
    this.id = Math.random().toString(36).slice(2, 10);
    this.connect();
  }
  connect() {
    const url = `${SUPABASE_URL.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(SUPABASE_KEY)}&vsn=1.0.0`;
    const ws = (this.ws = new WebSocket(url));
    ws.onopen = () => {
      this.joinRef = String(++this.ref);
      this._raw({ topic: this.topic, event: 'phx_join', payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false } }, ref: this.joinRef, join_ref: this.joinRef });
      clearInterval(this.hb);
      this.hb = setInterval(() => this._raw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++this.ref) }), 25000);
    };
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.event === 'phx_reply' && m.ref === this.joinRef) {
        const ok = m.payload?.status === 'ok';
        this.joined = ok; if (ok) this.tries = 0;
        this.onState(ok ? 'joined' : 'error');
      } else if (m.event === 'broadcast' && m.payload?.event === 'm' && m.payload.payload && typeof m.payload.payload === 'object') {
        const d = scrub(m.payload.payload);
        if (d.from !== this.id) this.onMsg(d);
      } else if (m.event === 'phx_error' || m.event === 'phx_close') {
        this.joined = false;
      }
    };
    ws.onclose = () => {
      this.joined = false; clearInterval(this.hb);
      if (this.closed) return;
      if (++this.tries > 6) { this.onState('lost'); return; }
      this.onState('retry');
      setTimeout(() => !this.closed && this.connect(), 800 * this.tries);
    };
  }
  _raw(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  send(data) {
    if (!this.joined) return false;
    this._raw({ topic: this.topic, event: 'broadcast', payload: { type: 'broadcast', event: 'm', payload: { ...data, from: this.id } }, ref: String(++this.ref), join_ref: this.joinRef });
    return true;
  }
  close() {
    this.closed = true; this.joined = false; clearInterval(this.hb);
    try { this._raw({ topic: this.topic, event: 'phx_leave', payload: {}, ref: String(++this.ref), join_ref: this.joinRef }); } catch (e) { /* 무시 */ }
    try { this.ws.close(); } catch (e) { /* 무시 */ }
  }
}
