// Procedural Web Audio API sound engine for crisp, zero-asset tactical SFX

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.masterGain = null;
    this.volume = 0.7;
    this.muted = false;
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this._createNoiseBuffer(1.0);
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      this.ctx = null;
    }
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
    }
  }

  setMuted(m) {
    this.muted = Boolean(m);
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
    }
  }

  _createNoiseBuffer(durationSec) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  _attenuation(distance) {
    if (distance <= 0) return 1.0;
    if (distance > 58) return 0;
    return Math.max(0, 1 - distance / 58) ** 1.6;
  }

  playGunshot(weaponId, distance = 0) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const att = this._attenuation(distance);
    if (att < 0.03) return;
    const now = this.ctx.currentTime;
    const pitchJitter = 0.94 + Math.random() * 0.12;

    const presets = {
      vx47: { dur: 0.16, freq: 1450, q: 1.0, bodyFreq: 165, gain: 0.55 },
      k90:  { dur: 0.095, freq: 1950, q: 1.2, bodyFreq: 215, gain: 0.38 },
      m24:  { dur: 0.42, freq: 920, q: 0.85, bodyFreq: 112, gain: 0.85 },
      p12:  { dur: 0.12, freq: 1750, q: 1.1, bodyFreq: 195, gain: 0.42 },
    };
    const p = presets[weaponId] || presets.vx47;

    // Noise crack layer
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(p.freq * pitchJitter * (distance > 18 ? 0.65 : 1), now);
    filter.frequency.exponentialRampToValueAtTime(240, now + p.dur);
    filter.Q.value = p.q;

    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(p.gain * att, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + p.dur);
    noise.connect(filter);
    filter.connect(ng);
    ng.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + p.dur + 0.02);

    // Low punch oscillator layer
    const osc = this.ctx.createOscillator();
    osc.type = weaponId === 'm24' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(p.bodyFreq * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + p.dur * 0.65);

    const og = this.ctx.createGain();
    og.gain.setValueAtTime(p.gain * 0.58 * att, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + p.dur * 0.72);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + p.dur * 0.75);
  }

  playHitmarker(isHeadshot = false, isKill = false) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = isHeadshot ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(isHeadshot ? 1980 : 1240, now);
    osc.frequency.exponentialRampToValueAtTime(isHeadshot ? 1420 : 680, now + (isHeadshot ? 0.09 : 0.055));
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isHeadshot ? 0.34 : 0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isHeadshot ? 0.1 : 0.06));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);

    if (isKill) {
      const kOsc = this.ctx.createOscillator();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(520, now + 0.03);
      kOsc.frequency.setValueAtTime(780, now + 0.085);
      const kg = this.ctx.createGain();
      kg.gain.setValueAtTime(0.28, now + 0.03);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      kOsc.connect(kg);
      kg.connect(this.masterGain);
      kOsc.start(now + 0.03);
      kOsc.stop(now + 0.26);
    }
  }

  playReloadStep(step = 'out') {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    const g = this.ctx.createGain();
    if (step === 'out') {
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.07);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    } else if (step === 'in') {
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(560, now + 0.07);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    } else {
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.setValueAtTime(920, now + 0.045);
      g.gain.setValueAtTime(0.15, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    }
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playEmpty() {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1100, now);
    osc.frequency.exponentialRampToValueAtTime(400, now + 0.03);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  playSwitch() {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    noise.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.08);
  }

  playFootstep(sprint = false) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = sprint ? 620 : 440;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprint ? 0.11 : 0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    noise.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.07);
  }

  playHurt() {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playPickup() {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now + idx * 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.16);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + idx * 0.05);
      osc.stop(now + idx * 0.05 + 0.18);
    });
  }

  playMatchEnd(victory) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = victory ? [392, 523.25, 659.25, 783.99] : [330, 293.66, 261.63, 220];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, now + i * 0.11);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.42);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.45);
    });
  }
}

export const sound = new SoundEngine();
