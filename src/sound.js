// 아주 작은 8비트 효과음 + 관중 함성 (WebAudio, 외부 파일 없음)
export class Sound {
  constructor() {
    this.ac = null;
    this.muted = false;
  }

  init() {
    if (this.ac) {
      if (this.ac.state === 'suspended') this.ac.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ac = new AC();
    this.master = this.ac.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ac.destination);

    const len = this.ac.sampleRate * 2;
    this.noise = this.ac.createBuffer(1, len, this.ac.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // 계속 깔리는 관중 웅성거림
    const src = this.ac.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = this.ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 650;
    bp.Q.value = 0.5;
    this.crowdGain = this.ac.createGain();
    this.crowdGain.gain.value = 0;
    src.connect(bp).connect(this.crowdGain).connect(this.master);
    src.start();
  }

  setMuted(m) {
    this.muted = m;
    if (m && window.speechSynthesis) window.speechSynthesis.cancel();
    if (this.ac) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ac.currentTime, 0.05);
  }

  setCrowd(level) {
    if (!this.ac) return;
    this.crowdGain.gain.setTargetAtTime(0.03 + level * 0.1, this.ac.currentTime, 0.25);
  }

  _noise(dur, freq, type, gain, q = 1, attack = 0.002) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    const src = this.ac.createBufferSource();
    src.buffer = this.noise;
    const f = this.ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  _tone(freq, dur, type = 'square', gain = 0.12, when = 0, slideTo = null) {
    if (!this.ac) return;
    const t = this.ac.currentTime + when;
    const o = this.ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ac.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  hit() { this._noise(0.09, 2200, 'highpass', 0.9); this._tone(900, 0.06, 'square', 0.12, 0, 300); }
  mitt() { this._noise(0.07, 350, 'lowpass', 0.9); }
  swing() { this._noise(0.16, 1400, 'bandpass', 0.25, 1.5, 0.05); }
  cheer(power = 1) { this._noise(1.4 + power * 0.6, 900, 'bandpass', 0.35 * power, 0.7, 0.15); }
  out() { this._tone(330, 0.12, 'square', 0.08); this._tone(220, 0.18, 'square', 0.08, 0.12); }
  fanfare() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this._tone(f, 0.16, 'square', 0.09, i * 0.12));
  }
  // 여러 사람이 동시에 치는 박수 한 번
  clap(when = 0, power = 1) {
    if (!this.ac) return;
    for (let i = 0; i < 4; i++) {
      const t = this.ac.currentTime + when + Math.random() * 0.025;
      const src = this.ac.createBufferSource();
      src.buffer = this.noise;
      const f = this.ac.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 1100 + Math.random() * 900; f.Q.value = 0.9;
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.32 * power, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      src.connect(f).connect(g).connect(this.master);
      src.start(t, Math.random());
      src.stop(t + 0.1);
    }
  }

  // 떼창 음원 파일 미리 불러오기 (assets/chant/*.wav)
  loadChant(key) {
    this.chants = this.chants || {};
    if (!this.ac || this.chants[key]) return;
    this.chants[key] = fetch(`assets/chant/${key}.wav`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
      .then((ab) => new Promise((ok, no) => this.ac.decodeAudioData(ab, ok, no)))
      .catch(() => null);
  }

  _playBuf(buf, when, home) {
    const t = this.ac.currentTime + when;
    const src = this.ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.97 + Math.random() * 0.06; // 매번 조금씩 다르게
    const g = this.ac.createGain();
    g.gain.value = 1.1;
    let node = src.connect(g);
    if (this.ac.createStereoPanner) { const p = this.ac.createStereoPanner(); p.pan.value = home ? 0.45 : -0.45; node = node.connect(p); } // 1루 응원석은 오른쪽, 3루는 왼쪽에서
    node.connect(this.master);
    src.start(t);
  }

  // 팀 하나의 구호 음원을 모두 미리 불러오기 (기본 팀: teamN_종류, 직접 지은 팀: 공용 g_종류)
  preloadChants(key) {
    for (const kind of ['fight', 'best', 'hr', 'hit']) this.loadChant(key ? `${key}_${kind}` : `g_${kind}`);
  }

  // 이름을 빠르게 외침. 다 말하면(또는 최대 1.3초 뒤) 끝남
  _shout(text, home) {
    return new Promise((done) => {
      const syn = window.speechSynthesis, voice = this._koVoice();
      if (!syn || !voice) return done(false);
      syn.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR'; u.voice = voice; u.rate = 1.6; u.pitch = home ? 1.1 : 0.8; u.volume = 1;
      const timer = setTimeout(() => done(true), 1300);
      u.onend = u.onerror = () => { clearTimeout(timer); done(true); };
      syn.speak(u);
    });
  }

  // 응원 구호 — kind: fight "OO 화이팅!" / best "최강 OO!" / hr "OO 홈런!" / hit "OO 안타!"
  // 기본 8팀은 팀별 떼창 음원, 직접 지은 팀 이름은 음성으로 이름을 외치고 공용 떼창을 붙임
  async chant(name, home = true, key = null, kind = 'fight') {
    if (!this.ac || this.muted) return;
    if (key) {
      this.loadChant(`${key}_${kind}`);
      const buf = await this.chants[`${key}_${kind}`];
      if (this.muted) return;
      if (buf) return this._playBuf(buf, 0, home);
    }
    this.loadChant(`g_${kind}`);
    const g = await this.chants[`g_${kind}`];
    if (this.muted) return;
    if (kind === 'best') {
      // "최강!"(떼창) → 이름(음성) → 박수
      if (g) { this._playBuf(g, 0, home); await new Promise((r) => setTimeout(r, g.duration * 750)); }
      await this._shout(`${name}!`, home);
      if (this.muted) return;
      [0, 0.2, 0.55, 0.75, 0.95].forEach((w) => this.clap(w, 1.2));
      return;
    }
    // 이름(음성) → "화이팅!/홈런!/안타!"(떼창 + 박수)
    const spoke = await this._shout(`${name}!`, home);
    if (this.muted) return;
    if (g) return this._playBuf(g, spoke ? 0 : 0.1, home);
    // 음원을 못 불러오면 예전 방식 (나팔 박자 + 박수)
    [[523, 0], [523, 0.22], [659, 0.55], [659, 0.72], [784, 0.89]].forEach(([f, w]) => this._tone(f, 0.15, 'square', 0.07, w));
    this.cheer(0.7);
    [1.5, 1.7, 2.0, 2.2, 2.4].forEach((w) => this.clap(w));
  }

  _koVoice() {
    const syn = window.speechSynthesis;
    if (!syn) return null;
    if (!this._voice) {
      const vs = syn.getVoices();
      this._voice = vs.find((v) => v.lang === 'ko-KR') || vs.find((v) => v.lang && v.lang.startsWith('ko')) || null;
      if (!this._voice && !this._waiting) { this._waiting = true; syn.addEventListener?.('voiceschanged', () => { this._voice = null; }); }
    }
    return this._voice;
  }

  charge() {
    // 응원 나팔 "빰 빰 빰빠밤"
    [392, 392, 392, 523, 659].forEach((f, i) => this._tone(f, 0.14, 'sawtooth', 0.05, [0, 0.25, 0.5, 0.65, 0.8][i]));
  }
}
