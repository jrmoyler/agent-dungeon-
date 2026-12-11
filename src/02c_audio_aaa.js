/* ------------------------------------------------------------------
   AAA AUDIO ENGINE & ADAPTIVE PROCEDURAL SOUNDTRACK
   Upgrades global AUDIO in-place after 02_engine.js & 02b_pixel.js:
   - Master signal chain: Dry/Wet algorithmic 1.3s dark-stone cavern
     convolution reverb, soft tape warmth saturation, dynamics
     compressor, stereo spatialization (StereoPannerNode).
   - Adaptive 3-layer soundtrack per biome MUSIC_KEYS reacting live
     to G.enemies, G.bosses, G.stage, G.combo with zero node leaks.
   - Studio-grade layered AAA combat foley & UI micro-interactions.
------------------------------------------------------------------- */
(() => {
  if (typeof AUDIO === 'undefined') return;

  const clampNum = (v, a, b) => (v < a ? a : v > b ? b : v);
  const randRange = (a, b) => a + Math.random() * (b - a);
  const pitchVar = (amt = 0.06) => 1 + (Math.random() * 2 - 1) * amt;
  const semi = (base, st) => base * Math.pow(2, st / 12);

  let ctx = null;
  let master = null;
  let comp = null;
  let warmth = null;
  let sfxBus = null;
  let musicBus = null;
  let reverbSend = null;
  let reverbNode = null;
  let reverbReturn = null;
  let sfxVerbSend = null;
  let musicVerbSend = null;
  let whiteBuf = null;
  let pinkBuf = null;

  let muted = false;
  let spatialPan = null;
  let musicSession = null;
  let xpStreak = 0;
  let lastXpTime = 0;

  const vol = { master: 0.85, sfx: 0.8, music: 0.5 };
  if (typeof SETTINGS !== 'undefined' && SETTINGS.get) {
    const s = SETTINGS.get();
    if (typeof s.masterVol === 'number') vol.master = s.masterVol;
    if (typeof s.sfxVol === 'number') vol.sfx = s.sfxVol;
    if (typeof s.musicVol === 'number') vol.music = s.musicVol;
  }
  try { muted = localStorage.getItem('ad_muted') === '1'; } catch (e) { }

  /* ---------- DSP builders ---------- */
  function makeWarmthCurve(drive = 1.35) {
    const n = 1024;
    const curve = new Float32Array(n);
    const norm = Math.tanh(drive);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      // Subtle asymmetric tape-style soft saturation
      const asym = x + 0.03 * x * x;
      curve[i] = (Math.tanh(asym * drive) / norm) * 0.96;
    }
    return curve;
  }

  function makeNoiseBuffers(ac) {
    const sr = ac.sampleRate;
    const len = sr * 2;
    const w = ac.createBuffer(1, len, sr);
    const p = ac.createBuffer(1, len, sr);
    const wd = w.getChannelData(0);
    const pd = p.getChannelData(0);
    // Paul Kellet pink noise approximation
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const wn = Math.random() * 2 - 1;
      wd[i] = wn;
      b0 = 0.99886 * b0 + wn * 0.0555179;
      b1 = 0.99332 * b1 + wn * 0.0750759;
      b2 = 0.96900 * b2 + wn * 0.1538520;
      b3 = 0.86650 * b3 + wn * 0.3104856;
      b4 = 0.55000 * b4 + wn * 0.5329522;
      b5 = -0.7616 * b5 - wn * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + wn * 0.5362) * 0.11;
      b6 = wn * 0.115926;
    }
    whiteBuf = w;
    pinkBuf = p;
  }

  function makeDungeonIR(ac, duration = 1.3) {
    const sr = ac.sampleRate;
    const len = Math.floor(sr * duration);
    const ir = ac.createBuffer(2, len, sr);
    const L = ir.getChannelData(0);
    const R = ir.getChannelData(1);

    // Discrete early reflections off stone walls/pillars (stereo decorrelated)
    const tapsL = [[0.009, 0.36], [0.017, -0.28], [0.029, 0.22], [0.041, -0.18], [0.058, 0.14]];
    const tapsR = [[0.011, -0.34], [0.021, 0.27], [0.033, -0.21], [0.047, 0.17], [0.063, -0.13]];
    for (const [sec, amp] of tapsL) {
      const idx = Math.floor(sec * sr);
      if (idx < len) L[idx] += amp;
    }
    for (const [sec, amp] of tapsR) {
      const idx = Math.floor(sec * sr);
      if (idx < len) R[idx] += amp;
    }

    // Dark-stone diffuse tail with progressive HF damping
    let lpL = 0, lpR = 0;
    let maxAbs = 0.001;
    const preDelay = Math.floor(0.018 * sr);
    for (let i = preDelay; i < len; i++) {
      const t = (i - preDelay) / sr;
      const env = Math.exp(-t / 0.34) * (1 - Math.exp(-t / 0.015));
      // Progressive darkening simulates damp stone absorption
      const alpha = clampNum(0.32 - (t / duration) * 0.22, 0.08, 0.32);
      const nL = (Math.random() * 2 - 1) * env;
      const nR = (Math.random() * 2 - 1) * env;
      lpL += alpha * (nL - lpL);
      lpR += alpha * (nR - lpR);
      L[i] += lpL;
      R[i] += lpR;
      const m = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      if (m > maxAbs) maxAbs = m;
    }
    const scale = 0.55 / maxAbs;
    for (let i = 0; i < len; i++) {
      L[i] *= scale;
      R[i] *= scale;
    }
    return ir;
  }

  function applyGains(immediate = false) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const mTarget = muted ? 0 : vol.master;
    const sTarget = vol.sfx * 0.72;
    const muTarget = vol.music * 0.46;
    if (immediate) {
      if (master) master.gain.setValueAtTime(mTarget, now);
      if (sfxBus) sfxBus.gain.setValueAtTime(sTarget, now);
      if (musicBus) musicBus.gain.setValueAtTime(muTarget, now);
    } else {
      if (master) master.gain.setTargetAtTime(mTarget, now, 0.02);
      if (sfxBus) sfxBus.gain.setTargetAtTime(sTarget, now, 0.025);
      if (musicBus) musicBus.gain.setTargetAtTime(muTarget, now, 0.03);
    }
  }

  function init() {
    if (ctx) {
      if (ctx.state === 'suspended') {
        try { ctx.resume(); } catch (e) { }
      }
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
    } catch (e) {
      return;
    }

    // Master chain: buses -> warmth -> compressor -> master -> destination
    master = ctx.createGain();
    master.connect(ctx.destination);

    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
    comp.connect(master);

    warmth = ctx.createWaveShaper();
    warmth.curve = makeWarmthCurve(1.35);
    warmth.oversample = '2x';
    warmth.connect(comp);

    // Algorithmic 1.3s dark-stone cavern convolution reverb send
    reverbSend = ctx.createGain();
    reverbSend.gain.value = 1.0;
    const verbHP = ctx.createBiquadFilter();
    verbHP.type = 'highpass';
    verbHP.frequency.value = 185;
    reverbNode = ctx.createConvolver();
    reverbNode.buffer = makeDungeonIR(ctx, 1.3);
    reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.22;
    reverbSend.connect(verbHP);
    verbHP.connect(reverbNode);
    reverbNode.connect(reverbReturn);
    reverbReturn.connect(warmth);

    // Independent SFX & Music buses with subtle cavern sends
    sfxBus = ctx.createGain();
    sfxBus.connect(warmth);
    sfxVerbSend = ctx.createGain();
    sfxVerbSend.gain.value = 0.18;
    sfxBus.connect(sfxVerbSend);
    sfxVerbSend.connect(reverbSend);

    musicBus = ctx.createGain();
    musicBus.connect(warmth);
    musicVerbSend = ctx.createGain();
    musicVerbSend.gain.value = 0.24;
    musicBus.connect(musicVerbSend);
    musicVerbSend.connect(reverbSend);

    makeNoiseBuffers(ctx);
    applyGains(true);
  }

  function setVolumes(opts = {}) {
    if (typeof opts.master === 'number') vol.master = clampNum(opts.master, 0, 1);
    if (typeof opts.sfx === 'number') vol.sfx = clampNum(opts.sfx, 0, 1);
    if (typeof opts.music === 'number') vol.music = clampNum(opts.music, 0, 1);
    applyGains();
  }

  function toggleMute() {
    muted = !muted;
    try { localStorage.setItem('ad_muted', muted ? '1' : '0'); } catch (e) { }
    applyGains();
    return muted;
  }

  function suspend() {
    if (ctx && ctx.state === 'running') {
      try { ctx.suspend(); } catch (e) { }
    }
  }

  function resume() {
    if (ctx && ctx.state === 'suspended') {
      try {
        ctx.resume();
        if (musicSession) {
          musicSession.nextTime = ctx.currentTime + 0.06;
        }
      } catch (e) { }
    }
  }

  /* ---------- Stereo Spatialization ---------- */
  function panForWorldX(worldX) {
    if (typeof worldX !== 'number' || !isFinite(worldX)) return 0;
    if (typeof G !== 'undefined' && G && G.p && typeof G.p.x === 'number') {
      return clampNum((worldX - G.p.x) / 14, -0.78, 0.78);
    }
    return clampNum(worldX / 20, -0.78, 0.78);
  }

  function sfxSpatial(fn, worldX) {
    const prev = spatialPan;
    spatialPan = panForWorldX(worldX);
    try {
      if (typeof fn === 'function') return fn();
      if (typeof fn === 'string' && typeof sfx[fn] === 'function') return sfx[fn]();
    } finally {
      spatialPan = prev;
    }
  }

  function routeOut(node, destBus, panVal, extraVerb = 0) {
    const targetBus = destBus || sfxBus;
    const p = panVal !== undefined ? panVal : (spatialPan !== null ? spatialPan : 0);
    let out = node;
    if (p !== 0 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clampNum(p, -0.88, 0.88);
      node.connect(panner);
      out = panner;
    }
    out.connect(targetBus);
    if (extraVerb > 0 && reverbSend) {
      const vs = ctx.createGain();
      vs.gain.value = extraVerb * (targetBus === sfxBus ? vol.sfx : vol.music);
      out.connect(vs);
      vs.connect(reverbSend);
    }
    return out;
  }

  /* ---------- Core Synth Primitives ---------- */
  const throttleMap = {};
  function throttle(key, ms) {
    const now = performance.now();
    if (throttleMap[key] && now - throttleMap[key] < ms) return true;
    throttleMap[key] = now;
    return false;
  }

  function oscTone(opts) {
    if (!ctx || !sfxBus) return;
    const {
      type = 'sine',
      f0 = 440,
      f1 = f0,
      dur = 0.15,
      gain = 0.12,
      when = 0,
      attack = 0.006,
      filter = null,
      freq = 2400,
      freqEnd = null,
      q = 1,
      pan = undefined,
      verb = 0,
      bus = sfxBus,
    } = opts;
    const t = Math.max(ctx.currentTime, ctx.currentTime + when);
    const endT = t + Math.max(0.015, dur);
    const o = ctx.createOscillator();
    o.type = type;
    const sF0 = Math.max(20, f0);
    const sF1 = Math.max(20, f1);
    o.frequency.setValueAtTime(sF0, t);
    if (sF1 !== sF0) o.frequency.exponentialRampToValueAtTime(sF1, endT);

    let chain = o;
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = filter;
      f.Q.value = q;
      f.frequency.setValueAtTime(Math.max(30, freq), t);
      if (freqEnd !== null) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), endT);
      chain.connect(f);
      chain = f;
    }

    const g = ctx.createGain();
    const atk = Math.min(attack, dur * 0.45);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.max(0.002, atk));
    g.gain.exponentialRampToValueAtTime(0.0001, endT);

    chain.connect(g);
    routeOut(g, bus, pan, verb);
    o.start(t);
    o.stop(endT + 0.025);
  }

  function noiseBurst(opts) {
    if (!ctx || !sfxBus || !whiteBuf) return;
    const {
      pink = false,
      dur = 0.15,
      gain = 0.2,
      f0 = 1800,
      f1 = 500,
      q = 1.2,
      when = 0,
      attack = 0.004,
      filter = 'bandpass',
      pan = undefined,
      verb = 0,
      bus = sfxBus,
    } = opts;
    const t = Math.max(ctx.currentTime, ctx.currentTime + when);
    const endT = t + Math.max(0.012, dur);
    const src = ctx.createBufferSource();
    src.buffer = pink && pinkBuf ? pinkBuf : whiteBuf;

    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    const sf0 = Math.max(30, f0);
    const sf1 = Math.max(30, f1);
    f.frequency.setValueAtTime(sf0, t);
    if (sf1 !== sf0) f.frequency.exponentialRampToValueAtTime(sf1, endT);

    const g = ctx.createGain();
    const atk = Math.min(attack, dur * 0.4);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.max(0.002, atk));
    g.gain.exponentialRampToValueAtTime(0.0001, endT);

    src.connect(f);
    f.connect(g);
    routeOut(g, bus, pan, verb);
    src.start(t, Math.random() * 1.1);
    src.stop(endT + 0.025);
  }

  function jitterPan(spread = 0.18) {
    return spatialPan !== null ? spatialPan : randRange(-spread, spread);
  }

  /* ---------- Studio-Grade Layered AAA Combat Foley SFX ---------- */
  const sfx = {
    shoot(p = 1) {
      if (!ctx || throttle('shoot', 42)) return;
      const pv = p * pitchVar(0.065);
      const pan = jitterPan(0.16);
      // Sub-punch + plasma bolt transient + crisp air snap
      oscTone({ type: 'sine', f0: 195 * pv, f1: 58, dur: 0.055, gain: 0.11, attack: 0.003, pan });
      oscTone({ type: 'sawtooth', f0: 960 * pv, f1: 290 * pv, dur: 0.075, gain: 0.075, attack: 0.003, filter: 'bandpass', freq: 1850 * pv, freqEnd: 560, q: 1.8, pan });
      noiseBurst({ dur: 0.026, gain: 0.08, f0: 4200, f1: 1600, q: 1.4, filter: 'highpass', pan });
    },

    burst() {
      if (!ctx || throttle('burst', 35)) return;
      const pv = pitchVar(0.07);
      const pan = jitterPan(0.22);
      oscTone({ type: 'square', f0: 1320 * pv, f1: 510 * pv, dur: 0.048, gain: 0.055, attack: 0.002, filter: 'lowpass', freq: 3400, pan });
      oscTone({ type: 'sine', f0: 240 * pv, f1: 85, dur: 0.04, gain: 0.08, attack: 0.002, pan });
      noiseBurst({ dur: 0.02, gain: 0.07, f0: 5000, f1: 2400, filter: 'highpass', pan });
    },

    arc() {
      if (!ctx) return;
      const pv = pitchVar(0.05);
      const pan = jitterPan(0.24);
      // Sweeping blade air cleave + steel ring + low swing body
      noiseBurst({ pink: true, dur: 0.19, gain: 0.34, f0: 420 * pv, f1: 3900, q: 1.3, pan, verb: 0.15 });
      oscTone({ type: 'triangle', f0: 270 * pv, f1: 105, dur: 0.14, gain: 0.14, pan });
      oscTone({ type: 'sine', f0: 1460 * pv, f1: 1380 * pv, dur: 0.16, gain: 0.055, attack: 0.004, pan, verb: 0.25 });
      oscTone({ type: 'sine', f0: 2210 * pv, f1: 2090 * pv, dur: 0.13, gain: 0.035, attack: 0.004, pan, verb: 0.25 });
    },

    beam() {
      if (!ctx) return;
      const pan = jitterPan(0.14);
      // Charged plasma hum + high-voltage crackle + harmonic core
      oscTone({ type: 'sawtooth', f0: 145, f1: 860, dur: 0.36, gain: 0.12, filter: 'lowpass', freq: 900, freqEnd: 3200, q: 3.5, pan, verb: 0.22 });
      noiseBurst({ dur: 0.4, gain: 0.22, f0: 3600, f1: 950, q: 3.2, pan, verb: 0.2 });
      oscTone({ type: 'sine', f0: 1680, f1: 2520, dur: 0.32, gain: 0.055, attack: 0.02, pan, verb: 0.3 });
      oscTone({ type: 'sine', f0: 110, f1: 72, dur: 0.28, gain: 0.16, pan });
    },

    pulse() {
      if (!ctx) return;
      // Deep sub-drop + expanding harmonic shimmer + shockwave whoosh
      oscTone({ type: 'sine', f0: 215 * pitchVar(0.04), f1: 38, dur: 0.48, gain: 0.34, attack: 0.005 });
      noiseBurst({ pink: true, dur: 0.36, gain: 0.3, f0: 260, f1: 2800, q: 0.9, verb: 0.28 });
      [0, 7, 12].forEach((st, i) => {
        oscTone({ type: 'triangle', f0: semi(220, st), f1: semi(220, st) * 1.03, dur: 0.42, gain: 0.065, when: 0.02 + i * 0.025, attack: 0.03, pan: (i - 1) * 0.35, verb: 0.35 });
      });
    },

    summon() {
      if (!ctx) return;
      // Crystalline teleport chime + ethereal shimmer
      [0, 7, 12, 19].forEach((st, i) => {
        const f = semi(392, st);
        oscTone({ type: 'triangle', f0: f, f1: f * 1.01, dur: 0.26, gain: 0.085, when: i * 0.055, pan: (i - 1.5) * 0.22, verb: 0.35 });
        oscTone({ type: 'sine', f0: f * 2, f1: f * 2.01, dur: 0.22, gain: 0.035, when: i * 0.055 + 0.01, pan: (1.5 - i) * 0.22, verb: 0.4 });
      });
      noiseBurst({ dur: 0.34, gain: 0.11, f0: 2200, f1: 6800, q: 2.2, verb: 0.3 });
    },

    ultimate() {
      if (!ctx) return;
      // Massive cinematic sub-bass drop + rising harmonic chord + explosive detonation tail
      oscTone({ type: 'sine', f0: 135, f1: 28, dur: 0.88, gain: 0.42, attack: 0.008 });
      oscTone({ type: 'sawtooth', f0: 55, f1: 110, dur: 0.42, gain: 0.18, filter: 'lowpass', freq: 260, freqEnd: 2600, q: 3.0, verb: 0.35 });
      [0, 7, 12, 16].forEach((st, i) => {
        const f = semi(220, st);
        oscTone({ type: 'sawtooth', f0: f, f1: f * 1.01, dur: 0.65, gain: 0.065, when: 0.04 + i * 0.03, attack: 0.04, filter: 'lowpass', freq: 2400, freqEnd: 650, pan: (i - 1.5) * 0.3, verb: 0.45 });
      });
      noiseBurst({ pink: true, dur: 0.92, gain: 0.44, f0: 1400, f1: 65, q: 0.7, when: 0.06, filter: 'lowpass', verb: 0.45 });
      noiseBurst({ dur: 0.24, gain: 0.22, f0: 3200, f1: 420, q: 1.0, when: 0.06, verb: 0.3 });
    },

    special() {
      if (!ctx) return;
      // Heroic ability surge
      oscTone({ type: 'sine', f0: 150, f1: 48, dur: 0.34, gain: 0.24, attack: 0.005 });
      oscTone({ type: 'sawtooth', f0: 110, f1: 440, dur: 0.44, gain: 0.14, filter: 'lowpass', freq: 420, freqEnd: 3000, q: 2.5, verb: 0.25 });
      noiseBurst({ pink: true, dur: 0.48, gain: 0.28, f0: 220, f1: 4200, q: 0.85, verb: 0.25 });
      oscTone({ type: 'sine', f0: 660, f1: 1320, dur: 0.38, gain: 0.09, when: 0.07, pan: -0.25, verb: 0.3 });
      oscTone({ type: 'triangle', f0: 990, f1: 1980, dur: 0.34, gain: 0.06, when: 0.09, pan: 0.25, verb: 0.3 });
    },

    hit() {
      if (!ctx || throttle('hit', 28)) return;
      const pv = pitchVar(0.09);
      const pan = jitterPan(0.2);
      // Tactile transient snap + meaty impact body
      noiseBurst({ dur: 0.022, gain: 0.16, f0: 3600 * pv, f1: 1400, filter: 'highpass', pan });
      noiseBurst({ dur: 0.075, gain: 0.22, f0: 2600 * pv, f1: 540, q: 1.8, pan });
      oscTone({ type: 'triangle', f0: 185 * pv, f1: 68, dur: 0.065, gain: 0.14, attack: 0.002, pan });
    },

    crit() {
      if (!ctx || throttle('crit', 38)) return;
      const pv = pitchVar(0.04);
      const pan = jitterPan(0.22);
      // Crisp metallic bell-snap + bright gold chime
      noiseBurst({ dur: 0.025, gain: 0.18, f0: 5200, f1: 2200, filter: 'highpass', pan });
      oscTone({ type: 'triangle', f0: 260 * pv, f1: 95, dur: 0.08, gain: 0.16, attack: 0.002, pan });
      oscTone({ type: 'sine', f0: 2093 * pv, f1: 2093 * pv, dur: 0.26, gain: 0.1, attack: 0.002, pan: pan - 0.15, verb: 0.35 });
      oscTone({ type: 'sine', f0: 3136 * pv, f1: 3150 * pv, dur: 0.22, gain: 0.07, when: 0.015, attack: 0.002, pan: pan + 0.15, verb: 0.4 });
      oscTone({ type: 'sine', f0: 4186 * pv, f1: 4186 * pv, dur: 0.18, gain: 0.04, when: 0.03, attack: 0.002, pan, verb: 0.4 });
    },

    kill() {
      if (!ctx || throttle('kill', 38)) return;
      const pv = pitchVar(0.06);
      const pan = jitterPan(0.24);
      const combo = (typeof G !== 'undefined' && G && G.combo) ? clampNum(G.combo, 0, 24) : 0;
      const penta = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
      const tailFreq = semi(440, penta[Math.min(penta.length - 1, Math.floor(combo / 2))]);
      // Visceral pop + debris burst + pitch-escalating musical tail
      oscTone({ type: 'sine', f0: 245 * pv, f1: 52, dur: 0.18, gain: 0.24, attack: 0.003, pan });
      noiseBurst({ pink: true, dur: 0.22, gain: 0.32, f0: 1900 * pv, f1: 130, q: 0.9, pan, verb: 0.18 });
      oscTone({ type: 'triangle', f0: tailFreq, f1: tailFreq * 1.015, dur: 0.19, gain: 0.07, when: 0.025, pan: -pan * 0.6, verb: 0.28 });
    },

    combo(n = 10) {
      if (!ctx || throttle('combo', 150)) return;
      const tier = n >= 100 ? 3 : n >= 50 ? 2 : n >= 25 ? 1 : 0;
      const base = [440, 523.25, 659.25, 783.99][tier];
      const steps = tier >= 3 ? [0, 4, 7, 11, 14, 19] : tier === 2 ? [0, 4, 7, 12, 16] : tier === 1 ? [0, 4, 7, 12] : [0, 4, 7];
      steps.forEach((st, i) => {
        const f = semi(base, st);
        const p = ((i / Math.max(1, steps.length - 1)) * 2 - 1) * 0.45;
        oscTone({ type: 'triangle', f0: f, f1: f * 1.008, dur: 0.22, gain: 0.095, when: i * 0.042, pan: p, verb: 0.32 });
        oscTone({ type: 'sine', f0: f * 2, f1: f * 2, dur: 0.18, gain: 0.04, when: i * 0.042 + 0.008, pan: p, verb: 0.38 });
      });
    },

    hurt() {
      if (!ctx || throttle('hurt', 110)) return;
      oscTone({ type: 'sawtooth', f0: 260, f1: 62, dur: 0.24, gain: 0.22, filter: 'lowpass', freq: 1100, freqEnd: 240 });
      oscTone({ type: 'sine', f0: 130, f1: 42, dur: 0.22, gain: 0.26 });
      noiseBurst({ pink: true, dur: 0.16, gain: 0.3, f0: 980, f1: 180, q: 1.0 });
    },

    dash() {
      if (!ctx || throttle('dash', 60)) return;
      const pan = jitterPan(0.2);
      // Filtered stereo air whoosh + subtle sub-thump
      noiseBurst({ pink: true, dur: 0.2, gain: 0.3, f0: 360, f1: 3100, q: 1.35, pan, verb: 0.14 });
      oscTone({ type: 'sine', f0: 150, f1: 52, dur: 0.085, gain: 0.16, attack: 0.003, pan });
      noiseBurst({ dur: 0.12, gain: 0.08, f0: 4200, f1: 1800, filter: 'highpass', when: 0.02, pan: -pan });
    },

    pickup() {
      if (!ctx) return;
      [0, 4, 7, 12].forEach((st, i) => {
        const f = semi(523.25, st);
        oscTone({ type: 'triangle', f0: f, f1: f * 1.006, dur: 0.16, gain: 0.11, when: i * 0.042, pan: (i - 1.5) * 0.2, verb: 0.26 });
        oscTone({ type: 'sine', f0: f * 2, f1: f * 2, dur: 0.12, gain: 0.035, when: i * 0.042 + 0.008, pan: (i - 1.5) * 0.2, verb: 0.3 });
      });
    },

    xp() {
      if (!ctx || throttle('xp', 32)) return;
      const now = performance.now();
      xpStreak = (now - lastXpTime < 650) ? Math.min(xpStreak + 1, 10) : 0;
      lastXpTime = now;
      const f = semi(1046.5, xpStreak) * pitchVar(0.02);
      const pan = jitterPan(0.28);
      oscTone({ type: 'sine', f0: f, f1: f * 1.35, dur: 0.075, gain: 0.065, attack: 0.003, pan, verb: 0.18 });
    },

    boom() {
      if (!ctx) return;
      const pan = jitterPan(0.12);
      oscTone({ type: 'sine', f0: 120, f1: 30, dur: 0.62, gain: 0.38, attack: 0.004, pan });
      noiseBurst({ dur: 0.03, gain: 0.28, f0: 2800, f1: 900, filter: 'highpass', pan });
      noiseBurst({ pink: true, dur: 0.66, gain: 0.5, f0: 980, f1: 55, q: 0.65, filter: 'lowpass', pan, verb: 0.35 });
    },

    level() {
      if (!ctx) return;
      // Heroic 4-note orchestral arpeggio fanfare + apex resolution & warm bass
      const notes = [0, 4, 7, 11, 12];
      oscTone({ type: 'sawtooth', f0: 196, f1: 196, dur: 0.85, gain: 0.1, attack: 0.04, filter: 'lowpass', freq: 720, verb: 0.35 });
      notes.forEach((st, i) => {
        const f = semi(392, st);
        const w = i * 0.078;
        const p = ((i / 4) * 2 - 1) * 0.42;
        oscTone({ type: 'triangle', f0: f, f1: f * 1.004, dur: i === 4 ? 0.55 : 0.24, gain: 0.11, when: w, pan: p, verb: 0.38 });
        oscTone({ type: 'sawtooth', f0: f, f1: f, dur: i === 4 ? 0.5 : 0.2, gain: 0.045, when: w, filter: 'lowpass', freq: 2400, pan: -p * 0.5, verb: 0.35 });
      });
    },

    achieve() {
      if (!ctx) return;
      // Radiant golden dual-chime chord
      oscTone({ type: 'triangle', f0: 293.66, f1: 587.33, dur: 0.48, gain: 0.08, when: 0.03, verb: 0.35 });
      [0, 4, 7, 11, 14].forEach((st, i) => {
        const f = semi(587.33, st);
        const p = (i - 2) * 0.22;
        oscTone({ type: 'sine', f0: f, f1: f, dur: 0.42, gain: 0.09, when: i * 0.055, pan: p, verb: 0.42 });
        oscTone({ type: 'sine', f0: f * 2, f1: f * 2.005, dur: 0.3, gain: 0.035, when: i * 0.055 + 0.015, pan: -p, verb: 0.45 });
      });
    },

    victory() {
      if (!ctx) return;
      // Triumphant major-9th synth fanfare
      oscTone({ type: 'sine', f0: 196, f1: 196, dur: 1.25, gain: 0.18, attack: 0.04, verb: 0.3 });
      oscTone({ type: 'sawtooth', f0: 196, f1: 196, dur: 1.15, gain: 0.08, attack: 0.06, filter: 'lowpass', freq: 920, freqEnd: 1800, verb: 0.4 });
      [0, 4, 7, 11, 14, 16, 19].forEach((st, i) => {
        const f = semi(392, st);
        const p = ((i / 6) * 2 - 1) * 0.52;
        const lastNote = i === 6;
        oscTone({ type: 'triangle', f0: f, f1: f * 1.004, dur: lastNote ? 0.85 : 0.4, gain: 0.1, when: i * 0.075, pan: p, verb: 0.42 });
        oscTone({ type: 'sine', f0: f * 2, f1: f * 2, dur: lastNote ? 0.7 : 0.28, gain: 0.038, when: i * 0.075 + 0.015, pan: -p * 0.7, verb: 0.45 });
      });
    },

    bossIntro() {
      if (!ctx) return;
      // Massive cinematic low brass horn ("Braaam")
      const freqs = [55, 55.45, 82.41, 110.3];
      freqs.forEach((f, i) => {
        oscTone({
          type: 'sawtooth',
          f0: f * 1.02,
          f1: f * 0.94,
          dur: 1.55,
          gain: i < 2 ? 0.15 : 0.085,
          attack: 0.06,
          filter: 'lowpass',
          freq: 190,
          freqEnd: 1350,
          q: 3.2,
          pan: (i % 2 ? 1 : -1) * 0.28,
          verb: 0.48,
        });
      });
      oscTone({ type: 'sine', f0: 44, f1: 30, dur: 1.5, gain: 0.34, attack: 0.03 });
      noiseBurst({ pink: true, dur: 1.35, gain: 0.32, f0: 140, f1: 620, q: 0.7, verb: 0.45 });
    },

    boss() {
      sfx.bossIntro();
    },

    bossPhase() {
      if (!ctx) return;
      // Dramatic power-surge sweep + metallic impact peak
      oscTone({ type: 'sawtooth', f0: 65, f1: 310, dur: 0.72, gain: 0.18, attack: 0.04, filter: 'lowpass', freq: 240, freqEnd: 3200, q: 4.0, verb: 0.35 });
      noiseBurst({ pink: true, dur: 0.68, gain: 0.28, f0: 220, f1: 3600, q: 1.4, verb: 0.35 });
      oscTone({ type: 'sine', f0: 130, f1: 34, dur: 0.65, gain: 0.34, when: 0.58, attack: 0.005 });
      oscTone({ type: 'sine', f0: 1180, f1: 920, dur: 0.42, gain: 0.09, when: 0.58, attack: 0.003, verb: 0.42 });
    },

    eshot() {
      if (!ctx || throttle('eshot', 65)) return;
      const pv = pitchVar(0.07);
      const pan = jitterPan(0.28);
      oscTone({ type: 'triangle', f0: 540 * pv, f1: 230 * pv, dur: 0.11, gain: 0.06, attack: 0.003, filter: 'bandpass', freq: 1100, q: 1.5, pan });
      oscTone({ type: 'sine', f0: 480 * pv, f1: 250 * pv, dur: 0.1, gain: 0.04, pan });
    },

    portal() {
      if (!ctx) return;
      // Shimmering ethereal fifth/ninth chord
      [0, 7, 12, 14, 19].forEach((st, i) => {
        const f = semi(261.63, st);
        const p = ((i / 4) * 2 - 1) * 0.5;
        oscTone({ type: 'sine', f0: f, f1: f * 1.012, dur: 0.72, gain: 0.095, when: i * 0.085, attack: 0.04, pan: p, verb: 0.5 });
        oscTone({ type: 'triangle', f0: f * 2, f1: f * 2.01, dur: 0.55, gain: 0.032, when: i * 0.085 + 0.02, attack: 0.05, pan: -p, verb: 0.5 });
      });
      noiseBurst({ dur: 0.55, gain: 0.08, f0: 1800, f1: 5200, q: 2.0, verb: 0.4 });
    },

    ui() {
      if (!ctx) return;
      oscTone({ type: 'sine', f0: 760, f1: 1140, dur: 0.042, gain: 0.065, attack: 0.002 });
      noiseBurst({ dur: 0.014, gain: 0.04, f0: 4600, f1: 2400, filter: 'highpass' });
    },

    uiHover() {
      if (!ctx || throttle('uiHover', 45)) return;
      oscTone({ type: 'sine', f0: 1520, f1: 1820, dur: 0.024, gain: 0.032, attack: 0.002 });
    },

    warn() {
      if (!ctx || throttle('warn', 170)) return;
      oscTone({ type: 'triangle', f0: 880, f1: 880, dur: 0.085, gain: 0.075, filter: 'bandpass', freq: 1400, q: 2 });
      oscTone({ type: 'triangle', f0: 660, f1: 640, dur: 0.095, gain: 0.075, when: 0.095, filter: 'bandpass', freq: 1100, q: 2 });
    },

    telegraph() {
      if (!ctx || throttle('tg', 85)) return;
      const pan = jitterPan(0.2);
      noiseBurst({ pink: true, dur: 0.26, gain: 0.34, f0: 210, f1: 1550, q: 1.6, pan, verb: 0.2 });
      oscTone({ type: 'sawtooth', f0: 96, f1: 42, dur: 0.3, gain: 0.18, filter: 'lowpass', freq: 420, pan });
    },

    switchOn() {
      if (!ctx) return;
      noiseBurst({ dur: 0.02, gain: 0.09, f0: 3200, f1: 1200, filter: 'highpass' });
      oscTone({ type: 'triangle', f0: 523.25, f1: 523.25, dur: 0.09, gain: 0.09, verb: 0.2 });
      oscTone({ type: 'triangle', f0: 783.99, f1: 788, dur: 0.16, gain: 0.1, when: 0.075, verb: 0.28 });
    },

    switchBad() {
      if (!ctx) return;
      noiseBurst({ dur: 0.03, gain: 0.1, f0: 1200, f1: 300 });
      oscTone({ type: 'sawtooth', f0: 220, f1: 105, dur: 0.28, gain: 0.13, filter: 'lowpass', freq: 780 });
      oscTone({ type: 'sawtooth', f0: 207, f1: 98, dur: 0.28, gain: 0.09, filter: 'lowpass', freq: 720 });
    },

    gate() {
      if (!ctx) return;
      // Heavy stone/iron rumble + ancient resonant chime triad
      oscTone({ type: 'sine', f0: 52, f1: 34, dur: 1.25, gain: 0.28, attack: 0.05 });
      oscTone({ type: 'sawtooth', f0: 55, f1: 98, dur: 1.15, gain: 0.14, attack: 0.08, filter: 'lowpass', freq: 240, freqEnd: 520, verb: 0.35 });
      noiseBurst({ pink: true, dur: 1.25, gain: 0.34, f0: 95, f1: 760, q: 0.7, verb: 0.4 });
      [0, 5, 10].forEach((st, i) => {
        const f = semi(329.63, st);
        oscTone({ type: 'triangle', f0: f, f1: f, dur: 0.48, gain: 0.085, when: 0.28 + i * 0.12, pan: (i - 1) * 0.3, verb: 0.42 });
      });
    },

    secret() {
      if (!ctx) return;
      [0, 4, 7, 12, 16, 19].forEach((st, i) => {
        const f = semi(659.25, st);
        const p = ((i / 5) * 2 - 1) * 0.48;
        oscTone({ type: 'sine', f0: f, f1: f * 1.005, dur: 0.34, gain: 0.085, when: i * 0.068, pan: p, verb: 0.42 });
        oscTone({ type: 'triangle', f0: f * 0.5, f1: f * 0.5, dur: 0.28, gain: 0.04, when: i * 0.068, pan: -p * 0.5, verb: 0.35 });
      });
    },

    trap() {
      if (!ctx || throttle('trap', 180)) return;
      const pan = jitterPan(0.25);
      noiseBurst({ dur: 0.025, gain: 0.16, f0: 3800, f1: 1200, filter: 'highpass', pan });
      noiseBurst({ pink: true, dur: 0.28, gain: 0.24, f0: 1650, f1: 280, q: 1.3, pan, verb: 0.16 });
    },

    status() {
      if (!ctx || throttle('status', 140)) return;
      oscTone({ type: 'triangle', f0: 840, f1: 1380, dur: 0.13, gain: 0.065, pan: -0.2, verb: 0.24 });
      oscTone({ type: 'sine', f0: 846, f1: 1392, dur: 0.13, gain: 0.045, pan: 0.2, verb: 0.24 });
    },

    land() {
      if (!ctx) return;
      oscTone({ type: 'sine', f0: 96, f1: 36, dur: 0.2, gain: 0.24, attack: 0.003 });
      noiseBurst({ pink: true, dur: 0.18, gain: 0.32, f0: 260, f1: 60, q: 0.85, filter: 'lowpass', verb: 0.18 });
    },

    lowHp() {
      if (!ctx || throttle('lowHp', 950)) return;
      oscTone({ type: 'sine', f0: 98, f1: 48, dur: 0.13, gain: 0.18, attack: 0.008, when: 0 });
      oscTone({ type: 'sine', f0: 84, f1: 42, dur: 0.15, gain: 0.14, attack: 0.008, when: 0.16 });
    },

    crate() {
      if (!ctx || throttle('crate', 45)) return;
      const pan = jitterPan(0.25);
      oscTone({ type: 'triangle', f0: 210 * pitchVar(0.1), f1: 75, dur: 0.09, gain: 0.16, pan });
      for (let i = 0; i < 3; i++) {
        noiseBurst({ dur: 0.055, gain: 0.16 - i * 0.03, f0: randRange(1600, 3200), f1: 420, q: 1.6, when: i * 0.028, pan: pan + (i - 1) * 0.18, verb: 0.15 });
      }
    },
    shatter() {
      sfx.crate();
    },
  };

  /* ---------- Adaptive 3-Layer Dynamic Soundtrack ---------- */
  const MODES = {
    minor:    [0, 3, 5, 7, 10, 12, 15, 17],
    dorian:   [0, 2, 3, 7, 9, 12, 14, 15],
    phrygian: [0, 1, 5, 7, 8, 12, 13, 17],
    lydian:   [0, 4, 6, 7, 11, 12, 16, 18],
  };

  function readLiveIntensity(baseIntense) {
    let isBoss = !!baseIntense;
    let inCombat = !!baseIntense;
    let highCombo = false;
    if (typeof G !== 'undefined' && G) {
      if (G.stage === 'boss') isBoss = true;
      if (Array.isArray(G.bosses) && G.bosses.some(b => b && b.alive)) isBoss = true;
      if ((G.combo || 0) >= 15) highCombo = true;
      if (isBoss || (Array.isArray(G.enemies) && G.enemies.some(e => e && e.alive))) {
        inCombat = true;
      }
    }
    return {
      inCombat,
      isBoss,
      overdrive: isBoss || highCombo,
    };
  }

  function stopMusic() {
    if (!musicSession) return;
    const sess = musicSession;
    musicSession = null;
    if (sess.timer) clearInterval(sess.timer);
    if (ctx && sess.sessionGain) {
      try {
        const now = ctx.currentTime;
        sess.sessionGain.gain.cancelScheduledValues(now);
        sess.sessionGain.gain.setValueAtTime(Math.max(0.0001, sess.sessionGain.gain.value), now);
        sess.sessionGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      } catch (e) { }
    }
    setTimeout(() => {
      for (const n of sess.continuous) {
        try { if (typeof n.stop === 'function') n.stop(); } catch (e) { }
        try { if (typeof n.disconnect === 'function') n.disconnect(); } catch (e) { }
      }
      for (const n of sess.disconnectList) {
        try { if (typeof n.disconnect === 'function') n.disconnect(); } catch (e) { }
      }
    }, 120);
  }

  function startMusic(intense = false, key = { root: 55, mode: 'minor' }) {
    if (!ctx || !musicBus) return;
    stopMusic();

    const root = (key && key.root) || 55;
    const modeName = (key && key.mode) || 'minor';
    const scale = MODES[modeName] || MODES.minor;

    const sessionGain = ctx.createGain();
    sessionGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    sessionGain.gain.exponentialRampToValueAtTime(1.0, ctx.currentTime + 0.25);
    sessionGain.connect(musicBus);

    // 3 Independent Adaptive Layer Buses
    const l1Bus = ctx.createGain();
    const l2Bus = ctx.createGain();
    const l3Bus = ctx.createGain();
    const initState = readLiveIntensity(intense);
    l1Bus.gain.value = 1.0;
    l2Bus.gain.value = initState.inCombat ? 1.0 : 0.0001;
    l3Bus.gain.value = initState.overdrive ? 1.0 : 0.0001;
    l1Bus.connect(sessionGain);
    l2Bus.connect(sessionGain);
    l3Bus.connect(sessionGain);

    // Stereo ping-pong delay for haunting arpeggios & heroic leads
    const dTime = (60 / (intense ? 136 : 112)) * 0.75;
    const delayL = ctx.createDelay(1.0);
    const delayR = ctx.createDelay(1.0);
    delayL.delayTime.value = dTime;
    delayR.delayTime.value = dTime * 0.5;
    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.value = 0.34;
    fbR.gain.value = 0.32;
    const dFilter = ctx.createBiquadFilter();
    dFilter.type = 'lowpass';
    dFilter.frequency.value = 2100;
    delayL.connect(dFilter);
    dFilter.connect(fbL);
    fbL.connect(delayR);
    delayR.connect(fbR);
    fbR.connect(delayL);

    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.42;
    if (typeof ctx.createStereoPanner === 'function') {
      const pL = ctx.createStereoPanner(); pL.pan.value = -0.65;
      const pR = ctx.createStereoPanner(); pR.pan.value = 0.65;
      delayL.connect(pL); pL.connect(delayWet);
      delayR.connect(pR); pR.connect(delayWet);
    } else {
      delayL.connect(delayWet);
      delayR.connect(delayWet);
    }
    delayWet.connect(sessionGain);

    // Layer 1 Continuous Sub-Bass Drone
    const drone1 = ctx.createOscillator();
    const drone2 = ctx.createOscillator();
    const droneSub = ctx.createOscillator();
    const droneLP = ctx.createBiquadFilter();
    const droneGain = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();

    drone1.type = 'sawtooth';
    drone2.type = 'triangle';
    droneSub.type = 'sine';
    drone1.frequency.value = root;
    drone2.frequency.value = root * 1.498; // warm fifth
    droneSub.frequency.value = root;
    droneLP.type = 'lowpass';
    droneLP.frequency.value = 290;
    droneLP.Q.value = 3.2;
    droneGain.gain.value = 0.16;

    lfo.frequency.value = 0.065;
    lfoGain.gain.value = 165;
    lfo.connect(lfoGain);
    lfoGain.connect(droneLP.frequency);

    drone1.connect(droneLP);
    drone2.connect(droneLP);
    droneSub.connect(droneGain);
    droneLP.connect(droneGain);
    droneGain.connect(l1Bus);

    drone1.start();
    drone2.start();
    droneSub.start();
    lfo.start();

    // Chord progressions (scale degree roots per bar)
    const prog = modeName === 'phrygian' ? [0, 1, 4, 0] : modeName === 'lydian' ? [0, 3, 4, 2] : [0, 5, 6, 4];
    const arpPat = [0, 4, 2, 5, 3, 6, 4, 7];
    const leadPat = [
      0, -1, 2, 4, -1, 5, 4, 2,
      3, -1, 4, 7, 6, -1, 4, -1,
      5, -1, 4, 2, 3, -1, 2, 0,
      4, 5, 7, -1, 5, 4, 2, -1,
    ];

    function degFreq(octaveMul, deg) {
      const octShift = Math.floor(deg / scale.length);
      const idx = ((deg % scale.length) + scale.length) % scale.length;
      return root * octaveMul * Math.pow(2, (scale[idx] + octShift * 12) / 12);
    }

    function schedNote(t, opts) {
      const {
        type = 'triangle', f0, f1 = f0, dur, gain, atk = 0.008,
        filter = 'lowpass', freq = 2200, freqEnd = null, q = 1,
        bus, pan = 0, sendDelay = false,
      } = opts;
      const o = ctx.createOscillator();
      o.type = type;
      const sf0 = Math.max(20, f0);
      const sf1 = Math.max(20, f1);
      o.frequency.setValueAtTime(sf0, t);
      if (sf1 !== sf0) o.frequency.exponentialRampToValueAtTime(sf1, t + dur);

      let chain = o;
      if (filter) {
        const fl = ctx.createBiquadFilter();
        fl.type = filter;
        fl.Q.value = q;
        fl.frequency.setValueAtTime(Math.max(40, freq), t);
        if (freqEnd !== null) fl.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
        chain.connect(fl);
        chain = fl;
      }

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(atk, dur * 0.45));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      chain.connect(g);

      let out = g;
      if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
        const sp = ctx.createStereoPanner();
        sp.pan.value = clampNum(pan, -0.85, 0.85);
        g.connect(sp);
        out = sp;
      }
      out.connect(bus);
      if (sendDelay) out.connect(delayL);
      o.start(t);
      o.stop(t + dur + 0.03);
    }

    function schedDrumNoise(t, dur, gain, f0, f1, filterType, q, bus, pan = 0) {
      if (!whiteBuf) return;
      const src = ctx.createBufferSource();
      src.buffer = filterType === 'highpass' ? whiteBuf : (pinkBuf || whiteBuf);
      const fl = ctx.createBiquadFilter();
      fl.type = filterType;
      fl.Q.value = q;
      fl.frequency.setValueAtTime(Math.max(40, f0), t);
      if (f1 !== f0) fl.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(Math.max(0.0002, gain), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(fl);
      fl.connect(g);
      if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
        const sp = ctx.createStereoPanner();
        sp.pan.value = pan;
        g.connect(sp);
        sp.connect(bus);
      } else {
        g.connect(bus);
      }
      src.start(t, Math.random() * 1.1);
      src.stop(t + dur + 0.02);
    }

    const sess = {
      step: 0,
      nextTime: ctx.currentTime + 0.06,
      sessionGain,
      continuous: [drone1, drone2, droneSub, lfo],
      disconnectList: [l1Bus, l2Bus, l3Bus, delayL, delayR, fbL, fbR, dFilter, delayWet, droneLP, droneGain, lfoGain, sessionGain],
      timer: null,
    };

    function scheduleStep(stepIdx, t, state, stepDur) {
      const bar = Math.floor(stepIdx / 16) % 4;
      const s16 = stepIdx % 16;
      const barRootDeg = prog[bar];

      // --- LAYER 1: Exploration (Shimmering stereo pad + haunting sparse arpeggio) ---
      if (stepIdx % 32 === 0) {
        // Lush stereo dungeon pad chord every 2 bars
        const padDur = stepDur * 30;
        [0, 2, 4].forEach((offset, i) => {
          const f = degFreq(2, barRootDeg + offset);
          schedNote(t, {
            type: 'triangle', f0: f, f1: f * 1.003, dur: padDur, gain: 0.055,
            atk: 0.9, filter: 'lowpass', freq: 1150, bus: l1Bus, pan: (i - 1) * 0.55,
          });
        });
      }
      // Haunting sparse arpeggio on 8th notes (with rests so it breathes)
      if (s16 % 2 === 0 && (s16 !== 6 && s16 !== 14)) {
        const arpIdx = Math.floor(stepIdx / 2) % arpPat.length;
        const f = degFreq(4, arpPat[arpIdx] + (bar % 2));
        schedNote(t, {
          type: 'triangle', f0: f, dur: stepDur * 2.4, gain: 0.11,
          atk: 0.008, filter: 'lowpass', freq: 2300, freqEnd: 800,
          bus: l1Bus, pan: ((arpIdx % 2) ? 0.38 : -0.38), sendDelay: true,
        });
      }

      // --- LAYER 2: Combat Intensity (Kick, Snare, Syncopated Hats, Rhythmic Bass) ---
      if (state.inCombat) {
        // Punchy Kick
        const kickHit = state.overdrive
          ? (s16 === 0 || s16 === 6 || s16 === 8 || s16 === 14)
          : (s16 === 0 || s16 === 8 || (bar % 2 === 1 && s16 === 10));
        if (kickHit) {
          schedNote(t, {
            type: 'sine', f0: state.overdrive ? 150 : 132, f1: 40,
            dur: 0.16, gain: state.overdrive ? 0.46 : 0.36, atk: 0.002, filter: null, bus: l2Bus,
          });
          schedDrumNoise(t, 0.012, 0.12, 3400, 1200, 'highpass', 1, l2Bus, 0);
        }

        // Crisp Snare with resonant body
        const snareHit = (s16 === 4 || s16 === 12);
        const snareGhost = state.overdrive && s16 === 15;
        if (snareHit || snareGhost) {
          const vel = snareGhost ? 0.45 : 1.0;
          schedDrumNoise(t, 0.13, 0.18 * vel, 2100, 900, 'bandpass', 1.2, l2Bus, 0.05);
          schedNote(t, {
            type: 'triangle', f0: 215, f1: 125, dur: 0.075, gain: 0.15 * vel,
            atk: 0.002, filter: null, bus: l2Bus,
          });
        }

        // Syncopated Hi-Hats
        if (s16 % 2 === 0 || (state.overdrive && s16 % 4 === 3)) {
          const open = (s16 === 10 || s16 === 14);
          schedDrumNoise(t, open ? 0.1 : 0.036, open ? 0.065 : (s16 % 4 === 2 ? 0.055 : 0.035), 8800, 7400, 'highpass', 1.1, l2Bus, -0.22);
        }

        // Rhythmic 8th-note Combat Bass Pulse
        if (s16 % 2 === 0) {
          const bf = degFreq(1, barRootDeg + (s16 === 14 ? 4 : 0));
          schedNote(t, {
            type: 'sawtooth', f0: bf, dur: stepDur * 1.6, gain: 0.14,
            atk: 0.005, filter: 'lowpass', freq: 720, freqEnd: 190, q: 2.2, bus: l2Bus,
          });
        }
      }

      // --- LAYER 3: Boss Overdrive / High Combo Fever ---
      if (state.overdrive) {
        // Driving 16th-note Saw/FM Bassline
        const octJump = (s16 % 4 === 2 || s16 === 15) ? 2 : 1;
        const bassF = degFreq(octJump, barRootDeg);
        schedNote(t, {
          type: 'sawtooth', f0: bassF, dur: stepDur * 0.92, gain: 0.145,
          atk: 0.004, filter: 'lowpass', freq: 1450, freqEnd: 240, q: 3.4, bus: l3Bus,
        });

        // Heroic Lead Synth Melody in biome scale
        const leadNote = leadPat[stepIdx % leadPat.length];
        if (leadNote >= 0) {
          const lf = degFreq(4, leadNote + (bar === 3 ? 2 : 0));
          schedNote(t, {
            type: 'sawtooth', f0: lf, f1: lf * 1.003, dur: stepDur * 1.8, gain: 0.09,
            atk: 0.008, filter: 'lowpass', freq: 2900, freqEnd: 1200, q: 1.8,
            bus: l3Bus, pan: -0.22, sendDelay: true,
          });
          schedNote(t, {
            type: 'square', f0: lf * 1.004, dur: stepDur * 1.6, gain: 0.045,
            atk: 0.01, filter: 'lowpass', freq: 2200, bus: l3Bus, pan: 0.24,
          });
        }

        // Dramatic Brass / Power Chord Stabs on downbeats & syncopated accents
        if (s16 === 0 || (bar % 2 === 1 && s16 === 14)) {
          [0, 4, 7].forEach((offset, i) => {
            const cf = degFreq(2, barRootDeg + offset);
            schedNote(t, {
              type: 'sawtooth', f0: cf, dur: stepDur * 3.4, gain: 0.068,
              atk: 0.018, filter: 'lowpass', freq: 480, freqEnd: 2500, q: 2.2,
              bus: l3Bus, pan: (i - 1) * 0.48,
            });
          });
        }
      }
    }

    sess.timer = setInterval(() => {
      if (!ctx || musicSession !== sess) return;
      if (ctx.state !== 'running') {
        sess.nextTime = ctx.currentTime + 0.06;
        return;
      }
      const now = ctx.currentTime;
      const state = readLiveIntensity(intense);

      // Smoothly crossfade layer buses based on live combat & boss/combo state
      l1Bus.gain.setTargetAtTime(state.overdrive ? 0.72 : 1.0, now, 0.35);
      l2Bus.gain.setTargetAtTime(state.inCombat ? 1.0 : 0.0001, now, 0.35);
      l3Bus.gain.setTargetAtTime(state.overdrive ? 1.0 : 0.0001, now, 0.3);

      const bpm = state.isBoss ? 136 : state.overdrive ? 126 : 112;
      const stepDur = 60 / bpm / 4; // 16th note

      // Prevent catch-up flood after tab switch
      if (sess.nextTime < now - 0.2) sess.nextTime = now + 0.04;

      const scheduleAhead = 0.14;
      while (sess.nextTime < now + scheduleAhead) {
        scheduleStep(sess.step, sess.nextTime, state, stepDur);
        sess.nextTime += stepDur;
        sess.step++;
      }
    }, 40);

    musicSession = sess;
  }

  /* ---------- Upgrade global AUDIO in-place ---------- */
  AUDIO.init = init;
  AUDIO.startMusic = startMusic;
  AUDIO.stopMusic = stopMusic;
  AUDIO.toggleMute = toggleMute;
  AUDIO.setVolumes = setVolumes;
  AUDIO.suspend = suspend;
  AUDIO.resume = resume;
  AUDIO.sfxSpatial = sfxSpatial;
  AUDIO.panFor = panForWorldX;
  Object.assign(AUDIO.sfx, sfx);
  Object.defineProperty(AUDIO, 'muted', {
    get() { return muted; },
    configurable: true,
    enumerable: true,
  });
})();
