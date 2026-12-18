// 한국어 TTS 변형 8벌을 겹쳐 "떼창" 응원 음원을 만든다.
// 사용: node mix.js <작업폴더> <출력폴더>
const fs = require('fs');
const path = require('path');
const [dir, outDir] = process.argv.slice(2);
const SR = 22050;
fs.mkdirSync(outDir, { recursive: true });

// 재현 가능한 난수
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const rr = (a, b) => a + (b - a) * rnd();

function readWav(file) {
  const b = fs.readFileSync(file);
  let p = 12, data = null, bits = 16;
  while (p < b.length - 8) {
    const id = b.toString('ascii', p, p + 4), size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') bits = b.readUInt16LE(p + 22);
    if (id === 'data') { data = b.subarray(p + 8, p + 8 + size); break; }
    p += 8 + size + (size & 1);
  }
  if (bits !== 16) throw new Error('16bit only: ' + file);
  const out = new Float32Array(data.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = data.readInt16LE(i * 2) / 32768;
  return out;
}
const OUT_SR = 16000; // 용량을 줄이려고 16kHz로 저장 (관중석 소리라 고음은 필요 없음)
function writeWav(file, x) {
  x = resample(x, SR / OUT_SR);
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(OUT_SR, 24); b.writeUInt32LE(OUT_SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2);
  fs.writeFileSync(file, b);
}
// 앞뒤 무음 잘라내기
function trim(x) {
  const th = 0.02;
  let a = 0, z = x.length - 1;
  while (a < x.length && Math.abs(x[a]) < th) a++;
  while (z > a && Math.abs(x[z]) < th) z--;
  return x.subarray(Math.max(0, a - 200), Math.min(x.length, z + 400));
}
// 재생 속도를 바꿔 음높이 변경 (r<1: 굵은 목소리)
function resample(x, r) {
  const n = Math.floor(x.length / r), y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = i * r, k = Math.floor(s), f = s - k;
    y[i] = (x[k] || 0) * (1 - f) + (x[k + 1] || 0) * f;
  }
  return y;
}
function lowpass(x, hz) {
  const a = Math.exp(-2 * Math.PI * hz / SR);
  let y = 0;
  for (let i = 0; i < x.length; i++) { y = (1 - a) * x[i] + a * y; x[i] = y; }
}
// 구장 잔향 (Schroeder: 콤 필터 4개 + 올패스 2개)
function reverb(x, wet = 0.35) {
  const combs = [1116, 1188, 1277, 1356].map((d) => ({ d: Math.round(d * SR / 44100), buf: new Float32Array(Math.round(d * SR / 44100)), i: 0 }));
  const aps = [556, 441].map((d) => ({ d: Math.round(d * SR / 44100), buf: new Float32Array(Math.round(d * SR / 44100)), i: 0 }));
  const y = new Float32Array(x.length);
  for (let n = 0; n < x.length; n++) {
    let s = 0;
    for (const c of combs) { const o = c.buf[c.i]; c.buf[c.i] = x[n] + o * 0.8; c.i = (c.i + 1) % c.d; s += o; }
    s /= 4;
    for (const a of aps) { const o = a.buf[a.i]; const v = s + o * 0.5; a.buf[a.i] = v; a.i = (a.i + 1) % a.d; s = o - v * 0.5; }
    y[n] = x[n] * (1 - wet) + s * wet * 1.6;
  }
  return y;
}

