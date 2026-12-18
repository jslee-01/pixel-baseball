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

  // 응원 구호: "OO 화이팅!" 음성(브라우저 한국어 음성) + 함성 + 박수 "짝짝 짝짝짝"
  chant(name, home = true) {
    if (!this.ac || this.muted) return;
    const syn = window.speechSynthesis;
    const voice = this._koVoice();
    if (syn && voice) {
      syn.cancel();
      const u = new SpeechSynthesisUtterance(`${name}! 화이팅!`);
      u.lang = 'ko-KR'; u.voice = voice;
      u.rate = 1.05; u.pitch = home ? 1.25 : 0.85; u.volume = 1;
      syn.speak(u);
    } else {
      // 한국어 음성이 없으면 구호 박자를 나팔 소리로 (OO! 화-이-팅!)
      [[523, 0], [523, 0.22], [659, 0.55], [659, 0.72], [784, 0.89]].forEach(([f, w]) => this._tone(f, 0.15, 'square', 0.07, w));
    }
    this.cheer(0.7);
    [1.5, 1.7, 2.0, 2.2, 2.4].forEach((w) => this.clap(w)); // 짝짝 짝짝짝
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
