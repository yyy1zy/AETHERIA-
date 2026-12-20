/* ============================================================
 *  AETHERIA — 基础工具：数学 / 噪声 / 音频
 * ============================================================ */
(function (global) {
  'use strict';

  const U = {};

  U.clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.smoothstep = (e0, e1, x) => {
    const t = U.clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  U.mod = (n, m) => ((n % m) + m) % m;
  U.deg = r => r * 180 / Math.PI;
  U.rad = d => d * Math.PI / 180;

  U.hashString = function (str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  U.mulberry32 = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  };

  /* ---- Simplex noise (2D / 3D)，带种子 ---- */
  const F2 = 0.5 * (Math.sqrt(3) - 1);
  const G2 = (3 - Math.sqrt(3)) / 6;
  const F3 = 1 / 3;
  const G3 = 1 / 6;

  U.Simplex = class Simplex {
    constructor(seed) {
      const rnd = U.mulberry32(seed >>> 0);
      const p = new Uint8Array(256);
      for (let i = 0; i < 256; i++) p[i] = i;
      for (let i = 255; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        const t = p[i]; p[i] = p[j]; p[j] = t;
      }
      this.perm = new Uint8Array(512);
      this.permMod12 = new Uint8Array(512);
      for (let i = 0; i < 512; i++) {
        this.perm[i] = p[i & 255];
        this.permMod12[i] = this.perm[i] % 12;
      }
      const grad3 = new Float32Array([
        1,1,0, -1,1,0, 1,-1,0, -1,-1,0,
        1,0,1, -1,0,1, 1,0,-1, -1,0,-1,
        0,1,1, 0,-1,1, 0,1,-1, 0,-1,-1
      ]);
      this.grad3 = grad3;
    }

    noise2D(xin, yin) {
      const perm = this.perm, permMod12 = this.permMod12, g = this.grad3;
      const s = (xin + yin) * F2;
      const i = Math.floor(xin + s), j = Math.floor(yin + s);
      const t = (i + j) * G2;
      const X0 = i - t, Y0 = j - t;
      const x0 = xin - X0, y0 = yin - Y0;
      let i1, j1;
      if (x0 > y0) { i1 = 1; j1 = 0; } else { i1 = 0; j1 = 1; }
      const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2;
      const x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
      const ii = i & 255, jj = j & 255;
      const n = (gi, x, y) => {
        const k = permMod12[gi] * 3;
        let tt = 0.5 - x * x - y * y;
        if (tt < 0) return 0;
        tt *= tt;
        return tt * tt * (g[k] * x + g[k + 1] * y);
      };
      return 70 * (
        n(perm[ii + perm[jj]], x0, y0) +
        n(perm[ii + i1 + perm[jj + j1]], x1, y1) +
        n(perm[ii + 1 + perm[jj + 1]], x2, y2)
      );
    }

    noise3D(xin, yin, zin) {
      const perm = this.perm, permMod12 = this.permMod12, g = this.grad3;
      const s = (xin + yin + zin) * F3;
      const i = Math.floor(xin + s), j = Math.floor(yin + s), k = Math.floor(zin + s);
      const t = (i + j + k) * G3;
      const x0 = xin - (i - t), y0 = yin - (j - t), z0 = zin - (k - t);
      let i1, j1, k1, i2, j2, k2;
      if (x0 >= y0) {
        if (y0 >= z0) { i1=1;j1=0;k1=0; i2=1;j2=1;k2=0; }
        else if (x0 >= z0) { i1=1;j1=0;k1=0; i2=1;j2=0;k2=1; }
        else { i1=0;j1=0;k1=1; i2=1;j2=0;k2=1; }
      } else {
        if (y0 < z0) { i1=0;j1=0;k1=1; i2=0;j2=1;k2=1; }
        else if (x0 < z0) { i1=0;j1=1;k1=0; i2=0;j2=1;k2=1; }
        else { i1=0;j1=1;k1=0; i2=1;j2=1;k2=0; }
      }
      const x1=x0-i1+G3, y1=y0-j1+G3, z1=z0-k1+G3;
      const x2=x0-i2+2*G3, y2=y0-j2+2*G3, z2=z0-k2+2*G3;
      const x3=x0-1+3*G3, y3=y0-1+3*G3, z3=z0-1+3*G3;
      const ii=i&255, jj=j&255, kk=k&255;
      const n = (gi,x,y,z) => {
        const q = permMod12[gi]*3;
        let tt=0.6-x*x-y*y-z*z;
        if(tt<0) return 0;
        tt*=tt;
        return tt*tt*(g[q]*x+g[q+1]*y+g[q+2]*z);
      };
      return 32*(
        n(perm[ii+perm[jj+perm[kk]]],x0,y0,z0)+
        n(perm[ii+i1+perm[jj+j1+perm[kk+k1]]],x1,y1,z1)+
        n(perm[ii+i2+perm[jj+j2+perm[kk+k2]]],x2,y2,z2)+
        n(perm[ii+1+perm[jj+1+perm[kk+1]]],x3,y3,z3)
      );
    }

    fbm2(x, y, octaves, lacunarity, gain) {
      octaves = octaves || 4; lacunarity = lacunarity || 2; gain = gain || 0.5;
      let amp = 1, freq = 1, sum = 0, norm = 0;
      for (let i = 0; i < octaves; i++) {
        sum += amp * this.noise2D(x * freq, y * freq);
        norm += amp; amp *= gain; freq *= lacunarity;
      }
      return sum / norm;
    }

    ridged2(x, y, octaves) {
      octaves = octaves || 4;
      let amp = 1, freq = 1, sum = 0, norm = 0;
      for (let i = 0; i < octaves; i++) {
        const n = 1 - Math.abs(this.noise2D(x * freq, y * freq));
        sum += amp * n * n; norm += amp; amp *= 0.5; freq *= 2;
      }
      return sum / norm;
    }
  };

  /* ---- 程序化噪声贴图（地表细节 / 法线） ---- */
  U.makeNoiseTexture = function (size, seed, tint) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    const n = new U.Simplex(seed);
    const rnd = U.mulberry32(seed + 77);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        let v = 0.5 + 0.5 * n.fbm2(x / size * 8, y / size * 8, 4);
        v = 0.74 + U.clamp(v * 0.65 + rnd() * 0.2, 0, 1) * 0.26;
        img.data[i]     = v * (tint ? tint[0] : 255);
        img.data[i + 1] = v * (tint ? tint[1] : 255);
        img.data[i + 2] = v * (tint ? tint[2] : 255);
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  };

  /* ---- 音频引擎（全部实时合成，无外部素材） ---- */
  U.Audio = class AudioEngine {
    constructor() {
      this.ready = false;
      this.ctx = null;
      this.muted = false;
      this.birdTimer = 0;
      this.cricketTimer = 0;
    }
    init() {
      if (this.ready) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(ctx.destination);

      // 白噪声缓冲
      const len = ctx.sampleRate * 3;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;

      // 风
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0.035;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass'; windFilter.frequency.value = 420; windFilter.Q.value = 0.4;
      const windSrc = ctx.createBufferSource(); windSrc.buffer = buf; windSrc.loop = true;
      windSrc.connect(windFilter); windFilter.connect(this.windGain); this.windGain.connect(this.master);
      windSrc.start();
      this.windFilter = windFilter;

      // 雨
      this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass'; rainFilter.frequency.value = 2600; rainFilter.Q.value = 0.35;
      const rainSrc = ctx.createBufferSource(); rainSrc.buffer = buf; rainSrc.loop = true;
      rainSrc.connect(rainFilter); rainFilter.connect(this.rainGain); this.rainGain.connect(this.master);
      rainSrc.start();

      // 低频环境铺底
      const drone = ctx.createOscillator(); drone.type = 'sine'; drone.frequency.value = 55;
      const dg = ctx.createGain(); dg.gain.value = 0.012;
      drone.connect(dg); dg.connect(this.master); drone.start();

      this.ready = true;
    }
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
    setEnv(wind, rain, night) {
      if (!this.ready) return;
      const t = this.ctx.currentTime;
      this.windGain.gain.setTargetAtTime(0.02 + wind * 0.05, t, 0.8);
      this.windFilter.frequency.setTargetAtTime(280 + wind * 600, t, 0.8);
      this.rainGain.gain.setTargetAtTime(rain ? 0.16 : 0, t, 0.5);
      this.night = night;
    }
    tone(freq, dur, type, vol, slideTo) {
      if (!this.ready || this.muted) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.08, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
    }
    noiseBurst(dur, freq, vol) {
      if (!this.ready || this.muted) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq || 900;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol || 0.1, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + dur + 0.02);
    }
    play(name) {
      if (!this.ready || this.muted) return;
      switch (name) {
        case 'step': this.noiseBurst(0.09, 700, 0.045); break;
        case 'jump': this.tone(260, 0.14, 'sine', 0.05, 390); break;
        case 'place': this.tone(180, 0.09, 'triangle', 0.08, 120); this.noiseBurst(0.06, 1100, 0.04); break;
        case 'break': this.noiseBurst(0.22, 1500, 0.13); this.tone(90, 0.16, 'sawtooth', 0.03, 50); break;
        case 'pickup': this.tone(620, 0.12, 'sine', 0.07, 940); break;
        case 'craft': this.tone(440, 0.16, 'triangle', 0.07, 660); setTimeout(() => this.tone(660, 0.2, 'sine', 0.06, 880), 90); break;
        case 'complete': [523,659,784].forEach((f,i) => setTimeout(() => this.tone(f, 0.45, 'sine', 0.07), i*130)); break;
        case 'error': this.tone(160, 0.16, 'square', 0.035, 110); break;
        case 'hurt': this.noiseBurst(0.3, 480, 0.17); this.tone(180, 0.24, 'sawtooth', 0.06, 90); break;
        case 'growl': this.tone(72, 0.5, 'sawtooth', 0.07, 48); this.noiseBurst(0.35, 260, 0.06); break;
        case 'monsterDeath': this.tone(150, 0.5, 'sawtooth', 0.08, 40); this.noiseBurst(0.4, 700, 0.09); break;
        case 'feed': this.tone(520, 0.12, 'sine', 0.05, 700); break;
        case 'swing': this.noiseBurst(0.13, 1900, 0.045); this.tone(340, 0.11, 'triangle', 0.03, 190); break;
        case 'bow': this.tone(560, 0.1, 'triangle', 0.05, 240); this.noiseBurst(0.1, 1100, 0.035); break;
        case 'arrowHit': this.tone(210, 0.09, 'square', 0.025, 90); this.noiseBurst(0.07, 680, 0.025); break;
        case 'hit': this.tone(320, 0.1, 'square', 0.04, 150); this.noiseBurst(0.1, 1200, 0.04); break;
        case 'shine': this.tone(880, 0.22, 'sine', 0.05, 1320); setTimeout(() => this.tone(1320, 0.3, 'sine', 0.035, 1760), 60); break;
        case 'portal': this.tone(170, 0.85, 'sine', 0.05, 680); this.tone(255, 0.95, 'triangle', 0.035, 960); this.noiseBurst(0.6, 1800, 0.035); break;
        case 'mode': this.tone(340, 0.12, 'triangle', 0.05, 520); setTimeout(() => this.tone(680, 0.16, 'sine', 0.05, 880), 100); break;
      }
    }
    tick(dt, dayAmount, wind) {
      if (!this.ready || this.muted) return;
      this.birdTimer -= dt;
      this.cricketTimer -= dt;
      if (dayAmount > 0.45 && this.birdTimer <= 0) {
        this.birdTimer = 3 + Math.random() * 7;
        const f = 1300 + Math.random() * 900;
        this.tone(f, 0.1, 'sine', 0.018, f * 1.5);
        setTimeout(() => this.tone(f * 1.15, 0.08, 'sine', 0.014, f * 1.3), 130);
      }
      if (dayAmount < 0.2 && this.cricketTimer <= 0) {
        this.cricketTimer = 1.5 + Math.random() * 3;
        for (let i = 0; i < 3; i++) setTimeout(() => this.tone(4200 + Math.random()*500, 0.045, 'sine', 0.012), i*70);
      }
    }
  };

  global.AE_Utils = U;
})(window);