const texts = JSON.parse(fs.readFileSync(path.join(dir, 'texts.json'), 'utf8'));
for (const t of texts) {
  const vars = [];
  const voices = t.voices !== false; // false면 목소리 없이 함성+박수만 (직접 지은 팀 이름용)
  if (voices) for (let i = 0; i < 8; i++) vars.push(trim(readWav(path.join(dir, 'raw', `${t.key}_${i}.wav`))));
  const leadFile = path.join(dir, 'raw', `${t.key}_lead.wav`);
  const leadV = voices ? (fs.existsSync(leadFile) ? trim(readWav(leadFile)) : vars[3]) : null;
  const speechLen = voices ? Math.round(leadV.length * 1.05) : Math.round(0.2 * SR);
  const claps = t.claps !== false;
  const pre = Math.round(0.15 * SR); // 시작 전 함성이 차오르는 구간
  const clapTimes = [0, 0.2, 0.55, 0.75, 0.95]; // 짝짝 짝짝짝
  let total = pre + speechLen * 2 + Math.round(2 * SR);
  let mix = new Float32Array(total);
  const ends = [];

  // 목소리 26명: 굵은 목소리(남성 느낌) 절반 + 높은 목소리 절반, 시작 시점 조금씩 어긋나게
  const N = voices ? 26 : 0;
  for (let k = 0; k < N; k++) {
    // 모든 목소리를 선창(vars[3])과 같은 길이로 맞춰 박자가 무너지지 않게 (길이 차이 ±2%만)
    const v = vars[k % vars.length];
    const r = (v.length / leadV.length) * rr(0.98, 1.02);
    const y = resample(v, r);
    const off = pre + Math.round(rr(-0.012, 0.018) * SR);
    const g = rr(0.35, 1) / Math.sqrt(N) * 1.6;
    for (let i = 0; i < y.length && off + i < total; i++) if (off + i >= 0) mix[off + i] += y[i] * g;
    ends.push(off + y.length);
  }
  // 대부분 목소리가 끝난 직후 박수 시작, 박수 뒤 1.3초에서 끝냄
  if (!voices) ends.push(pre);
  ends.sort((a, b) => a - b);
  const clapStart = ends[Math.floor(ends.length * 0.8)] + Math.round(0.05 * SR);
  total = claps ? clapStart + Math.round(1.15 * SR) : ends[ends.length - 1] + Math.round(0.3 * SR);
  mix = mix.slice(0, total);
  lowpass(mix, 3800); // 멀리서 들리는 관중석 느낌
  // 선창 목소리 1명 (아래에서 잔향 뒤에 또렷하게 얹음)
  const lead = new Float32Array(total);
  if (voices) for (let i = 0; i < leadV.length && pre + i < total; i++) lead[pre + i] = leadV[i];

  // 함성 바닥 소리 (대역 제한 노이즈, 구호 시작에 맞춰 차오르고 끝에 잦아듦)
  let lp1 = 0, lp2 = 0;
  for (let i = 0; i < total; i++) {
    const tt = i / SR;
    const env = Math.min(1, tt / 0.15) * (i > clapStart ? Math.max(0.35, 1 - (i - clapStart) / SR / 1.2) : 1);
    const n = rnd() * 2 - 1;
    lp1 += 0.12 * (n - lp1); lp2 += 0.03 * (lp1 - lp2); // 대략 300~1500Hz 웅성거림
    mix[i] += (lp1 - lp2) * 0.35 * env; // 웅성거림은 줄여서 말이 묻히지 않게
  }
  // 박수: 수십 명이 조금씩 어긋나게 치는 짧은 노이즈
  for (const ct of claps ? clapTimes : []) {
    for (let c = 0; c < 40; c++) {
      const s0 = clapStart + Math.round((ct + rr(-0.025, 0.03)) * SR);
      const len = Math.round(0.035 * SR), g = rr(0.13, 0.24);
      let hp = 0, prev = 0;
      for (let i = 0; i < len && s0 + i < total; i++) {
        const n = rnd() * 2 - 1;
        hp = 0.7 * (hp + n - prev); prev = n; // 고역 통과로 "짝" 소리
        mix[s0 + i] += hp * g * Math.exp(-i / (0.008 * SR));
      }
    }
  }
  let out = reverb(mix, 0.2);
  if (voices) {
    const rms = (x, a, b) => { let q = 0; for (let i = a; i < b; i++) q += x[i] * x[i]; return Math.sqrt(q / Math.max(1, b - a)); };
    const k = (rms(out, pre, clapStart) / (rms(lead, pre, clapStart) || 1)) * 1.9;
    const wetLead = reverb(lead, 0.12);
    for (let i = 0; i < total; i++) out[i] += wetLead[i] * k;
  }
  // 정규화 + 부드러운 클리핑, 끝 페이드아웃
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const fade = Math.round((claps ? 0.25 : 0.08) * SR);
  out = out.map((v, i) => Math.tanh((v / peak) * 1.5) * 0.95 * Math.min(1, (total - i) / fade));
  writeWav(path.join(outDir, `${t.key}.wav`), out);
  console.log(t.key, (total / SR).toFixed(2) + 's', Math.round((44 + total * 2 * OUT_SR / SR) / 1024) + 'KB');
}
