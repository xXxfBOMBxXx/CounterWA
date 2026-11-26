(function (root) {
  'use strict';

  const CSWeb = (root.CSWeb = root.CSWeb || {});

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
      this.volume = 0.55;
      this.muted = false;
      this.earRingGain = null;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AudioCtx = root.AudioContext || root.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Pre-build 2s white noise buffer for gunfire, footsteps, and explosions
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      if (this.masterGain && !this.muted) {
        this.masterGain.gain.value = this.volume;
      }
    }

    setMuted(m) {
      this.muted = m;
      if (this.masterGain) {
        this.masterGain.gain.value = m ? 0 : this.volume;
      }
    }

    _distGain(distance, maxDist = 52) {
      if (distance <= 1.5) return 1.0;
      if (distance >= maxDist) return 0;
      const ratio = 1 - distance / maxDist;
      return ratio * ratio;
    }

    _playNoise(duration, filterType, startFreq, endFreq, gainPeak, delay = 0, q = 1.0) {
      if (!this.ctx || !this.noiseBuffer || this.muted) return;
      const t = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.value = q;
      filter.frequency.setValueAtTime(Math.max(40, startFreq), t);
      if (endFreq !== startFreq) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + duration);
      }

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.0001, gainPeak), t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      src.start(t);
      src.stop(t + duration + 0.02);
    }

    _playTone(type, startFreq, endFreq, duration, gainPeak, delay = 0) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, startFreq), t);
      if (endFreq !== startFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
      }

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.0001, gainPeak), t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    }

    playWeaponFire(weaponId, distance = 0) {
      this.init();
      const att = this._distGain(distance, weaponId === 'awp' ? 85 : 58);
      if (att <= 0.01) return;

      switch (weaponId) {
        case 'ak47':
          this._playTone('sawtooth', 190, 48, 0.13, 0.52 * att);
          this._playNoise(0.16, 'bandpass', 1800, 380, 0.72 * att, 0, 0.7);
          this._playNoise(0.06, 'highpass', 3200, 1200, 0.35 * att, 0.01);
          break;
        case 'm4a1s':
          // Crisp suppressed punch
          this._playTone('triangle', 260, 85, 0.075, 0.25 * att);
          this._playNoise(0.085, 'bandpass', 2400, 900, 0.28 * att, 0, 1.3);
          break;
        case 'awp':
          // Booming sniper thunder + distant echo + bolt click
          this._playTone('sawtooth', 160, 32, 0.36, 0.8 * att);
          this._playNoise(0.45, 'lowpass', 2600, 180, 0.9 * att);
          this._playNoise(0.18, 'bandpass', 900, 260, 0.45 * att, 0.08);
          if (distance < 3) {
            this._playTone('square', 950, 520, 0.04, 0.12, 0.42);
            this._playTone('square', 680, 1100, 0.05, 0.12, 0.56);
          }
          break;
        case 'deagle':
          this._playTone('sawtooth', 240, 58, 0.18, 0.65 * att);
          this._playNoise(0.22, 'bandpass', 2100, 340, 0.72 * att, 0, 0.8);
          break;
        case 'mp9':
        case 'p90':
          this._playTone('square', 240, 82, 0.065, 0.26 * att);
          this._playNoise(0.08, 'bandpass', 2600, 700, 0.38 * att, 0, 1.1);
          break;
        case 'knife':
          this._playNoise(0.11, 'bandpass', 1900, 600, 0.22 * att, 0, 1.8);
          break;
        default:
          // USP-S / Glock-18
          if (weaponId === 'usps') {
            this._playTone('triangle', 320, 110, 0.06, 0.2 * att);
            this._playNoise(0.07, 'bandpass', 2800, 1100, 0.22 * att, 0, 1.5);
          } else {
            this._playTone('sawtooth', 280, 75, 0.09, 0.36 * att);
            this._playNoise(0.11, 'bandpass', 2200, 620, 0.44 * att, 0, 1.0);
          }
      }
    }

    playDryFire() {
      this.init();
      this._playTone('square', 1400, 800, 0.025, 0.12);
    }

    playReload(duration = 2.0) {
      this.init();
      this._playTone('square', 520, 320, 0.045, 0.14, 0.08);
      this._playNoise(0.05, 'bandpass', 2200, 1200, 0.12, 0.1);
      this._playTone('square', 380, 640, 0.05, 0.16, duration * 0.48);
      this._playTone('triangle', 740, 1180, 0.045, 0.18, duration * 0.78);
    }

    playSwitch() {
      this.init();
      this._playNoise(0.04, 'highpass', 2400, 1600, 0.1);
    }

    playScope() {
      this.init();
      this._playTone('sine', 1200, 1650, 0.035, 0.12);
    }

    playHitConfirm(headshot = false, armored = false) {
      this.init();
      if (headshot) {
        // Iconic metallic CS headshot dink
        this._playTone('sine', armored ? 2250 : 1450, armored ? 2900 : 880, 0.13, 0.34);
        this._playTone('triangle', 3400, 1900, 0.09, 0.25, 0.01);
      } else {
        this._playTone('sine', 340, 150, 0.06, 0.22);
      }
    }

    playPlayerHurt(headshot = false) {
      this.init();
      if (headshot) {
        this._playTone('sine', 2100, 2600, 0.14, 0.36);
      }
      this._playTone('sawtooth', 140, 60, 0.12, 0.32);
      this._playNoise(0.08, 'lowpass', 900, 260, 0.28);
    }

    playFootstep(distance = 0) {
      this.init();
      const att = this._distGain(distance, 24);
      if (att <= 0.02) return;
      const pitch = 380 + Math.random() * 140;
      this._playNoise(0.065, 'bandpass', pitch, 140, 0.14 * att, 0, 1.4);
    }

    playExplosion(distance = 0) {
      this.init();
      const att = this._distGain(distance, 70);
      if (att <= 0.01) return;
      this._playTone('sawtooth', 110, 24, 0.75, 0.85 * att);
      this._playNoise(0.95, 'lowpass', 1400, 90, 0.95 * att);
    }

    playFlashbang(intensity = 1.0) {
      this.init();
      this._playNoise(0.25, 'highpass', 1600, 4200, 0.45 * intensity);
      if (intensity > 0.25) {
        // High-pitched tinnitus ring
        this._playTone('sine', 3850, 3780, 2.2 * intensity, 0.16 * intensity, 0.05);
      }
    }

    playSmokeHiss(distance = 0) {
      this.init();
      const att = this._distGain(distance, 36);
      if (att <= 0.02) return;
      this._playNoise(1.4, 'bandpass', 3400, 1400, 0.22 * att, 0, 0.7);
    }

    playBombBeep(urgent = false) {
      this.init();
      this._playTone('sine', urgent ? 3150 : 2650, urgent ? 3150 : 2650, 0.08, 0.22);
    }

    playBombPlanted() {
      this.init();
      this._playTone('square', 680, 680, 0.07, 0.16, 0);
      this._playTone('square', 880, 880, 0.07, 0.16, 0.09);
      this._playTone('square', 1180, 1180, 0.11, 0.2, 0.18);
    }

    playBombDefused() {
      this.init();
      this._playTone('triangle', 520, 780, 0.12, 0.2, 0);
      this._playTone('triangle', 780, 1040, 0.18, 0.22, 0.12);
    }

    playBuy(ok = true) {
      this.init();
      if (ok) {
        this._playTone('triangle', 880, 1180, 0.06, 0.14);
      } else {
        this._playTone('sawtooth', 190, 140, 0.14, 0.18);
      }
    }

    playRoundCue(win = true) {
      this.init();
      if (win) {
        this._playTone('triangle', 440, 440, 0.11, 0.16, 0);
        this._playTone('triangle', 554, 554, 0.11, 0.16, 0.11);
        this._playTone('triangle', 659, 659, 0.22, 0.2, 0.22);
      } else {
        this._playTone('sawtooth', 330, 311, 0.15, 0.14, 0);
        this._playTone('sawtooth', 293, 246, 0.28, 0.16, 0.16);
      }
    }
  }

  CSWeb.Sound = new SoundEngine();
})(window);
