// Web Audio API synthesizer for classic Macintosh chimes, mechanical switches & CRT ambience

export class RetroAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.humGain = null;
    this.humOsc = null;
    this.muted = false;
    this.volume = 0.55;
    this.mode = 'boot';
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(this.ctx.destination);
      this._initCrtHum();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _initCrtHum() {
    if (!this.ctx) return;
    // Authentic old computer fan hum + 60Hz/120Hz transformer + soft CRT static hiss
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.value = 60;
    osc2.type = 'triangle';
    osc2.frequency.value = 120;

    filter.type = 'lowpass';
    filter.frequency.value = 260;

    // Looping pink-ish fan & CRT static buffer
    const len = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      ch[i] = last * 1.8;
    }
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 420;
    noiseFilter.Q.value = 0.7;

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.value = 0.38;

    gain.gain.value = 0.0001;
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(gain);
    gain.connect(this.master);

    osc.start();
    osc2.start();
    noiseSrc.start();
    this.humOsc = [osc, osc2, noiseSrc];
    this.humGain = gain;
    this._scheduleDriveChatter();
  }

  _scheduleDriveChatter() {
    const delayMs = 2600 + Math.random() * 4400;
    setTimeout(() => {
      if (this.ctx && this.ctx.state === 'running' && !this.muted && this.humActive) {
        // Subtle vintage HDD head seek ticks (2-4 tiny clicks)
        const count = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < count; i++) {
          this._noiseBurst(0.014, { freq: 1100 + Math.random() * 550, q: 4.0, gain: 0.032, delay: i * 0.045 });
        }
      }
      this._scheduleDriveChatter();
    }, delayMs);
  }

  playFloppySeek() {
    this.unlock();
    for (let i = 0; i < 4; i++) {
      this._noiseBurst(0.024, { freq: 950 + (i % 2) * 320, q: 3.2, gain: 0.06, delay: i * 0.065 });
      this._tone(145 - i * 10, 0.03, { type: 'square', gain: 0.018, delay: i * 0.065 });
    }
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setHumActive(active) {
    this.humActive = !!active;
    if (!this.humGain || !this.ctx) return;
    this.humGain.gain.setTargetAtTime(active ? 0.065 : 0.014, this.ctx.currentTime, 0.22);
  }

  _tone(freq, duration, { type = 'triangle', gain = 0.12, delay = 0, endFreq = null } = {}) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  _noiseBurst(duration, { freq = 1800, q = 1.6, gain = 0.16, delay = 0 } = {}) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const sampleCount = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.32));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;

    const g = this.ctx.createGain();
    g.gain.value = gain;

    const t = this.ctx.currentTime + delay;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
  }

  playBootChime() {
    this.unlock();
    // Classic warm Macintosh-inspired F major 9 startup chime
    const freqs = [174.61, 261.63, 349.23, 440.0, 523.25];
    freqs.forEach((f, i) => {
      this._tone(f, 1.45, { type: 'sine', gain: 0.055, delay: 0.03 * i * 0.35 });
      this._tone(f * 2, 0.9, { type: 'triangle', gain: 0.015, delay: 0.02 });
    });
    // Subtle CRT degauss ping
    this._tone(92, 0.35, { type: 'sawtooth', gain: 0.02, endFreq: 48 });
  }

  playClick() {
    this.unlock();
    this._noiseBurst(0.028, { freq: 2400, q: 2.2, gain: 0.14 });
    this._tone(920, 0.025, { type: 'square', gain: 0.02, endFreq: 420 });
  }

  playKeyTick() {
    this.unlock();
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    // Vintage mechanical switch: crisp high snap + woody bottom-out thock
    const snap = 2600 + Math.random() * 900;
    this._noiseBurst(0.014, { freq: snap, q: 3.0, gain: 0.32 });
    this._noiseBurst(0.028, { freq: 720 + Math.random() * 180, q: 1.5, gain: 0.19, delay: 0.008 });
    this._tone(185 + Math.random() * 45, 0.03, { type: 'triangle', gain: 0.11, endFreq: 88, delay: 0.006 });
  }

  playLampSwitch(on) {
    this.unlock();
    // Crisp tactile pull-chain / toggle click
    this._noiseBurst(0.04, { freq: on ? 3100 : 1950, q: 3.0, gain: 0.25 });
    this._tone(on ? 540 : 320, 0.045, { type: 'square', gain: 0.035, endFreq: on ? 880 : 160 });
    if (on) {
      this._tone(120, 0.18, { type: 'sine', gain: 0.025, delay: 0.02 });
    }
  }

  playSleepZoom(toAwake) {
    this.unlock();
    if (toAwake) {
      this._tone(240, 0.24, { type: 'sine', gain: 0.06, endFreq: 640 });
      this._tone(480, 0.22, { type: 'triangle', gain: 0.03, delay: 0.08, endFreq: 720 });
    } else {
      this._tone(580, 0.26, { type: 'sine', gain: 0.055, endFreq: 190 });
    }
  }

  playThemeSwitch() {
    this.unlock();
    this._tone(523.25, 0.07, { type: 'square', gain: 0.03 });
    this._tone(659.25, 0.09, { type: 'square', gain: 0.03, delay: 0.055 });
  }

  playNightToggle(isNight) {
    this.unlock();
    this._noiseBurst(0.032, { freq: 2100, q: 2.0, gain: 0.16 });
    this._tone(isNight ? 310 : 480, 0.12, { type: 'triangle', gain: 0.05, endFreq: isNight ? 185 : 640 });
  }

  playDogBark() {
    this.unlock();
    // Playful tiny figurine squeak/yip
    this._tone(440, 0.09, { type: 'triangle', gain: 0.07, endFreq: 760 });
    this._tone(760, 0.08, { type: 'triangle', gain: 0.05, delay: 0.06, endFreq: 380 });
  }

  playGlobeTick() {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    this._noiseBurst(0.014, { freq: 1400, q: 3.5, gain: 0.035 });
  }

  playWindowOpen() {
    this.unlock();
    this._tone(380, 0.06, { type: 'square', gain: 0.025, endFreq: 560 });
  }

  playWindowClose() {
    this.unlock();
    this._tone(460, 0.06, { type: 'square', gain: 0.025, endFreq: 260 });
  }

  playVolumeTick(vol01) {
    this.unlock();
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const v = Math.max(0, Math.min(1, vol01));
    // Tactile mechanical keyboard press/click pitched slightly across the slider
    const snapFreq = 2400 + v * 1100 + (Math.random() - 0.5) * 240;
    this._noiseBurst(0.013, { freq: snapFreq, q: 3.0, gain: 0.30 });
    this._noiseBurst(0.026, { freq: 680 + v * 220, q: 1.5, gain: 0.18, delay: 0.007 });
    this._tone(175 + v * 55, 0.028, { type: 'triangle', gain: 0.10, endFreq: 86, delay: 0.005 });
  }
}
