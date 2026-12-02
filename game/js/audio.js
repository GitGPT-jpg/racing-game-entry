// audio.js — all sound is synthesised with WebAudio: engine hum, tyre
// skid, countdown beeps and a finish fanfare. No audio files are loaded.
// The context is created on the first user gesture, so headless runs stay silent.

export class RaceAudio {
  constructor() {
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidNode = null;
    this.skidGain = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      // Engine: two detuned sawtooths through a low-pass filter.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 60;
      const osc2 = this.ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.value = 30;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter);
      osc2.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();
      osc2.start();
      this._engineOsc2 = osc2;
      // Skid: looped noise buffer.
      const len = this.ctx.sampleRate * 0.5;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1100;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      noise.connect(band);
      band.connect(this.skidGain);
      this.skidGain.connect(this.ctx.destination);
      noise.start();
    } catch {
      this.ctx = null;
    }
  }

  // speed 0..1, skid 0..1, running: whether the engine should be audible.
  update(speed, skid, running) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const target = running ? 0.045 + speed * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    const freq = 55 + speed * 165 + (skid > 0 ? 18 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this._engineOsc2.frequency.setTargetAtTime(freq / 2, t, 0.06);
    this.skidGain.gain.setTargetAtTime(skid > 0.2 ? 0.05 : 0, t, 0.05);
  }

  beep(freq, duration, when = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  countdownBeep(step) {
    // step 0,1,2 = short low beeps; step 3 = GO, higher and longer.
    if (step < 3) this.beep(440, 0.16);
    else this.beep(880, 0.45);
  }

  finishFanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.32, i * 0.14));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx && this.engineGain) {
      this.engineGain.gain.setTargetAtTime(this.muted ? 0 : 0.05, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }
}
