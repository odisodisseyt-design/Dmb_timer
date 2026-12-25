(() => {
  // ../opt/pillowfort/web-kit/platform.ts
  var HOST_STORAGE_TIMEOUT_MS = 2e3;
  var timedOutStorages = /* @__PURE__ */ new WeakSet();
  function getPillowfort() {
    return globalThis.pillowfort;
  }
  function callHostStorage(storage, fn) {
    if (timedOutStorages.has(storage)) {
      return Promise.reject(new Error("Host storage timed out"));
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        timedOutStorages.add(storage);
        console.warn(
          "[web-kit] host storage timed out; falling back to localStorage for this session."
        );
        reject(new Error("Host storage timed out"));
      }, HOST_STORAGE_TIMEOUT_MS);
      Promise.resolve().then(fn).then(
        (value) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            resolve(value);
          }
        },
        (err) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(err);
          }
        }
      );
    });
  }
  function readLocalStorage(key, defaultValue) {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      if (raw === null || raw === void 0) return defaultValue;
      return JSON.parse(raw);
    } catch {
      return defaultValue;
    }
  }
  function writeLocalStorage(key, value) {
    try {
      if (value === void 0) {
        globalThis.localStorage?.removeItem(key);
        return;
      }
      const serialized = JSON.stringify(value);
      if (serialized !== void 0) {
        globalThis.localStorage?.setItem(key, serialized);
      }
    } catch {
    }
  }
  async function loadState(key, defaultValue) {
    const storage = getPillowfort()?.storage;
    if (storage?.get) {
      try {
        const value = await callHostStorage(
          storage,
          () => storage.get(key, defaultValue)
        );
        return value === null || value === void 0 ? defaultValue : value;
      } catch {
      }
    }
    return readLocalStorage(key, defaultValue);
  }
  async function saveState(key, value) {
    const storage = getPillowfort()?.storage;
    if (storage?.set) {
      try {
        return await callHostStorage(storage, () => storage.set(key, value));
      } catch {
      }
    }
    writeLocalStorage(key, value);
    return value;
  }

  // ../opt/pillowfort/web-kit/audio.ts
  function clamp01(v) {
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
  }
  async function readSavedMute(key) {
    const val = await loadState(key, null);
    return typeof val === "boolean" ? val : null;
  }
  function writeSavedMute(key, muted) {
    void saveState(key, muted);
  }
  function createAudio(options = {}) {
    let bgmVolume = clamp01(options.bgmVolume ?? 0.5);
    let sfxVolume = clamp01(options.sfxVolume ?? 0.8);
    let muted = Boolean(options.muted ?? false);
    const muteStorageKey = options.muteStorageKey;
    const defaultSfxMinGapMs = Math.max(0, options.defaultSfxMinGapMs ?? 40);
    const now = options.now ?? (() => performance.now());
    let ctx = null;
    let masterGain = null;
    let bgmGain = null;
    let sfxGain = null;
    let disposed = false;
    let muteExplicitlySet = false;
    const rawBytes = /* @__PURE__ */ new Map();
    const decoded = /* @__PURE__ */ new Map();
    const pendingLoads = /* @__PURE__ */ new Map();
    const registeredKeys = /* @__PURE__ */ new Set();
    const pendingDecodes = /* @__PURE__ */ new Map();
    const lastSfxAt = /* @__PURE__ */ new Map();
    let currentBgm = null;
    let pendingBgm = null;
    let loadingBgmKey = null;
    let bgmGeneration = 0;
    if (muteStorageKey) {
      void readSavedMute(muteStorageKey).then((saved) => {
        if (!disposed && !muteExplicitlySet && saved !== null) {
          muted = saved;
          syncGains();
        }
      });
    }
    function syncGains() {
      if (masterGain) masterGain.gain.value = muted ? 0 : 1;
      if (bgmGain) bgmGain.gain.value = bgmVolume;
      if (sfxGain) sfxGain.gain.value = sfxVolume;
    }
    function ensureContext() {
      if (disposed) return null;
      if (ctx) return ctx;
      const ctor = options.createContext ?? (() => {
        const AudioCtx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (!AudioCtx) throw new Error("AudioContext unavailable");
        return new AudioCtx();
      });
      try {
        ctx = ctor();
        masterGain = ctx.createGain();
        bgmGain = ctx.createGain();
        sfxGain = ctx.createGain();
        bgmGain.connect(masterGain);
        sfxGain.connect(masterGain);
        masterGain.connect(ctx.destination);
        syncGains();
        return ctx;
      } catch {
        ctx = null;
        return null;
      }
    }
    async function fetchBytes(url) {
      try {
        const res = await fetch(String(url));
        if (!res.ok) return null;
        return await res.arrayBuffer();
      } catch {
        return null;
      }
    }
    async function resolveBuffer(keyOrUrl) {
      if (disposed) return null;
      const cached = decoded.get(keyOrUrl);
      if (cached) return cached;
      const inflight = pendingDecodes.get(keyOrUrl);
      if (inflight) return inflight;
      const task = (async () => {
        try {
          const pendingLoad = pendingLoads.get(keyOrUrl);
          if (pendingLoad) {
            await pendingLoad;
            if (disposed) return null;
            const afterLoad = decoded.get(keyOrUrl);
            if (afterLoad) return afterLoad;
          }
          const audioCtx = ensureContext();
          if (!audioCtx) return null;
          let bytes = rawBytes.get(keyOrUrl);
          if (!bytes) {
            if (registeredKeys.has(keyOrUrl)) return null;
            const fetched = await fetchBytes(keyOrUrl);
            if (!fetched || disposed) return null;
            bytes = fetched;
          }
          const buf = await audioCtx.decodeAudioData(bytes.slice(0));
          if (disposed) return null;
          rawBytes.delete(keyOrUrl);
          decoded.set(keyOrUrl, buf);
          return buf;
        } catch {
          rawBytes.delete(keyOrUrl);
          return null;
        } finally {
          pendingDecodes.delete(keyOrUrl);
        }
      })();
      pendingDecodes.set(keyOrUrl, task);
      return task;
    }
    function stopBgm(fadeMs = 0) {
      bgmGeneration++;
      pendingBgm = null;
      loadingBgmKey = null;
      if (!currentBgm) return;
      const active = currentBgm;
      currentBgm = null;
      try {
        if (fadeMs > 0 && ctx && active.gain.gain.linearRampToValueAtTime) {
          const t = ctx.currentTime;
          active.gain.gain.cancelScheduledValues?.(t);
          active.gain.gain.setValueAtTime?.(active.gain.gain.value, t);
          active.gain.gain.linearRampToValueAtTime(0, t + fadeMs / 1e3);
          active.source.stop(t + fadeMs / 1e3);
        } else {
          active.source.stop();
        }
      } catch {
      }
    }
    function startBgmNow(key, opts, gen) {
      loadingBgmKey = key;
      void resolveBuffer(key).then((buffer) => {
        if (gen === bgmGeneration && loadingBgmKey === key) {
          loadingBgmKey = null;
        }
        if (disposed || gen !== bgmGeneration || !buffer || !ctx || !bgmGain) {
          return;
        }
        if (ctx.state === "suspended") {
          pendingBgm = { key, opts };
          return;
        }
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const targetVol = clamp01(opts.volume ?? 1);
        source.buffer = buffer;
        source.loop = opts.loop ?? true;
        source.connect(gain);
        gain.connect(bgmGain);
        const fadeMs = Math.max(0, opts.fadeMs ?? 0);
        if (fadeMs > 0 && gain.gain.linearRampToValueAtTime) {
          const t = ctx.currentTime;
          gain.gain.setValueAtTime?.(0, t);
          gain.gain.linearRampToValueAtTime(targetVol, t + fadeMs / 1e3);
        } else {
          gain.gain.value = targetVol;
        }
        source.onended = () => {
          if (currentBgm?.source === source) {
            currentBgm = null;
          }
        };
        source.start();
        currentBgm = { key, source, gain };
      });
    }
    function playBgm(keyOrUrl, opts = {}) {
      if (disposed) return;
      if (currentBgm?.key === keyOrUrl || loadingBgmKey === keyOrUrl) return;
      stopBgm(opts.fadeMs ?? 0);
      const gen = ++bgmGeneration;
      const audioCtx = ensureContext();
      if (!audioCtx || audioCtx.state === "suspended") {
        pendingBgm = { key: keyOrUrl, opts };
        return;
      }
      startBgmNow(keyOrUrl, opts, gen);
    }
    async function unlock() {
      if (disposed) return;
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      if (audioCtx.state === "suspended") {
        try {
          await audioCtx.resume();
        } catch {
          return;
        }
      }
      if (audioCtx.state === "running") {
        abort.abort();
        if (pendingBgm && !disposed) {
          const { key, opts } = pendingBgm;
          pendingBgm = null;
          startBgmNow(key, opts, bgmGeneration);
        }
      }
    }
    const abort = new AbortController();
    const win = globalThis.window;
    if (win?.addEventListener) {
      const onGesture = () => {
        void unlock();
      };
      win.addEventListener("pointerdown", onGesture, { signal: abort.signal });
      win.addEventListener("keydown", onGesture, { signal: abort.signal });
    }
    return {
      get context() {
        return ctx;
      },
      get bgmGain() {
        return bgmGain;
      },
      get sfxGain() {
        return sfxGain;
      },
      unlock,
      async load(tracks) {
        if (disposed) return { loaded: [], failed: Object.keys(tracks) };
        const loaded = [];
        const failed = [];
        await Promise.all(
          Object.entries(tracks).map(([key, url]) => {
            registeredKeys.add(key);
            const task = (async () => {
              const bytes = await fetchBytes(url);
              if (!bytes || disposed) {
                failed.push(key);
                return;
              }
              if (ctx) {
                try {
                  const buf = await ctx.decodeAudioData(bytes.slice(0));
                  if (disposed) {
                    failed.push(key);
                    return;
                  }
                  decoded.set(key, buf);
                  loaded.push(key);
                  return;
                } catch {
                  failed.push(key);
                  return;
                }
              }
              rawBytes.set(key, bytes);
              loaded.push(key);
            })();
            const tracked = task.finally(() => {
              if (pendingLoads.get(key) === tracked) {
                pendingLoads.delete(key);
              }
            });
            pendingLoads.set(key, tracked);
            return tracked;
          })
        );
        return { loaded, failed };
      },
      playBgm,
      stopBgm,
      playSfx(keyOrUrl, opts = {}) {
        if (disposed || muted) return;
        const audioCtx = ensureContext();
        if (!audioCtx || audioCtx.state === "suspended" || !sfxGain) return;
        const minGap = opts.minGapMs ?? defaultSfxMinGapMs;
        const t = now();
        const prev = lastSfxAt.get(keyOrUrl);
        if (minGap > 0 && prev !== void 0 && t - prev < minGap) return;
        lastSfxAt.set(keyOrUrl, t);
        void resolveBuffer(keyOrUrl).then((buffer) => {
          if (disposed || muted || !buffer || !ctx || !sfxGain) return;
          const source = ctx.createBufferSource();
          const gain = ctx.createGain();
          source.buffer = buffer;
          const baseRate = opts.rate ?? 1;
          const jitter = opts.jitter ?? 0;
          if (source.playbackRate) {
            source.playbackRate.value = jitter > 0 ? Math.max(0.25, baseRate + (Math.random() * 2 - 1) * jitter) : baseRate;
          }
          gain.gain.value = clamp01(opts.volume ?? 1);
          source.connect(gain);
          gain.connect(sfxGain);
          source.start();
        });
      },
      setMuted(next) {
        muteExplicitlySet = true;
        muted = Boolean(next);
        syncGains();
        if (muteStorageKey) writeSavedMute(muteStorageKey, muted);
      },
      toggleMute() {
        muteExplicitlySet = true;
        muted = !muted;
        syncGains();
        if (muteStorageKey) writeSavedMute(muteStorageKey, muted);
        return muted;
      },
      isMuted: () => muted,
      setBgmVolume(volume) {
        bgmVolume = clamp01(volume);
        syncGains();
      },
      setSfxVolume(volume) {
        sfxVolume = clamp01(volume);
        syncGains();
      },
      dispose() {
        disposed = true;
        stopBgm();
        abort.abort();
        const toClose = ctx;
        ctx = null;
        masterGain = null;
        bgmGain = null;
        sfxGain = null;
        void toClose?.close?.().catch(() => {
        });
      }
    };
  }

  // src/storage.ts
  var HIGH_SCORE_KEY = "post_vvn_high_score";
  var MUTED_KEY = "post_vvn_muted";
  function readLocalNumber(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
    } catch {
      return fallback;
    }
  }
  function writeLocalString(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
    }
  }
  async function loadBestScore() {
    const local = readLocalNumber(HIGH_SCORE_KEY, 0);
    try {
      const remote = await loadState(HIGH_SCORE_KEY, local);
      const validRemote = Number.isFinite(remote) && remote >= 0 ? Math.floor(remote) : 0;
      const best = Math.max(local, validRemote);
      writeLocalString(HIGH_SCORE_KEY, String(best));
      return best;
    } catch {
      return local;
    }
  }
  async function saveBestScore(score) {
    const clean = Math.max(0, Math.floor(score));
    writeLocalString(HIGH_SCORE_KEY, String(clean));
    try {
      await saveState(HIGH_SCORE_KEY, clean);
    } catch {
    }
  }
  function loadMutedSync() {
    try {
      return window.localStorage.getItem(MUTED_KEY) === "1";
    } catch {
      return false;
    }
  }
  function saveMuted(muted) {
    writeLocalString(MUTED_KEY, muted ? "1" : "0");
    saveState(MUTED_KEY, muted).catch(() => {
    });
  }

  // src/audio.ts
  var SoundSystem = class {
    audio;
    bgmLoaded = false;
    bgmStarted = false;
    constructor() {
      const initialMuted = loadMutedSync();
      this.audio = createAudio({
        bgmVolume: 0.34,
        sfxVolume: 0.55,
        muted: initialMuted,
        muteStorageKey: "post_vvn_audio_muted",
        defaultSfxMinGapMs: 35
      });
    }
    async preload() {
      try {
        const res = await this.audio.load({
          bgm: "assets/audio/bgm_twilight.mp3"
        });
        this.bgmLoaded = res.loaded.includes("bgm");
      } catch {
        this.bgmLoaded = false;
      }
    }
    unlockAndStartBgm() {
      this.audio.unlock();
      if (this.bgmLoaded && !this.bgmStarted) {
        this.bgmStarted = true;
        this.audio.playBgm("bgm", { loop: true, volume: 0.32, fadeMs: 400 });
      }
    }
    isMuted() {
      return this.audio.isMuted();
    }
    toggleMute() {
      this.audio.unlock();
      const muted = this.audio.toggleMute();
      saveMuted(muted);
      if (!muted && this.bgmLoaded && !this.bgmStarted) {
        this.bgmStarted = true;
        this.audio.playBgm("bgm", { loop: true, volume: 0.32, fadeMs: 250 });
      }
      return muted;
    }
    playTone(freqStart, freqEnd, duration, type, volume, delay = 0) {
      if (this.audio.isMuted()) return;
      const ctx = this.audio.context;
      const dest = this.audio.sfxGain;
      if (!ctx || !dest) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(1e-4, now);
      gain.gain.linearRampToValueAtTime(volume, now + 8e-3);
      gain.gain.exponentialRampToValueAtTime(1e-4, now + duration);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + duration + 0.01);
    }
    playNoise(duration, volume, highpassHz = 1200, delay = 0) {
      if (this.audio.isMuted()) return;
      const ctx = this.audio.context;
      const dest = this.audio.sfxGain;
      if (!ctx || !dest) return;
      const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const now = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.setValueAtTime(highpassHz, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(1e-4, now + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(now);
      src.stop(now + duration + 0.01);
    }
    playIntercept(type, boosted) {
      const pitchMult = boosted ? 1.18 : 1;
      if (type === "standard") {
        this.playTone(540 * pitchMult, 880 * pitchMult, 0.085, "square", 0.24);
        this.playNoise(0.06, 0.14, 1800, 0.01);
      } else if (type === "recon") {
        this.playTone(660 * pitchMult, 1120 * pitchMult, 0.08, "square", 0.24);
        this.playTone(990 * pitchMult, 1320 * pitchMult, 0.07, "triangle", 0.22, 0.05);
        this.playNoise(0.06, 0.14, 2100, 0.01);
      } else if (type === "stealth") {
        this.playTone(880 * pitchMult, 1480 * pitchMult, 0.07, "square", 0.22);
        this.playTone(1320 * pitchMult, 1760 * pitchMult, 0.09, "square", 0.2, 0.055);
        this.playNoise(0.07, 0.15, 2600, 0.01);
      } else {
        this.playNoise(0.11, 0.18, 900);
        this.playTone(440, 880, 0.09, "sawtooth", 0.22, 0.02);
        this.playTone(880, 1320, 0.12, "square", 0.22, 0.09);
      }
    }
    playMissTap() {
      this.playTone(210, 140, 0.05, "triangle", 0.12);
    }
    playEscape() {
      this.playTone(320, 190, 0.13, "sawtooth", 0.24);
      this.playTone(230, 130, 0.15, "sawtooth", 0.22, 0.12);
    }
    playBoostActivate() {
      this.playTone(523, 659, 0.07, "square", 0.22, 0);
      this.playTone(659, 784, 0.07, "square", 0.22, 0.06);
      this.playTone(784, 1046, 0.14, "square", 0.24, 0.12);
    }
    playJammerAlert() {
      this.playNoise(0.14, 0.16, 1500);
      this.playTone(190, 160, 0.12, "sawtooth", 0.16, 0.02);
    }
    playRoundEnd(isRecord, lostLives) {
      if (isRecord) {
        this.playTone(523, 523, 0.09, "square", 0.22, 0);
        this.playTone(659, 659, 0.09, "square", 0.22, 0.1);
        this.playTone(784, 784, 0.09, "square", 0.22, 0.2);
        this.playTone(1046, 1046, 0.24, "square", 0.24, 0.3);
      } else if (lostLives) {
        this.playTone(330, 260, 0.14, "sawtooth", 0.22, 0);
        this.playTone(240, 160, 0.24, "sawtooth", 0.22, 0.15);
      } else {
        this.playTone(440, 440, 0.09, "square", 0.2, 0);
        this.playTone(554, 554, 0.09, "square", 0.2, 0.1);
        this.playTone(659, 659, 0.18, "square", 0.2, 0.2);
      }
    }
    playButton() {
      this.playTone(620, 780, 0.055, "square", 0.16);
    }
  };

  // src/bridge.ts
  function notifyRoundComplete(score, interceptedCount) {
    try {
      window.AndroidBridge?.onRoundComplete?.(score, interceptedCount);
    } catch {
    }
  }
  function notifyExit() {
    try {
      window.AndroidBridge?.onExit?.();
    } catch {
    }
  }

  // src/game.ts
  var VIRTUAL_W = 270;
  var VIRTUAL_H = 480;
  var ROUND_DURATION = 30;
  var MAX_LIVES = 3;
  var BOOST_DURATION = 6;
  var DRONE_CONFIG = {
    standard: {
      points: 1,
      minSpeed: 38,
      maxSpeed: 54,
      hitRadius: 36,
      waveAmp: 2.5,
      waveFreq: 2.2,
      color: "#E05A4F",
      boostCharge: 25
    },
    recon: {
      points: 2,
      minSpeed: 64,
      maxSpeed: 84,
      hitRadius: 36,
      waveAmp: 4,
      waveFreq: 3.1,
      color: "#E8B054",
      boostCharge: 25
    },
    stealth: {
      points: 3,
      minSpeed: 76,
      maxSpeed: 100,
      hitRadius: 34,
      waveAmp: 8,
      waveFreq: 4.2,
      color: "#7EC8E3",
      boostCharge: 30
    },
    jammer: {
      points: 4,
      minSpeed: 40,
      maxSpeed: 54,
      hitRadius: 38,
      waveAmp: 3,
      waveFreq: 1.8,
      color: "#D9468F",
      boostCharge: 50
    }
  };
  var PostVvnGame = class {
    constructor(sound, callbacks) {
      this.sound = sound;
      this.callbacks = callbacks;
      this.initStars();
      this.initAtmosphere();
      this.seedAmbientDrones();
    }
    sound;
    callbacks;
    screen = "title";
    score = 0;
    bestScore = 0;
    intercepted = 0;
    lives = MAX_LIVES;
    timeLeft = ROUND_DURATION;
    isNewRecord = false;
    endReason = null;
    boostCharge = 0;
    boostTimeLeft = 0;
    drones = [];
    particles = [];
    rings = [];
    floatingTexts = [];
    stars = [];
    clouds = [];
    mistBands = [];
    elapsed = 0;
    roundElapsed = 0;
    observerPose = 1;
    observerHoldTimer = 0;
    observerGlintTimer = 0;
    lookX = VIRTUAL_W * 0.5;
    lookY = 140;
    damageFlashTimer = 0;
    boostFlashTimer = 0;
    nextDroneId = 1;
    spawnTimer = 0.3;
    ambientSpawnTimer = 1.2;
    jammersSpawned = 0;
    lastWaveAlertTime = -10;
    paused = false;
    initStars() {
      const tints = ["#FFFFFF", "#DCEEFF", "#7EC8E3", "#FFE8B8"];
      this.stars = [];
      for (let i = 0; i < 38; i++) {
        const sx = Math.floor((i * 73 + 19) % (VIRTUAL_W - 12) + 6);
        const sy = Math.floor((i * 41 + 11) % 210 + 8);
        this.stars.push({
          x: sx,
          y: sy,
          size: i % 7 === 0 ? 2 : 1,
          phase: i * 1.17,
          speed: 1.4 + i % 5 * 0.45,
          tint: tints[i % tints.length]
        });
      }
    }
    initAtmosphere() {
      this.clouds = [
        { x: 14, y: 58, width: 64, height: 14, speed: 3.4, layer: 0, variant: 0, alpha: 0.44 },
        { x: 158, y: 92, width: 78, height: 16, speed: 4.1, layer: 0, variant: 1, alpha: 0.4 },
        { x: 76, y: 138, width: 58, height: 12, speed: 5.2, layer: 0, variant: 2, alpha: 0.36 },
        { x: -18, y: 178, width: 84, height: 18, speed: 6.4, layer: 1, variant: 1, alpha: 0.34 },
        { x: 144, y: 214, width: 72, height: 15, speed: 7.4, layer: 1, variant: 0, alpha: 0.32 },
        { x: 42, y: 248, width: 68, height: 13, speed: 8.2, layer: 1, variant: 2, alpha: 0.28 }
      ];
      this.mistBands = [
        { x: 0, y: 266, width: 150, height: 16, speed: 5.5, alpha: 0.16, phase: 0 },
        { x: 145, y: 280, width: 175, height: 18, speed: 7.8, alpha: 0.19, phase: 1.7 },
        { x: 55, y: 294, width: 165, height: 16, speed: 9.6, alpha: 0.21, phase: 3.4 }
      ];
    }
    seedAmbientDrones() {
      this.drones = [];
      this.spawnDrone("standard", true, 75, 130, 1);
      this.spawnDrone("recon", true, 200, 195, -1);
    }
    setBestScore(best) {
      this.bestScore = Math.max(0, Math.floor(best));
      this.callbacks.onStateChange();
    }
    isJammed() {
      if (this.screen !== "playing") return false;
      return this.drones.some((d) => d.type === "jammer" && !d.ambient);
    }
    pause() {
      this.paused = true;
    }
    resume() {
      this.paused = false;
    }
    startRound() {
      this.sound.unlockAndStartBgm();
      this.sound.playButton();
      this.screen = "playing";
      this.score = 0;
      this.intercepted = 0;
      this.lives = MAX_LIVES;
      this.timeLeft = ROUND_DURATION;
      this.isNewRecord = false;
      this.endReason = null;
      this.boostCharge = 0;
      this.boostTimeLeft = 0;
      this.roundElapsed = 0;
      this.jammersSpawned = 0;
      this.lastWaveAlertTime = -10;
      this.damageFlashTimer = 0;
      this.boostFlashTimer = 0;
      this.observerPose = 1;
      this.observerHoldTimer = 0;
      this.observerGlintTimer = 0;
      this.drones = [];
      this.particles = [];
      this.rings = [];
      this.floatingTexts = [];
      this.spawnTimer = 0.85;
      this.spawnDrone("standard", false);
      this.callbacks.onStateChange();
    }
    returnToTitle() {
      this.sound.playButton();
      this.screen = "title";
      this.endReason = null;
      this.boostTimeLeft = 0;
      this.damageFlashTimer = 0;
      this.particles = [];
      this.rings = [];
      this.floatingTexts = [];
      this.seedAmbientDrones();
      this.callbacks.onStateChange();
    }
    activateBoost() {
      if (this.screen !== "playing") return false;
      if (this.boostCharge < 100 || this.boostTimeLeft > 0) return false;
      this.boostCharge = 0;
      this.boostTimeLeft = BOOST_DURATION;
      this.boostFlashTimer = 0.35;
      this.sound.playBoostActivate();
      this.floatingTexts.push({
        x: VIRTUAL_W * 0.5,
        y: 270,
        vy: -26,
        text: "\u0421\u0418\u0413\u041D\u0410\u041B \xD72!",
        color: "#7EC8E3",
        life: 1,
        maxLife: 1
      });
      this.vibrate(25);
      this.callbacks.onStateChange();
      return true;
    }
    handleTap(virtualX, virtualY) {
      this.sound.unlockAndStartBgm();
      if (this.screen !== "playing") return false;
      this.aimObserver(virtualX, virtualY);
      let bestIdx = -1;
      let bestDistSq = Infinity;
      for (let i = 0; i < this.drones.length; i++) {
        const d = this.drones[i];
        if (d.ambient) continue;
        const dx = virtualX - d.x;
        const dy = virtualY - d.y;
        const distSq = dx * dx + dy * dy;
        const rSq = d.hitRadius * d.hitRadius;
        if (distSq <= rSq && distSq < bestDistSq) {
          bestDistSq = distSq;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        const drone = this.drones[bestIdx];
        this.drones.splice(bestIdx, 1);
        this.onInterceptDrone(drone);
        return true;
      }
      this.rings.push({
        x: virtualX,
        y: virtualY,
        radius: 3,
        maxRadius: 12,
        color: "#4F7296",
        life: 0.18,
        maxLife: 0.18
      });
      this.sound.playMissTap();
      return false;
    }
    aimObserver(x, y) {
      this.lookX = x;
      this.lookY = y;
      if (x < VIRTUAL_W * 0.36) {
        this.observerPose = 0;
      } else if (x > VIRTUAL_W * 0.64) {
        this.observerPose = 2;
      } else {
        this.observerPose = 1;
      }
      this.observerHoldTimer = 0.65;
      this.observerGlintTimer = 0.22;
    }
    onInterceptDrone(drone) {
      const cfg = DRONE_CONFIG[drone.type];
      const boosted = this.boostTimeLeft > 0;
      const gained = cfg.points * (boosted ? 2 : 1);
      this.score += gained;
      this.intercepted += 1;
      if (!boosted) {
        this.boostCharge = Math.min(100, this.boostCharge + cfg.boostCharge);
      }
      this.sound.playIntercept(drone.type, boosted);
      this.vibrate(15);
      this.rings.push({
        x: drone.x,
        y: drone.y,
        radius: 3,
        maxRadius: boosted ? 27 : 21,
        color: boosted ? "#7EC8E3" : cfg.color,
        life: 0.26,
        maxLife: 0.26
      });
      this.rings.push({
        x: drone.x,
        y: drone.y,
        radius: 2,
        maxRadius: 12,
        color: "#FFF6D6",
        life: 0.14,
        maxLife: 0.14
      });
      this.particles.push({
        kind: "flash",
        x: drone.x,
        y: drone.y,
        prevX: drone.x,
        prevY: drone.y,
        vx: 0,
        vy: 0,
        gravity: 0,
        drag: 1,
        size: boosted ? 9 : 7,
        endSize: 1,
        color: "#FFFFFF",
        colorMid: boosted ? "#A8ECFF" : "#FFE680",
        colorEnd: cfg.color,
        life: 0.13,
        maxLife: 0.13,
        seed: Math.random()
      });
      const smokeCount = 8;
      for (let i = 0; i < smokeCount; i++) {
        const angle = Math.PI * 2 * i / smokeCount + (Math.random() - 0.5) * 0.55;
        const speed = 10 + Math.random() * 20;
        const px = drone.x + (Math.random() - 0.5) * 8;
        const py = drone.y + (Math.random() - 0.5) * 6;
        const maxLife = 0.48 + Math.random() * 0.34;
        const warmTint = i % 3 === 0;
        this.particles.push({
          kind: "smoke",
          x: px,
          y: py,
          prevX: px,
          prevY: py,
          vx: Math.cos(angle) * speed + 5,
          vy: Math.sin(angle) * speed - 6,
          gravity: -16 - Math.random() * 10,
          drag: 0.93,
          size: 3 + i % 2,
          endSize: 7 + Math.floor(Math.random() * 3),
          color: warmTint ? "#E4DCC8" : "#C6D4E2",
          colorMid: "#768BA0",
          colorEnd: "#354A61",
          life: maxLife,
          maxLife,
          seed: i * 1.37 + Math.random()
        });
      }
      const sparkPalettes = {
        standard: ["#FFFFFF", "#FFE27A", "#FF7B33"],
        recon: ["#FFFFFF", "#FFF0A0", "#E8B054"],
        stealth: ["#FFFFFF", "#AEEBFF", "#7EC8E3"],
        jammer: ["#FFFFFF", "#FFB8DC", "#D9468F"]
      };
      const [hotCol, midCol, coolCol] = sparkPalettes[drone.type];
      const sparkCount = boosted ? 22 : 18;
      for (let i = 0; i < sparkCount; i++) {
        const angle = Math.PI * 2 * i / sparkCount + (Math.random() - 0.5) * 0.45;
        const speed = 44 + Math.random() * 84;
        const px = drone.x + (Math.random() - 0.5) * 6;
        const py = drone.y + (Math.random() - 0.5) * 5;
        const maxLife = 0.36 + Math.random() * 0.34;
        const isCyanBoostSpark = boosted && i % 3 === 0;
        const isFieryAccent = drone.type === "stealth" && i % 3 === 0;
        this.particles.push({
          kind: "spark",
          x: px,
          y: py,
          prevX: px,
          prevY: py,
          vx: Math.cos(angle) * speed + drone.vx * 0.18,
          vy: Math.sin(angle) * speed - 22,
          gravity: 118 + Math.random() * 52,
          drag: 0.955,
          size: i % 2 === 0 ? 2 : 1,
          endSize: 1,
          color: hotCol,
          colorMid: isCyanBoostSpark ? "#7EC8E3" : isFieryAccent ? "#FFE27A" : midCol,
          colorEnd: isCyanBoostSpark ? "#3A9EC4" : isFieryAccent ? "#FF7B33" : coolCol,
          life: maxLife,
          maxLife,
          seed: Math.random()
        });
      }
      if (this.particles.length > 200) {
        this.particles.splice(0, this.particles.length - 200);
      }
      const textColor = boosted ? "#7EC8E3" : drone.type === "standard" ? "#FFE6A8" : cfg.color;
      this.floatingTexts.push({
        x: Math.max(24, Math.min(VIRTUAL_W - 24, drone.x)),
        y: Math.max(66, drone.y - 8),
        vy: -34,
        text: `+${gained}`,
        color: textColor,
        life: 0.82,
        maxLife: 0.82
      });
      this.callbacks.onStateChange();
    }
    endRound(reason) {
      if (this.screen !== "playing") return;
      this.screen = "gameover";
      this.endReason = reason;
      this.boostTimeLeft = 0;
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        this.isNewRecord = this.score > 0;
        saveBestScore(this.bestScore).catch(() => {
        });
      } else {
        this.isNewRecord = false;
      }
      this.sound.playRoundEnd(this.isNewRecord, reason === "lives");
      notifyRoundComplete(this.score, this.intercepted);
      this.callbacks.onStateChange();
    }
    getDifficultyIntensity() {
      const timeProgress = Math.min(1, this.roundElapsed / ROUND_DURATION);
      const perfBonus = Math.min(0.24, this.intercepted * 0.012);
      return Math.min(1.18, timeProgress * 0.94 + perfBonus);
    }
    getDifficultyPhase() {
      const intensity = this.getDifficultyIntensity();
      if (this.roundElapsed >= 19 || intensity >= 0.68) return 3;
      if (this.roundElapsed >= 9.5 || intensity >= 0.34) return 2;
      return 1;
    }
    chooseDroneType(allowJammer = true) {
      const hasJammer = this.drones.some((d) => d.type === "jammer" && !d.ambient);
      if (allowJammer && !hasJammer) {
        if (this.jammersSpawned === 0 && this.roundElapsed >= 7.5) {
          this.jammersSpawned = 1;
          return "jammer";
        }
        if (this.jammersSpawned === 1 && this.roundElapsed >= 16) {
          this.jammersSpawned = 2;
          return "jammer";
        }
        if (this.jammersSpawned === 2 && this.roundElapsed >= 23) {
          this.jammersSpawned = 3;
          return "jammer";
        }
      }
      const intensity = this.getDifficultyIntensity();
      const r = Math.random();
      if (intensity < 0.22) {
        if (r < 0.66) return "standard";
        if (r < 0.93) return "recon";
        return "stealth";
      }
      if (intensity < 0.58) {
        if (r < 0.36) return "standard";
        if (r < 0.74) return "recon";
        return "stealth";
      }
      if (r < 0.2) return "standard";
      if (r < 0.58) return "recon";
      return "stealth";
    }
    spawnDrone(type, ambient = false, forcedX, forcedY, forcedDir, speedMultiplier = 1) {
      const cfg = DRONE_CONFIG[type];
      const dir = forcedDir ?? (Math.random() < 0.5 ? 1 : -1);
      const intensity = this.getDifficultyIntensity();
      const speedFactor = ambient ? 0.55 : (1.02 + Math.min(0.56, intensity * 0.48)) * speedMultiplier;
      const speed = (cfg.minSpeed + Math.random() * (cfg.maxSpeed - cfg.minSpeed)) * speedFactor;
      const minY = 74;
      const maxY = 276;
      let baseY = forcedY ?? minY + Math.random() * (maxY - minY);
      if (forcedY === void 0 && this.drones.length > 0) {
        for (let attempt = 0; attempt < 6; attempt++) {
          const tooClose = this.drones.some((d) => Math.abs(d.baseY - baseY) < 30);
          if (!tooClose) break;
          baseY = minY + Math.random() * (maxY - minY);
        }
      }
      const startX = forcedX ?? (dir === 1 ? -22 : VIRTUAL_W + 22);
      const waveBoost = ambient ? 1 : 1 + Math.min(0.35, intensity * 0.3);
      this.drones.push({
        id: this.nextDroneId++,
        type,
        x: startX,
        y: baseY,
        baseY,
        vx: speed * dir,
        dir,
        points: cfg.points,
        hitRadius: cfg.hitRadius,
        waveAmp: cfg.waveAmp * waveBoost,
        waveFreq: cfg.waveFreq * (ambient ? 1 : 1 + Math.min(0.25, intensity * 0.22)),
        phase: Math.random() * Math.PI * 2,
        blinkPhase: Math.random() * Math.PI * 2,
        rotorPhase: Math.random() * Math.PI * 2,
        ambient
      });
      if (!ambient && type === "jammer") {
        this.sound.playJammerAlert();
        this.callbacks.onStateChange();
      }
    }
    spawnWave(count) {
      const minY = 76;
      const maxY = 272;
      const bandHeight = (maxY - minY) / Math.max(1, count);
      const firstDir = Math.random() < 0.5 ? 1 : -1;
      for (let i = 0; i < count; i++) {
        const bandMin = minY + i * bandHeight + 6;
        const bandMax = minY + (i + 1) * bandHeight - 6;
        const y = bandMin + Math.random() * Math.max(4, bandMax - bandMin);
        const dir = i % 2 === 0 ? firstDir : firstDir === 1 ? -1 : 1;
        const stagger = i * (14 + Math.random() * 14);
        const x = dir === 1 ? -22 - stagger : VIRTUAL_W + 22 + stagger;
        const type = this.chooseDroneType(i === 0);
        this.spawnDrone(type, false, x, y, dir, count >= 3 ? 1.04 : 1);
      }
      if (count >= 3 && this.roundElapsed - this.lastWaveAlertTime > 4.5) {
        this.lastWaveAlertTime = this.roundElapsed;
        this.floatingTexts.push({
          x: VIRTUAL_W * 0.5,
          y: 96,
          vy: -14,
          text: "\u0412\u041E\u041B\u041D\u0410 \u0411\u041F\u041B\u0410!",
          color: "#E8B054",
          life: 1.05,
          maxLife: 1.05
        });
      }
    }
    step(dt) {
      if (this.paused) return;
      const clampedDt = Math.min(0.05, Math.max(0, dt));
      this.elapsed += clampedDt;
      for (const c of this.clouds) {
        c.x += c.speed * clampedDt;
        if (c.x > VIRTUAL_W + 24) {
          c.x = -c.width - 18;
        }
      }
      for (const m of this.mistBands) {
        m.x += m.speed * clampedDt;
        if (m.x > VIRTUAL_W + 30) {
          m.x = -m.width - 20;
        }
      }
      if (this.damageFlashTimer > 0) {
        this.damageFlashTimer = Math.max(0, this.damageFlashTimer - clampedDt);
      }
      if (this.boostFlashTimer > 0) {
        this.boostFlashTimer = Math.max(0, this.boostFlashTimer - clampedDt);
      }
      if (this.observerGlintTimer > 0) {
        this.observerGlintTimer = Math.max(0, this.observerGlintTimer - clampedDt);
      }
      if (this.observerHoldTimer > 0) {
        this.observerHoldTimer = Math.max(0, this.observerHoldTimer - clampedDt);
        if (this.observerHoldTimer === 0) {
          this.observerPose = 1;
        }
      } else if (this.screen !== "playing") {
        const scanCycle = Math.floor(this.elapsed * 0.55) % 4;
        this.observerPose = scanCycle === 1 ? 0 : scanCycle === 3 ? 2 : 1;
      }
      const dragPow = clampedDt * 60;
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= clampedDt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.prevX = p.x;
        p.prevY = p.y;
        p.vy += p.gravity * clampedDt;
        p.x += p.vx * clampedDt;
        p.y += p.vy * clampedDt;
        if (p.drag < 1) {
          const damping = Math.pow(p.drag, dragPow);
          p.vx *= damping;
          p.vy *= damping;
        }
      }
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.life -= clampedDt;
        if (r.life <= 0) {
          this.rings.splice(i, 1);
          continue;
        }
        const progress = 1 - r.life / r.maxLife;
        r.radius = 3 + (r.maxRadius - 3) * progress;
      }
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const t = this.floatingTexts[i];
        t.life -= clampedDt;
        if (t.life <= 0) {
          this.floatingTexts.splice(i, 1);
          continue;
        }
        t.y += t.vy * clampedDt;
        t.vy *= 0.95;
      }
      if (this.screen === "playing") {
        this.stepPlaying(clampedDt);
      } else {
        this.stepAmbient(clampedDt);
      }
    }
    stepAmbient(dt) {
      this.ambientSpawnTimer -= dt;
      if (this.ambientSpawnTimer <= 0 && this.drones.length < 2) {
        const types = ["standard", "recon", "stealth"];
        this.spawnDrone(types[Math.floor(Math.random() * types.length)], true);
        this.ambientSpawnTimer = 2.4 + Math.random() * 1.8;
      }
      for (let i = this.drones.length - 1; i >= 0; i--) {
        const d = this.drones[i];
        d.x += d.vx * dt;
        d.phase += d.waveFreq * dt;
        d.blinkPhase += dt * 7;
        d.rotorPhase += dt * 32;
        d.y = d.baseY + Math.sin(d.phase) * d.waveAmp;
        if (d.dir === 1 && d.x > VIRTUAL_W + 30 || d.dir === -1 && d.x < -30) {
          this.drones.splice(i, 1);
        }
      }
    }
    stepPlaying(dt) {
      const prevSecond = Math.ceil(this.timeLeft);
      this.roundElapsed += dt;
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.boostTimeLeft > 0) {
        this.boostTimeLeft = Math.max(0, this.boostTimeLeft - dt);
      }
      if (this.timeLeft <= 0) {
        this.endRound("time");
        return;
      }
      const intensity = this.getDifficultyIntensity();
      const maxConcurrent = intensity >= 0.78 ? 8 : intensity >= 0.48 ? 6 : intensity >= 0.22 ? 5 : 3;
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.drones.length < maxConcurrent) {
        const slotsAvailable = maxConcurrent - this.drones.length;
        let waveCount = 1;
        if (this.roundElapsed >= 18.5 && slotsAvailable >= 3 && Math.random() < 0.26) {
          waveCount = 3;
        } else if ((this.roundElapsed >= 10.5 || intensity >= 0.38) && slotsAvailable >= 2 && Math.random() < (this.roundElapsed >= 18.5 ? 0.52 : 0.34)) {
          waveCount = 2;
        }
        if (waveCount > 1) {
          this.spawnWave(waveCount);
        } else {
          const type = this.chooseDroneType();
          this.spawnDrone(type, false);
        }
        const baseInterval = Math.max(0.36, 0.96 - intensity * 0.56);
        const wavePauseFactor = waveCount === 3 ? 1.38 : waveCount === 2 ? 1.18 : 1;
        this.spawnTimer = baseInterval * wavePauseFactor * (0.82 + Math.random() * 0.36);
      }
      let stateDirty = Math.ceil(this.timeLeft) !== prevSecond;
      for (let i = this.drones.length - 1; i >= 0; i--) {
        const d = this.drones[i];
        d.x += d.vx * dt;
        d.phase += d.waveFreq * dt;
        d.blinkPhase += dt * 8.5;
        d.rotorPhase += dt * 36;
        d.y = d.baseY + Math.sin(d.phase) * d.waveAmp;
        const escaped = d.dir === 1 && d.x > VIRTUAL_W + 24 || d.dir === -1 && d.x < -24;
        if (escaped) {
          this.drones.splice(i, 1);
          this.lives = Math.max(0, this.lives - 1);
          this.damageFlashTimer = 0.35;
          this.sound.playEscape();
          this.vibrate(35);
          stateDirty = true;
          if (this.lives <= 0) {
            this.endRound("lives");
            return;
          }
        }
      }
      if (stateDirty || this.boostTimeLeft > 0) {
        this.callbacks.onStateChange();
      }
    }
    sim(seconds) {
      const fixedStep = 1 / 60;
      let remaining = Math.max(0, seconds);
      while (remaining > 1e-4) {
        const chunk = Math.min(fixedStep, remaining);
        this.step(chunk);
        remaining -= chunk;
      }
    }
    vibrate(ms) {
      try {
        navigator.vibrate?.(ms);
      } catch {
      }
    }
    getSnapshot() {
      return {
        screen: this.screen,
        score: this.score,
        bestScore: this.bestScore,
        intercepted: this.intercepted,
        lives: this.lives,
        timeLeft: Number(this.timeLeft.toFixed(2)),
        isNewRecord: this.isNewRecord,
        endReason: this.endReason,
        boostCharge: Math.round(this.boostCharge),
        boostTimeLeft: Number(this.boostTimeLeft.toFixed(2)),
        jammed: this.isJammed(),
        muted: this.sound.isMuted(),
        activeDrones: this.drones.filter((d) => !d.ambient).length,
        difficultyPhase: this.getDifficultyPhase(),
        player: {
          pose: this.observerPose,
          lookX: Math.round(this.lookX),
          lookY: Math.round(this.lookY)
        }
      };
    }
  };

  // src/renderer.ts
  var BEACON_X = 242;
  var BEACON_Y = 81;
  var OBSERVER_CELL_SIZE = 80;
  var OBSERVER_DRAW_X = 95;
  var OBSERVER_DRAW_Y = 400;
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed to load ${src}`));
      img.src = src;
    });
  }
  async function loadGameAssets() {
    const [bg, observer, standard, recon, stealth, jammer] = await Promise.all([
      loadImage("assets/backgrounds/rooftop_pixel.png"),
      loadImage("assets/sprites/observer_pixel.png"),
      loadImage("assets/sprites/drone_standard_pixel.png"),
      loadImage("assets/sprites/drone_recon_pixel.png"),
      loadImage("assets/sprites/drone_stealth_pixel.png"),
      loadImage("assets/sprites/drone_jammer_pixel.png")
    ]);
    return {
      bg,
      observer,
      drones: {
        standard,
        recon,
        stealth,
        jammer
      }
    };
  }
  var PixelRenderer = class {
    constructor(displayCanvas, assets) {
      this.displayCanvas = displayCanvas;
      this.assets = assets;
      this.buffer = document.createElement("canvas");
      this.buffer.width = VIRTUAL_W;
      this.buffer.height = VIRTUAL_H;
      const bctx = this.buffer.getContext("2d", { alpha: false });
      const dctx = this.displayCanvas.getContext("2d", { alpha: false });
      if (!bctx || !dctx) {
        throw new Error("2D canvas context unavailable");
      }
      this.bctx = bctx;
      this.dctx = dctx;
      this.bctx.imageSmoothingEnabled = false;
      this.dctx.imageSmoothingEnabled = false;
      this.mastOverlay = this.extractRadioMastOverlay(assets.bg);
    }
    displayCanvas;
    assets;
    buffer;
    bctx;
    dctx;
    mastOverlay;
    /**
     * Extracts the radio mast lattice pixels from the static 270x480 rooftop background
     * so drifting twilight clouds and night mist pass cleanly behind the mast.
     */
    extractRadioMastOverlay(bg) {
      const out = document.createElement("canvas");
      out.width = VIRTUAL_W;
      out.height = VIRTUAL_H;
      const octx = out.getContext("2d");
      if (!octx) return out;
      const tmp = document.createElement("canvas");
      tmp.width = VIRTUAL_W;
      tmp.height = VIRTUAL_H;
      const tctx = tmp.getContext("2d");
      if (!tctx) return out;
      tctx.imageSmoothingEnabled = false;
      tctx.drawImage(bg, 0, 0, VIRTUAL_W, VIRTUAL_H);
      try {
        const src = tctx.getImageData(0, 0, VIRTUAL_W, VIRTUAL_H);
        const dst = octx.createImageData(VIRTUAL_W, VIRTUAL_H);
        const s = src.data;
        const d = dst.data;
        const median3 = (a, b, c) => {
          if (a > b) [a, b] = [b, a];
          if (b > c) [b, c] = [c, b];
          if (a > b) [a, b] = [b, a];
          return b;
        };
        for (let y = 66; y <= 312; y++) {
          const i1 = (y * VIRTUAL_W + 154) * 4;
          const i2 = (y * VIRTUAL_W + 162) * 4;
          const i3 = (y * VIRTUAL_W + 170) * 4;
          const sr = median3(s[i1], s[i2], s[i3]);
          const sg = median3(s[i1 + 1], s[i2 + 1], s[i3 + 1]);
          const sb = median3(s[i1 + 2], s[i2 + 2], s[i3 + 2]);
          for (let x = 220; x < VIRTUAL_W; x++) {
            const idx = (y * VIRTUAL_W + x) * 4;
            const diff = Math.abs(s[idx] - sr) + Math.abs(s[idx + 1] - sg) + Math.abs(s[idx + 2] - sb);
            if (diff > 22) {
              d[idx] = s[idx];
              d[idx + 1] = s[idx + 1];
              d[idx + 2] = s[idx + 2];
              d[idx + 3] = 255;
            }
          }
        }
        octx.putImageData(dst, 0, 0);
      } catch {
      }
      return out;
    }
    syncDisplaySize(pixelWidth, pixelHeight) {
      if (this.displayCanvas.width !== pixelWidth || this.displayCanvas.height !== pixelHeight) {
        this.displayCanvas.width = pixelWidth;
        this.displayCanvas.height = pixelHeight;
      }
      this.dctx.imageSmoothingEnabled = false;
    }
    render(game) {
      const ctx = this.bctx;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.assets.bg, 0, 0, VIRTUAL_W, VIRTUAL_H);
      for (const s of game.stars) {
        const pulse = Math.sin(game.elapsed * s.speed + s.phase);
        if (pulse > -0.25) {
          ctx.fillStyle = pulse > 0.65 ? "#FFFFFF" : s.tint;
          ctx.globalAlpha = pulse > 0.65 ? 0.95 : 0.45;
          ctx.fillRect(s.x, s.y, s.size, s.size);
        }
      }
      ctx.globalAlpha = 1;
      this.drawClouds(ctx, game.clouds);
      this.drawMistBands(ctx, game.mistBands, game.elapsed);
      ctx.drawImage(this.mastOverlay, 0, 0);
      this.drawRadioBeacon(ctx, game.elapsed);
      if (game.boostTimeLeft > 0) {
        ctx.fillStyle = "rgba(126, 200, 227, 0.08)";
        ctx.fillRect(0, 0, VIRTUAL_W, 330);
        const scanY = Math.floor(game.elapsed * 95 % 290) + 40;
        ctx.fillStyle = "rgba(126, 200, 227, 0.25)";
        ctx.fillRect(0, scanY, VIRTUAL_W, 2);
      }
      for (const d of game.drones) {
        this.drawDrone(ctx, d, game.elapsed);
      }
      for (const r of game.rings) {
        const alpha = Math.max(0, r.life / r.maxLife);
        ctx.globalAlpha = alpha;
        this.drawPixelRing(ctx, Math.round(r.x), Math.round(r.y), Math.round(r.radius), r.color);
      }
      ctx.globalAlpha = 1;
      this.drawParticles(ctx, game.particles);
      for (const ft of game.floatingTexts) {
        const alpha = Math.min(1, ft.life / ft.maxLife * 1.45);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = "8px PixelCyr, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const tx = Math.round(ft.x);
        const ty = Math.round(ft.y);
        ctx.fillStyle = "#050A12";
        ctx.fillText(ft.text, tx - 1, ty);
        ctx.fillText(ft.text, tx + 1, ty);
        ctx.fillText(ft.text, tx, ty - 1);
        ctx.fillText(ft.text, tx, ty + 1);
        ctx.fillText(ft.text, tx + 1, ty + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, tx, ty);
      }
      ctx.globalAlpha = 1;
      this.drawObserver(ctx, game);
      if (game.damageFlashTimer > 0) {
        const a = game.damageFlashTimer / 0.35 * 0.45;
        ctx.fillStyle = `rgba(224, 90, 79, ${a.toFixed(2)})`;
        ctx.fillRect(0, 0, VIRTUAL_W, 5);
        ctx.fillRect(0, VIRTUAL_H - 5, VIRTUAL_W, 5);
        ctx.fillRect(0, 0, 5, VIRTUAL_H);
        ctx.fillRect(VIRTUAL_W - 5, 0, 5, VIRTUAL_H);
      }
      if (game.boostFlashTimer > 0) {
        const a = game.boostFlashTimer / 0.35 * 0.25;
        ctx.fillStyle = `rgba(126, 200, 227, ${a.toFixed(2)})`;
        ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);
      }
      if (game.isJammed()) {
        for (let i = 0; i < 6; i++) {
          const sy = Math.floor(Math.random() * 44) + 6;
          const sx = Math.floor(Math.random() * 90) + 6;
          const sw = 8 + Math.floor(Math.random() * 24);
          ctx.fillStyle = i % 2 === 0 ? "rgba(217, 70, 143, 0.35)" : "rgba(255, 255, 255, 0.25)";
          ctx.fillRect(sx, sy, sw, 1);
        }
      }
      this.dctx.imageSmoothingEnabled = false;
      this.dctx.drawImage(
        this.buffer,
        0,
        0,
        VIRTUAL_W,
        VIRTUAL_H,
        0,
        0,
        this.displayCanvas.width,
        this.displayCanvas.height
      );
    }
    drawClouds(ctx, clouds) {
      for (const c of clouds) {
        const cx = Math.floor(c.x);
        const cy = Math.floor(c.y);
        const w = c.width;
        const h = c.height;
        const baseCol = c.layer === 0 ? "#16273D" : "#203854";
        const midCol = c.layer === 0 ? "#203856" : "#2D4D70";
        const hiCol = c.layer === 0 ? "#2C4A6B" : "#3F658C";
        ctx.globalAlpha = c.alpha;
        if (c.variant === 0) {
          ctx.fillStyle = baseCol;
          ctx.fillRect(cx + 4, cy + h - 4, w - 8, 3);
          ctx.fillRect(cx, cy + h - 6, w, 3);
          ctx.fillStyle = midCol;
          ctx.fillRect(cx + 6, cy + h - 9, w - 14, 4);
          ctx.fillRect(cx + 14, cy + h - 12, Math.floor(w * 0.42), 4);
          ctx.fillRect(cx + Math.floor(w * 0.56), cy + h - 11, Math.floor(w * 0.28), 3);
          ctx.fillStyle = hiCol;
          ctx.fillRect(cx + 16, cy + h - 13, Math.floor(w * 0.34), 2);
          ctx.fillRect(cx + Math.floor(w * 0.58), cy + h - 12, Math.floor(w * 0.2), 1);
        } else if (c.variant === 1) {
          ctx.fillStyle = baseCol;
          ctx.fillRect(cx + 6, cy + h - 3, w - 12, 2);
          ctx.fillRect(cx + 2, cy + h - 6, w - 4, 4);
          ctx.fillStyle = midCol;
          ctx.fillRect(cx + 10, cy + h - 10, w - 22, 5);
          ctx.fillRect(cx + Math.floor(w * 0.26), cy + h - 14, Math.floor(w * 0.44), 5);
          ctx.fillStyle = hiCol;
          ctx.fillRect(cx + Math.floor(w * 0.3), cy + h - 15, Math.floor(w * 0.34), 2);
          ctx.fillRect(cx + 12, cy + h - 11, Math.floor(w * 0.16), 1);
        } else {
          ctx.fillStyle = baseCol;
          ctx.fillRect(cx + 2, cy + h - 4, w - 4, 2);
          ctx.fillStyle = midCol;
          ctx.fillRect(cx + 8, cy + h - 7, w - 18, 4);
          ctx.fillRect(cx + Math.floor(w * 0.35), cy + h - 10, Math.floor(w * 0.36), 3);
          ctx.fillStyle = hiCol;
          ctx.fillRect(cx + Math.floor(w * 0.38), cy + h - 11, Math.floor(w * 0.26), 1);
        }
        ctx.fillStyle = midCol;
        ctx.fillRect(cx - 2, cy + h - 5, 1, 1);
        ctx.fillRect(cx + w + 1, cy + h - 5, 1, 1);
        ctx.fillRect(cx + 2, cy + h - 2, 2, 1);
        ctx.fillRect(cx + w - 5, cy + h - 2, 2, 1);
      }
      ctx.globalAlpha = 1;
    }
    drawMistBands(ctx, mistBands, elapsed) {
      for (const m of mistBands) {
        const mx = Math.floor(m.x);
        const my = Math.floor(m.y + Math.sin(elapsed * 0.45 + m.phase) * 1.2);
        const w = m.width;
        const h = m.height;
        ctx.globalAlpha = m.alpha * 0.65;
        ctx.fillStyle = "#5E8CAE";
        ctx.fillRect(mx + 14, my, w - 28, 2);
        ctx.fillRect(mx + 12, my + h - 2, w - 24, 2);
        ctx.globalAlpha = m.alpha;
        ctx.fillStyle = "#75A3C2";
        ctx.fillRect(mx + 6, my + 2, w - 12, h - 4);
        ctx.globalAlpha = m.alpha * 0.8;
        ctx.fillStyle = "#92BDD6";
        ctx.fillRect(mx + 18, my + Math.floor(h * 0.35), w - 36, Math.max(2, Math.floor(h * 0.3)));
        ctx.globalAlpha = m.alpha * 0.55;
        ctx.fillStyle = "#75A3C2";
        for (let dy = 3; dy < h - 3; dy += 3) {
          ctx.fillRect(mx + dy % 2 * 2, my + dy, 3, 1);
          ctx.fillRect(mx + w - 4 - dy % 2 * 2, my + dy, 3, 1);
        }
      }
      ctx.globalAlpha = 1;
    }
    drawParticles(ctx, particles) {
      for (const p of particles) {
        if (p.kind !== "smoke") continue;
        const t = 1 - p.life / p.maxLife;
        const alpha = Math.max(0, (1 - t) * (1 - t * 0.35) * 0.78);
        const curSize = Math.max(1, Math.round(p.size + (p.endSize - p.size) * Math.min(1, t * 1.15)));
        const px = Math.round(p.x);
        const py = Math.round(p.y);
        const half = Math.floor(curSize / 2);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = t < 0.25 ? p.color : t < 0.65 ? p.colorMid ?? p.color : p.colorEnd ?? p.color;
        if (t < 0.72) {
          ctx.fillRect(px - half, py - half + 1, curSize, Math.max(1, curSize - 2));
          ctx.fillRect(px - half + 1, py - half, Math.max(1, curSize - 2), curSize);
          if (curSize >= 5 && t < 0.45) {
            ctx.fillStyle = p.color;
            ctx.fillRect(px - 1, py - 1, 2, 2);
          }
        } else {
          const spread = Math.max(1, half);
          ctx.fillRect(px - spread, py - 1, 2, 1);
          ctx.fillRect(px + spread - 1, py + 1, 1, 2);
          ctx.fillRect(px, py - spread, 1, 1);
        }
      }
      for (const p of particles) {
        if (p.kind !== "flash") continue;
        const t = 1 - p.life / p.maxLife;
        const r = Math.max(1, Math.round(p.size * (1 - t * 0.75)));
        const px = Math.round(p.x);
        const py = Math.round(p.y);
        ctx.globalAlpha = Math.max(0, 1 - t * 0.85);
        ctx.fillStyle = t < 0.45 ? p.colorMid ?? p.color : p.colorEnd ?? p.color;
        ctx.fillRect(px - r, py - 1, r * 2 + 1, 3);
        ctx.fillRect(px - 1, py - r, 3, r * 2 + 1);
        const inner = Math.max(1, Math.floor(r * 0.55));
        ctx.fillStyle = p.color;
        ctx.fillRect(px - inner, py - inner, inner * 2 + 1, inner * 2 + 1);
      }
      for (const p of particles) {
        if (p.kind !== "spark") continue;
        const t = 1 - p.life / p.maxLife;
        const alpha = Math.max(0, 1 - t * t);
        const px = Math.round(p.x);
        const py = Math.round(p.y);
        const prevX = Math.round(p.prevX);
        const prevY = Math.round(p.prevY);
        const headCol = t < 0.22 ? p.color : t < 0.62 ? p.colorMid ?? p.color : p.colorEnd ?? p.color;
        const tailCol = p.colorEnd ?? p.colorMid ?? p.color;
        if (Math.abs(px - prevX) + Math.abs(py - prevY) >= 1 && t < 0.85) {
          ctx.globalAlpha = alpha * 0.6;
          ctx.fillStyle = tailCol;
          ctx.fillRect(prevX, prevY, 1, 1);
        }
        ctx.globalAlpha = alpha;
        ctx.fillStyle = headCol;
        const sz = t > 0.65 ? 1 : p.size;
        ctx.fillRect(px, py, sz, sz);
      }
      ctx.globalAlpha = 1;
    }
    drawRadioBeacon(ctx, elapsed) {
      const wave = (Math.sin(elapsed * 2.6) + 1) * 0.5;
      if (wave > 0.25) {
        const outerAlpha = (wave - 0.25) * 0.45;
        ctx.fillStyle = `rgba(224, 90, 79, ${outerAlpha.toFixed(2)})`;
        ctx.fillRect(BEACON_X - 4, BEACON_Y - 4, 9, 9);
        ctx.fillStyle = `rgba(224, 90, 79, ${Math.min(0.85, wave).toFixed(2)})`;
        ctx.fillRect(BEACON_X - 2, BEACON_Y - 2, 5, 5);
        if (wave > 0.65) {
          ctx.fillStyle = "#FFE0DC";
          ctx.fillRect(BEACON_X, BEACON_Y, 1, 1);
        }
      }
    }
    drawDrone(ctx, d, elapsed) {
      const sprite = this.assets.drones[d.type];
      const x = Math.round(d.x);
      const y = Math.round(d.y);
      const hw = Math.floor(sprite.width / 2);
      const hh = Math.floor(sprite.height / 2);
      if (d.type === "jammer" && !d.ambient) {
        const pulseR = 14 + Math.floor(elapsed * 26 % 20);
        const pulseAlpha = Math.max(0.1, 1 - (pulseR - 14) / 20) * 0.55;
        ctx.globalAlpha = pulseAlpha;
        this.drawPixelRing(ctx, x, y, pulseR, "#D9468F");
        ctx.globalAlpha = 1;
      }
      ctx.save();
      ctx.translate(x, y);
      if (d.dir === -1) {
        ctx.scale(-1, 1);
      }
      ctx.drawImage(sprite, -hw, -hh);
      const rotorOn = Math.floor(d.rotorPhase) % 2 === 0;
      if (d.type === "standard") {
        ctx.fillStyle = rotorOn ? "#DCEEFF" : "#7EC8E3";
        ctx.fillRect(rotorOn ? -17 : -14, -hh + 1, rotorOn ? 10 : 6, 1);
        ctx.fillRect(rotorOn ? 7 : 9, -hh + 1, rotorOn ? 10 : 6, 1);
      } else if (d.type === "recon") {
        ctx.fillStyle = rotorOn ? "#DCEEFF" : "#5E87B0";
        ctx.fillRect(-hw + 1, rotorOn ? -4 : -2, 1, rotorOn ? 8 : 4);
      } else if (d.type === "stealth") {
        ctx.fillStyle = rotorOn ? "#7EC8E3" : "#2C4A6B";
        ctx.fillRect(-6, -2, 4, 1);
        ctx.fillRect(2, 1, 4, 1);
      } else if (d.type === "jammer") {
        ctx.fillStyle = rotorOn ? "#FFD6EA" : "#D9468F";
        ctx.fillRect(rotorOn ? -19 : -15, -hh + 2, rotorOn ? 10 : 6, 1);
        ctx.fillRect(rotorOn ? 9 : 11, -hh + 2, rotorOn ? 10 : 6, 1);
      }
      const ledOn = Math.sin(d.blinkPhase) > 0;
      if (ledOn) {
        let ledColor = "#E05A4F";
        let lx = hw - 3;
        let ly = 0;
        if (d.type === "recon") {
          ledColor = "#E8B054";
          lx = hw - 3;
          ly = 1;
        } else if (d.type === "stealth") {
          ledColor = "#7EC8E3";
          lx = hw - 4;
          ly = 0;
        } else if (d.type === "jammer") {
          ledColor = "#FF4D9E";
          lx = 0;
          ly = 4;
        }
        ctx.fillStyle = ledColor;
        ctx.fillRect(lx - 1, ly - 1, 3, 3);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(lx, ly, 1, 1);
      }
      ctx.restore();
    }
    drawObserver(ctx, game) {
      const breatheY = Math.sin(game.elapsed * 2.2) > 0.65 ? 1 : 0;
      const sx = game.observerPose * OBSERVER_CELL_SIZE;
      ctx.drawImage(
        this.assets.observer,
        sx,
        0,
        OBSERVER_CELL_SIZE,
        OBSERVER_CELL_SIZE,
        OBSERVER_DRAW_X,
        OBSERVER_DRAW_Y + breatheY,
        OBSERVER_CELL_SIZE,
        OBSERVER_CELL_SIZE
      );
      if (game.observerGlintTimer > 0) {
        const gx = game.observerPose === 0 ? OBSERVER_DRAW_X + 26 : game.observerPose === 2 ? OBSERVER_DRAW_X + 52 : OBSERVER_DRAW_X + 39;
        const gy = OBSERVER_DRAW_Y + 12 + breatheY;
        ctx.fillStyle = "#7EC8E3";
        ctx.fillRect(gx - 2, gy, 5, 1);
        ctx.fillRect(gx, gy - 2, 1, 5);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(gx, gy, 1, 1);
      }
    }
    drawPixelRing(ctx, cx, cy, r, color) {
      if (r <= 0) return;
      ctx.fillStyle = color;
      let x = r;
      let y = 0;
      let err = 1 - x;
      while (x >= y) {
        ctx.fillRect(cx + x, cy + y, 1, 1);
        ctx.fillRect(cx + y, cy + x, 1, 1);
        ctx.fillRect(cx - y, cy + x, 1, 1);
        ctx.fillRect(cx - x, cy + y, 1, 1);
        ctx.fillRect(cx - x, cy - y, 1, 1);
        ctx.fillRect(cx - y, cy - x, 1, 1);
        ctx.fillRect(cx + y, cy - x, 1, 1);
        ctx.fillRect(cx + x, cy - y, 1, 1);
        y++;
        if (err < 0) {
          err += 2 * y + 1;
        } else {
          x--;
          err += 2 * (y - x + 1);
        }
      }
    }
  };

  // src/main.ts
  var ASPECT = VIRTUAL_W / VIRTUAL_H;
  function getEl(id) {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing DOM element #${id}`);
    return el;
  }
  async function bootstrap() {
    const stage = getEl("stage");
    const canvas = getEl("game-canvas");
    const titleScreen = getEl("title-screen");
    const endScreen = getEl("end-screen");
    const hudTop = getEl("hud-top");
    const hudStatusRow = getEl("hud-status-row");
    const hudBottom = getEl("hud-bottom");
    const titleBestEl = getEl("title-best");
    const hudScoreBox = getEl("hud-score-box");
    const hudScoreEl = getEl("hud-score");
    const hudTimerBox = getEl("hud-timer-box");
    const hudTimerEl = getEl("hud-timer");
    const signalLivesEl = getEl("signal-lives");
    const jammerBanner = getEl("jammer-banner");
    const boostBanner = getEl("boost-banner");
    const boostBtn = getEl("boost-btn");
    const boostBtnLabel = getEl("boost-btn-label");
    const boostBarFill = getEl("boost-bar-fill");
    const endTitleEl = getEl("end-title");
    const endReasonEl = getEl("end-reason");
    const endScoreEl = getEl("end-score");
    const endInterceptedEl = getEl("end-intercepted");
    const endBestEl = getEl("end-best");
    const btnStart = getEl("btn-start");
    const btnRetry = getEl("btn-retry");
    const btnHome = getEl("btn-home");
    const muteButtons = [
      getEl("title-mute-btn"),
      getEl("hud-mute-btn"),
      getEl("end-mute-btn")
    ];
    const sound = new SoundSystem();
    const [assets, bestScore] = await Promise.all([
      loadGameAssets(),
      loadBestScore(),
      sound.preload(),
      document.fonts ? document.fonts.ready : Promise.resolve()
    ]);
    let renderer = null;
    let lastHudSync = 0;
    const syncUi = () => {
      const snap = game.getSnapshot();
      titleScreen.classList.toggle("visible", snap.screen === "title");
      endScreen.classList.toggle("visible", snap.screen === "gameover");
      const playing = snap.screen === "playing";
      hudTop.classList.toggle("visible", playing);
      hudStatusRow.classList.toggle("visible", playing);
      hudBottom.classList.toggle("visible", playing);
      for (const btn of muteButtons) {
        btn.textContent = snap.muted ? "\u0422\u0418\u0425\u041E" : "\u0417\u0412\u0423\u041A";
        btn.classList.toggle("muted", snap.muted);
      }
      titleBestEl.textContent = `\u0420\u0415\u041A\u041E\u0420\u0414: ${snap.bestScore}`;
      if (playing) {
        hudScoreBox.classList.toggle("jammed", snap.jammed);
        if (snap.jammed) {
          const glyphs = ["\u2588", "\u2593", "\u2592", "?", "#"];
          const tick = Math.floor(game.elapsed * 14);
          hudScoreEl.textContent = glyphs[tick % glyphs.length] + glyphs[(tick + 2) % glyphs.length] + glyphs[(tick + 4) % glyphs.length];
        } else {
          hudScoreEl.textContent = String(snap.score);
        }
        const secDisplay = Math.max(0, Math.ceil(snap.timeLeft));
        hudTimerEl.textContent = `${secDisplay} \u0441`;
        hudTimerBox.classList.toggle("urgent", secDisplay <= 5);
        const lifeNodes = signalLivesEl.children;
        for (let i = 0; i < lifeNodes.length; i++) {
          lifeNodes[i].classList.toggle("lost", i >= snap.lives);
        }
        jammerBanner.classList.toggle("visible", snap.jammed);
        const boostActive = snap.boostTimeLeft > 0;
        boostBanner.classList.toggle("visible", boostActive);
        if (boostActive) {
          boostBanner.textContent = `\u0421\u0418\u0413\u041D\u0410\u041B \xD72 \xB7 ${Math.ceil(snap.boostTimeLeft)} \u0441`;
        }
        const boostReady = snap.boostCharge >= 100 && !boostActive;
        boostBtn.classList.toggle("ready", boostReady);
        boostBtn.classList.toggle("active", boostActive);
        if (boostActive) {
          boostBtnLabel.textContent = `\xD72 \u0410\u041A\u0422\u0418\u0412\u041D\u041E`;
          boostBarFill.style.width = `${Math.round(snap.boostTimeLeft / 6 * 100)}%`;
        } else if (boostReady) {
          boostBtnLabel.textContent = `\u0423\u0421\u0418\u041B\u0415\u041D\u0418\u0415 \xD72!`;
          boostBarFill.style.width = "100%";
        } else {
          boostBtnLabel.textContent = `\u0423\u0421\u0418\u041B\u0415\u041D\u0418\u0415 ${snap.boostCharge}%`;
          boostBarFill.style.width = `${snap.boostCharge}%`;
        }
      }
      if (snap.screen === "gameover") {
        endTitleEl.textContent = snap.isNewRecord ? "\u041D\u041E\u0412\u042B\u0419 \u0420\u0415\u041A\u041E\u0420\u0414!" : "\u0421\u041C\u0415\u041D\u0410 \u041E\u041A\u041E\u041D\u0427\u0415\u041D\u0410";
        endTitleEl.classList.toggle("record", snap.isNewRecord);
        endReasonEl.textContent = snap.endReason === "lives" ? "\u0421\u0438\u0433\u043D\u0430\u043B \u043F\u043E\u0442\u0435\u0440\u044F\u043D (3 \u043F\u0440\u043E\u043F\u0443\u0441\u043A\u0430)" : "\u0412\u0440\u0435\u043C\u044F \u0441\u043C\u0435\u043D\u044B \u0438\u0441\u0442\u0435\u043A\u043B\u043E";
        endScoreEl.textContent = String(snap.score);
        endInterceptedEl.textContent = String(snap.intercepted);
        endBestEl.textContent = String(snap.bestScore);
      }
    };
    const game = new PostVvnGame(sound, { onStateChange: syncUi });
    game.setBestScore(bestScore);
    renderer = new PixelRenderer(canvas, assets);
    const updateLayout = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      let cssW = vw;
      let cssH = cssW / ASPECT;
      if (cssH > vh) {
        cssH = vh;
        cssW = cssH * ASPECT;
      }
      const physW = Math.floor(cssW * dpr);
      const physH = Math.floor(cssH * dpr);
      const intScale = Math.max(1, Math.floor(Math.min(physW / VIRTUAL_W, physH / VIRTUAL_H)));
      stage.style.width = `${Math.floor(cssW)}px`;
      stage.style.height = `${Math.floor(cssH)}px`;
      renderer?.syncDisplaySize(VIRTUAL_W * intScale, VIRTUAL_H * intScale);
    };
    updateLayout();
    window.addEventListener("resize", updateLayout);
    window.addEventListener("orientationchange", updateLayout);
    canvas.addEventListener(
      "pointerdown",
      (ev) => {
        if (game.screen !== "playing") return;
        ev.preventDefault();
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const vx = (ev.clientX - rect.left) / rect.width * VIRTUAL_W;
        const vy = (ev.clientY - rect.top) / rect.height * VIRTUAL_H;
        game.handleTap(vx, vy);
      },
      { passive: false }
    );
    btnStart.addEventListener("click", () => game.startRound());
    btnRetry.addEventListener("click", () => game.startRound());
    btnHome.addEventListener("click", () => {
      notifyExit();
      game.returnToTitle();
    });
    boostBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      game.activateBoost();
    });
    for (const btn of muteButtons) {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        sound.toggleMute();
        syncUi();
      });
    }
    window.addEventListener("keydown", (ev) => {
      if (ev.code === "Space" || ev.code === "Enter") {
        if (game.screen === "title" || game.screen === "gameover") {
          ev.preventDefault();
          game.startRound();
        } else if (game.screen === "playing") {
          ev.preventDefault();
          game.activateBoost();
        }
      } else if (ev.code === "KeyB" && game.screen === "playing") {
        game.activateBoost();
      } else if (ev.code === "KeyM") {
        sound.toggleMute();
        syncUi();
      }
    });
    window.game = {
      get state() {
        return game.getSnapshot();
      },
      sim(seconds) {
        game.sim(seconds);
        syncUi();
        renderer?.render(game);
      },
      pause() {
        game.pause();
      },
      resume() {
        game.resume();
      },
      start() {
        game.startRound();
        renderer?.render(game);
      },
      activateBoost() {
        const ok = game.activateBoost();
        renderer?.render(game);
        return ok;
      },
      tapAt(vx, vy) {
        const hit = game.handleTap(vx, vy);
        syncUi();
        renderer?.render(game);
        return hit;
      }
    };
    syncUi();
    let lastTs = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1e3));
      lastTs = now;
      game.step(dt);
      if (game.screen === "playing" && (game.isJammed() || game.boostTimeLeft > 0)) {
        if (now - lastHudSync > 70) {
          lastHudSync = now;
          syncUi();
        }
      }
      renderer?.render(game);
      requestAnimationFrame(loop);
    };
    renderer.render(game);
    requestAnimationFrame(loop);
  }
  bootstrap().catch((err) => {
    console.error("Post VVN boot error:", err);
  });
})();
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vLi4vb3B0L3BpbGxvd2ZvcnQvd2ViLWtpdC9wbGF0Zm9ybS50cyIsICIuLi8uLi9vcHQvcGlsbG93Zm9ydC93ZWIta2l0L2F1ZGlvLnRzIiwgIi4uL3NyYy9zdG9yYWdlLnRzIiwgIi4uL3NyYy9hdWRpby50cyIsICIuLi9zcmMvYnJpZGdlLnRzIiwgIi4uL3NyYy9nYW1lLnRzIiwgIi4uL3NyYy9yZW5kZXJlci50cyIsICIuLi9zcmMvbWFpbi50cyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiLyoqXG4gKiBAZmlsZW92ZXJ2aWV3IFBsYXRmb3JtIHN0b3JhZ2UsIGF1dG8tc2F2ZSwgYW5kIHRvdWNoLWdhbWVwYWQgaGVscGVycyBmb3JcbiAqIFBpbGxvd2ZvcnQgV2ViIGdhbWVzLlxuICpcbiAqIFdyYXBzIGB3aW5kb3cucGlsbG93Zm9ydD8uc3RvcmFnZWAgKHdpdGggYSBzYWZlIGBsb2NhbFN0b3JhZ2VgIGZhbGxiYWNrIGZvclxuICogbG9jYWwgcGxheXRlc3RzIGFuZCBzdGFuZGFsb25lIHByZXZpZXdzKSBhbmQgYHdpbmRvdy5waWxsb3dmb3J0Py5nYW1lcGFkYFxuICogc28gZ2FtZXMgZG8gbm90IG5lZWQgdG8gcmUtaW1wbGVtZW50IHBlcnNpc3RlbmNlIHBsdW1iaW5nIG9yIHJlYWQgU0RLIGAuZC50c2BcbiAqIGZpbGVzIG9uIGV2ZXJ5IGJ1aWxkLlxuICovXG5cbi8qKiBBIHRvdWNoLWdhbWVwYWQgYnV0dG9uIHNwZWMgbWF0Y2hpbmcgYHBpbGxvd2ZvcnQvZ2FtZXBhZC5kLnRzYC4gKi9cbmV4cG9ydCB0eXBlIEdhbWVwYWRCdXR0b24gPSB0cnVlIHwgc3RyaW5nIHwge2xhYmVsOiBzdHJpbmc7IGtleTogc3RyaW5nfTtcblxuLyoqIFRvdWNoLWdhbWVwYWQgY29udHJvbCBsYXlvdXQgbWF0Y2hpbmcgYHBpbGxvd2ZvcnQvZ2FtZXBhZC5kLnRzYC4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgR2FtZXBhZENvbnRyb2xzIHtcbiAgZHBhZD86IHRydWUgfCAnYXJyb3dzJyB8ICd3YXNkJztcbiAgYT86IEdhbWVwYWRCdXR0b247XG4gIGI/OiBHYW1lcGFkQnV0dG9uO1xuICB4PzogR2FtZXBhZEJ1dHRvbjtcbiAgeT86IEdhbWVwYWRCdXR0b247XG4gIGxvb2s/OiAoZHg6IG51bWJlciwgZHk6IG51bWJlcikgPT4gdm9pZDtcbiAgem9vbT86IHRydWU7XG59XG5cbi8qKiBPcHRpb25zIGZvciByZWdpc3RlckF1dG9TYXZlKCksIG1hdGNoaW5nIGBwaWxsb3dmb3J0L3N0b3JhZ2UuZC50c2AuICovXG5leHBvcnQgaW50ZXJmYWNlIEF1dG9TYXZlT3B0aW9ucyB7XG4gIC8qKiBQZXJpb2RpYyBzYXZlIGludGVydmFsIGluIG1zIChkZWZhdWx0IDEwMDAwLCBtaW4gMTAwMDsgMCBkaXNhYmxlcykuICovXG4gIGludGVydmFsTXM/OiBudW1iZXI7XG4gIC8qKiBXaGVuIHNldCwgcGVyc2lzdHMgdGhlIGNhbGxiYWNrJ3MgcmV0dXJuIHZhbHVlIHVuZGVyIHRoaXMgc2luZ2xlIGtleS4gKi9cbiAga2V5Pzogc3RyaW5nO1xufVxuXG4vKiogQ2FsbGJhY2sgcGFzc2VkIHRvIHJlZ2lzdGVyQXV0b1NhdmUoKS4gKi9cbmV4cG9ydCB0eXBlIEF1dG9TYXZlQ2FsbGJhY2sgPSAoXG4gIHJlYXNvbjogc3RyaW5nLFxuKSA9PlxuICB8IFJlY29yZDxzdHJpbmcsIHVua25vd24+XG4gIHwgdW5rbm93blxuICB8IHZvaWRcbiAgfCBQcm9taXNlPFJlY29yZDxzdHJpbmcsIHVua25vd24+IHwgdW5rbm93biB8IHZvaWQ+O1xuXG5pbnRlcmZhY2UgUGlsbG93Zm9ydFN0b3JhZ2Uge1xuICBnZXQ8VCA9IHVua25vd24+KGtleTogc3RyaW5nLCBkZWZhdWx0VmFsdWU/OiBUKTogUHJvbWlzZTxUIHwgbnVsbD47XG4gIHNldDxUPihrZXk6IHN0cmluZywgdmFsdWU6IFQpOiBQcm9taXNlPFQ+O1xuICBkZWxldGUoa2V5OiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+O1xuICBvbkF1dG9TYXZlKGNhbGxiYWNrOiBBdXRvU2F2ZUNhbGxiYWNrLCBvcHRpb25zPzogQXV0b1NhdmVPcHRpb25zKTogKCkgPT4gdm9pZDtcbn1cblxuaW50ZXJmYWNlIFBpbGxvd2ZvcnRHbG9iYWwge1xuICBzdG9yYWdlPzogUGlsbG93Zm9ydFN0b3JhZ2U7XG4gIGdhbWVwYWQ/OiB7XG4gICAgc2V0Q29udHJvbHMoY29udHJvbHM6IEdhbWVwYWRDb250cm9scyB8IG51bGwpOiB2b2lkO1xuICB9O1xufVxuXG4vKipcbiAqIE1heCB0aW1lIChtcykgdG8gd2FpdCBmb3IgdGhlIHBhcmVudC1mcmFtZSBzdG9yYWdlIGJyaWRnZSBiZWZvcmUgZmFsbGluZyBiYWNrXG4gKiB0byBgbG9jYWxTdG9yYWdlYC4gUHJldmVudHMgMTVzIGZyZWV6ZXMgd2hlbiBhIGdhbWUgaXMgZW1iZWRkZWQgaW4gYW4gaWZyYW1lXG4gKiB3aXRob3V0IFBpbGxvd2ZvcnQncyBzdG9yYWdlIGhvc3QgKGUuZy4gWmlwbGluZSBTeFMgb3IgQ3Jvd2RQaXgpLlxuICovXG5jb25zdCBIT1NUX1NUT1JBR0VfVElNRU9VVF9NUyA9IDIwMDA7XG5cbi8qKiBTdG9yYWdlIGluc3RhbmNlcyB0aGF0IHRpbWVkIG91dCB3aXRoIG5vIGhvc3QgcmVzcG9uZGVyIChjaXJjdWl0IGJyZWFrZXIpLiAqL1xuY29uc3QgdGltZWRPdXRTdG9yYWdlcyA9IG5ldyBXZWFrU2V0PFBpbGxvd2ZvcnRTdG9yYWdlPigpO1xuXG5mdW5jdGlvbiBnZXRQaWxsb3dmb3J0KCk6IFBpbGxvd2ZvcnRHbG9iYWwgfCB1bmRlZmluZWQge1xuICByZXR1cm4gKGdsb2JhbFRoaXMgYXMge3BpbGxvd2ZvcnQ/OiBQaWxsb3dmb3J0R2xvYmFsfSkucGlsbG93Zm9ydDtcbn1cblxuZnVuY3Rpb24gY2FsbEhvc3RTdG9yYWdlPFQ+KFxuICBzdG9yYWdlOiBQaWxsb3dmb3J0U3RvcmFnZSxcbiAgZm46ICgpID0+IFByb21pc2U8VD4sXG4pOiBQcm9taXNlPFQ+IHtcbiAgaWYgKHRpbWVkT3V0U3RvcmFnZXMuaGFzKHN0b3JhZ2UpKSB7XG4gICAgcmV0dXJuIFByb21pc2UucmVqZWN0KG5ldyBFcnJvcignSG9zdCBzdG9yYWdlIHRpbWVkIG91dCcpKTtcbiAgfVxuICByZXR1cm4gbmV3IFByb21pc2U8VD4oKHJlc29sdmUsIHJlamVjdCkgPT4ge1xuICAgIGxldCBzZXR0bGVkID0gZmFsc2U7XG4gICAgY29uc3QgdGltZXIgPSBzZXRUaW1lb3V0KCgpID0+IHtcbiAgICAgIGlmIChzZXR0bGVkKSByZXR1cm47XG4gICAgICBzZXR0bGVkID0gdHJ1ZTtcbiAgICAgIHRpbWVkT3V0U3RvcmFnZXMuYWRkKHN0b3JhZ2UpO1xuICAgICAgY29uc29sZS53YXJuKFxuICAgICAgICAnW3dlYi1raXRdIGhvc3Qgc3RvcmFnZSB0aW1lZCBvdXQ7IGZhbGxpbmcgYmFjayB0byBsb2NhbFN0b3JhZ2UgZm9yIHRoaXMgc2Vzc2lvbi4nLFxuICAgICAgKTtcbiAgICAgIHJlamVjdChuZXcgRXJyb3IoJ0hvc3Qgc3RvcmFnZSB0aW1lZCBvdXQnKSk7XG4gICAgfSwgSE9TVF9TVE9SQUdFX1RJTUVPVVRfTVMpO1xuXG4gICAgUHJvbWlzZS5yZXNvbHZlKClcbiAgICAgIC50aGVuKGZuKVxuICAgICAgLnRoZW4oXG4gICAgICAgICh2YWx1ZSkgPT4ge1xuICAgICAgICAgIGNsZWFyVGltZW91dCh0aW1lcik7XG4gICAgICAgICAgaWYgKCFzZXR0bGVkKSB7XG4gICAgICAgICAgICBzZXR0bGVkID0gdHJ1ZTtcbiAgICAgICAgICAgIHJlc29sdmUodmFsdWUpO1xuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICAgKGVycikgPT4ge1xuICAgICAgICAgIGNsZWFyVGltZW91dCh0aW1lcik7XG4gICAgICAgICAgaWYgKCFzZXR0bGVkKSB7XG4gICAgICAgICAgICBzZXR0bGVkID0gdHJ1ZTtcbiAgICAgICAgICAgIHJlamVjdChlcnIpO1xuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICk7XG4gIH0pO1xufVxuXG5mdW5jdGlvbiByZWFkTG9jYWxTdG9yYWdlPFQ+KGtleTogc3RyaW5nLCBkZWZhdWx0VmFsdWU6IFQpOiBUIHtcbiAgdHJ5IHtcbiAgICBjb25zdCByYXcgPSBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8uZ2V0SXRlbShrZXkpO1xuICAgIGlmIChyYXcgPT09IG51bGwgfHwgcmF3ID09PSB1bmRlZmluZWQpIHJldHVybiBkZWZhdWx0VmFsdWU7XG4gICAgcmV0dXJuIEpTT04ucGFyc2UocmF3KSBhcyBUO1xuICB9IGNhdGNoIHtcbiAgICByZXR1cm4gZGVmYXVsdFZhbHVlO1xuICB9XG59XG5cbmZ1bmN0aW9uIHdyaXRlTG9jYWxTdG9yYWdlKGtleTogc3RyaW5nLCB2YWx1ZTogdW5rbm93bik6IHZvaWQge1xuICB0cnkge1xuICAgIGlmICh2YWx1ZSA9PT0gdW5kZWZpbmVkKSB7XG4gICAgICBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8ucmVtb3ZlSXRlbShrZXkpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cbiAgICBjb25zdCBzZXJpYWxpemVkID0gSlNPTi5zdHJpbmdpZnkodmFsdWUpO1xuICAgIGlmIChzZXJpYWxpemVkICE9PSB1bmRlZmluZWQpIHtcbiAgICAgIGdsb2JhbFRoaXMubG9jYWxTdG9yYWdlPy5zZXRJdGVtKGtleSwgc2VyaWFsaXplZCk7XG4gICAgfVxuICB9IGNhdGNoIHtcbiAgICAvLyBPcGFxdWUgYmxvYjogaWZyYW1lcyBhbmQgcXVvdGEgZXJyb3JzIHRocm93OyBpZ25vcmUgc2FmZWx5LlxuICB9XG59XG5cbi8qKlxuICogUmVhZHMgcGVyc2lzdGVkIEpTT04gZm9yIGBrZXlgLCBmYWxsaW5nIGJhY2sgdG8gYGxvY2FsU3RvcmFnZWAgYW5kIHRoZW5cbiAqIGBkZWZhdWx0VmFsdWVgIHdoZW4gbWlzc2luZyBvciB1bnJlYWRhYmxlLlxuICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gbG9hZFN0YXRlPFQ+KGtleTogc3RyaW5nLCBkZWZhdWx0VmFsdWU6IFQpOiBQcm9taXNlPFQ+IHtcbiAgY29uc3Qgc3RvcmFnZSA9IGdldFBpbGxvd2ZvcnQoKT8uc3RvcmFnZTtcbiAgaWYgKHN0b3JhZ2U/LmdldCkge1xuICAgIHRyeSB7XG4gICAgICBjb25zdCB2YWx1ZSA9IGF3YWl0IGNhbGxIb3N0U3RvcmFnZShzdG9yYWdlLCAoKSA9PlxuICAgICAgICBzdG9yYWdlLmdldDxUPihrZXksIGRlZmF1bHRWYWx1ZSksXG4gICAgICApO1xuICAgICAgcmV0dXJuIHZhbHVlID09PSBudWxsIHx8IHZhbHVlID09PSB1bmRlZmluZWQgPyBkZWZhdWx0VmFsdWUgOiB2YWx1ZTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIEZhbGwgdGhyb3VnaCB0byBsb2NhbFN0b3JhZ2UgZmFsbGJhY2suXG4gICAgfVxuICB9XG4gIHJldHVybiByZWFkTG9jYWxTdG9yYWdlKGtleSwgZGVmYXVsdFZhbHVlKTtcbn1cblxuLyoqXG4gKiBQZXJzaXN0cyBKU09OLXNlcmlhbGl6YWJsZSBgdmFsdWVgIHVuZGVyIGBrZXlgIHZpYSBwbGF0Zm9ybSBzdG9yYWdlLCBmYWxsaW5nXG4gKiBiYWNrIHRvIGBsb2NhbFN0b3JhZ2VgLiBOZXZlciB0aHJvd3Mgb24gc3RvcmFnZSB1bmF2YWlsYWJpbGl0eS5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHNhdmVTdGF0ZTxUPihrZXk6IHN0cmluZywgdmFsdWU6IFQpOiBQcm9taXNlPFQ+IHtcbiAgY29uc3Qgc3RvcmFnZSA9IGdldFBpbGxvd2ZvcnQoKT8uc3RvcmFnZTtcbiAgaWYgKHN0b3JhZ2U/LnNldCkge1xuICAgIHRyeSB7XG4gICAgICByZXR1cm4gYXdhaXQgY2FsbEhvc3RTdG9yYWdlKHN0b3JhZ2UsICgpID0+IHN0b3JhZ2Uuc2V0KGtleSwgdmFsdWUpKTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIEZhbGwgdGhyb3VnaCB0byBsb2NhbFN0b3JhZ2UgZmFsbGJhY2suXG4gICAgfVxuICB9XG4gIHdyaXRlTG9jYWxTdG9yYWdlKGtleSwgdmFsdWUpO1xuICByZXR1cm4gdmFsdWU7XG59XG5cbi8qKiBEZWxldGVzIGBrZXlgIGZyb20gcGxhdGZvcm0gc3RvcmFnZSAob3IgYGxvY2FsU3RvcmFnZWAgZmFsbGJhY2spLiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGRlbGV0ZVN0YXRlKGtleTogc3RyaW5nKTogUHJvbWlzZTx2b2lkPiB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5kZWxldGUpIHtcbiAgICB0cnkge1xuICAgICAgYXdhaXQgY2FsbEhvc3RTdG9yYWdlKHN0b3JhZ2UsICgpID0+IHN0b3JhZ2UuZGVsZXRlKGtleSkpO1xuICAgICAgcmV0dXJuO1xuICAgIH0gY2F0Y2gge1xuICAgICAgLy8gRmFsbCB0aHJvdWdoIHRvIGxvY2FsU3RvcmFnZSBmYWxsYmFjay5cbiAgICB9XG4gIH1cbiAgdHJ5IHtcbiAgICBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8ucmVtb3ZlSXRlbShrZXkpO1xuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgaW4gb3BhcXVlIGlmcmFtZXMuXG4gIH1cbn1cblxuZnVuY3Rpb24gbWlycm9yQXV0b1NhdmVUb0xvY2FsU3RvcmFnZShcbiAgZGF0YTogdW5rbm93bixcbiAgb3B0aW9uczogQXV0b1NhdmVPcHRpb25zLFxuKTogdm9pZCB7XG4gIGlmIChkYXRhID09PSB1bmRlZmluZWQgfHwgZGF0YSA9PT0gbnVsbCkgcmV0dXJuO1xuICBpZiAob3B0aW9ucy5rZXkpIHtcbiAgICB3cml0ZUxvY2FsU3RvcmFnZShvcHRpb25zLmtleSwgZGF0YSk7XG4gIH0gZWxzZSBpZiAodHlwZW9mIGRhdGEgPT09ICdvYmplY3QnICYmICFBcnJheS5pc0FycmF5KGRhdGEpKSB7XG4gICAgZm9yIChjb25zdCBbaywgdl0gb2YgT2JqZWN0LmVudHJpZXMoZGF0YSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPikpIHtcbiAgICAgIGlmICh2ICE9PSB1bmRlZmluZWQpIHdyaXRlTG9jYWxTdG9yYWdlKGssIHYpO1xuICAgIH1cbiAgfVxufVxuXG5hc3luYyBmdW5jdGlvbiBwZXJzaXN0QXV0b1NhdmVSZXN1bHQoXG4gIGRhdGE6IHVua25vd24sXG4gIG9wdGlvbnM6IEF1dG9TYXZlT3B0aW9ucyxcbik6IFByb21pc2U8dm9pZD4ge1xuICBpZiAoZGF0YSA9PT0gdW5kZWZpbmVkIHx8IGRhdGEgPT09IG51bGwpIHJldHVybjtcbiAgaWYgKG9wdGlvbnMua2V5KSB7XG4gICAgYXdhaXQgc2F2ZVN0YXRlKG9wdGlvbnMua2V5LCBkYXRhKTtcbiAgfSBlbHNlIGlmICh0eXBlb2YgZGF0YSA9PT0gJ29iamVjdCcgJiYgIUFycmF5LmlzQXJyYXkoZGF0YSkpIHtcbiAgICBhd2FpdCBQcm9taXNlLmFsbChcbiAgICAgIE9iamVjdC5lbnRyaWVzKGRhdGEgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4pXG4gICAgICAgIC5maWx0ZXIoKFssIHZdKSA9PiB2ICE9PSB1bmRlZmluZWQpXG4gICAgICAgIC5tYXAoKFtrLCB2XSkgPT4gc2F2ZVN0YXRlKGssIHYpKSxcbiAgICApO1xuICB9XG59XG5cbi8qKlxuICogUmVnaXN0ZXJzIGFuIGF1dG8tc2F2ZSBjYWxsYmFjayB1c2luZyBgcGlsbG93Zm9ydC5zdG9yYWdlLm9uQXV0b1NhdmVgIHdoZW5cbiAqIGF2YWlsYWJsZSwgb3IgZmFsbHMgYmFjayB0byBgdmlzaWJpbGl0eWNoYW5nZWAsIGBwYWdlaGlkZWAsIGFuZCBhIHBlcmlvZGljXG4gKiB0aW1lciB3cml0aW5nIHRocm91Z2ggYHNhdmVTdGF0ZWAuIFJldHVybnMgYHVuc3Vic2NyaWJlKClgLlxuICovXG5leHBvcnQgZnVuY3Rpb24gcmVnaXN0ZXJBdXRvU2F2ZShcbiAgY2FsbGJhY2s6IEF1dG9TYXZlQ2FsbGJhY2ssXG4gIG9wdGlvbnM6IEF1dG9TYXZlT3B0aW9ucyA9IHt9LFxuKTogKCkgPT4gdm9pZCB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5vbkF1dG9TYXZlICYmICF0aW1lZE91dFN0b3JhZ2VzLmhhcyhzdG9yYWdlKSkge1xuICAgIHJldHVybiBzdG9yYWdlLm9uQXV0b1NhdmUoYXN5bmMgKHJlYXNvbikgPT4ge1xuICAgICAgY29uc3QgZGF0YSA9IGF3YWl0IGNhbGxiYWNrKHJlYXNvbik7XG4gICAgICBpZiAodGltZWRPdXRTdG9yYWdlcy5oYXMoc3RvcmFnZSkpIHtcbiAgICAgICAgYXdhaXQgcGVyc2lzdEF1dG9TYXZlUmVzdWx0KGRhdGEsIG9wdGlvbnMpO1xuICAgICAgICByZXR1cm4gdW5kZWZpbmVkO1xuICAgICAgfVxuICAgICAgLy8gTWlycm9yIHRvIGxvY2FsU3RvcmFnZSAoY2F1Z2h0IG5vLW9wIGluIHJlYWwgUGlsbG93Zm9ydCBnYW1lIGlmcmFtZXMpXG4gICAgICAvLyBzbyBob3N0bGVzcyBpZnJhbWVzIHN0aWxsIHBlcnNpc3QgaWYgbm8gZWFybGllciByZWFkIHRpbWVkIG91dCwgd2hpbGVcbiAgICAgIC8vIHJldHVybmluZyBgZGF0YWAgcHJlc2VydmVzIHN0b3JhZ2UuanMncyBzZXRCYXRjaCArIGZsdXNoSW1tZWRpYXRlLlxuICAgICAgbWlycm9yQXV0b1NhdmVUb0xvY2FsU3RvcmFnZShkYXRhLCBvcHRpb25zKTtcbiAgICAgIHJldHVybiBkYXRhO1xuICAgIH0sIG9wdGlvbnMpO1xuICB9XG5cbiAgbGV0IGRpc3Bvc2VkID0gZmFsc2U7XG4gIGNvbnN0IHJ1biA9IGFzeW5jIChyZWFzb246IHN0cmluZykgPT4ge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuO1xuICAgIHRyeSB7XG4gICAgICBjb25zdCBkYXRhID0gYXdhaXQgY2FsbGJhY2socmVhc29uKTtcbiAgICAgIGF3YWl0IHBlcnNpc3RBdXRvU2F2ZVJlc3VsdChkYXRhLCBvcHRpb25zKTtcbiAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgY29uc29sZS5lcnJvcignW3dlYi1raXRdIGF1dG8tc2F2ZTonLCBlcnJvcik7XG4gICAgfVxuICB9O1xuXG4gIGNvbnN0IGFib3J0ID0gbmV3IEFib3J0Q29udHJvbGxlcigpO1xuICBjb25zdCBsaXN0ZW5lck9wdHMgPSB7c2lnbmFsOiBhYm9ydC5zaWduYWx9O1xuICBjb25zdCBkb2MgPSAoZ2xvYmFsVGhpcyBhcyB7ZG9jdW1lbnQ/OiBEb2N1bWVudH0pLmRvY3VtZW50O1xuICBjb25zdCB3aW4gPSAoZ2xvYmFsVGhpcyBhcyB7d2luZG93PzogV2luZG93fSkud2luZG93O1xuICBkb2M/LmFkZEV2ZW50TGlzdGVuZXIoXG4gICAgJ3Zpc2liaWxpdHljaGFuZ2UnLFxuICAgICgpID0+IHtcbiAgICAgIGlmIChkb2M/LnZpc2liaWxpdHlTdGF0ZSA9PT0gJ2hpZGRlbicpIHZvaWQgcnVuKCd2aXNpYmlsaXR5Y2hhbmdlJyk7XG4gICAgfSxcbiAgICBsaXN0ZW5lck9wdHMsXG4gICk7XG4gIHdpbj8uYWRkRXZlbnRMaXN0ZW5lcigncGFnZWhpZGUnLCAoKSA9PiB2b2lkIHJ1bigncGFnZWhpZGUnKSwgbGlzdGVuZXJPcHRzKTtcblxuICBjb25zdCByYXdJbnRlcnZhbCA9IG9wdGlvbnMuaW50ZXJ2YWxNcyA/PyAxMDAwMDtcbiAgbGV0IHRpbWVyOiBSZXR1cm5UeXBlPHR5cGVvZiBzZXRJbnRlcnZhbD4gfCBudWxsID0gbnVsbDtcbiAgaWYgKE51bWJlci5pc0Zpbml0ZShyYXdJbnRlcnZhbCkgJiYgcmF3SW50ZXJ2YWwgPiAwKSB7XG4gICAgY29uc3QgY2xhbXBlZE1zID0gTWF0aC5tYXgoMTAwMCwgcmF3SW50ZXJ2YWwpO1xuICAgIHRpbWVyID0gc2V0SW50ZXJ2YWwoKCkgPT4gdm9pZCBydW4oJ2ludGVydmFsJyksIGNsYW1wZWRNcyk7XG4gIH1cblxuICByZXR1cm4gKCkgPT4ge1xuICAgIGRpc3Bvc2VkID0gdHJ1ZTtcbiAgICBhYm9ydC5hYm9ydCgpO1xuICAgIGlmICh0aW1lciAhPT0gbnVsbCkgY2xlYXJJbnRlcnZhbCh0aW1lcik7XG4gIH07XG59XG5cbi8qKlxuICogU2hvd3Mgb3IgdXBkYXRlcyB0b3VjaCBjb250cm9scyBvbiBwaG9uZXMsIG9yIGhpZGVzIHRoZW0gd2hlbiBgbnVsbGAuXG4gKiBTYWZlIG5vLW9wIHdoZW4gdGhlIHRvdWNoLWdhbWVwYWQgc2NyaXB0IGlzIG5vdCBsb2FkZWQuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBzZXRUb3VjaENvbnRyb2xzKGNvbnRyb2xzOiBHYW1lcGFkQ29udHJvbHMgfCBudWxsKTogdm9pZCB7XG4gIHRyeSB7XG4gICAgKFxuICAgICAgZ2xvYmFsVGhpcyBhcyB7cGlsbG93Zm9ydD86IFBpbGxvd2ZvcnRHbG9iYWx9XG4gICAgKS5waWxsb3dmb3J0Py5nYW1lcGFkPy5zZXRDb250cm9scyhjb250cm9scyk7XG4gIH0gY2F0Y2gge1xuICAgIC8vIElnbm9yZSBpZiB0b3VjaC1nYW1lcGFkIGhvc3Qgc2NyaXB0IGlzIHVuYXZhaWxhYmxlLlxuICB9XG59XG4iLCAiLyoqXG4gKiBAZmlsZW92ZXJ2aWV3IEVuZ2luZS1hZ25vc3RpYyBXZWIgQXVkaW8gcGx1bWJpbmcgZm9yIFBpbGxvd2ZvcnQgV2ViIGdhbWVzLlxuICpcbiAqIEhhbmRsZXMgZmlyc3QtZ2VzdHVyZSBBdWRpb0NvbnRleHQgdW5sb2NrLCBpZnJhbWUtc2FmZSBgZmV0Y2goc3RyaW5nKWAgYXVkaW9cbiAqIGxvYWRpbmcsIGxvb3BpbmcgQkdNIHdpdGggY3Jvc3NmYWRlL3N0b3AsIHJhdGUtbGltaXRlZCBvbmUtc2hvdCBTRlgsIHZvbHVtZVxuICogYnVzZXMsIGFuZCBvcHRpb25hbCBtdXRlIHBlcnNpc3RlbmNlLiBDb250YWlucyBubyBwcmVzZXQgc291bmRzOyBleHBvc2VzXG4gKiBgY29udGV4dGAgYW5kIGBzZnhHYWluYC9gYmdtR2FpbmAgc28gZ2FtZXMgd2l0aCBjdXN0b20gV2ViIEF1ZGlvIHN5bnRocyBjYW5cbiAqIGNvbm5lY3QgaW50byB0aGUgc2FtZSB1bmxvY2tlZCwgbXV0ZS1hd2FyZSBidXMuXG4gKi9cblxuaW1wb3J0IHtsb2FkU3RhdGUsIHNhdmVTdGF0ZX0gZnJvbSAnQHBpbGxvd2ZvcnQvd2ViLWtpdC9wbGF0Zm9ybSc7XG5cbi8qKiBPcHRpb25zIGZvciBjcmVhdGVBdWRpbygpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBBdWRpb09wdGlvbnMge1xuICAvKiogSW5pdGlhbCBCR00gYnVzIGdhaW4gaW4gWzAsIDFdLiBEZWZhdWx0IDAuNS4gKi9cbiAgYmdtVm9sdW1lPzogbnVtYmVyO1xuICAvKiogSW5pdGlhbCBTRlggYnVzIGdhaW4gaW4gWzAsIDFdLiBEZWZhdWx0IDAuOC4gKi9cbiAgc2Z4Vm9sdW1lPzogbnVtYmVyO1xuICAvKiogSW5pdGlhbCBtdXRlIHN0YXRlIChvdmVycmlkZGVuIGlmIGBtdXRlU3RvcmFnZUtleWAgaGFzIGEgc2F2ZWQgdmFsdWUpLiAqL1xuICBtdXRlZD86IGJvb2xlYW47XG4gIC8qKiBXaGVuIHNldCwgbG9hZHMgYW5kIHBlcnNpc3RzIHRoZSBtdXRlIGJvb2xlYW4gdW5kZXIgdGhpcyBzdG9yYWdlIGtleS4gKi9cbiAgbXV0ZVN0b3JhZ2VLZXk/OiBzdHJpbmc7XG4gIC8qKiBEZWZhdWx0IG1pbmltdW0gbXMgYmV0d2VlbiBpZGVudGljYWwgU0ZYIHBsYXlzLiBEZWZhdWx0IDQwLiAqL1xuICBkZWZhdWx0U2Z4TWluR2FwTXM/OiBudW1iZXI7XG4gIC8qKiBUZXN0IGhvb2sgZm9yIHN1cHBseWluZyBhIGZha2UgQXVkaW9Db250ZXh0LiAqL1xuICBjcmVhdGVDb250ZXh0PzogKCkgPT4gQXVkaW9Db250ZXh0O1xuICAvKiogVGVzdCBob29rIGZvciB0aGUgbW9ub3RvbmljIGNsb2NrIChtcykuIERlZmF1bHRzIHRvIGBwZXJmb3JtYW5jZS5ub3dgLiAqL1xuICBub3c/OiAoKSA9PiBudW1iZXI7XG59XG5cbi8qKiBPcHRpb25zIGZvciBwbGF5QmdtKCkuICovXG5leHBvcnQgaW50ZXJmYWNlIEJnbVBsYXlPcHRpb25zIHtcbiAgbG9vcD86IGJvb2xlYW47XG4gIC8qKiBQZXItdHJhY2sgZ2FpbiBtdWx0aXBsaWVyIGluIFswLCAxXS4gRGVmYXVsdCAxLiAqL1xuICB2b2x1bWU/OiBudW1iZXI7XG4gIC8qKiBPcHRpb25hbCBmYWRlLWluL291dCBkdXJhdGlvbiBpbiBtcy4gRGVmYXVsdCAwLiAqL1xuICBmYWRlTXM/OiBudW1iZXI7XG59XG5cbi8qKiBPcHRpb25zIGZvciBwbGF5U2Z4KCkuICovXG5leHBvcnQgaW50ZXJmYWNlIFNmeFBsYXlPcHRpb25zIHtcbiAgLyoqIFBlci1wbGF5IGdhaW4gbXVsdGlwbGllciBpbiBbMCwgMV0uIERlZmF1bHQgMS4gKi9cbiAgdm9sdW1lPzogbnVtYmVyO1xuICAvKiogQmFzZSBwbGF5YmFjayByYXRlLiBEZWZhdWx0IDEuICovXG4gIHJhdGU/OiBudW1iZXI7XG4gIC8qKiBSYW5kb20gXHUwMEIxIHBsYXliYWNrIHJhdGUgc3ByZWFkIChlLmcuIDAuMDggXHUyMTkyIFtyYXRlLTAuMDgsIHJhdGUrMC4wOF0pLiAqL1xuICBqaXR0ZXI/OiBudW1iZXI7XG4gIC8qKiBNaW5pbXVtIG1zIGJldHdlZW4gcGxheXMgb2YgdGhlIHNhbWUga2V5LiBEZWZhdWx0cyB0byBgZGVmYXVsdFNmeE1pbkdhcE1zYC4gKi9cbiAgbWluR2FwTXM/OiBudW1iZXI7XG59XG5cbi8qKiBIYW5kbGUgcmV0dXJuZWQgYnkgY3JlYXRlQXVkaW8oKS4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgQXVkaW9NYW5hZ2VyIHtcbiAgLyoqIFVubG9ja2VkIEF1ZGlvQ29udGV4dCAobnVsbCBiZWZvcmUgZmlyc3QgdW5sb2NrIG9yIHdoZW4gdW5zdXBwb3J0ZWQpLiAqL1xuICByZWFkb25seSBjb250ZXh0OiBBdWRpb0NvbnRleHQgfCBudWxsO1xuICAvKiogQkdNIGdhaW4gYnVzIGZvciBjdXN0b20gcm91dGluZy4gKi9cbiAgcmVhZG9ubHkgYmdtR2FpbjogR2Fpbk5vZGUgfCBudWxsO1xuICAvKiogU0ZYIGdhaW4gYnVzIGZvciBjdXN0b20gV2ViIEF1ZGlvIHN5bnRocy4gKi9cbiAgcmVhZG9ubHkgc2Z4R2FpbjogR2Fpbk5vZGUgfCBudWxsO1xuICAvKiogTGF6aWx5IGNyZWF0ZXMgYW5kIHJlc3VtZXMgdGhlIEF1ZGlvQ29udGV4dDsgc2FmZSB0byBjYWxsIHJlcGVhdGVkbHkuICovXG4gIHVubG9jaygpOiBQcm9taXNlPHZvaWQ+O1xuICAvKiogUHJlbG9hZHMgbmFtZWQgYXVkaW8gVVJMcyBpbiBwYXJhbGxlbDsgbmV2ZXIgcmVqZWN0cyBvbiBtaXNzaW5nIGZpbGVzLiAqL1xuICBsb2FkKFxuICAgIHRyYWNrczogUmVjb3JkPHN0cmluZywgc3RyaW5nIHwgVVJMPixcbiAgKTogUHJvbWlzZTx7bG9hZGVkOiBzdHJpbmdbXTsgZmFpbGVkOiBzdHJpbmdbXX0+O1xuICAvKiogUGxheXMgYSBwcmVsb2FkZWQga2V5IG9yIFVSTCBhcyBsb29waW5nIEJHTS4gKi9cbiAgcGxheUJnbShrZXlPclVybDogc3RyaW5nLCBvcHRpb25zPzogQmdtUGxheU9wdGlvbnMpOiB2b2lkO1xuICAvKiogU3RvcHMgYWN0aXZlIEJHTSAod2l0aCBvcHRpb25hbCBmYWRlLW91dCBpbiBtcykuICovXG4gIHN0b3BCZ20oZmFkZU1zPzogbnVtYmVyKTogdm9pZDtcbiAgLyoqIFBsYXlzIGEgcHJlbG9hZGVkIGtleSBvciBVUkwgYXMgYSBvbmUtc2hvdCBTRlguICovXG4gIHBsYXlTZngoa2V5T3JVcmw6IHN0cmluZywgb3B0aW9ucz86IFNmeFBsYXlPcHRpb25zKTogdm9pZDtcbiAgc2V0TXV0ZWQobXV0ZWQ6IGJvb2xlYW4pOiB2b2lkO1xuICB0b2dnbGVNdXRlKCk6IGJvb2xlYW47XG4gIGlzTXV0ZWQoKTogYm9vbGVhbjtcbiAgc2V0QmdtVm9sdW1lKHZvbHVtZTogbnVtYmVyKTogdm9pZDtcbiAgc2V0U2Z4Vm9sdW1lKHZvbHVtZTogbnVtYmVyKTogdm9pZDtcbiAgLyoqIFN0b3BzIGF1ZGlvLCByZW1vdmVzIGdlc3R1cmUgbGlzdGVuZXJzLCBhbmQgY2xvc2VzIHRoZSBBdWRpb0NvbnRleHQuICovXG4gIGRpc3Bvc2UoKTogdm9pZDtcbn1cblxuZnVuY3Rpb24gY2xhbXAwMSh2OiBudW1iZXIpOiBudW1iZXIge1xuICByZXR1cm4gTnVtYmVyLmlzRmluaXRlKHYpID8gTWF0aC5taW4oMSwgTWF0aC5tYXgoMCwgdikpIDogMDtcbn1cblxuYXN5bmMgZnVuY3Rpb24gcmVhZFNhdmVkTXV0ZShrZXk6IHN0cmluZyk6IFByb21pc2U8Ym9vbGVhbiB8IG51bGw+IHtcbiAgY29uc3QgdmFsID0gYXdhaXQgbG9hZFN0YXRlPGJvb2xlYW4gfCBudWxsPihrZXksIG51bGwpO1xuICByZXR1cm4gdHlwZW9mIHZhbCA9PT0gJ2Jvb2xlYW4nID8gdmFsIDogbnVsbDtcbn1cblxuZnVuY3Rpb24gd3JpdGVTYXZlZE11dGUoa2V5OiBzdHJpbmcsIG11dGVkOiBib29sZWFuKTogdm9pZCB7XG4gIHZvaWQgc2F2ZVN0YXRlKGtleSwgbXV0ZWQpO1xufVxuXG4vKiogQ3JlYXRlcyBhbiBlbmdpbmUtYWdub3N0aWMgV2ViIEF1ZGlvIG1hbmFnZXIgd2l0aCBhdXRvbWF0aWMgZ2VzdHVyZSB1bmxvY2suICovXG5leHBvcnQgZnVuY3Rpb24gY3JlYXRlQXVkaW8ob3B0aW9uczogQXVkaW9PcHRpb25zID0ge30pOiBBdWRpb01hbmFnZXIge1xuICBsZXQgYmdtVm9sdW1lID0gY2xhbXAwMShvcHRpb25zLmJnbVZvbHVtZSA/PyAwLjUpO1xuICBsZXQgc2Z4Vm9sdW1lID0gY2xhbXAwMShvcHRpb25zLnNmeFZvbHVtZSA/PyAwLjgpO1xuICBsZXQgbXV0ZWQgPSBCb29sZWFuKG9wdGlvbnMubXV0ZWQgPz8gZmFsc2UpO1xuICBjb25zdCBtdXRlU3RvcmFnZUtleSA9IG9wdGlvbnMubXV0ZVN0b3JhZ2VLZXk7XG4gIGNvbnN0IGRlZmF1bHRTZnhNaW5HYXBNcyA9IE1hdGgubWF4KDAsIG9wdGlvbnMuZGVmYXVsdFNmeE1pbkdhcE1zID8/IDQwKTtcbiAgY29uc3Qgbm93ID0gb3B0aW9ucy5ub3cgPz8gKCgpID0+IHBlcmZvcm1hbmNlLm5vdygpKTtcblxuICBsZXQgY3R4OiBBdWRpb0NvbnRleHQgfCBudWxsID0gbnVsbDtcbiAgbGV0IG1hc3RlckdhaW46IEdhaW5Ob2RlIHwgbnVsbCA9IG51bGw7XG4gIGxldCBiZ21HYWluOiBHYWluTm9kZSB8IG51bGwgPSBudWxsO1xuICBsZXQgc2Z4R2FpbjogR2Fpbk5vZGUgfCBudWxsID0gbnVsbDtcbiAgbGV0IGRpc3Bvc2VkID0gZmFsc2U7XG4gIGxldCBtdXRlRXhwbGljaXRseVNldCA9IGZhbHNlO1xuXG4gIGNvbnN0IHJhd0J5dGVzID0gbmV3IE1hcDxzdHJpbmcsIEFycmF5QnVmZmVyPigpO1xuICBjb25zdCBkZWNvZGVkID0gbmV3IE1hcDxzdHJpbmcsIEF1ZGlvQnVmZmVyPigpO1xuICBjb25zdCBwZW5kaW5nTG9hZHMgPSBuZXcgTWFwPHN0cmluZywgUHJvbWlzZTx2b2lkPj4oKTtcbiAgY29uc3QgcmVnaXN0ZXJlZEtleXMgPSBuZXcgU2V0PHN0cmluZz4oKTtcbiAgY29uc3QgcGVuZGluZ0RlY29kZXMgPSBuZXcgTWFwPHN0cmluZywgUHJvbWlzZTxBdWRpb0J1ZmZlciB8IG51bGw+PigpO1xuICBjb25zdCBsYXN0U2Z4QXQgPSBuZXcgTWFwPHN0cmluZywgbnVtYmVyPigpO1xuXG4gIGxldCBjdXJyZW50QmdtOiB7XG4gICAga2V5OiBzdHJpbmc7XG4gICAgc291cmNlOiBBdWRpb0J1ZmZlclNvdXJjZU5vZGU7XG4gICAgZ2FpbjogR2Fpbk5vZGU7XG4gIH0gfCBudWxsID0gbnVsbDtcbiAgbGV0IHBlbmRpbmdCZ206IHtrZXk6IHN0cmluZzsgb3B0czogQmdtUGxheU9wdGlvbnN9IHwgbnVsbCA9IG51bGw7XG4gIGxldCBsb2FkaW5nQmdtS2V5OiBzdHJpbmcgfCBudWxsID0gbnVsbDtcbiAgbGV0IGJnbUdlbmVyYXRpb24gPSAwO1xuXG4gIGlmIChtdXRlU3RvcmFnZUtleSkge1xuICAgIHZvaWQgcmVhZFNhdmVkTXV0ZShtdXRlU3RvcmFnZUtleSkudGhlbigoc2F2ZWQpID0+IHtcbiAgICAgIGlmICghZGlzcG9zZWQgJiYgIW11dGVFeHBsaWNpdGx5U2V0ICYmIHNhdmVkICE9PSBudWxsKSB7XG4gICAgICAgIG11dGVkID0gc2F2ZWQ7XG4gICAgICAgIHN5bmNHYWlucygpO1xuICAgICAgfVxuICAgIH0pO1xuICB9XG5cbiAgZnVuY3Rpb24gc3luY0dhaW5zKCk6IHZvaWQge1xuICAgIGlmIChtYXN0ZXJHYWluKSBtYXN0ZXJHYWluLmdhaW4udmFsdWUgPSBtdXRlZCA/IDAgOiAxO1xuICAgIGlmIChiZ21HYWluKSBiZ21HYWluLmdhaW4udmFsdWUgPSBiZ21Wb2x1bWU7XG4gICAgaWYgKHNmeEdhaW4pIHNmeEdhaW4uZ2Fpbi52YWx1ZSA9IHNmeFZvbHVtZTtcbiAgfVxuXG4gIGZ1bmN0aW9uIGVuc3VyZUNvbnRleHQoKTogQXVkaW9Db250ZXh0IHwgbnVsbCB7XG4gICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICBpZiAoY3R4KSByZXR1cm4gY3R4O1xuICAgIGNvbnN0IGN0b3IgPVxuICAgICAgb3B0aW9ucy5jcmVhdGVDb250ZXh0ID8/XG4gICAgICAoKCkgPT4ge1xuICAgICAgICBjb25zdCBBdWRpb0N0eCA9XG4gICAgICAgICAgZ2xvYmFsVGhpcy5BdWRpb0NvbnRleHQgPz9cbiAgICAgICAgICAoZ2xvYmFsVGhpcyBhcyB7d2Via2l0QXVkaW9Db250ZXh0PzogdHlwZW9mIEF1ZGlvQ29udGV4dH0pXG4gICAgICAgICAgICAud2Via2l0QXVkaW9Db250ZXh0O1xuICAgICAgICBpZiAoIUF1ZGlvQ3R4KSB0aHJvdyBuZXcgRXJyb3IoJ0F1ZGlvQ29udGV4dCB1bmF2YWlsYWJsZScpO1xuICAgICAgICByZXR1cm4gbmV3IEF1ZGlvQ3R4KCk7XG4gICAgICB9KTtcbiAgICB0cnkge1xuICAgICAgY3R4ID0gY3RvcigpO1xuICAgICAgbWFzdGVyR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBiZ21HYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIHNmeEdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgYmdtR2Fpbi5jb25uZWN0KG1hc3RlckdhaW4pO1xuICAgICAgc2Z4R2Fpbi5jb25uZWN0KG1hc3RlckdhaW4pO1xuICAgICAgbWFzdGVyR2Fpbi5jb25uZWN0KGN0eC5kZXN0aW5hdGlvbik7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICAgIHJldHVybiBjdHg7XG4gICAgfSBjYXRjaCB7XG4gICAgICBjdHggPSBudWxsO1xuICAgICAgcmV0dXJuIG51bGw7XG4gICAgfVxuICB9XG5cbiAgYXN5bmMgZnVuY3Rpb24gZmV0Y2hCeXRlcyh1cmw6IHN0cmluZyB8IFVSTCk6IFByb21pc2U8QXJyYXlCdWZmZXIgfCBudWxsPiB7XG4gICAgdHJ5IHtcbiAgICAgIC8vIFBsYWluIHN0cmluZyBmZXRjaCgpIHdvcmtzIGluc2lkZSB0aGUgYmxvYjogcHJldmlldyBpZnJhbWUgYnJpZGdlLlxuICAgICAgY29uc3QgcmVzID0gYXdhaXQgZmV0Y2goU3RyaW5nKHVybCkpO1xuICAgICAgaWYgKCFyZXMub2spIHJldHVybiBudWxsO1xuICAgICAgcmV0dXJuIGF3YWl0IHJlcy5hcnJheUJ1ZmZlcigpO1xuICAgIH0gY2F0Y2gge1xuICAgICAgcmV0dXJuIG51bGw7XG4gICAgfVxuICB9XG5cbiAgYXN5bmMgZnVuY3Rpb24gcmVzb2x2ZUJ1ZmZlcihrZXlPclVybDogc3RyaW5nKTogUHJvbWlzZTxBdWRpb0J1ZmZlciB8IG51bGw+IHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybiBudWxsO1xuICAgIGNvbnN0IGNhY2hlZCA9IGRlY29kZWQuZ2V0KGtleU9yVXJsKTtcbiAgICBpZiAoY2FjaGVkKSByZXR1cm4gY2FjaGVkO1xuICAgIGNvbnN0IGluZmxpZ2h0ID0gcGVuZGluZ0RlY29kZXMuZ2V0KGtleU9yVXJsKTtcbiAgICBpZiAoaW5mbGlnaHQpIHJldHVybiBpbmZsaWdodDtcblxuICAgIGNvbnN0IHRhc2sgPSAoYXN5bmMgKCkgPT4ge1xuICAgICAgdHJ5IHtcbiAgICAgICAgY29uc3QgcGVuZGluZ0xvYWQgPSBwZW5kaW5nTG9hZHMuZ2V0KGtleU9yVXJsKTtcbiAgICAgICAgaWYgKHBlbmRpbmdMb2FkKSB7XG4gICAgICAgICAgYXdhaXQgcGVuZGluZ0xvYWQ7XG4gICAgICAgICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICAgICAgICBjb25zdCBhZnRlckxvYWQgPSBkZWNvZGVkLmdldChrZXlPclVybCk7XG4gICAgICAgICAgaWYgKGFmdGVyTG9hZCkgcmV0dXJuIGFmdGVyTG9hZDtcbiAgICAgICAgfVxuICAgICAgICBjb25zdCBhdWRpb0N0eCA9IGVuc3VyZUNvbnRleHQoKTtcbiAgICAgICAgaWYgKCFhdWRpb0N0eCkgcmV0dXJuIG51bGw7XG4gICAgICAgIGxldCBieXRlcyA9IHJhd0J5dGVzLmdldChrZXlPclVybCk7XG4gICAgICAgIGlmICghYnl0ZXMpIHtcbiAgICAgICAgICBpZiAocmVnaXN0ZXJlZEtleXMuaGFzKGtleU9yVXJsKSkgcmV0dXJuIG51bGw7XG4gICAgICAgICAgY29uc3QgZmV0Y2hlZCA9IGF3YWl0IGZldGNoQnl0ZXMoa2V5T3JVcmwpO1xuICAgICAgICAgIGlmICghZmV0Y2hlZCB8fCBkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgICAgICAgYnl0ZXMgPSBmZXRjaGVkO1xuICAgICAgICB9XG4gICAgICAgIC8vIFNsaWNlIHNvIGRlY29kZUF1ZGlvRGF0YSBkZXRhY2hpbmcgdGhlIGJ1ZmZlciBkb2VzIG5vdCBjb3JydXB0IGNhY2hlLlxuICAgICAgICBjb25zdCBidWYgPSBhd2FpdCBhdWRpb0N0eC5kZWNvZGVBdWRpb0RhdGEoYnl0ZXMuc2xpY2UoMCkpO1xuICAgICAgICBpZiAoZGlzcG9zZWQpIHJldHVybiBudWxsO1xuICAgICAgICByYXdCeXRlcy5kZWxldGUoa2V5T3JVcmwpO1xuICAgICAgICBkZWNvZGVkLnNldChrZXlPclVybCwgYnVmKTtcbiAgICAgICAgcmV0dXJuIGJ1ZjtcbiAgICAgIH0gY2F0Y2gge1xuICAgICAgICByYXdCeXRlcy5kZWxldGUoa2V5T3JVcmwpO1xuICAgICAgICByZXR1cm4gbnVsbDtcbiAgICAgIH0gZmluYWxseSB7XG4gICAgICAgIHBlbmRpbmdEZWNvZGVzLmRlbGV0ZShrZXlPclVybCk7XG4gICAgICB9XG4gICAgfSkoKTtcbiAgICBwZW5kaW5nRGVjb2Rlcy5zZXQoa2V5T3JVcmwsIHRhc2spO1xuICAgIHJldHVybiB0YXNrO1xuICB9XG5cbiAgZnVuY3Rpb24gc3RvcEJnbShmYWRlTXMgPSAwKTogdm9pZCB7XG4gICAgYmdtR2VuZXJhdGlvbisrO1xuICAgIHBlbmRpbmdCZ20gPSBudWxsO1xuICAgIGxvYWRpbmdCZ21LZXkgPSBudWxsO1xuICAgIGlmICghY3VycmVudEJnbSkgcmV0dXJuO1xuICAgIGNvbnN0IGFjdGl2ZSA9IGN1cnJlbnRCZ207XG4gICAgY3VycmVudEJnbSA9IG51bGw7XG4gICAgdHJ5IHtcbiAgICAgIGlmIChmYWRlTXMgPiAwICYmIGN0eCAmJiBhY3RpdmUuZ2Fpbi5nYWluLmxpbmVhclJhbXBUb1ZhbHVlQXRUaW1lKSB7XG4gICAgICAgIGNvbnN0IHQgPSBjdHguY3VycmVudFRpbWU7XG4gICAgICAgIGFjdGl2ZS5nYWluLmdhaW4uY2FuY2VsU2NoZWR1bGVkVmFsdWVzPy4odCk7XG4gICAgICAgIGFjdGl2ZS5nYWluLmdhaW4uc2V0VmFsdWVBdFRpbWU/LihhY3RpdmUuZ2Fpbi5nYWluLnZhbHVlLCB0KTtcbiAgICAgICAgYWN0aXZlLmdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSgwLCB0ICsgZmFkZU1zIC8gMTAwMCk7XG4gICAgICAgIGFjdGl2ZS5zb3VyY2Uuc3RvcCh0ICsgZmFkZU1zIC8gMTAwMCk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBhY3RpdmUuc291cmNlLnN0b3AoKTtcbiAgICAgIH1cbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIFNvdXJjZSBtYXkgYWxyZWFkeSBoYXZlIGVuZGVkLlxuICAgIH1cbiAgfVxuXG4gIGZ1bmN0aW9uIHN0YXJ0QmdtTm93KGtleTogc3RyaW5nLCBvcHRzOiBCZ21QbGF5T3B0aW9ucywgZ2VuOiBudW1iZXIpOiB2b2lkIHtcbiAgICBsb2FkaW5nQmdtS2V5ID0ga2V5O1xuICAgIHZvaWQgcmVzb2x2ZUJ1ZmZlcihrZXkpLnRoZW4oKGJ1ZmZlcikgPT4ge1xuICAgICAgaWYgKGdlbiA9PT0gYmdtR2VuZXJhdGlvbiAmJiBsb2FkaW5nQmdtS2V5ID09PSBrZXkpIHtcbiAgICAgICAgbG9hZGluZ0JnbUtleSA9IG51bGw7XG4gICAgICB9XG4gICAgICBpZiAoZGlzcG9zZWQgfHwgZ2VuICE9PSBiZ21HZW5lcmF0aW9uIHx8ICFidWZmZXIgfHwgIWN0eCB8fCAhYmdtR2Fpbikge1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgICBpZiAoY3R4LnN0YXRlID09PSAnc3VzcGVuZGVkJykge1xuICAgICAgICBwZW5kaW5nQmdtID0ge2tleSwgb3B0c307XG4gICAgICAgIHJldHVybjtcbiAgICAgIH1cbiAgICAgIGNvbnN0IHNvdXJjZSA9IGN0eC5jcmVhdGVCdWZmZXJTb3VyY2UoKTtcbiAgICAgIGNvbnN0IGdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgY29uc3QgdGFyZ2V0Vm9sID0gY2xhbXAwMShvcHRzLnZvbHVtZSA/PyAxKTtcbiAgICAgIHNvdXJjZS5idWZmZXIgPSBidWZmZXI7XG4gICAgICBzb3VyY2UubG9vcCA9IG9wdHMubG9vcCA/PyB0cnVlO1xuICAgICAgc291cmNlLmNvbm5lY3QoZ2Fpbik7XG4gICAgICBnYWluLmNvbm5lY3QoYmdtR2Fpbik7XG4gICAgICBjb25zdCBmYWRlTXMgPSBNYXRoLm1heCgwLCBvcHRzLmZhZGVNcyA/PyAwKTtcbiAgICAgIGlmIChmYWRlTXMgPiAwICYmIGdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSkge1xuICAgICAgICBjb25zdCB0ID0gY3R4LmN1cnJlbnRUaW1lO1xuICAgICAgICBnYWluLmdhaW4uc2V0VmFsdWVBdFRpbWU/LigwLCB0KTtcbiAgICAgICAgZ2Fpbi5nYWluLmxpbmVhclJhbXBUb1ZhbHVlQXRUaW1lKHRhcmdldFZvbCwgdCArIGZhZGVNcyAvIDEwMDApO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgZ2Fpbi5nYWluLnZhbHVlID0gdGFyZ2V0Vm9sO1xuICAgICAgfVxuICAgICAgc291cmNlLm9uZW5kZWQgPSAoKSA9PiB7XG4gICAgICAgIGlmIChjdXJyZW50QmdtPy5zb3VyY2UgPT09IHNvdXJjZSkge1xuICAgICAgICAgIGN1cnJlbnRCZ20gPSBudWxsO1xuICAgICAgICB9XG4gICAgICB9O1xuICAgICAgc291cmNlLnN0YXJ0KCk7XG4gICAgICBjdXJyZW50QmdtID0ge2tleSwgc291cmNlLCBnYWlufTtcbiAgICB9KTtcbiAgfVxuXG4gIGZ1bmN0aW9uIHBsYXlCZ20oa2V5T3JVcmw6IHN0cmluZywgb3B0czogQmdtUGxheU9wdGlvbnMgPSB7fSk6IHZvaWQge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuO1xuICAgIGlmIChjdXJyZW50QmdtPy5rZXkgPT09IGtleU9yVXJsIHx8IGxvYWRpbmdCZ21LZXkgPT09IGtleU9yVXJsKSByZXR1cm47XG4gICAgc3RvcEJnbShvcHRzLmZhZGVNcyA/PyAwKTtcbiAgICBjb25zdCBnZW4gPSArK2JnbUdlbmVyYXRpb247XG4gICAgY29uc3QgYXVkaW9DdHggPSBlbnN1cmVDb250ZXh0KCk7XG4gICAgaWYgKCFhdWRpb0N0eCB8fCBhdWRpb0N0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcpIHtcbiAgICAgIHBlbmRpbmdCZ20gPSB7a2V5OiBrZXlPclVybCwgb3B0c307XG4gICAgICByZXR1cm47XG4gICAgfVxuICAgIHN0YXJ0QmdtTm93KGtleU9yVXJsLCBvcHRzLCBnZW4pO1xuICB9XG5cbiAgYXN5bmMgZnVuY3Rpb24gdW5sb2NrKCk6IFByb21pc2U8dm9pZD4ge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuO1xuICAgIGNvbnN0IGF1ZGlvQ3R4ID0gZW5zdXJlQ29udGV4dCgpO1xuICAgIGlmICghYXVkaW9DdHgpIHJldHVybjtcbiAgICBpZiAoYXVkaW9DdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnKSB7XG4gICAgICB0cnkge1xuICAgICAgICBhd2FpdCBhdWRpb0N0eC5yZXN1bWUoKTtcbiAgICAgIH0gY2F0Y2gge1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgfVxuICAgIGlmIChhdWRpb0N0eC5zdGF0ZSA9PT0gJ3J1bm5pbmcnKSB7XG4gICAgICBhYm9ydC5hYm9ydCgpO1xuICAgICAgaWYgKHBlbmRpbmdCZ20gJiYgIWRpc3Bvc2VkKSB7XG4gICAgICAgIGNvbnN0IHtrZXksIG9wdHN9ID0gcGVuZGluZ0JnbTtcbiAgICAgICAgcGVuZGluZ0JnbSA9IG51bGw7XG4gICAgICAgIHN0YXJ0QmdtTm93KGtleSwgb3B0cywgYmdtR2VuZXJhdGlvbik7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgY29uc3QgYWJvcnQgPSBuZXcgQWJvcnRDb250cm9sbGVyKCk7XG4gIGNvbnN0IHdpbiA9IChnbG9iYWxUaGlzIGFzIHt3aW5kb3c/OiBXaW5kb3d9KS53aW5kb3c7XG4gIGlmICh3aW4/LmFkZEV2ZW50TGlzdGVuZXIpIHtcbiAgICBjb25zdCBvbkdlc3R1cmUgPSAoKSA9PiB7XG4gICAgICB2b2lkIHVubG9jaygpO1xuICAgIH07XG4gICAgd2luLmFkZEV2ZW50TGlzdGVuZXIoJ3BvaW50ZXJkb3duJywgb25HZXN0dXJlLCB7c2lnbmFsOiBhYm9ydC5zaWduYWx9KTtcbiAgICB3aW4uYWRkRXZlbnRMaXN0ZW5lcigna2V5ZG93bicsIG9uR2VzdHVyZSwge3NpZ25hbDogYWJvcnQuc2lnbmFsfSk7XG4gIH1cblxuICByZXR1cm4ge1xuICAgIGdldCBjb250ZXh0KCkge1xuICAgICAgcmV0dXJuIGN0eDtcbiAgICB9LFxuICAgIGdldCBiZ21HYWluKCkge1xuICAgICAgcmV0dXJuIGJnbUdhaW47XG4gICAgfSxcbiAgICBnZXQgc2Z4R2FpbigpIHtcbiAgICAgIHJldHVybiBzZnhHYWluO1xuICAgIH0sXG4gICAgdW5sb2NrLFxuICAgIGFzeW5jIGxvYWQodHJhY2tzKSB7XG4gICAgICBpZiAoZGlzcG9zZWQpIHJldHVybiB7bG9hZGVkOiBbXSwgZmFpbGVkOiBPYmplY3Qua2V5cyh0cmFja3MpfTtcbiAgICAgIGNvbnN0IGxvYWRlZDogc3RyaW5nW10gPSBbXTtcbiAgICAgIGNvbnN0IGZhaWxlZDogc3RyaW5nW10gPSBbXTtcbiAgICAgIGF3YWl0IFByb21pc2UuYWxsKFxuICAgICAgICBPYmplY3QuZW50cmllcyh0cmFja3MpLm1hcCgoW2tleSwgdXJsXSkgPT4ge1xuICAgICAgICAgIHJlZ2lzdGVyZWRLZXlzLmFkZChrZXkpO1xuICAgICAgICAgIGNvbnN0IHRhc2sgPSAoYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgY29uc3QgYnl0ZXMgPSBhd2FpdCBmZXRjaEJ5dGVzKHVybCk7XG4gICAgICAgICAgICBpZiAoIWJ5dGVzIHx8IGRpc3Bvc2VkKSB7XG4gICAgICAgICAgICAgIGZhaWxlZC5wdXNoKGtleSk7XG4gICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGlmIChjdHgpIHtcbiAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBjb25zdCBidWYgPSBhd2FpdCBjdHguZGVjb2RlQXVkaW9EYXRhKGJ5dGVzLnNsaWNlKDApKTtcbiAgICAgICAgICAgICAgICBpZiAoZGlzcG9zZWQpIHtcbiAgICAgICAgICAgICAgICAgIGZhaWxlZC5wdXNoKGtleSk7XG4gICAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIGRlY29kZWQuc2V0KGtleSwgYnVmKTtcbiAgICAgICAgICAgICAgICBsb2FkZWQucHVzaChrZXkpO1xuICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgICAgICAgZmFpbGVkLnB1c2goa2V5KTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJhd0J5dGVzLnNldChrZXksIGJ5dGVzKTtcbiAgICAgICAgICAgIGxvYWRlZC5wdXNoKGtleSk7XG4gICAgICAgICAgfSkoKTtcbiAgICAgICAgICBjb25zdCB0cmFja2VkID0gdGFzay5maW5hbGx5KCgpID0+IHtcbiAgICAgICAgICAgIGlmIChwZW5kaW5nTG9hZHMuZ2V0KGtleSkgPT09IHRyYWNrZWQpIHtcbiAgICAgICAgICAgICAgcGVuZGluZ0xvYWRzLmRlbGV0ZShrZXkpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgIH0pO1xuICAgICAgICAgIHBlbmRpbmdMb2Fkcy5zZXQoa2V5LCB0cmFja2VkKTtcbiAgICAgICAgICByZXR1cm4gdHJhY2tlZDtcbiAgICAgICAgfSksXG4gICAgICApO1xuICAgICAgcmV0dXJuIHtsb2FkZWQsIGZhaWxlZH07XG4gICAgfSxcbiAgICBwbGF5QmdtLFxuICAgIHN0b3BCZ20sXG4gICAgcGxheVNmeChrZXlPclVybCwgb3B0cyA9IHt9KSB7XG4gICAgICBpZiAoZGlzcG9zZWQgfHwgbXV0ZWQpIHJldHVybjtcbiAgICAgIGNvbnN0IGF1ZGlvQ3R4ID0gZW5zdXJlQ29udGV4dCgpO1xuICAgICAgaWYgKCFhdWRpb0N0eCB8fCBhdWRpb0N0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcgfHwgIXNmeEdhaW4pIHJldHVybjtcbiAgICAgIGNvbnN0IG1pbkdhcCA9IG9wdHMubWluR2FwTXMgPz8gZGVmYXVsdFNmeE1pbkdhcE1zO1xuICAgICAgY29uc3QgdCA9IG5vdygpO1xuICAgICAgY29uc3QgcHJldiA9IGxhc3RTZnhBdC5nZXQoa2V5T3JVcmwpO1xuICAgICAgaWYgKG1pbkdhcCA+IDAgJiYgcHJldiAhPT0gdW5kZWZpbmVkICYmIHQgLSBwcmV2IDwgbWluR2FwKSByZXR1cm47XG4gICAgICBsYXN0U2Z4QXQuc2V0KGtleU9yVXJsLCB0KTtcblxuICAgICAgdm9pZCByZXNvbHZlQnVmZmVyKGtleU9yVXJsKS50aGVuKChidWZmZXIpID0+IHtcbiAgICAgICAgaWYgKGRpc3Bvc2VkIHx8IG11dGVkIHx8ICFidWZmZXIgfHwgIWN0eCB8fCAhc2Z4R2FpbikgcmV0dXJuO1xuICAgICAgICBjb25zdCBzb3VyY2UgPSBjdHguY3JlYXRlQnVmZmVyU291cmNlKCk7XG4gICAgICAgIGNvbnN0IGdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgICBzb3VyY2UuYnVmZmVyID0gYnVmZmVyO1xuICAgICAgICBjb25zdCBiYXNlUmF0ZSA9IG9wdHMucmF0ZSA/PyAxO1xuICAgICAgICBjb25zdCBqaXR0ZXIgPSBvcHRzLmppdHRlciA/PyAwO1xuICAgICAgICBpZiAoc291cmNlLnBsYXliYWNrUmF0ZSkge1xuICAgICAgICAgIHNvdXJjZS5wbGF5YmFja1JhdGUudmFsdWUgPVxuICAgICAgICAgICAgaml0dGVyID4gMFxuICAgICAgICAgICAgICA/IE1hdGgubWF4KDAuMjUsIGJhc2VSYXRlICsgKE1hdGgucmFuZG9tKCkgKiAyIC0gMSkgKiBqaXR0ZXIpXG4gICAgICAgICAgICAgIDogYmFzZVJhdGU7XG4gICAgICAgIH1cbiAgICAgICAgZ2Fpbi5nYWluLnZhbHVlID0gY2xhbXAwMShvcHRzLnZvbHVtZSA/PyAxKTtcbiAgICAgICAgc291cmNlLmNvbm5lY3QoZ2Fpbik7XG4gICAgICAgIGdhaW4uY29ubmVjdChzZnhHYWluKTtcbiAgICAgICAgc291cmNlLnN0YXJ0KCk7XG4gICAgICB9KTtcbiAgICB9LFxuICAgIHNldE11dGVkKG5leHQpIHtcbiAgICAgIG11dGVFeHBsaWNpdGx5U2V0ID0gdHJ1ZTtcbiAgICAgIG11dGVkID0gQm9vbGVhbihuZXh0KTtcbiAgICAgIHN5bmNHYWlucygpO1xuICAgICAgaWYgKG11dGVTdG9yYWdlS2V5KSB3cml0ZVNhdmVkTXV0ZShtdXRlU3RvcmFnZUtleSwgbXV0ZWQpO1xuICAgIH0sXG4gICAgdG9nZ2xlTXV0ZSgpIHtcbiAgICAgIG11dGVFeHBsaWNpdGx5U2V0ID0gdHJ1ZTtcbiAgICAgIG11dGVkID0gIW11dGVkO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgICBpZiAobXV0ZVN0b3JhZ2VLZXkpIHdyaXRlU2F2ZWRNdXRlKG11dGVTdG9yYWdlS2V5LCBtdXRlZCk7XG4gICAgICByZXR1cm4gbXV0ZWQ7XG4gICAgfSxcbiAgICBpc011dGVkOiAoKSA9PiBtdXRlZCxcbiAgICBzZXRCZ21Wb2x1bWUodm9sdW1lKSB7XG4gICAgICBiZ21Wb2x1bWUgPSBjbGFtcDAxKHZvbHVtZSk7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICB9LFxuICAgIHNldFNmeFZvbHVtZSh2b2x1bWUpIHtcbiAgICAgIHNmeFZvbHVtZSA9IGNsYW1wMDEodm9sdW1lKTtcbiAgICAgIHN5bmNHYWlucygpO1xuICAgIH0sXG4gICAgZGlzcG9zZSgpIHtcbiAgICAgIGRpc3Bvc2VkID0gdHJ1ZTtcbiAgICAgIHN0b3BCZ20oKTtcbiAgICAgIGFib3J0LmFib3J0KCk7XG4gICAgICBjb25zdCB0b0Nsb3NlID0gY3R4O1xuICAgICAgY3R4ID0gbnVsbDtcbiAgICAgIG1hc3RlckdhaW4gPSBudWxsO1xuICAgICAgYmdtR2FpbiA9IG51bGw7XG4gICAgICBzZnhHYWluID0gbnVsbDtcbiAgICAgIHZvaWQgdG9DbG9zZT8uY2xvc2U/LigpLmNhdGNoKCgpID0+IHt9KTtcbiAgICB9LFxuICB9O1xufVxuIiwgImltcG9ydCB7IGxvYWRTdGF0ZSwgc2F2ZVN0YXRlIH0gZnJvbSAnQHBpbGxvd2ZvcnQvd2ViLWtpdC9wbGF0Zm9ybSc7XG5cbmNvbnN0IEhJR0hfU0NPUkVfS0VZID0gJ3Bvc3RfdnZuX2hpZ2hfc2NvcmUnO1xuY29uc3QgTVVURURfS0VZID0gJ3Bvc3RfdnZuX211dGVkJztcblxuZnVuY3Rpb24gcmVhZExvY2FsTnVtYmVyKGtleTogc3RyaW5nLCBmYWxsYmFjazogbnVtYmVyKTogbnVtYmVyIHtcbiAgdHJ5IHtcbiAgICBjb25zdCByYXcgPSB3aW5kb3cubG9jYWxTdG9yYWdlLmdldEl0ZW0oa2V5KTtcbiAgICBpZiAocmF3ID09PSBudWxsKSByZXR1cm4gZmFsbGJhY2s7XG4gICAgY29uc3QgcGFyc2VkID0gTnVtYmVyKHJhdyk7XG4gICAgcmV0dXJuIE51bWJlci5pc0Zpbml0ZShwYXJzZWQpICYmIHBhcnNlZCA+PSAwID8gTWF0aC5mbG9vcihwYXJzZWQpIDogZmFsbGJhY2s7XG4gIH0gY2F0Y2gge1xuICAgIHJldHVybiBmYWxsYmFjaztcbiAgfVxufVxuXG5mdW5jdGlvbiB3cml0ZUxvY2FsU3RyaW5nKGtleTogc3RyaW5nLCB2YWx1ZTogc3RyaW5nKTogdm9pZCB7XG4gIHRyeSB7XG4gICAgd2luZG93LmxvY2FsU3RvcmFnZS5zZXRJdGVtKGtleSwgdmFsdWUpO1xuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgc2FuZGJveGVkIGlmcmFtZSBTZWN1cml0eUVycm9yXG4gIH1cbn1cblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGxvYWRCZXN0U2NvcmUoKTogUHJvbWlzZTxudW1iZXI+IHtcbiAgY29uc3QgbG9jYWwgPSByZWFkTG9jYWxOdW1iZXIoSElHSF9TQ09SRV9LRVksIDApO1xuICB0cnkge1xuICAgIGNvbnN0IHJlbW90ZSA9IGF3YWl0IGxvYWRTdGF0ZTxudW1iZXI+KEhJR0hfU0NPUkVfS0VZLCBsb2NhbCk7XG4gICAgY29uc3QgdmFsaWRSZW1vdGUgPSBOdW1iZXIuaXNGaW5pdGUocmVtb3RlKSAmJiByZW1vdGUgPj0gMCA/IE1hdGguZmxvb3IocmVtb3RlKSA6IDA7XG4gICAgY29uc3QgYmVzdCA9IE1hdGgubWF4KGxvY2FsLCB2YWxpZFJlbW90ZSk7XG4gICAgd3JpdGVMb2NhbFN0cmluZyhISUdIX1NDT1JFX0tFWSwgU3RyaW5nKGJlc3QpKTtcbiAgICByZXR1cm4gYmVzdDtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIGxvY2FsO1xuICB9XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBzYXZlQmVzdFNjb3JlKHNjb3JlOiBudW1iZXIpOiBQcm9taXNlPHZvaWQ+IHtcbiAgY29uc3QgY2xlYW4gPSBNYXRoLm1heCgwLCBNYXRoLmZsb29yKHNjb3JlKSk7XG4gIHdyaXRlTG9jYWxTdHJpbmcoSElHSF9TQ09SRV9LRVksIFN0cmluZyhjbGVhbikpO1xuICB0cnkge1xuICAgIGF3YWl0IHNhdmVTdGF0ZShISUdIX1NDT1JFX0tFWSwgY2xlYW4pO1xuICB9IGNhdGNoIHtcbiAgICAvLyBMb2NhbCBzdG9yYWdlIGFscmVhZHkgd3JpdHRlblxuICB9XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBsb2FkTXV0ZWRTeW5jKCk6IGJvb2xlYW4ge1xuICB0cnkge1xuICAgIHJldHVybiB3aW5kb3cubG9jYWxTdG9yYWdlLmdldEl0ZW0oTVVURURfS0VZKSA9PT0gJzEnO1xuICB9IGNhdGNoIHtcbiAgICByZXR1cm4gZmFsc2U7XG4gIH1cbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHNhdmVNdXRlZChtdXRlZDogYm9vbGVhbik6IHZvaWQge1xuICB3cml0ZUxvY2FsU3RyaW5nKE1VVEVEX0tFWSwgbXV0ZWQgPyAnMScgOiAnMCcpO1xuICBzYXZlU3RhdGUoTVVURURfS0VZLCBtdXRlZCkuY2F0Y2goKCkgPT4ge30pO1xufVxuIiwgImltcG9ydCB7IGNyZWF0ZUF1ZGlvLCB0eXBlIEF1ZGlvTWFuYWdlciB9IGZyb20gJ0BwaWxsb3dmb3J0L3dlYi1raXQvYXVkaW8nO1xuaW1wb3J0IHR5cGUgeyBEcm9uZVR5cGUgfSBmcm9tICcuL3R5cGVzJztcbmltcG9ydCB7IGxvYWRNdXRlZFN5bmMsIHNhdmVNdXRlZCB9IGZyb20gJy4vc3RvcmFnZSc7XG5cbmV4cG9ydCBjbGFzcyBTb3VuZFN5c3RlbSB7XG4gIHByaXZhdGUgYXVkaW86IEF1ZGlvTWFuYWdlcjtcbiAgcHJpdmF0ZSBiZ21Mb2FkZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSBiZ21TdGFydGVkID0gZmFsc2U7XG5cbiAgY29uc3RydWN0b3IoKSB7XG4gICAgY29uc3QgaW5pdGlhbE11dGVkID0gbG9hZE11dGVkU3luYygpO1xuICAgIHRoaXMuYXVkaW8gPSBjcmVhdGVBdWRpbyh7XG4gICAgICBiZ21Wb2x1bWU6IDAuMzQsXG4gICAgICBzZnhWb2x1bWU6IDAuNTUsXG4gICAgICBtdXRlZDogaW5pdGlhbE11dGVkLFxuICAgICAgbXV0ZVN0b3JhZ2VLZXk6ICdwb3N0X3Z2bl9hdWRpb19tdXRlZCcsXG4gICAgICBkZWZhdWx0U2Z4TWluR2FwTXM6IDM1LFxuICAgIH0pO1xuICB9XG5cbiAgcHVibGljIGFzeW5jIHByZWxvYWQoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IHJlcyA9IGF3YWl0IHRoaXMuYXVkaW8ubG9hZCh7XG4gICAgICAgIGJnbTogJ2Fzc2V0cy9hdWRpby9iZ21fdHdpbGlnaHQubXAzJyxcbiAgICAgIH0pO1xuICAgICAgdGhpcy5iZ21Mb2FkZWQgPSByZXMubG9hZGVkLmluY2x1ZGVzKCdiZ20nKTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIHRoaXMuYmdtTG9hZGVkID0gZmFsc2U7XG4gICAgfVxuICB9XG5cbiAgcHVibGljIHVubG9ja0FuZFN0YXJ0QmdtKCk6IHZvaWQge1xuICAgIHRoaXMuYXVkaW8udW5sb2NrKCk7XG4gICAgaWYgKHRoaXMuYmdtTG9hZGVkICYmICF0aGlzLmJnbVN0YXJ0ZWQpIHtcbiAgICAgIHRoaXMuYmdtU3RhcnRlZCA9IHRydWU7XG4gICAgICB0aGlzLmF1ZGlvLnBsYXlCZ20oJ2JnbScsIHsgbG9vcDogdHJ1ZSwgdm9sdW1lOiAwLjMyLCBmYWRlTXM6IDQwMCB9KTtcbiAgICB9XG4gIH1cblxuICBwdWJsaWMgaXNNdXRlZCgpOiBib29sZWFuIHtcbiAgICByZXR1cm4gdGhpcy5hdWRpby5pc011dGVkKCk7XG4gIH1cblxuICBwdWJsaWMgdG9nZ2xlTXV0ZSgpOiBib29sZWFuIHtcbiAgICB0aGlzLmF1ZGlvLnVubG9jaygpO1xuICAgIGNvbnN0IG11dGVkID0gdGhpcy5hdWRpby50b2dnbGVNdXRlKCk7XG4gICAgc2F2ZU11dGVkKG11dGVkKTtcbiAgICBpZiAoIW11dGVkICYmIHRoaXMuYmdtTG9hZGVkICYmICF0aGlzLmJnbVN0YXJ0ZWQpIHtcbiAgICAgIHRoaXMuYmdtU3RhcnRlZCA9IHRydWU7XG4gICAgICB0aGlzLmF1ZGlvLnBsYXlCZ20oJ2JnbScsIHsgbG9vcDogdHJ1ZSwgdm9sdW1lOiAwLjMyLCBmYWRlTXM6IDI1MCB9KTtcbiAgICB9XG4gICAgcmV0dXJuIG11dGVkO1xuICB9XG5cbiAgcHJpdmF0ZSBwbGF5VG9uZShcbiAgICBmcmVxU3RhcnQ6IG51bWJlcixcbiAgICBmcmVxRW5kOiBudW1iZXIsXG4gICAgZHVyYXRpb246IG51bWJlcixcbiAgICB0eXBlOiBPc2NpbGxhdG9yVHlwZSxcbiAgICB2b2x1bWU6IG51bWJlcixcbiAgICBkZWxheSA9IDAsXG4gICk6IHZvaWQge1xuICAgIGlmICh0aGlzLmF1ZGlvLmlzTXV0ZWQoKSkgcmV0dXJuO1xuICAgIGNvbnN0IGN0eCA9IHRoaXMuYXVkaW8uY29udGV4dDtcbiAgICBjb25zdCBkZXN0ID0gdGhpcy5hdWRpby5zZnhHYWluO1xuICAgIGlmICghY3R4IHx8ICFkZXN0KSByZXR1cm47XG5cbiAgICBjb25zdCBub3cgPSBjdHguY3VycmVudFRpbWUgKyBkZWxheTtcbiAgICBjb25zdCBvc2MgPSBjdHguY3JlYXRlT3NjaWxsYXRvcigpO1xuICAgIGNvbnN0IGdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgIG9zYy50eXBlID0gdHlwZTtcbiAgICBvc2MuZnJlcXVlbmN5LnNldFZhbHVlQXRUaW1lKGZyZXFTdGFydCwgbm93KTtcbiAgICBpZiAoZnJlcUVuZCAhPT0gZnJlcVN0YXJ0KSB7XG4gICAgICBvc2MuZnJlcXVlbmN5LmV4cG9uZW50aWFsUmFtcFRvVmFsdWVBdFRpbWUoTWF0aC5tYXgoNDAsIGZyZXFFbmQpLCBub3cgKyBkdXJhdGlvbik7XG4gICAgfVxuXG4gICAgZ2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lKDAuMDAwMSwgbm93KTtcbiAgICBnYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUodm9sdW1lLCBub3cgKyAwLjAwOCk7XG4gICAgZ2Fpbi5nYWluLmV4cG9uZW50aWFsUmFtcFRvVmFsdWVBdFRpbWUoMC4wMDAxLCBub3cgKyBkdXJhdGlvbik7XG5cbiAgICBvc2MuY29ubmVjdChnYWluKTtcbiAgICBnYWluLmNvbm5lY3QoZGVzdCk7XG4gICAgb3NjLnN0YXJ0KG5vdyk7XG4gICAgb3NjLnN0b3Aobm93ICsgZHVyYXRpb24gKyAwLjAxKTtcbiAgfVxuXG4gIHByaXZhdGUgcGxheU5vaXNlKGR1cmF0aW9uOiBudW1iZXIsIHZvbHVtZTogbnVtYmVyLCBoaWdocGFzc0h6ID0gMTIwMCwgZGVsYXkgPSAwKTogdm9pZCB7XG4gICAgaWYgKHRoaXMuYXVkaW8uaXNNdXRlZCgpKSByZXR1cm47XG4gICAgY29uc3QgY3R4ID0gdGhpcy5hdWRpby5jb250ZXh0O1xuICAgIGNvbnN0IGRlc3QgPSB0aGlzLmF1ZGlvLnNmeEdhaW47XG4gICAgaWYgKCFjdHggfHwgIWRlc3QpIHJldHVybjtcblxuICAgIGNvbnN0IHNhbXBsZUNvdW50ID0gTWF0aC5tYXgoMSwgTWF0aC5mbG9vcihjdHguc2FtcGxlUmF0ZSAqIGR1cmF0aW9uKSk7XG4gICAgY29uc3QgYnVmZmVyID0gY3R4LmNyZWF0ZUJ1ZmZlcigxLCBzYW1wbGVDb3VudCwgY3R4LnNhbXBsZVJhdGUpO1xuICAgIGNvbnN0IGRhdGEgPSBidWZmZXIuZ2V0Q2hhbm5lbERhdGEoMCk7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBzYW1wbGVDb3VudDsgaSsrKSB7XG4gICAgICBkYXRhW2ldID0gTWF0aC5yYW5kb20oKSAqIDIgLSAxO1xuICAgIH1cblxuICAgIGNvbnN0IG5vdyA9IGN0eC5jdXJyZW50VGltZSArIGRlbGF5O1xuICAgIGNvbnN0IHNyYyA9IGN0eC5jcmVhdGVCdWZmZXJTb3VyY2UoKTtcbiAgICBzcmMuYnVmZmVyID0gYnVmZmVyO1xuXG4gICAgY29uc3QgZmlsdGVyID0gY3R4LmNyZWF0ZUJpcXVhZEZpbHRlcigpO1xuICAgIGZpbHRlci50eXBlID0gJ2hpZ2hwYXNzJztcbiAgICBmaWx0ZXIuZnJlcXVlbmN5LnNldFZhbHVlQXRUaW1lKGhpZ2hwYXNzSHosIG5vdyk7XG5cbiAgICBjb25zdCBnYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICBnYWluLmdhaW4uc2V0VmFsdWVBdFRpbWUodm9sdW1lLCBub3cpO1xuICAgIGdhaW4uZ2Fpbi5leHBvbmVudGlhbFJhbXBUb1ZhbHVlQXRUaW1lKDAuMDAwMSwgbm93ICsgZHVyYXRpb24pO1xuXG4gICAgc3JjLmNvbm5lY3QoZmlsdGVyKTtcbiAgICBmaWx0ZXIuY29ubmVjdChnYWluKTtcbiAgICBnYWluLmNvbm5lY3QoZGVzdCk7XG4gICAgc3JjLnN0YXJ0KG5vdyk7XG4gICAgc3JjLnN0b3Aobm93ICsgZHVyYXRpb24gKyAwLjAxKTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5SW50ZXJjZXB0KHR5cGU6IERyb25lVHlwZSwgYm9vc3RlZDogYm9vbGVhbik6IHZvaWQge1xuICAgIGNvbnN0IHBpdGNoTXVsdCA9IGJvb3N0ZWQgPyAxLjE4IDogMS4wO1xuICAgIGlmICh0eXBlID09PSAnc3RhbmRhcmQnKSB7XG4gICAgICB0aGlzLnBsYXlUb25lKDU0MCAqIHBpdGNoTXVsdCwgODgwICogcGl0Y2hNdWx0LCAwLjA4NSwgJ3NxdWFyZScsIDAuMjQpO1xuICAgICAgdGhpcy5wbGF5Tm9pc2UoMC4wNiwgMC4xNCwgMTgwMCwgMC4wMSk7XG4gICAgfSBlbHNlIGlmICh0eXBlID09PSAncmVjb24nKSB7XG4gICAgICB0aGlzLnBsYXlUb25lKDY2MCAqIHBpdGNoTXVsdCwgMTEyMCAqIHBpdGNoTXVsdCwgMC4wOCwgJ3NxdWFyZScsIDAuMjQpO1xuICAgICAgdGhpcy5wbGF5VG9uZSg5OTAgKiBwaXRjaE11bHQsIDEzMjAgKiBwaXRjaE11bHQsIDAuMDcsICd0cmlhbmdsZScsIDAuMjIsIDAuMDUpO1xuICAgICAgdGhpcy5wbGF5Tm9pc2UoMC4wNiwgMC4xNCwgMjEwMCwgMC4wMSk7XG4gICAgfSBlbHNlIGlmICh0eXBlID09PSAnc3RlYWx0aCcpIHtcbiAgICAgIHRoaXMucGxheVRvbmUoODgwICogcGl0Y2hNdWx0LCAxNDgwICogcGl0Y2hNdWx0LCAwLjA3LCAnc3F1YXJlJywgMC4yMik7XG4gICAgICB0aGlzLnBsYXlUb25lKDEzMjAgKiBwaXRjaE11bHQsIDE3NjAgKiBwaXRjaE11bHQsIDAuMDksICdzcXVhcmUnLCAwLjIsIDAuMDU1KTtcbiAgICAgIHRoaXMucGxheU5vaXNlKDAuMDcsIDAuMTUsIDI2MDAsIDAuMDEpO1xuICAgIH0gZWxzZSB7XG4gICAgICAvLyBKYW1tZXIgY2xlYXJlZCFcbiAgICAgIHRoaXMucGxheU5vaXNlKDAuMTEsIDAuMTgsIDkwMCk7XG4gICAgICB0aGlzLnBsYXlUb25lKDQ0MCwgODgwLCAwLjA5LCAnc2F3dG9vdGgnLCAwLjIyLCAwLjAyKTtcbiAgICAgIHRoaXMucGxheVRvbmUoODgwLCAxMzIwLCAwLjEyLCAnc3F1YXJlJywgMC4yMiwgMC4wOSk7XG4gICAgfVxuICB9XG5cbiAgcHVibGljIHBsYXlNaXNzVGFwKCk6IHZvaWQge1xuICAgIHRoaXMucGxheVRvbmUoMjEwLCAxNDAsIDAuMDUsICd0cmlhbmdsZScsIDAuMTIpO1xuICB9XG5cbiAgcHVibGljIHBsYXlFc2NhcGUoKTogdm9pZCB7XG4gICAgdGhpcy5wbGF5VG9uZSgzMjAsIDE5MCwgMC4xMywgJ3Nhd3Rvb3RoJywgMC4yNCk7XG4gICAgdGhpcy5wbGF5VG9uZSgyMzAsIDEzMCwgMC4xNSwgJ3Nhd3Rvb3RoJywgMC4yMiwgMC4xMik7XG4gIH1cblxuICBwdWJsaWMgcGxheUJvb3N0QWN0aXZhdGUoKTogdm9pZCB7XG4gICAgdGhpcy5wbGF5VG9uZSg1MjMsIDY1OSwgMC4wNywgJ3NxdWFyZScsIDAuMjIsIDApO1xuICAgIHRoaXMucGxheVRvbmUoNjU5LCA3ODQsIDAuMDcsICdzcXVhcmUnLCAwLjIyLCAwLjA2KTtcbiAgICB0aGlzLnBsYXlUb25lKDc4NCwgMTA0NiwgMC4xNCwgJ3NxdWFyZScsIDAuMjQsIDAuMTIpO1xuICB9XG5cbiAgcHVibGljIHBsYXlKYW1tZXJBbGVydCgpOiB2b2lkIHtcbiAgICB0aGlzLnBsYXlOb2lzZSgwLjE0LCAwLjE2LCAxNTAwKTtcbiAgICB0aGlzLnBsYXlUb25lKDE5MCwgMTYwLCAwLjEyLCAnc2F3dG9vdGgnLCAwLjE2LCAwLjAyKTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5Um91bmRFbmQoaXNSZWNvcmQ6IGJvb2xlYW4sIGxvc3RMaXZlczogYm9vbGVhbik6IHZvaWQge1xuICAgIGlmIChpc1JlY29yZCkge1xuICAgICAgdGhpcy5wbGF5VG9uZSg1MjMsIDUyMywgMC4wOSwgJ3NxdWFyZScsIDAuMjIsIDApO1xuICAgICAgdGhpcy5wbGF5VG9uZSg2NTksIDY1OSwgMC4wOSwgJ3NxdWFyZScsIDAuMjIsIDAuMSk7XG4gICAgICB0aGlzLnBsYXlUb25lKDc4NCwgNzg0LCAwLjA5LCAnc3F1YXJlJywgMC4yMiwgMC4yKTtcbiAgICAgIHRoaXMucGxheVRvbmUoMTA0NiwgMTA0NiwgMC4yNCwgJ3NxdWFyZScsIDAuMjQsIDAuMyk7XG4gICAgfSBlbHNlIGlmIChsb3N0TGl2ZXMpIHtcbiAgICAgIHRoaXMucGxheVRvbmUoMzMwLCAyNjAsIDAuMTQsICdzYXd0b290aCcsIDAuMjIsIDApO1xuICAgICAgdGhpcy5wbGF5VG9uZSgyNDAsIDE2MCwgMC4yNCwgJ3Nhd3Rvb3RoJywgMC4yMiwgMC4xNSk7XG4gICAgfSBlbHNlIHtcbiAgICAgIHRoaXMucGxheVRvbmUoNDQwLCA0NDAsIDAuMDksICdzcXVhcmUnLCAwLjIsIDApO1xuICAgICAgdGhpcy5wbGF5VG9uZSg1NTQsIDU1NCwgMC4wOSwgJ3NxdWFyZScsIDAuMiwgMC4xKTtcbiAgICAgIHRoaXMucGxheVRvbmUoNjU5LCA2NTksIDAuMTgsICdzcXVhcmUnLCAwLjIsIDAuMik7XG4gICAgfVxuICB9XG5cbiAgcHVibGljIHBsYXlCdXR0b24oKTogdm9pZCB7XG4gICAgdGhpcy5wbGF5VG9uZSg2MjAsIDc4MCwgMC4wNTUsICdzcXVhcmUnLCAwLjE2KTtcbiAgfVxufVxuIiwgImV4cG9ydCBmdW5jdGlvbiBub3RpZnlSb3VuZENvbXBsZXRlKHNjb3JlOiBudW1iZXIsIGludGVyY2VwdGVkQ291bnQ6IG51bWJlcik6IHZvaWQge1xuICB0cnkge1xuICAgIHdpbmRvdy5BbmRyb2lkQnJpZGdlPy5vblJvdW5kQ29tcGxldGU/LihzY29yZSwgaW50ZXJjZXB0ZWRDb3VudCk7XG4gIH0gY2F0Y2gge1xuICAgIC8vIElnbm9yZSBicmlkZ2UgZXJyb3JzIGluIHN0YW5kYXJkIGJyb3dzZXJzXG4gIH1cbn1cblxuZXhwb3J0IGZ1bmN0aW9uIG5vdGlmeUV4aXQoKTogdm9pZCB7XG4gIHRyeSB7XG4gICAgd2luZG93LkFuZHJvaWRCcmlkZ2U/Lm9uRXhpdD8uKCk7XG4gIH0gY2F0Y2gge1xuICAgIC8vIElnbm9yZSBicmlkZ2UgZXJyb3JzIGluIHN0YW5kYXJkIGJyb3dzZXJzXG4gIH1cbn1cbiIsICJpbXBvcnQgdHlwZSB7XG4gIENsb3VkLFxuICBEcm9uZSxcbiAgRHJvbmVUeXBlLFxuICBGbGFzaFJpbmcsXG4gIEZsb2F0aW5nVGV4dCxcbiAgR2FtZVNuYXBzaG90LFxuICBNaXN0QmFuZCxcbiAgT2JzZXJ2ZXJQb3NlLFxuICBQYXJ0aWNsZSxcbiAgU2NyZWVuU3RhdGUsXG4gIFN0YXIsXG59IGZyb20gJy4vdHlwZXMnO1xuaW1wb3J0IHR5cGUgeyBTb3VuZFN5c3RlbSB9IGZyb20gJy4vYXVkaW8nO1xuaW1wb3J0IHsgbm90aWZ5Um91bmRDb21wbGV0ZSB9IGZyb20gJy4vYnJpZGdlJztcbmltcG9ydCB7IHNhdmVCZXN0U2NvcmUgfSBmcm9tICcuL3N0b3JhZ2UnO1xuXG5leHBvcnQgY29uc3QgVklSVFVBTF9XID0gMjcwO1xuZXhwb3J0IGNvbnN0IFZJUlRVQUxfSCA9IDQ4MDtcbmV4cG9ydCBjb25zdCBST1VORF9EVVJBVElPTiA9IDMwO1xuZXhwb3J0IGNvbnN0IE1BWF9MSVZFUyA9IDM7XG5leHBvcnQgY29uc3QgQk9PU1RfRFVSQVRJT04gPSA2O1xuXG5jb25zdCBEUk9ORV9DT05GSUc6IFJlY29yZDxcbiAgRHJvbmVUeXBlLFxuICB7XG4gICAgcG9pbnRzOiBudW1iZXI7XG4gICAgbWluU3BlZWQ6IG51bWJlcjtcbiAgICBtYXhTcGVlZDogbnVtYmVyO1xuICAgIGhpdFJhZGl1czogbnVtYmVyO1xuICAgIHdhdmVBbXA6IG51bWJlcjtcbiAgICB3YXZlRnJlcTogbnVtYmVyO1xuICAgIGNvbG9yOiBzdHJpbmc7XG4gICAgYm9vc3RDaGFyZ2U6IG51bWJlcjtcbiAgfVxuPiA9IHtcbiAgc3RhbmRhcmQ6IHtcbiAgICBwb2ludHM6IDEsXG4gICAgbWluU3BlZWQ6IDM4LFxuICAgIG1heFNwZWVkOiA1NCxcbiAgICBoaXRSYWRpdXM6IDM2LFxuICAgIHdhdmVBbXA6IDIuNSxcbiAgICB3YXZlRnJlcTogMi4yLFxuICAgIGNvbG9yOiAnI0UwNUE0RicsXG4gICAgYm9vc3RDaGFyZ2U6IDI1LFxuICB9LFxuICByZWNvbjoge1xuICAgIHBvaW50czogMixcbiAgICBtaW5TcGVlZDogNjQsXG4gICAgbWF4U3BlZWQ6IDg0LFxuICAgIGhpdFJhZGl1czogMzYsXG4gICAgd2F2ZUFtcDogNCxcbiAgICB3YXZlRnJlcTogMy4xLFxuICAgIGNvbG9yOiAnI0U4QjA1NCcsXG4gICAgYm9vc3RDaGFyZ2U6IDI1LFxuICB9LFxuICBzdGVhbHRoOiB7XG4gICAgcG9pbnRzOiAzLFxuICAgIG1pblNwZWVkOiA3NixcbiAgICBtYXhTcGVlZDogMTAwLFxuICAgIGhpdFJhZGl1czogMzQsXG4gICAgd2F2ZUFtcDogOCxcbiAgICB3YXZlRnJlcTogNC4yLFxuICAgIGNvbG9yOiAnIzdFQzhFMycsXG4gICAgYm9vc3RDaGFyZ2U6IDMwLFxuICB9LFxuICBqYW1tZXI6IHtcbiAgICBwb2ludHM6IDQsXG4gICAgbWluU3BlZWQ6IDQwLFxuICAgIG1heFNwZWVkOiA1NCxcbiAgICBoaXRSYWRpdXM6IDM4LFxuICAgIHdhdmVBbXA6IDMsXG4gICAgd2F2ZUZyZXE6IDEuOCxcbiAgICBjb2xvcjogJyNEOTQ2OEYnLFxuICAgIGJvb3N0Q2hhcmdlOiA1MCxcbiAgfSxcbn07XG5cbmV4cG9ydCBpbnRlcmZhY2UgR2FtZUNhbGxiYWNrcyB7XG4gIG9uU3RhdGVDaGFuZ2U6ICgpID0+IHZvaWQ7XG59XG5cbmV4cG9ydCBjbGFzcyBQb3N0VnZuR2FtZSB7XG4gIHB1YmxpYyBzY3JlZW46IFNjcmVlblN0YXRlID0gJ3RpdGxlJztcbiAgcHVibGljIHNjb3JlID0gMDtcbiAgcHVibGljIGJlc3RTY29yZSA9IDA7XG4gIHB1YmxpYyBpbnRlcmNlcHRlZCA9IDA7XG4gIHB1YmxpYyBsaXZlcyA9IE1BWF9MSVZFUztcbiAgcHVibGljIHRpbWVMZWZ0ID0gUk9VTkRfRFVSQVRJT047XG4gIHB1YmxpYyBpc05ld1JlY29yZCA9IGZhbHNlO1xuICBwdWJsaWMgZW5kUmVhc29uOiAndGltZScgfCAnbGl2ZXMnIHwgbnVsbCA9IG51bGw7XG5cbiAgcHVibGljIGJvb3N0Q2hhcmdlID0gMDtcbiAgcHVibGljIGJvb3N0VGltZUxlZnQgPSAwO1xuXG4gIHB1YmxpYyBkcm9uZXM6IERyb25lW10gPSBbXTtcbiAgcHVibGljIHBhcnRpY2xlczogUGFydGljbGVbXSA9IFtdO1xuICBwdWJsaWMgcmluZ3M6IEZsYXNoUmluZ1tdID0gW107XG4gIHB1YmxpYyBmbG9hdGluZ1RleHRzOiBGbG9hdGluZ1RleHRbXSA9IFtdO1xuICBwdWJsaWMgc3RhcnM6IFN0YXJbXSA9IFtdO1xuICBwdWJsaWMgY2xvdWRzOiBDbG91ZFtdID0gW107XG4gIHB1YmxpYyBtaXN0QmFuZHM6IE1pc3RCYW5kW10gPSBbXTtcblxuICBwdWJsaWMgZWxhcHNlZCA9IDA7XG4gIHB1YmxpYyByb3VuZEVsYXBzZWQgPSAwO1xuICBwdWJsaWMgb2JzZXJ2ZXJQb3NlOiBPYnNlcnZlclBvc2UgPSAxO1xuICBwdWJsaWMgb2JzZXJ2ZXJIb2xkVGltZXIgPSAwO1xuICBwdWJsaWMgb2JzZXJ2ZXJHbGludFRpbWVyID0gMDtcbiAgcHVibGljIGxvb2tYID0gVklSVFVBTF9XICogMC41O1xuICBwdWJsaWMgbG9va1kgPSAxNDA7XG5cbiAgcHVibGljIGRhbWFnZUZsYXNoVGltZXIgPSAwO1xuICBwdWJsaWMgYm9vc3RGbGFzaFRpbWVyID0gMDtcblxuICBwcml2YXRlIG5leHREcm9uZUlkID0gMTtcbiAgcHJpdmF0ZSBzcGF3blRpbWVyID0gMC4zO1xuICBwcml2YXRlIGFtYmllbnRTcGF3blRpbWVyID0gMS4yO1xuICBwcml2YXRlIGphbW1lcnNTcGF3bmVkID0gMDtcbiAgcHJpdmF0ZSBsYXN0V2F2ZUFsZXJ0VGltZSA9IC0xMDtcbiAgcHJpdmF0ZSBwYXVzZWQgPSBmYWxzZTtcblxuICBjb25zdHJ1Y3RvcihcbiAgICBwcml2YXRlIHNvdW5kOiBTb3VuZFN5c3RlbSxcbiAgICBwcml2YXRlIGNhbGxiYWNrczogR2FtZUNhbGxiYWNrcyxcbiAgKSB7XG4gICAgdGhpcy5pbml0U3RhcnMoKTtcbiAgICB0aGlzLmluaXRBdG1vc3BoZXJlKCk7XG4gICAgdGhpcy5zZWVkQW1iaWVudERyb25lcygpO1xuICB9XG5cbiAgcHJpdmF0ZSBpbml0U3RhcnMoKTogdm9pZCB7XG4gICAgY29uc3QgdGludHMgPSBbJyNGRkZGRkYnLCAnI0RDRUVGRicsICcjN0VDOEUzJywgJyNGRkU4QjgnXTtcbiAgICB0aGlzLnN0YXJzID0gW107XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCAzODsgaSsrKSB7XG4gICAgICAvLyBEZXRlcm1pbmlzdGljIHBsZWFzYW50IHNwcmVhZCBhY3Jvc3MgdGhlIHVwcGVyIHR3aWxpZ2h0IHNreVxuICAgICAgY29uc3Qgc3ggPSBNYXRoLmZsb29yKCgoaSAqIDczICsgMTkpICUgKFZJUlRVQUxfVyAtIDEyKSkgKyA2KTtcbiAgICAgIGNvbnN0IHN5ID0gTWF0aC5mbG9vcigoKGkgKiA0MSArIDExKSAlIDIxMCkgKyA4KTtcbiAgICAgIHRoaXMuc3RhcnMucHVzaCh7XG4gICAgICAgIHg6IHN4LFxuICAgICAgICB5OiBzeSxcbiAgICAgICAgc2l6ZTogaSAlIDcgPT09IDAgPyAyIDogMSxcbiAgICAgICAgcGhhc2U6IGkgKiAxLjE3LFxuICAgICAgICBzcGVlZDogMS40ICsgKGkgJSA1KSAqIDAuNDUsXG4gICAgICAgIHRpbnQ6IHRpbnRzW2kgJSB0aW50cy5sZW5ndGhdLFxuICAgICAgfSk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBpbml0QXRtb3NwaGVyZSgpOiB2b2lkIHtcbiAgICAvLyBTdWJ0bGUgZHJpZnRpbmcgcGl4ZWwtYXJ0IGNsb3VkcyBpbiB0aGUgdHdpbGlnaHQgc2t5IChoaWdoICYgbWlkIGxheWVycylcbiAgICB0aGlzLmNsb3VkcyA9IFtcbiAgICAgIHsgeDogMTQsIHk6IDU4LCB3aWR0aDogNjQsIGhlaWdodDogMTQsIHNwZWVkOiAzLjQsIGxheWVyOiAwLCB2YXJpYW50OiAwLCBhbHBoYTogMC40NCB9LFxuICAgICAgeyB4OiAxNTgsIHk6IDkyLCB3aWR0aDogNzgsIGhlaWdodDogMTYsIHNwZWVkOiA0LjEsIGxheWVyOiAwLCB2YXJpYW50OiAxLCBhbHBoYTogMC40IH0sXG4gICAgICB7IHg6IDc2LCB5OiAxMzgsIHdpZHRoOiA1OCwgaGVpZ2h0OiAxMiwgc3BlZWQ6IDUuMiwgbGF5ZXI6IDAsIHZhcmlhbnQ6IDIsIGFscGhhOiAwLjM2IH0sXG4gICAgICB7IHg6IC0xOCwgeTogMTc4LCB3aWR0aDogODQsIGhlaWdodDogMTgsIHNwZWVkOiA2LjQsIGxheWVyOiAxLCB2YXJpYW50OiAxLCBhbHBoYTogMC4zNCB9LFxuICAgICAgeyB4OiAxNDQsIHk6IDIxNCwgd2lkdGg6IDcyLCBoZWlnaHQ6IDE1LCBzcGVlZDogNy40LCBsYXllcjogMSwgdmFyaWFudDogMCwgYWxwaGE6IDAuMzIgfSxcbiAgICAgIHsgeDogNDIsIHk6IDI0OCwgd2lkdGg6IDY4LCBoZWlnaHQ6IDEzLCBzcGVlZDogOC4yLCBsYXllcjogMSwgdmFyaWFudDogMiwgYWxwaGE6IDAuMjggfSxcbiAgICBdO1xuXG4gICAgLy8gTGlnaHQgbmlnaHQgbWlzdCAvIGhhemUgcmliYm9ucyBkcmlmdGluZyBnZW50bHkgbmVhciB0aGUgbG93ZXIgdHdpbGlnaHQgaG9yaXpvblxuICAgIHRoaXMubWlzdEJhbmRzID0gW1xuICAgICAgeyB4OiAwLCB5OiAyNjYsIHdpZHRoOiAxNTAsIGhlaWdodDogMTYsIHNwZWVkOiA1LjUsIGFscGhhOiAwLjE2LCBwaGFzZTogMC4wIH0sXG4gICAgICB7IHg6IDE0NSwgeTogMjgwLCB3aWR0aDogMTc1LCBoZWlnaHQ6IDE4LCBzcGVlZDogNy44LCBhbHBoYTogMC4xOSwgcGhhc2U6IDEuNyB9LFxuICAgICAgeyB4OiA1NSwgeTogMjk0LCB3aWR0aDogMTY1LCBoZWlnaHQ6IDE2LCBzcGVlZDogOS42LCBhbHBoYTogMC4yMSwgcGhhc2U6IDMuNCB9LFxuICAgIF07XG4gIH1cblxuICBwcml2YXRlIHNlZWRBbWJpZW50RHJvbmVzKCk6IHZvaWQge1xuICAgIHRoaXMuZHJvbmVzID0gW107XG4gICAgdGhpcy5zcGF3bkRyb25lKCdzdGFuZGFyZCcsIHRydWUsIDc1LCAxMzAsIDEpO1xuICAgIHRoaXMuc3Bhd25Ecm9uZSgncmVjb24nLCB0cnVlLCAyMDAsIDE5NSwgLTEpO1xuICB9XG5cbiAgcHVibGljIHNldEJlc3RTY29yZShiZXN0OiBudW1iZXIpOiB2b2lkIHtcbiAgICB0aGlzLmJlc3RTY29yZSA9IE1hdGgubWF4KDAsIE1hdGguZmxvb3IoYmVzdCkpO1xuICAgIHRoaXMuY2FsbGJhY2tzLm9uU3RhdGVDaGFuZ2UoKTtcbiAgfVxuXG4gIHB1YmxpYyBpc0phbW1lZCgpOiBib29sZWFuIHtcbiAgICBpZiAodGhpcy5zY3JlZW4gIT09ICdwbGF5aW5nJykgcmV0dXJuIGZhbHNlO1xuICAgIHJldHVybiB0aGlzLmRyb25lcy5zb21lKChkKSA9PiBkLnR5cGUgPT09ICdqYW1tZXInICYmICFkLmFtYmllbnQpO1xuICB9XG5cbiAgcHVibGljIHBhdXNlKCk6IHZvaWQge1xuICAgIHRoaXMucGF1c2VkID0gdHJ1ZTtcbiAgfVxuXG4gIHB1YmxpYyByZXN1bWUoKTogdm9pZCB7XG4gICAgdGhpcy5wYXVzZWQgPSBmYWxzZTtcbiAgfVxuXG4gIHB1YmxpYyBzdGFydFJvdW5kKCk6IHZvaWQge1xuICAgIHRoaXMuc291bmQudW5sb2NrQW5kU3RhcnRCZ20oKTtcbiAgICB0aGlzLnNvdW5kLnBsYXlCdXR0b24oKTtcblxuICAgIHRoaXMuc2NyZWVuID0gJ3BsYXlpbmcnO1xuICAgIHRoaXMuc2NvcmUgPSAwO1xuICAgIHRoaXMuaW50ZXJjZXB0ZWQgPSAwO1xuICAgIHRoaXMubGl2ZXMgPSBNQVhfTElWRVM7XG4gICAgdGhpcy50aW1lTGVmdCA9IFJPVU5EX0RVUkFUSU9OO1xuICAgIHRoaXMuaXNOZXdSZWNvcmQgPSBmYWxzZTtcbiAgICB0aGlzLmVuZFJlYXNvbiA9IG51bGw7XG4gICAgdGhpcy5ib29zdENoYXJnZSA9IDA7XG4gICAgdGhpcy5ib29zdFRpbWVMZWZ0ID0gMDtcbiAgICB0aGlzLnJvdW5kRWxhcHNlZCA9IDA7XG4gICAgdGhpcy5qYW1tZXJzU3Bhd25lZCA9IDA7XG4gICAgdGhpcy5sYXN0V2F2ZUFsZXJ0VGltZSA9IC0xMDtcbiAgICB0aGlzLmRhbWFnZUZsYXNoVGltZXIgPSAwO1xuICAgIHRoaXMuYm9vc3RGbGFzaFRpbWVyID0gMDtcbiAgICB0aGlzLm9ic2VydmVyUG9zZSA9IDE7XG4gICAgdGhpcy5vYnNlcnZlckhvbGRUaW1lciA9IDA7XG4gICAgdGhpcy5vYnNlcnZlckdsaW50VGltZXIgPSAwO1xuXG4gICAgdGhpcy5kcm9uZXMgPSBbXTtcbiAgICB0aGlzLnBhcnRpY2xlcyA9IFtdO1xuICAgIHRoaXMucmluZ3MgPSBbXTtcbiAgICB0aGlzLmZsb2F0aW5nVGV4dHMgPSBbXTtcbiAgICB0aGlzLnNwYXduVGltZXIgPSAwLjg1O1xuXG4gICAgLy8gU3Bhd24gYW4gaW1tZWRpYXRlIGZpcnN0IHRhcmdldCBzbyBnYW1lcGxheSBzdGFydHMgYnJpc2tseVxuICAgIHRoaXMuc3Bhd25Ecm9uZSgnc3RhbmRhcmQnLCBmYWxzZSk7XG4gICAgdGhpcy5jYWxsYmFja3Mub25TdGF0ZUNoYW5nZSgpO1xuICB9XG5cbiAgcHVibGljIHJldHVyblRvVGl0bGUoKTogdm9pZCB7XG4gICAgdGhpcy5zb3VuZC5wbGF5QnV0dG9uKCk7XG4gICAgdGhpcy5zY3JlZW4gPSAndGl0bGUnO1xuICAgIHRoaXMuZW5kUmVhc29uID0gbnVsbDtcbiAgICB0aGlzLmJvb3N0VGltZUxlZnQgPSAwO1xuICAgIHRoaXMuZGFtYWdlRmxhc2hUaW1lciA9IDA7XG4gICAgdGhpcy5wYXJ0aWNsZXMgPSBbXTtcbiAgICB0aGlzLnJpbmdzID0gW107XG4gICAgdGhpcy5mbG9hdGluZ1RleHRzID0gW107XG4gICAgdGhpcy5zZWVkQW1iaWVudERyb25lcygpO1xuICAgIHRoaXMuY2FsbGJhY2tzLm9uU3RhdGVDaGFuZ2UoKTtcbiAgfVxuXG4gIHB1YmxpYyBhY3RpdmF0ZUJvb3N0KCk6IGJvb2xlYW4ge1xuICAgIGlmICh0aGlzLnNjcmVlbiAhPT0gJ3BsYXlpbmcnKSByZXR1cm4gZmFsc2U7XG4gICAgaWYgKHRoaXMuYm9vc3RDaGFyZ2UgPCAxMDAgfHwgdGhpcy5ib29zdFRpbWVMZWZ0ID4gMCkgcmV0dXJuIGZhbHNlO1xuXG4gICAgdGhpcy5ib29zdENoYXJnZSA9IDA7XG4gICAgdGhpcy5ib29zdFRpbWVMZWZ0ID0gQk9PU1RfRFVSQVRJT047XG4gICAgdGhpcy5ib29zdEZsYXNoVGltZXIgPSAwLjM1O1xuICAgIHRoaXMuc291bmQucGxheUJvb3N0QWN0aXZhdGUoKTtcblxuICAgIHRoaXMuZmxvYXRpbmdUZXh0cy5wdXNoKHtcbiAgICAgIHg6IFZJUlRVQUxfVyAqIDAuNSxcbiAgICAgIHk6IDI3MCxcbiAgICAgIHZ5OiAtMjYsXG4gICAgICB0ZXh0OiAnXHUwNDIxXHUwNDE4XHUwNDEzXHUwNDFEXHUwNDEwXHUwNDFCIFx1MDBENzIhJyxcbiAgICAgIGNvbG9yOiAnIzdFQzhFMycsXG4gICAgICBsaWZlOiAxLjAsXG4gICAgICBtYXhMaWZlOiAxLjAsXG4gICAgfSk7XG5cbiAgICB0aGlzLnZpYnJhdGUoMjUpO1xuICAgIHRoaXMuY2FsbGJhY2tzLm9uU3RhdGVDaGFuZ2UoKTtcbiAgICByZXR1cm4gdHJ1ZTtcbiAgfVxuXG4gIHB1YmxpYyBoYW5kbGVUYXAodmlydHVhbFg6IG51bWJlciwgdmlydHVhbFk6IG51bWJlcik6IGJvb2xlYW4ge1xuICAgIHRoaXMuc291bmQudW5sb2NrQW5kU3RhcnRCZ20oKTtcbiAgICBpZiAodGhpcy5zY3JlZW4gIT09ICdwbGF5aW5nJykgcmV0dXJuIGZhbHNlO1xuXG4gICAgdGhpcy5haW1PYnNlcnZlcih2aXJ0dWFsWCwgdmlydHVhbFkpO1xuXG4gICAgLy8gRmluZCBjbG9zZXN0IGRyb25lIHdpdGhpbiBnZW5lcm91cyB0b3VjaCBoaXRib3hcbiAgICBsZXQgYmVzdElkeCA9IC0xO1xuICAgIGxldCBiZXN0RGlzdFNxID0gSW5maW5pdHk7XG5cbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMuZHJvbmVzLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBkID0gdGhpcy5kcm9uZXNbaV07XG4gICAgICBpZiAoZC5hbWJpZW50KSBjb250aW51ZTtcbiAgICAgIGNvbnN0IGR4ID0gdmlydHVhbFggLSBkLng7XG4gICAgICBjb25zdCBkeSA9IHZpcnR1YWxZIC0gZC55O1xuICAgICAgY29uc3QgZGlzdFNxID0gZHggKiBkeCArIGR5ICogZHk7XG4gICAgICBjb25zdCByU3EgPSBkLmhpdFJhZGl1cyAqIGQuaGl0UmFkaXVzO1xuICAgICAgaWYgKGRpc3RTcSA8PSByU3EgJiYgZGlzdFNxIDwgYmVzdERpc3RTcSkge1xuICAgICAgICBiZXN0RGlzdFNxID0gZGlzdFNxO1xuICAgICAgICBiZXN0SWR4ID0gaTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICBpZiAoYmVzdElkeCA+PSAwKSB7XG4gICAgICBjb25zdCBkcm9uZSA9IHRoaXMuZHJvbmVzW2Jlc3RJZHhdO1xuICAgICAgdGhpcy5kcm9uZXMuc3BsaWNlKGJlc3RJZHgsIDEpO1xuICAgICAgdGhpcy5vbkludGVyY2VwdERyb25lKGRyb25lKTtcbiAgICAgIHJldHVybiB0cnVlO1xuICAgIH1cblxuICAgIC8vIFN1YnRsZSBtaXNzIHJpbmcgb24gZW1wdHkgc2t5IHRhcFxuICAgIHRoaXMucmluZ3MucHVzaCh7XG4gICAgICB4OiB2aXJ0dWFsWCxcbiAgICAgIHk6IHZpcnR1YWxZLFxuICAgICAgcmFkaXVzOiAzLFxuICAgICAgbWF4UmFkaXVzOiAxMixcbiAgICAgIGNvbG9yOiAnIzRGNzI5NicsXG4gICAgICBsaWZlOiAwLjE4LFxuICAgICAgbWF4TGlmZTogMC4xOCxcbiAgICB9KTtcbiAgICB0aGlzLnNvdW5kLnBsYXlNaXNzVGFwKCk7XG4gICAgcmV0dXJuIGZhbHNlO1xuICB9XG5cbiAgcHJpdmF0ZSBhaW1PYnNlcnZlcih4OiBudW1iZXIsIHk6IG51bWJlcik6IHZvaWQge1xuICAgIHRoaXMubG9va1ggPSB4O1xuICAgIHRoaXMubG9va1kgPSB5O1xuICAgIGlmICh4IDwgVklSVFVBTF9XICogMC4zNikge1xuICAgICAgdGhpcy5vYnNlcnZlclBvc2UgPSAwO1xuICAgIH0gZWxzZSBpZiAoeCA+IFZJUlRVQUxfVyAqIDAuNjQpIHtcbiAgICAgIHRoaXMub2JzZXJ2ZXJQb3NlID0gMjtcbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5vYnNlcnZlclBvc2UgPSAxO1xuICAgIH1cbiAgICB0aGlzLm9ic2VydmVySG9sZFRpbWVyID0gMC42NTtcbiAgICB0aGlzLm9ic2VydmVyR2xpbnRUaW1lciA9IDAuMjI7XG4gIH1cblxuICBwcml2YXRlIG9uSW50ZXJjZXB0RHJvbmUoZHJvbmU6IERyb25lKTogdm9pZCB7XG4gICAgY29uc3QgY2ZnID0gRFJPTkVfQ09ORklHW2Ryb25lLnR5cGVdO1xuICAgIGNvbnN0IGJvb3N0ZWQgPSB0aGlzLmJvb3N0VGltZUxlZnQgPiAwO1xuICAgIGNvbnN0IGdhaW5lZCA9IGNmZy5wb2ludHMgKiAoYm9vc3RlZCA/IDIgOiAxKTtcblxuICAgIHRoaXMuc2NvcmUgKz0gZ2FpbmVkO1xuICAgIHRoaXMuaW50ZXJjZXB0ZWQgKz0gMTtcblxuICAgIGlmICghYm9vc3RlZCkge1xuICAgICAgdGhpcy5ib29zdENoYXJnZSA9IE1hdGgubWluKDEwMCwgdGhpcy5ib29zdENoYXJnZSArIGNmZy5ib29zdENoYXJnZSk7XG4gICAgfVxuXG4gICAgdGhpcy5zb3VuZC5wbGF5SW50ZXJjZXB0KGRyb25lLnR5cGUsIGJvb3N0ZWQpO1xuICAgIHRoaXMudmlicmF0ZSgxNSk7XG5cbiAgICAvLyBQaXhlbCBzaG9ja3dhdmUgcmluZ3NcbiAgICB0aGlzLnJpbmdzLnB1c2goe1xuICAgICAgeDogZHJvbmUueCxcbiAgICAgIHk6IGRyb25lLnksXG4gICAgICByYWRpdXM6IDMsXG4gICAgICBtYXhSYWRpdXM6IGJvb3N0ZWQgPyAyNyA6IDIxLFxuICAgICAgY29sb3I6IGJvb3N0ZWQgPyAnIzdFQzhFMycgOiBjZmcuY29sb3IsXG4gICAgICBsaWZlOiAwLjI2LFxuICAgICAgbWF4TGlmZTogMC4yNixcbiAgICB9KTtcblxuICAgIHRoaXMucmluZ3MucHVzaCh7XG4gICAgICB4OiBkcm9uZS54LFxuICAgICAgeTogZHJvbmUueSxcbiAgICAgIHJhZGl1czogMixcbiAgICAgIG1heFJhZGl1czogMTIsXG4gICAgICBjb2xvcjogJyNGRkY2RDYnLFxuICAgICAgbGlmZTogMC4xNCxcbiAgICAgIG1heExpZmU6IDAuMTQsXG4gICAgfSk7XG5cbiAgICAvLyAxLiBDcmlzcCBjZW50cmFsIGRldG9uYXRpb24gZmxhc2ggY29yZVxuICAgIHRoaXMucGFydGljbGVzLnB1c2goe1xuICAgICAga2luZDogJ2ZsYXNoJyxcbiAgICAgIHg6IGRyb25lLngsXG4gICAgICB5OiBkcm9uZS55LFxuICAgICAgcHJldlg6IGRyb25lLngsXG4gICAgICBwcmV2WTogZHJvbmUueSxcbiAgICAgIHZ4OiAwLFxuICAgICAgdnk6IDAsXG4gICAgICBncmF2aXR5OiAwLFxuICAgICAgZHJhZzogMSxcbiAgICAgIHNpemU6IGJvb3N0ZWQgPyA5IDogNyxcbiAgICAgIGVuZFNpemU6IDEsXG4gICAgICBjb2xvcjogJyNGRkZGRkYnLFxuICAgICAgY29sb3JNaWQ6IGJvb3N0ZWQgPyAnI0E4RUNGRicgOiAnI0ZGRTY4MCcsXG4gICAgICBjb2xvckVuZDogY2ZnLmNvbG9yLFxuICAgICAgbGlmZTogMC4xMyxcbiAgICAgIG1heExpZmU6IDAuMTMsXG4gICAgICBzZWVkOiBNYXRoLnJhbmRvbSgpLFxuICAgIH0pO1xuXG4gICAgLy8gMi4gRXhwYW5kaW5nICYgZGlzc2lwYXRpbmcgcGl4ZWwgc21va2UgcHVmZnMgKGRyaWZ0IGdlbnRseSB1cHdhcmQgJiB3aXRoIGJyZWV6ZSlcbiAgICBjb25zdCBzbW9rZUNvdW50ID0gODtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHNtb2tlQ291bnQ7IGkrKykge1xuICAgICAgY29uc3QgYW5nbGUgPSAoTWF0aC5QSSAqIDIgKiBpKSAvIHNtb2tlQ291bnQgKyAoTWF0aC5yYW5kb20oKSAtIDAuNSkgKiAwLjU1O1xuICAgICAgY29uc3Qgc3BlZWQgPSAxMCArIE1hdGgucmFuZG9tKCkgKiAyMDtcbiAgICAgIGNvbnN0IHB4ID0gZHJvbmUueCArIChNYXRoLnJhbmRvbSgpIC0gMC41KSAqIDg7XG4gICAgICBjb25zdCBweSA9IGRyb25lLnkgKyAoTWF0aC5yYW5kb20oKSAtIDAuNSkgKiA2O1xuICAgICAgY29uc3QgbWF4TGlmZSA9IDAuNDggKyBNYXRoLnJhbmRvbSgpICogMC4zNDtcbiAgICAgIGNvbnN0IHdhcm1UaW50ID0gaSAlIDMgPT09IDA7XG4gICAgICB0aGlzLnBhcnRpY2xlcy5wdXNoKHtcbiAgICAgICAga2luZDogJ3Ntb2tlJyxcbiAgICAgICAgeDogcHgsXG4gICAgICAgIHk6IHB5LFxuICAgICAgICBwcmV2WDogcHgsXG4gICAgICAgIHByZXZZOiBweSxcbiAgICAgICAgdng6IE1hdGguY29zKGFuZ2xlKSAqIHNwZWVkICsgNSxcbiAgICAgICAgdnk6IE1hdGguc2luKGFuZ2xlKSAqIHNwZWVkIC0gNixcbiAgICAgICAgZ3Jhdml0eTogLTE2IC0gTWF0aC5yYW5kb20oKSAqIDEwLFxuICAgICAgICBkcmFnOiAwLjkzLFxuICAgICAgICBzaXplOiAzICsgKGkgJSAyKSxcbiAgICAgICAgZW5kU2l6ZTogNyArIE1hdGguZmxvb3IoTWF0aC5yYW5kb20oKSAqIDMpLFxuICAgICAgICBjb2xvcjogd2FybVRpbnQgPyAnI0U0RENDOCcgOiAnI0M2RDRFMicsXG4gICAgICAgIGNvbG9yTWlkOiAnIzc2OEJBMCcsXG4gICAgICAgIGNvbG9yRW5kOiAnIzM1NEE2MScsXG4gICAgICAgIGxpZmU6IG1heExpZmUsXG4gICAgICAgIG1heExpZmUsXG4gICAgICAgIHNlZWQ6IGkgKiAxLjM3ICsgTWF0aC5yYW5kb20oKSxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIDMuIENyaXNwIDE2LWJpdCBmaWVyeSAmIGFjY2VudCBwaXhlbCBzcGFya3Mgd2l0aCB2ZWxvY2l0eSArIGdyYXZpdHlcbiAgICBjb25zdCBzcGFya1BhbGV0dGVzOiBSZWNvcmQ8RHJvbmVUeXBlLCBbc3RyaW5nLCBzdHJpbmcsIHN0cmluZ10+ID0ge1xuICAgICAgc3RhbmRhcmQ6IFsnI0ZGRkZGRicsICcjRkZFMjdBJywgJyNGRjdCMzMnXSxcbiAgICAgIHJlY29uOiBbJyNGRkZGRkYnLCAnI0ZGRjBBMCcsICcjRThCMDU0J10sXG4gICAgICBzdGVhbHRoOiBbJyNGRkZGRkYnLCAnI0FFRUJGRicsICcjN0VDOEUzJ10sXG4gICAgICBqYW1tZXI6IFsnI0ZGRkZGRicsICcjRkZCOERDJywgJyNEOTQ2OEYnXSxcbiAgICB9O1xuICAgIGNvbnN0IFtob3RDb2wsIG1pZENvbCwgY29vbENvbF0gPSBzcGFya1BhbGV0dGVzW2Ryb25lLnR5cGVdO1xuICAgIGNvbnN0IHNwYXJrQ291bnQgPSBib29zdGVkID8gMjIgOiAxODtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHNwYXJrQ291bnQ7IGkrKykge1xuICAgICAgY29uc3QgYW5nbGUgPSAoTWF0aC5QSSAqIDIgKiBpKSAvIHNwYXJrQ291bnQgKyAoTWF0aC5yYW5kb20oKSAtIDAuNSkgKiAwLjQ1O1xuICAgICAgY29uc3Qgc3BlZWQgPSA0NCArIE1hdGgucmFuZG9tKCkgKiA4NDtcbiAgICAgIGNvbnN0IHB4ID0gZHJvbmUueCArIChNYXRoLnJhbmRvbSgpIC0gMC41KSAqIDY7XG4gICAgICBjb25zdCBweSA9IGRyb25lLnkgKyAoTWF0aC5yYW5kb20oKSAtIDAuNSkgKiA1O1xuICAgICAgY29uc3QgbWF4TGlmZSA9IDAuMzYgKyBNYXRoLnJhbmRvbSgpICogMC4zNDtcbiAgICAgIGNvbnN0IGlzQ3lhbkJvb3N0U3BhcmsgPSBib29zdGVkICYmIGkgJSAzID09PSAwO1xuICAgICAgY29uc3QgaXNGaWVyeUFjY2VudCA9IGRyb25lLnR5cGUgPT09ICdzdGVhbHRoJyAmJiBpICUgMyA9PT0gMDtcbiAgICAgIHRoaXMucGFydGljbGVzLnB1c2goe1xuICAgICAgICBraW5kOiAnc3BhcmsnLFxuICAgICAgICB4OiBweCxcbiAgICAgICAgeTogcHksXG4gICAgICAgIHByZXZYOiBweCxcbiAgICAgICAgcHJldlk6IHB5LFxuICAgICAgICB2eDogTWF0aC5jb3MoYW5nbGUpICogc3BlZWQgKyBkcm9uZS52eCAqIDAuMTgsXG4gICAgICAgIHZ5OiBNYXRoLnNpbihhbmdsZSkgKiBzcGVlZCAtIDIyLFxuICAgICAgICBncmF2aXR5OiAxMTggKyBNYXRoLnJhbmRvbSgpICogNTIsXG4gICAgICAgIGRyYWc6IDAuOTU1LFxuICAgICAgICBzaXplOiBpICUgMiA9PT0gMCA/IDIgOiAxLFxuICAgICAgICBlbmRTaXplOiAxLFxuICAgICAgICBjb2xvcjogaG90Q29sLFxuICAgICAgICBjb2xvck1pZDogaXNDeWFuQm9vc3RTcGFyayA/ICcjN0VDOEUzJyA6IGlzRmllcnlBY2NlbnQgPyAnI0ZGRTI3QScgOiBtaWRDb2wsXG4gICAgICAgIGNvbG9yRW5kOiBpc0N5YW5Cb29zdFNwYXJrID8gJyMzQTlFQzQnIDogaXNGaWVyeUFjY2VudCA/ICcjRkY3QjMzJyA6IGNvb2xDb2wsXG4gICAgICAgIGxpZmU6IG1heExpZmUsXG4gICAgICAgIG1heExpZmUsXG4gICAgICAgIHNlZWQ6IE1hdGgucmFuZG9tKCksXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBDYXAgcGFydGljbGUgcG9vbCBmb3Igcm9jay1zb2xpZCA2MCBGUFMgb24gbW9iaWxlXG4gICAgaWYgKHRoaXMucGFydGljbGVzLmxlbmd0aCA+IDIwMCkge1xuICAgICAgdGhpcy5wYXJ0aWNsZXMuc3BsaWNlKDAsIHRoaXMucGFydGljbGVzLmxlbmd0aCAtIDIwMCk7XG4gICAgfVxuXG4gICAgLy8gRmxvYXRpbmcgc2NvcmUgcG9wdXAgKGtlcHQgY3Jpc3AgJiByZWFkYWJsZSBhYm92ZSBzcGFya3Mvc21va2UpXG4gICAgY29uc3QgdGV4dENvbG9yID0gYm9vc3RlZCA/ICcjN0VDOEUzJyA6IGRyb25lLnR5cGUgPT09ICdzdGFuZGFyZCcgPyAnI0ZGRTZBOCcgOiBjZmcuY29sb3I7XG4gICAgdGhpcy5mbG9hdGluZ1RleHRzLnB1c2goe1xuICAgICAgeDogTWF0aC5tYXgoMjQsIE1hdGgubWluKFZJUlRVQUxfVyAtIDI0LCBkcm9uZS54KSksXG4gICAgICB5OiBNYXRoLm1heCg2NiwgZHJvbmUueSAtIDgpLFxuICAgICAgdnk6IC0zNCxcbiAgICAgIHRleHQ6IGArJHtnYWluZWR9YCxcbiAgICAgIGNvbG9yOiB0ZXh0Q29sb3IsXG4gICAgICBsaWZlOiAwLjgyLFxuICAgICAgbWF4TGlmZTogMC44MixcbiAgICB9KTtcblxuICAgIHRoaXMuY2FsbGJhY2tzLm9uU3RhdGVDaGFuZ2UoKTtcbiAgfVxuXG4gIHByaXZhdGUgZW5kUm91bmQocmVhc29uOiAndGltZScgfCAnbGl2ZXMnKTogdm9pZCB7XG4gICAgaWYgKHRoaXMuc2NyZWVuICE9PSAncGxheWluZycpIHJldHVybjtcblxuICAgIHRoaXMuc2NyZWVuID0gJ2dhbWVvdmVyJztcbiAgICB0aGlzLmVuZFJlYXNvbiA9IHJlYXNvbjtcbiAgICB0aGlzLmJvb3N0VGltZUxlZnQgPSAwO1xuXG4gICAgaWYgKHRoaXMuc2NvcmUgPiB0aGlzLmJlc3RTY29yZSkge1xuICAgICAgdGhpcy5iZXN0U2NvcmUgPSB0aGlzLnNjb3JlO1xuICAgICAgdGhpcy5pc05ld1JlY29yZCA9IHRoaXMuc2NvcmUgPiAwO1xuICAgICAgc2F2ZUJlc3RTY29yZSh0aGlzLmJlc3RTY29yZSkuY2F0Y2goKCkgPT4ge30pO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLmlzTmV3UmVjb3JkID0gZmFsc2U7XG4gICAgfVxuXG4gICAgdGhpcy5zb3VuZC5wbGF5Um91bmRFbmQodGhpcy5pc05ld1JlY29yZCwgcmVhc29uID09PSAnbGl2ZXMnKTtcbiAgICBub3RpZnlSb3VuZENvbXBsZXRlKHRoaXMuc2NvcmUsIHRoaXMuaW50ZXJjZXB0ZWQpO1xuICAgIHRoaXMuY2FsbGJhY2tzLm9uU3RhdGVDaGFuZ2UoKTtcbiAgfVxuXG4gIHB1YmxpYyBnZXREaWZmaWN1bHR5SW50ZW5zaXR5KCk6IG51bWJlciB7XG4gICAgY29uc3QgdGltZVByb2dyZXNzID0gTWF0aC5taW4oMSwgdGhpcy5yb3VuZEVsYXBzZWQgLyBST1VORF9EVVJBVElPTik7XG4gICAgY29uc3QgcGVyZkJvbnVzID0gTWF0aC5taW4oMC4yNCwgdGhpcy5pbnRlcmNlcHRlZCAqIDAuMDEyKTtcbiAgICByZXR1cm4gTWF0aC5taW4oMS4xOCwgdGltZVByb2dyZXNzICogMC45NCArIHBlcmZCb251cyk7XG4gIH1cblxuICBwdWJsaWMgZ2V0RGlmZmljdWx0eVBoYXNlKCk6IDEgfCAyIHwgMyB7XG4gICAgY29uc3QgaW50ZW5zaXR5ID0gdGhpcy5nZXREaWZmaWN1bHR5SW50ZW5zaXR5KCk7XG4gICAgaWYgKHRoaXMucm91bmRFbGFwc2VkID49IDE5IHx8IGludGVuc2l0eSA+PSAwLjY4KSByZXR1cm4gMztcbiAgICBpZiAodGhpcy5yb3VuZEVsYXBzZWQgPj0gOS41IHx8IGludGVuc2l0eSA+PSAwLjM0KSByZXR1cm4gMjtcbiAgICByZXR1cm4gMTtcbiAgfVxuXG4gIHByaXZhdGUgY2hvb3NlRHJvbmVUeXBlKGFsbG93SmFtbWVyID0gdHJ1ZSk6IERyb25lVHlwZSB7XG4gICAgLy8gU3Bhd24gdXAgdG8gMyBqYW1tZXIgZHJvbmVzIGF0IGVzY2FsYXRpbmcgbW9tZW50cyBkdXJpbmcgdGhlIDMwcyBzaGlmdFxuICAgIGNvbnN0IGhhc0phbW1lciA9IHRoaXMuZHJvbmVzLnNvbWUoKGQpID0+IGQudHlwZSA9PT0gJ2phbW1lcicgJiYgIWQuYW1iaWVudCk7XG4gICAgaWYgKGFsbG93SmFtbWVyICYmICFoYXNKYW1tZXIpIHtcbiAgICAgIGlmICh0aGlzLmphbW1lcnNTcGF3bmVkID09PSAwICYmIHRoaXMucm91bmRFbGFwc2VkID49IDcuNSkge1xuICAgICAgICB0aGlzLmphbW1lcnNTcGF3bmVkID0gMTtcbiAgICAgICAgcmV0dXJuICdqYW1tZXInO1xuICAgICAgfVxuICAgICAgaWYgKHRoaXMuamFtbWVyc1NwYXduZWQgPT09IDEgJiYgdGhpcy5yb3VuZEVsYXBzZWQgPj0gMTYuMCkge1xuICAgICAgICB0aGlzLmphbW1lcnNTcGF3bmVkID0gMjtcbiAgICAgICAgcmV0dXJuICdqYW1tZXInO1xuICAgICAgfVxuICAgICAgaWYgKHRoaXMuamFtbWVyc1NwYXduZWQgPT09IDIgJiYgdGhpcy5yb3VuZEVsYXBzZWQgPj0gMjMuMCkge1xuICAgICAgICB0aGlzLmphbW1lcnNTcGF3bmVkID0gMztcbiAgICAgICAgcmV0dXJuICdqYW1tZXInO1xuICAgICAgfVxuICAgIH1cblxuICAgIGNvbnN0IGludGVuc2l0eSA9IHRoaXMuZ2V0RGlmZmljdWx0eUludGVuc2l0eSgpO1xuICAgIGNvbnN0IHIgPSBNYXRoLnJhbmRvbSgpO1xuXG4gICAgaWYgKGludGVuc2l0eSA8IDAuMjIpIHtcbiAgICAgIC8vIEVhcmx5IHdhcm0tdXA6IG1vc3RseSBzdGFuZGFyZCwgc29tZSByZWNvblxuICAgICAgaWYgKHIgPCAwLjY2KSByZXR1cm4gJ3N0YW5kYXJkJztcbiAgICAgIGlmIChyIDwgMC45MykgcmV0dXJuICdyZWNvbic7XG4gICAgICByZXR1cm4gJ3N0ZWFsdGgnO1xuICAgIH1cbiAgICBpZiAoaW50ZW5zaXR5IDwgMC41OCkge1xuICAgICAgLy8gTWlkIHNoaWZ0OiBmYXN0ZXIgcmVjb24gJiBzdGVhbHRoIGFwcGVhciBmcmVxdWVudGx5XG4gICAgICBpZiAociA8IDAuMzYpIHJldHVybiAnc3RhbmRhcmQnO1xuICAgICAgaWYgKHIgPCAwLjc0KSByZXR1cm4gJ3JlY29uJztcbiAgICAgIHJldHVybiAnc3RlYWx0aCc7XG4gICAgfVxuICAgIC8vIExhdGUgc2hpZnQgLyBoaWdoIGludGVyY2VwdCBzdHJlYWs6IGludGVuc2UgbWl4IG9mIHJlY29uICgrMikgJiBzdGVhbHRoICgrMylcbiAgICBpZiAociA8IDAuMikgcmV0dXJuICdzdGFuZGFyZCc7XG4gICAgaWYgKHIgPCAwLjU4KSByZXR1cm4gJ3JlY29uJztcbiAgICByZXR1cm4gJ3N0ZWFsdGgnO1xuICB9XG5cbiAgcHJpdmF0ZSBzcGF3bkRyb25lKFxuICAgIHR5cGU6IERyb25lVHlwZSxcbiAgICBhbWJpZW50ID0gZmFsc2UsXG4gICAgZm9yY2VkWD86IG51bWJlcixcbiAgICBmb3JjZWRZPzogbnVtYmVyLFxuICAgIGZvcmNlZERpcj86IDEgfCAtMSxcbiAgICBzcGVlZE11bHRpcGxpZXIgPSAxLFxuICApOiB2b2lkIHtcbiAgICBjb25zdCBjZmcgPSBEUk9ORV9DT05GSUdbdHlwZV07XG4gICAgY29uc3QgZGlyOiAxIHwgLTEgPSBmb3JjZWREaXIgPz8gKE1hdGgucmFuZG9tKCkgPCAwLjUgPyAxIDogLTEpO1xuICAgIGNvbnN0IGludGVuc2l0eSA9IHRoaXMuZ2V0RGlmZmljdWx0eUludGVuc2l0eSgpO1xuICAgIGNvbnN0IHNwZWVkRmFjdG9yID0gYW1iaWVudFxuICAgICAgPyAwLjU1XG4gICAgICA6ICgxLjAyICsgTWF0aC5taW4oMC41NiwgaW50ZW5zaXR5ICogMC40OCkpICogc3BlZWRNdWx0aXBsaWVyO1xuICAgIGNvbnN0IHNwZWVkID1cbiAgICAgIChjZmcubWluU3BlZWQgKyBNYXRoLnJhbmRvbSgpICogKGNmZy5tYXhTcGVlZCAtIGNmZy5taW5TcGVlZCkpICogc3BlZWRGYWN0b3I7XG5cbiAgICBjb25zdCBtaW5ZID0gNzQ7XG4gICAgY29uc3QgbWF4WSA9IDI3NjtcbiAgICBsZXQgYmFzZVkgPSBmb3JjZWRZID8/IG1pblkgKyBNYXRoLnJhbmRvbSgpICogKG1heFkgLSBtaW5ZKTtcblxuICAgIC8vIEF2b2lkIHNwYXduaW5nIGRpcmVjdGx5IG9uIHRvcCBvZiBhbm90aGVyIGRyb25lJ3MgYWx0aXR1ZGVcbiAgICBpZiAoZm9yY2VkWSA9PT0gdW5kZWZpbmVkICYmIHRoaXMuZHJvbmVzLmxlbmd0aCA+IDApIHtcbiAgICAgIGZvciAobGV0IGF0dGVtcHQgPSAwOyBhdHRlbXB0IDwgNjsgYXR0ZW1wdCsrKSB7XG4gICAgICAgIGNvbnN0IHRvb0Nsb3NlID0gdGhpcy5kcm9uZXMuc29tZSgoZCkgPT4gTWF0aC5hYnMoZC5iYXNlWSAtIGJhc2VZKSA8IDMwKTtcbiAgICAgICAgaWYgKCF0b29DbG9zZSkgYnJlYWs7XG4gICAgICAgIGJhc2VZID0gbWluWSArIE1hdGgucmFuZG9tKCkgKiAobWF4WSAtIG1pblkpO1xuICAgICAgfVxuICAgIH1cblxuICAgIGNvbnN0IHN0YXJ0WCA9IGZvcmNlZFggPz8gKGRpciA9PT0gMSA/IC0yMiA6IFZJUlRVQUxfVyArIDIyKTtcbiAgICBjb25zdCB3YXZlQm9vc3QgPSBhbWJpZW50ID8gMSA6IDEgKyBNYXRoLm1pbigwLjM1LCBpbnRlbnNpdHkgKiAwLjMpO1xuXG4gICAgdGhpcy5kcm9uZXMucHVzaCh7XG4gICAgICBpZDogdGhpcy5uZXh0RHJvbmVJZCsrLFxuICAgICAgdHlwZSxcbiAgICAgIHg6IHN0YXJ0WCxcbiAgICAgIHk6IGJhc2VZLFxuICAgICAgYmFzZVksXG4gICAgICB2eDogc3BlZWQgKiBkaXIsXG4gICAgICBkaXIsXG4gICAgICBwb2ludHM6IGNmZy5wb2ludHMsXG4gICAgICBoaXRSYWRpdXM6IGNmZy5oaXRSYWRpdXMsXG4gICAgICB3YXZlQW1wOiBjZmcud2F2ZUFtcCAqIHdhdmVCb29zdCxcbiAgICAgIHdhdmVGcmVxOiBjZmcud2F2ZUZyZXEgKiAoYW1iaWVudCA/IDEgOiAxICsgTWF0aC5taW4oMC4yNSwgaW50ZW5zaXR5ICogMC4yMikpLFxuICAgICAgcGhhc2U6IE1hdGgucmFuZG9tKCkgKiBNYXRoLlBJICogMixcbiAgICAgIGJsaW5rUGhhc2U6IE1hdGgucmFuZG9tKCkgKiBNYXRoLlBJICogMixcbiAgICAgIHJvdG9yUGhhc2U6IE1hdGgucmFuZG9tKCkgKiBNYXRoLlBJICogMixcbiAgICAgIGFtYmllbnQsXG4gICAgfSk7XG5cbiAgICBpZiAoIWFtYmllbnQgJiYgdHlwZSA9PT0gJ2phbW1lcicpIHtcbiAgICAgIHRoaXMuc291bmQucGxheUphbW1lckFsZXJ0KCk7XG4gICAgICB0aGlzLmNhbGxiYWNrcy5vblN0YXRlQ2hhbmdlKCk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBzcGF3bldhdmUoY291bnQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IG1pblkgPSA3NjtcbiAgICBjb25zdCBtYXhZID0gMjcyO1xuICAgIGNvbnN0IGJhbmRIZWlnaHQgPSAobWF4WSAtIG1pblkpIC8gTWF0aC5tYXgoMSwgY291bnQpO1xuICAgIGNvbnN0IGZpcnN0RGlyOiAxIHwgLTEgPSBNYXRoLnJhbmRvbSgpIDwgMC41ID8gMSA6IC0xO1xuXG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBjb3VudDsgaSsrKSB7XG4gICAgICBjb25zdCBiYW5kTWluID0gbWluWSArIGkgKiBiYW5kSGVpZ2h0ICsgNjtcbiAgICAgIGNvbnN0IGJhbmRNYXggPSBtaW5ZICsgKGkgKyAxKSAqIGJhbmRIZWlnaHQgLSA2O1xuICAgICAgY29uc3QgeSA9IGJhbmRNaW4gKyBNYXRoLnJhbmRvbSgpICogTWF0aC5tYXgoNCwgYmFuZE1heCAtIGJhbmRNaW4pO1xuICAgICAgLy8gQWx0ZXJuYXRlIGxlZnQvcmlnaHQgZW50cnkgb24gbXVsdGktZHJvbmUgd2F2ZXMgc28gcGxheWVyIHNjYW5zIGJvdGggZmxhbmtzXG4gICAgICBjb25zdCBkaXI6IDEgfCAtMSA9IGkgJSAyID09PSAwID8gZmlyc3REaXIgOiAoZmlyc3REaXIgPT09IDEgPyAtMSA6IDEpO1xuICAgICAgLy8gU2xpZ2h0IGhvcml6b250YWwgc3RhZ2dlciBzbyB3YXZlIGRyb25lcyBlbnRlciBjcmlzcGx5IGluIGZvcm1hdGlvblxuICAgICAgY29uc3Qgc3RhZ2dlciA9IGkgKiAoMTQgKyBNYXRoLnJhbmRvbSgpICogMTQpO1xuICAgICAgY29uc3QgeCA9IGRpciA9PT0gMSA/IC0yMiAtIHN0YWdnZXIgOiBWSVJUVUFMX1cgKyAyMiArIHN0YWdnZXI7XG4gICAgICBjb25zdCB0eXBlID0gdGhpcy5jaG9vc2VEcm9uZVR5cGUoaSA9PT0gMCk7XG4gICAgICB0aGlzLnNwYXduRHJvbmUodHlwZSwgZmFsc2UsIHgsIHksIGRpciwgY291bnQgPj0gMyA/IDEuMDQgOiAxLjApO1xuICAgIH1cblxuICAgIGlmIChjb3VudCA+PSAzICYmIHRoaXMucm91bmRFbGFwc2VkIC0gdGhpcy5sYXN0V2F2ZUFsZXJ0VGltZSA+IDQuNSkge1xuICAgICAgdGhpcy5sYXN0V2F2ZUFsZXJ0VGltZSA9IHRoaXMucm91bmRFbGFwc2VkO1xuICAgICAgdGhpcy5mbG9hdGluZ1RleHRzLnB1c2goe1xuICAgICAgICB4OiBWSVJUVUFMX1cgKiAwLjUsXG4gICAgICAgIHk6IDk2LFxuICAgICAgICB2eTogLTE0LFxuICAgICAgICB0ZXh0OiAnXHUwNDEyXHUwNDFFXHUwNDFCXHUwNDFEXHUwNDEwIFx1MDQxMVx1MDQxRlx1MDQxQlx1MDQxMCEnLFxuICAgICAgICBjb2xvcjogJyNFOEIwNTQnLFxuICAgICAgICBsaWZlOiAxLjA1LFxuICAgICAgICBtYXhMaWZlOiAxLjA1LFxuICAgICAgfSk7XG4gICAgfVxuICB9XG5cbiAgcHVibGljIHN0ZXAoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGlmICh0aGlzLnBhdXNlZCkgcmV0dXJuO1xuICAgIGNvbnN0IGNsYW1wZWREdCA9IE1hdGgubWluKDAuMDUsIE1hdGgubWF4KDAsIGR0KSk7XG4gICAgdGhpcy5lbGFwc2VkICs9IGNsYW1wZWREdDtcblxuICAgIC8vIERyaWZ0IHR3aWxpZ2h0IGNsb3VkcyBzbG93bHkgYWNyb3NzIHRoZSBza3lcbiAgICBmb3IgKGNvbnN0IGMgb2YgdGhpcy5jbG91ZHMpIHtcbiAgICAgIGMueCArPSBjLnNwZWVkICogY2xhbXBlZER0O1xuICAgICAgaWYgKGMueCA+IFZJUlRVQUxfVyArIDI0KSB7XG4gICAgICAgIGMueCA9IC1jLndpZHRoIC0gMTg7XG4gICAgICB9XG4gICAgfVxuXG4gICAgLy8gRHJpZnQgc3VidGxlIG5pZ2h0IG1pc3QgYmFuZHMgYWxvbmcgdGhlIGxvd2VyIGhvcml6b25cbiAgICBmb3IgKGNvbnN0IG0gb2YgdGhpcy5taXN0QmFuZHMpIHtcbiAgICAgIG0ueCArPSBtLnNwZWVkICogY2xhbXBlZER0O1xuICAgICAgaWYgKG0ueCA+IFZJUlRVQUxfVyArIDMwKSB7XG4gICAgICAgIG0ueCA9IC1tLndpZHRoIC0gMjA7XG4gICAgICB9XG4gICAgfVxuXG4gICAgaWYgKHRoaXMuZGFtYWdlRmxhc2hUaW1lciA+IDApIHtcbiAgICAgIHRoaXMuZGFtYWdlRmxhc2hUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMuZGFtYWdlRmxhc2hUaW1lciAtIGNsYW1wZWREdCk7XG4gICAgfVxuICAgIGlmICh0aGlzLmJvb3N0Rmxhc2hUaW1lciA+IDApIHtcbiAgICAgIHRoaXMuYm9vc3RGbGFzaFRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5ib29zdEZsYXNoVGltZXIgLSBjbGFtcGVkRHQpO1xuICAgIH1cbiAgICBpZiAodGhpcy5vYnNlcnZlckdsaW50VGltZXIgPiAwKSB7XG4gICAgICB0aGlzLm9ic2VydmVyR2xpbnRUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMub2JzZXJ2ZXJHbGludFRpbWVyIC0gY2xhbXBlZER0KTtcbiAgICB9XG5cbiAgICAvLyBPYnNlcnZlciBpZGxlIHNjYW4gb3IgaG9sZCB0aW1lclxuICAgIGlmICh0aGlzLm9ic2VydmVySG9sZFRpbWVyID4gMCkge1xuICAgICAgdGhpcy5vYnNlcnZlckhvbGRUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMub2JzZXJ2ZXJIb2xkVGltZXIgLSBjbGFtcGVkRHQpO1xuICAgICAgaWYgKHRoaXMub2JzZXJ2ZXJIb2xkVGltZXIgPT09IDApIHtcbiAgICAgICAgdGhpcy5vYnNlcnZlclBvc2UgPSAxO1xuICAgICAgfVxuICAgIH0gZWxzZSBpZiAodGhpcy5zY3JlZW4gIT09ICdwbGF5aW5nJykge1xuICAgICAgY29uc3Qgc2NhbkN5Y2xlID0gTWF0aC5mbG9vcih0aGlzLmVsYXBzZWQgKiAwLjU1KSAlIDQ7XG4gICAgICB0aGlzLm9ic2VydmVyUG9zZSA9IHNjYW5DeWNsZSA9PT0gMSA/IDAgOiBzY2FuQ3ljbGUgPT09IDMgPyAyIDogMTtcbiAgICB9XG5cbiAgICAvLyBVcGRhdGUgZXhwbG9zaW9uIHNwYXJrcywgc21va2UgcHVmZnMgJiBmbGFzaCBjb3Jlc1xuICAgIGNvbnN0IGRyYWdQb3cgPSBjbGFtcGVkRHQgKiA2MDtcbiAgICBmb3IgKGxldCBpID0gdGhpcy5wYXJ0aWNsZXMubGVuZ3RoIC0gMTsgaSA+PSAwOyBpLS0pIHtcbiAgICAgIGNvbnN0IHAgPSB0aGlzLnBhcnRpY2xlc1tpXTtcbiAgICAgIHAubGlmZSAtPSBjbGFtcGVkRHQ7XG4gICAgICBpZiAocC5saWZlIDw9IDApIHtcbiAgICAgICAgdGhpcy5wYXJ0aWNsZXMuc3BsaWNlKGksIDEpO1xuICAgICAgICBjb250aW51ZTtcbiAgICAgIH1cbiAgICAgIHAucHJldlggPSBwLng7XG4gICAgICBwLnByZXZZID0gcC55O1xuICAgICAgcC52eSArPSBwLmdyYXZpdHkgKiBjbGFtcGVkRHQ7XG4gICAgICBwLnggKz0gcC52eCAqIGNsYW1wZWREdDtcbiAgICAgIHAueSArPSBwLnZ5ICogY2xhbXBlZER0O1xuICAgICAgaWYgKHAuZHJhZyA8IDEpIHtcbiAgICAgICAgY29uc3QgZGFtcGluZyA9IE1hdGgucG93KHAuZHJhZywgZHJhZ1Bvdyk7XG4gICAgICAgIHAudnggKj0gZGFtcGluZztcbiAgICAgICAgcC52eSAqPSBkYW1waW5nO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIFVwZGF0ZSBmbGFzaCByaW5nc1xuICAgIGZvciAobGV0IGkgPSB0aGlzLnJpbmdzLmxlbmd0aCAtIDE7IGkgPj0gMDsgaS0tKSB7XG4gICAgICBjb25zdCByID0gdGhpcy5yaW5nc1tpXTtcbiAgICAgIHIubGlmZSAtPSBjbGFtcGVkRHQ7XG4gICAgICBpZiAoci5saWZlIDw9IDApIHtcbiAgICAgICAgdGhpcy5yaW5ncy5zcGxpY2UoaSwgMSk7XG4gICAgICAgIGNvbnRpbnVlO1xuICAgICAgfVxuICAgICAgY29uc3QgcHJvZ3Jlc3MgPSAxIC0gci5saWZlIC8gci5tYXhMaWZlO1xuICAgICAgci5yYWRpdXMgPSAzICsgKHIubWF4UmFkaXVzIC0gMykgKiBwcm9ncmVzcztcbiAgICB9XG5cbiAgICAvLyBVcGRhdGUgZmxvYXRpbmcgc2NvcmUgdGV4dHNcbiAgICBmb3IgKGxldCBpID0gdGhpcy5mbG9hdGluZ1RleHRzLmxlbmd0aCAtIDE7IGkgPj0gMDsgaS0tKSB7XG4gICAgICBjb25zdCB0ID0gdGhpcy5mbG9hdGluZ1RleHRzW2ldO1xuICAgICAgdC5saWZlIC09IGNsYW1wZWREdDtcbiAgICAgIGlmICh0LmxpZmUgPD0gMCkge1xuICAgICAgICB0aGlzLmZsb2F0aW5nVGV4dHMuc3BsaWNlKGksIDEpO1xuICAgICAgICBjb250aW51ZTtcbiAgICAgIH1cbiAgICAgIHQueSArPSB0LnZ5ICogY2xhbXBlZER0O1xuICAgICAgdC52eSAqPSAwLjk1O1xuICAgIH1cblxuICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3BsYXlpbmcnKSB7XG4gICAgICB0aGlzLnN0ZXBQbGF5aW5nKGNsYW1wZWREdCk7XG4gICAgfSBlbHNlIHtcbiAgICAgIHRoaXMuc3RlcEFtYmllbnQoY2xhbXBlZER0KTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHN0ZXBBbWJpZW50KGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICB0aGlzLmFtYmllbnRTcGF3blRpbWVyIC09IGR0O1xuICAgIGlmICh0aGlzLmFtYmllbnRTcGF3blRpbWVyIDw9IDAgJiYgdGhpcy5kcm9uZXMubGVuZ3RoIDwgMikge1xuICAgICAgY29uc3QgdHlwZXM6IERyb25lVHlwZVtdID0gWydzdGFuZGFyZCcsICdyZWNvbicsICdzdGVhbHRoJ107XG4gICAgICB0aGlzLnNwYXduRHJvbmUodHlwZXNbTWF0aC5mbG9vcihNYXRoLnJhbmRvbSgpICogdHlwZXMubGVuZ3RoKV0sIHRydWUpO1xuICAgICAgdGhpcy5hbWJpZW50U3Bhd25UaW1lciA9IDIuNCArIE1hdGgucmFuZG9tKCkgKiAxLjg7XG4gICAgfVxuXG4gICAgZm9yIChsZXQgaSA9IHRoaXMuZHJvbmVzLmxlbmd0aCAtIDE7IGkgPj0gMDsgaS0tKSB7XG4gICAgICBjb25zdCBkID0gdGhpcy5kcm9uZXNbaV07XG4gICAgICBkLnggKz0gZC52eCAqIGR0O1xuICAgICAgZC5waGFzZSArPSBkLndhdmVGcmVxICogZHQ7XG4gICAgICBkLmJsaW5rUGhhc2UgKz0gZHQgKiA3O1xuICAgICAgZC5yb3RvclBoYXNlICs9IGR0ICogMzI7XG4gICAgICBkLnkgPSBkLmJhc2VZICsgTWF0aC5zaW4oZC5waGFzZSkgKiBkLndhdmVBbXA7XG5cbiAgICAgIGlmICgoZC5kaXIgPT09IDEgJiYgZC54ID4gVklSVFVBTF9XICsgMzApIHx8IChkLmRpciA9PT0gLTEgJiYgZC54IDwgLTMwKSkge1xuICAgICAgICB0aGlzLmRyb25lcy5zcGxpY2UoaSwgMSk7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBzdGVwUGxheWluZyhkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgcHJldlNlY29uZCA9IE1hdGguY2VpbCh0aGlzLnRpbWVMZWZ0KTtcbiAgICB0aGlzLnJvdW5kRWxhcHNlZCArPSBkdDtcbiAgICB0aGlzLnRpbWVMZWZ0ID0gTWF0aC5tYXgoMCwgdGhpcy50aW1lTGVmdCAtIGR0KTtcblxuICAgIGlmICh0aGlzLmJvb3N0VGltZUxlZnQgPiAwKSB7XG4gICAgICB0aGlzLmJvb3N0VGltZUxlZnQgPSBNYXRoLm1heCgwLCB0aGlzLmJvb3N0VGltZUxlZnQgLSBkdCk7XG4gICAgfVxuXG4gICAgaWYgKHRoaXMudGltZUxlZnQgPD0gMCkge1xuICAgICAgdGhpcy5lbmRSb3VuZCgndGltZScpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIC8vIFByb2dyZXNzaXZlIGRpZmZpY3VsdHkgcmFtcCBvdmVyIHRoZSAzMHMgc2hpZnQgKyBpbnRlcmNlcHQgbW9tZW50dW1cbiAgICBjb25zdCBpbnRlbnNpdHkgPSB0aGlzLmdldERpZmZpY3VsdHlJbnRlbnNpdHkoKTtcbiAgICBjb25zdCBtYXhDb25jdXJyZW50ID1cbiAgICAgIGludGVuc2l0eSA+PSAwLjc4ID8gOCA6IGludGVuc2l0eSA+PSAwLjQ4ID8gNiA6IGludGVuc2l0eSA+PSAwLjIyID8gNSA6IDM7XG5cbiAgICB0aGlzLnNwYXduVGltZXIgLT0gZHQ7XG4gICAgaWYgKHRoaXMuc3Bhd25UaW1lciA8PSAwICYmIHRoaXMuZHJvbmVzLmxlbmd0aCA8IG1heENvbmN1cnJlbnQpIHtcbiAgICAgIGNvbnN0IHNsb3RzQXZhaWxhYmxlID0gbWF4Q29uY3VycmVudCAtIHRoaXMuZHJvbmVzLmxlbmd0aDtcbiAgICAgIGxldCB3YXZlQ291bnQgPSAxO1xuXG4gICAgICBpZiAodGhpcy5yb3VuZEVsYXBzZWQgPj0gMTguNSAmJiBzbG90c0F2YWlsYWJsZSA+PSAzICYmIE1hdGgucmFuZG9tKCkgPCAwLjI2KSB7XG4gICAgICAgIHdhdmVDb3VudCA9IDM7XG4gICAgICB9IGVsc2UgaWYgKFxuICAgICAgICAodGhpcy5yb3VuZEVsYXBzZWQgPj0gMTAuNSB8fCBpbnRlbnNpdHkgPj0gMC4zOCkgJiZcbiAgICAgICAgc2xvdHNBdmFpbGFibGUgPj0gMiAmJlxuICAgICAgICBNYXRoLnJhbmRvbSgpIDwgKHRoaXMucm91bmRFbGFwc2VkID49IDE4LjUgPyAwLjUyIDogMC4zNClcbiAgICAgICkge1xuICAgICAgICB3YXZlQ291bnQgPSAyO1xuICAgICAgfVxuXG4gICAgICBpZiAod2F2ZUNvdW50ID4gMSkge1xuICAgICAgICB0aGlzLnNwYXduV2F2ZSh3YXZlQ291bnQpO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgY29uc3QgdHlwZSA9IHRoaXMuY2hvb3NlRHJvbmVUeXBlKCk7XG4gICAgICAgIHRoaXMuc3Bhd25Ecm9uZSh0eXBlLCBmYWxzZSk7XG4gICAgICB9XG5cbiAgICAgIC8vIEJhc2UgaW50ZXJ2YWwgdGlnaHRlbnMgZnJvbSB+MC45NXMgZG93biB0byB+MC4zNnMgaW4gdGhlIGZpbmFsIHN0cmV0Y2hcbiAgICAgIGNvbnN0IGJhc2VJbnRlcnZhbCA9IE1hdGgubWF4KDAuMzYsIDAuOTYgLSBpbnRlbnNpdHkgKiAwLjU2KTtcbiAgICAgIGNvbnN0IHdhdmVQYXVzZUZhY3RvciA9IHdhdmVDb3VudCA9PT0gMyA/IDEuMzggOiB3YXZlQ291bnQgPT09IDIgPyAxLjE4IDogMS4wO1xuICAgICAgdGhpcy5zcGF3blRpbWVyID0gYmFzZUludGVydmFsICogd2F2ZVBhdXNlRmFjdG9yICogKDAuODIgKyBNYXRoLnJhbmRvbSgpICogMC4zNik7XG4gICAgfVxuXG4gICAgbGV0IHN0YXRlRGlydHkgPSBNYXRoLmNlaWwodGhpcy50aW1lTGVmdCkgIT09IHByZXZTZWNvbmQ7XG5cbiAgICBmb3IgKGxldCBpID0gdGhpcy5kcm9uZXMubGVuZ3RoIC0gMTsgaSA+PSAwOyBpLS0pIHtcbiAgICAgIGNvbnN0IGQgPSB0aGlzLmRyb25lc1tpXTtcbiAgICAgIGQueCArPSBkLnZ4ICogZHQ7XG4gICAgICBkLnBoYXNlICs9IGQud2F2ZUZyZXEgKiBkdDtcbiAgICAgIGQuYmxpbmtQaGFzZSArPSBkdCAqIDguNTtcbiAgICAgIGQucm90b3JQaGFzZSArPSBkdCAqIDM2O1xuICAgICAgZC55ID0gZC5iYXNlWSArIE1hdGguc2luKGQucGhhc2UpICogZC53YXZlQW1wO1xuXG4gICAgICBjb25zdCBlc2NhcGVkID1cbiAgICAgICAgKGQuZGlyID09PSAxICYmIGQueCA+IFZJUlRVQUxfVyArIDI0KSB8fCAoZC5kaXIgPT09IC0xICYmIGQueCA8IC0yNCk7XG4gICAgICBpZiAoZXNjYXBlZCkge1xuICAgICAgICB0aGlzLmRyb25lcy5zcGxpY2UoaSwgMSk7XG4gICAgICAgIHRoaXMubGl2ZXMgPSBNYXRoLm1heCgwLCB0aGlzLmxpdmVzIC0gMSk7XG4gICAgICAgIHRoaXMuZGFtYWdlRmxhc2hUaW1lciA9IDAuMzU7XG4gICAgICAgIHRoaXMuc291bmQucGxheUVzY2FwZSgpO1xuICAgICAgICB0aGlzLnZpYnJhdGUoMzUpO1xuICAgICAgICBzdGF0ZURpcnR5ID0gdHJ1ZTtcblxuICAgICAgICBpZiAodGhpcy5saXZlcyA8PSAwKSB7XG4gICAgICAgICAgdGhpcy5lbmRSb3VuZCgnbGl2ZXMnKTtcbiAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9XG5cbiAgICBpZiAoc3RhdGVEaXJ0eSB8fCB0aGlzLmJvb3N0VGltZUxlZnQgPiAwKSB7XG4gICAgICB0aGlzLmNhbGxiYWNrcy5vblN0YXRlQ2hhbmdlKCk7XG4gICAgfVxuICB9XG5cbiAgcHVibGljIHNpbShzZWNvbmRzOiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCBmaXhlZFN0ZXAgPSAxIC8gNjA7XG4gICAgbGV0IHJlbWFpbmluZyA9IE1hdGgubWF4KDAsIHNlY29uZHMpO1xuICAgIHdoaWxlIChyZW1haW5pbmcgPiAwLjAwMDEpIHtcbiAgICAgIGNvbnN0IGNodW5rID0gTWF0aC5taW4oZml4ZWRTdGVwLCByZW1haW5pbmcpO1xuICAgICAgdGhpcy5zdGVwKGNodW5rKTtcbiAgICAgIHJlbWFpbmluZyAtPSBjaHVuaztcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHZpYnJhdGUobXM6IG51bWJlcik6IHZvaWQge1xuICAgIHRyeSB7XG4gICAgICBuYXZpZ2F0b3IudmlicmF0ZT8uKG1zKTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIElnbm9yZSB1bnN1cHBvcnRlZCBkZXZpY2VzXG4gICAgfVxuICB9XG5cbiAgcHVibGljIGdldFNuYXBzaG90KCk6IEdhbWVTbmFwc2hvdCB7XG4gICAgcmV0dXJuIHtcbiAgICAgIHNjcmVlbjogdGhpcy5zY3JlZW4sXG4gICAgICBzY29yZTogdGhpcy5zY29yZSxcbiAgICAgIGJlc3RTY29yZTogdGhpcy5iZXN0U2NvcmUsXG4gICAgICBpbnRlcmNlcHRlZDogdGhpcy5pbnRlcmNlcHRlZCxcbiAgICAgIGxpdmVzOiB0aGlzLmxpdmVzLFxuICAgICAgdGltZUxlZnQ6IE51bWJlcih0aGlzLnRpbWVMZWZ0LnRvRml4ZWQoMikpLFxuICAgICAgaXNOZXdSZWNvcmQ6IHRoaXMuaXNOZXdSZWNvcmQsXG4gICAgICBlbmRSZWFzb246IHRoaXMuZW5kUmVhc29uLFxuICAgICAgYm9vc3RDaGFyZ2U6IE1hdGgucm91bmQodGhpcy5ib29zdENoYXJnZSksXG4gICAgICBib29zdFRpbWVMZWZ0OiBOdW1iZXIodGhpcy5ib29zdFRpbWVMZWZ0LnRvRml4ZWQoMikpLFxuICAgICAgamFtbWVkOiB0aGlzLmlzSmFtbWVkKCksXG4gICAgICBtdXRlZDogdGhpcy5zb3VuZC5pc011dGVkKCksXG4gICAgICBhY3RpdmVEcm9uZXM6IHRoaXMuZHJvbmVzLmZpbHRlcigoZCkgPT4gIWQuYW1iaWVudCkubGVuZ3RoLFxuICAgICAgZGlmZmljdWx0eVBoYXNlOiB0aGlzLmdldERpZmZpY3VsdHlQaGFzZSgpLFxuICAgICAgcGxheWVyOiB7XG4gICAgICAgIHBvc2U6IHRoaXMub2JzZXJ2ZXJQb3NlLFxuICAgICAgICBsb29rWDogTWF0aC5yb3VuZCh0aGlzLmxvb2tYKSxcbiAgICAgICAgbG9va1k6IE1hdGgucm91bmQodGhpcy5sb29rWSksXG4gICAgICB9LFxuICAgIH07XG4gIH1cbn1cbiIsICJpbXBvcnQgdHlwZSB7IENsb3VkLCBEcm9uZSwgRHJvbmVUeXBlLCBNaXN0QmFuZCwgUGFydGljbGUgfSBmcm9tICcuL3R5cGVzJztcbmltcG9ydCB7IFBvc3RWdm5HYW1lLCBWSVJUVUFMX0gsIFZJUlRVQUxfVyB9IGZyb20gJy4vZ2FtZSc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgTG9hZGVkQXNzZXRzIHtcbiAgYmc6IEhUTUxJbWFnZUVsZW1lbnQ7XG4gIG9ic2VydmVyOiBIVE1MSW1hZ2VFbGVtZW50O1xuICBkcm9uZXM6IFJlY29yZDxEcm9uZVR5cGUsIEhUTUxJbWFnZUVsZW1lbnQ+O1xufVxuXG5jb25zdCBCRUFDT05fWCA9IDI0MjtcbmNvbnN0IEJFQUNPTl9ZID0gODE7XG5cbmNvbnN0IE9CU0VSVkVSX0NFTExfU0laRSA9IDgwO1xuY29uc3QgT0JTRVJWRVJfRFJBV19YID0gOTU7XG5jb25zdCBPQlNFUlZFUl9EUkFXX1kgPSA0MDA7XG5cbmZ1bmN0aW9uIGxvYWRJbWFnZShzcmM6IHN0cmluZyk6IFByb21pc2U8SFRNTEltYWdlRWxlbWVudD4ge1xuICByZXR1cm4gbmV3IFByb21pc2UoKHJlc29sdmUsIHJlamVjdCkgPT4ge1xuICAgIGNvbnN0IGltZyA9IG5ldyBJbWFnZSgpO1xuICAgIGltZy5vbmxvYWQgPSAoKSA9PiByZXNvbHZlKGltZyk7XG4gICAgaW1nLm9uZXJyb3IgPSAoKSA9PiByZWplY3QobmV3IEVycm9yKGBGYWlsZWQgdG8gbG9hZCAke3NyY31gKSk7XG4gICAgaW1nLnNyYyA9IHNyYztcbiAgfSk7XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBsb2FkR2FtZUFzc2V0cygpOiBQcm9taXNlPExvYWRlZEFzc2V0cz4ge1xuICBjb25zdCBbYmcsIG9ic2VydmVyLCBzdGFuZGFyZCwgcmVjb24sIHN0ZWFsdGgsIGphbW1lcl0gPSBhd2FpdCBQcm9taXNlLmFsbChbXG4gICAgbG9hZEltYWdlKCdhc3NldHMvYmFja2dyb3VuZHMvcm9vZnRvcF9waXhlbC5wbmcnKSxcbiAgICBsb2FkSW1hZ2UoJ2Fzc2V0cy9zcHJpdGVzL29ic2VydmVyX3BpeGVsLnBuZycpLFxuICAgIGxvYWRJbWFnZSgnYXNzZXRzL3Nwcml0ZXMvZHJvbmVfc3RhbmRhcmRfcGl4ZWwucG5nJyksXG4gICAgbG9hZEltYWdlKCdhc3NldHMvc3ByaXRlcy9kcm9uZV9yZWNvbl9waXhlbC5wbmcnKSxcbiAgICBsb2FkSW1hZ2UoJ2Fzc2V0cy9zcHJpdGVzL2Ryb25lX3N0ZWFsdGhfcGl4ZWwucG5nJyksXG4gICAgbG9hZEltYWdlKCdhc3NldHMvc3ByaXRlcy9kcm9uZV9qYW1tZXJfcGl4ZWwucG5nJyksXG4gIF0pO1xuXG4gIHJldHVybiB7XG4gICAgYmcsXG4gICAgb2JzZXJ2ZXIsXG4gICAgZHJvbmVzOiB7XG4gICAgICBzdGFuZGFyZCxcbiAgICAgIHJlY29uLFxuICAgICAgc3RlYWx0aCxcbiAgICAgIGphbW1lcixcbiAgICB9LFxuICB9O1xufVxuXG5leHBvcnQgY2xhc3MgUGl4ZWxSZW5kZXJlciB7XG4gIHByaXZhdGUgYnVmZmVyOiBIVE1MQ2FudmFzRWxlbWVudDtcbiAgcHJpdmF0ZSBiY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQ7XG4gIHByaXZhdGUgZGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJEO1xuICBwcml2YXRlIG1hc3RPdmVybGF5OiBIVE1MQ2FudmFzRWxlbWVudDtcblxuICBjb25zdHJ1Y3RvcihcbiAgICBwcml2YXRlIGRpc3BsYXlDYW52YXM6IEhUTUxDYW52YXNFbGVtZW50LFxuICAgIHByaXZhdGUgYXNzZXRzOiBMb2FkZWRBc3NldHMsXG4gICkge1xuICAgIHRoaXMuYnVmZmVyID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnY2FudmFzJyk7XG4gICAgdGhpcy5idWZmZXIud2lkdGggPSBWSVJUVUFMX1c7XG4gICAgdGhpcy5idWZmZXIuaGVpZ2h0ID0gVklSVFVBTF9IO1xuXG4gICAgY29uc3QgYmN0eCA9IHRoaXMuYnVmZmVyLmdldENvbnRleHQoJzJkJywgeyBhbHBoYTogZmFsc2UgfSk7XG4gICAgY29uc3QgZGN0eCA9IHRoaXMuZGlzcGxheUNhbnZhcy5nZXRDb250ZXh0KCcyZCcsIHsgYWxwaGE6IGZhbHNlIH0pO1xuICAgIGlmICghYmN0eCB8fCAhZGN0eCkge1xuICAgICAgdGhyb3cgbmV3IEVycm9yKCcyRCBjYW52YXMgY29udGV4dCB1bmF2YWlsYWJsZScpO1xuICAgIH1cbiAgICB0aGlzLmJjdHggPSBiY3R4O1xuICAgIHRoaXMuZGN0eCA9IGRjdHg7XG4gICAgdGhpcy5iY3R4LmltYWdlU21vb3RoaW5nRW5hYmxlZCA9IGZhbHNlO1xuICAgIHRoaXMuZGN0eC5pbWFnZVNtb290aGluZ0VuYWJsZWQgPSBmYWxzZTtcblxuICAgIHRoaXMubWFzdE92ZXJsYXkgPSB0aGlzLmV4dHJhY3RSYWRpb01hc3RPdmVybGF5KGFzc2V0cy5iZyk7XG4gIH1cblxuICAvKipcbiAgICogRXh0cmFjdHMgdGhlIHJhZGlvIG1hc3QgbGF0dGljZSBwaXhlbHMgZnJvbSB0aGUgc3RhdGljIDI3MHg0ODAgcm9vZnRvcCBiYWNrZ3JvdW5kXG4gICAqIHNvIGRyaWZ0aW5nIHR3aWxpZ2h0IGNsb3VkcyBhbmQgbmlnaHQgbWlzdCBwYXNzIGNsZWFubHkgYmVoaW5kIHRoZSBtYXN0LlxuICAgKi9cbiAgcHJpdmF0ZSBleHRyYWN0UmFkaW9NYXN0T3ZlcmxheShiZzogSFRNTEltYWdlRWxlbWVudCk6IEhUTUxDYW52YXNFbGVtZW50IHtcbiAgICBjb25zdCBvdXQgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KCdjYW52YXMnKTtcbiAgICBvdXQud2lkdGggPSBWSVJUVUFMX1c7XG4gICAgb3V0LmhlaWdodCA9IFZJUlRVQUxfSDtcbiAgICBjb25zdCBvY3R4ID0gb3V0LmdldENvbnRleHQoJzJkJyk7XG4gICAgaWYgKCFvY3R4KSByZXR1cm4gb3V0O1xuXG4gICAgY29uc3QgdG1wID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnY2FudmFzJyk7XG4gICAgdG1wLndpZHRoID0gVklSVFVBTF9XO1xuICAgIHRtcC5oZWlnaHQgPSBWSVJUVUFMX0g7XG4gICAgY29uc3QgdGN0eCA9IHRtcC5nZXRDb250ZXh0KCcyZCcpO1xuICAgIGlmICghdGN0eCkgcmV0dXJuIG91dDtcblxuICAgIHRjdHguaW1hZ2VTbW9vdGhpbmdFbmFibGVkID0gZmFsc2U7XG4gICAgdGN0eC5kcmF3SW1hZ2UoYmcsIDAsIDAsIFZJUlRVQUxfVywgVklSVFVBTF9IKTtcblxuICAgIHRyeSB7XG4gICAgICBjb25zdCBzcmMgPSB0Y3R4LmdldEltYWdlRGF0YSgwLCAwLCBWSVJUVUFMX1csIFZJUlRVQUxfSCk7XG4gICAgICBjb25zdCBkc3QgPSBvY3R4LmNyZWF0ZUltYWdlRGF0YShWSVJUVUFMX1csIFZJUlRVQUxfSCk7XG4gICAgICBjb25zdCBzID0gc3JjLmRhdGE7XG4gICAgICBjb25zdCBkID0gZHN0LmRhdGE7XG5cbiAgICAgIGNvbnN0IG1lZGlhbjMgPSAoYTogbnVtYmVyLCBiOiBudW1iZXIsIGM6IG51bWJlcik6IG51bWJlciA9PiB7XG4gICAgICAgIGlmIChhID4gYikgW2EsIGJdID0gW2IsIGFdO1xuICAgICAgICBpZiAoYiA+IGMpIFtiLCBjXSA9IFtjLCBiXTtcbiAgICAgICAgaWYgKGEgPiBiKSBbYSwgYl0gPSBbYiwgYV07XG4gICAgICAgIHJldHVybiBiO1xuICAgICAgfTtcblxuICAgICAgZm9yIChsZXQgeSA9IDY2OyB5IDw9IDMxMjsgeSsrKSB7XG4gICAgICAgIC8vIFNhbXBsZSBjbGVhbiBza3kgcmVmZXJlbmNlIGNvbG9yIGF3YXkgZnJvbSB0aGUgbWFzdCAobWVkaWFuIG9mIDMgY29sdW1ucyB0byBza2lwIHN0YXJzKVxuICAgICAgICBjb25zdCBpMSA9ICh5ICogVklSVFVBTF9XICsgMTU0KSAqIDQ7XG4gICAgICAgIGNvbnN0IGkyID0gKHkgKiBWSVJUVUFMX1cgKyAxNjIpICogNDtcbiAgICAgICAgY29uc3QgaTMgPSAoeSAqIFZJUlRVQUxfVyArIDE3MCkgKiA0O1xuICAgICAgICBjb25zdCBzciA9IG1lZGlhbjMoc1tpMV0sIHNbaTJdLCBzW2kzXSk7XG4gICAgICAgIGNvbnN0IHNnID0gbWVkaWFuMyhzW2kxICsgMV0sIHNbaTIgKyAxXSwgc1tpMyArIDFdKTtcbiAgICAgICAgY29uc3Qgc2IgPSBtZWRpYW4zKHNbaTEgKyAyXSwgc1tpMiArIDJdLCBzW2kzICsgMl0pO1xuXG4gICAgICAgIGZvciAobGV0IHggPSAyMjA7IHggPCBWSVJUVUFMX1c7IHgrKykge1xuICAgICAgICAgIGNvbnN0IGlkeCA9ICh5ICogVklSVFVBTF9XICsgeCkgKiA0O1xuICAgICAgICAgIGNvbnN0IGRpZmYgPVxuICAgICAgICAgICAgTWF0aC5hYnMoc1tpZHhdIC0gc3IpICtcbiAgICAgICAgICAgIE1hdGguYWJzKHNbaWR4ICsgMV0gLSBzZykgK1xuICAgICAgICAgICAgTWF0aC5hYnMoc1tpZHggKyAyXSAtIHNiKTtcbiAgICAgICAgICBpZiAoZGlmZiA+IDIyKSB7XG4gICAgICAgICAgICBkW2lkeF0gPSBzW2lkeF07XG4gICAgICAgICAgICBkW2lkeCArIDFdID0gc1tpZHggKyAxXTtcbiAgICAgICAgICAgIGRbaWR4ICsgMl0gPSBzW2lkeCArIDJdO1xuICAgICAgICAgICAgZFtpZHggKyAzXSA9IDI1NTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgIH1cblxuICAgICAgb2N0eC5wdXRJbWFnZURhdGEoZHN0LCAwLCAwKTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIEZhbGxiYWNrIHNhZmVseSBpZiBjYW52YXMgcmVhZGJhY2sgaXMgcmVzdHJpY3RlZFxuICAgIH1cblxuICAgIHJldHVybiBvdXQ7XG4gIH1cblxuICBwdWJsaWMgc3luY0Rpc3BsYXlTaXplKHBpeGVsV2lkdGg6IG51bWJlciwgcGl4ZWxIZWlnaHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGlmIChcbiAgICAgIHRoaXMuZGlzcGxheUNhbnZhcy53aWR0aCAhPT0gcGl4ZWxXaWR0aCB8fFxuICAgICAgdGhpcy5kaXNwbGF5Q2FudmFzLmhlaWdodCAhPT0gcGl4ZWxIZWlnaHRcbiAgICApIHtcbiAgICAgIHRoaXMuZGlzcGxheUNhbnZhcy53aWR0aCA9IHBpeGVsV2lkdGg7XG4gICAgICB0aGlzLmRpc3BsYXlDYW52YXMuaGVpZ2h0ID0gcGl4ZWxIZWlnaHQ7XG4gICAgfVxuICAgIHRoaXMuZGN0eC5pbWFnZVNtb290aGluZ0VuYWJsZWQgPSBmYWxzZTtcbiAgfVxuXG4gIHB1YmxpYyByZW5kZXIoZ2FtZTogUG9zdFZ2bkdhbWUpOiB2b2lkIHtcbiAgICBjb25zdCBjdHggPSB0aGlzLmJjdHg7XG4gICAgY3R4LmltYWdlU21vb3RoaW5nRW5hYmxlZCA9IGZhbHNlO1xuXG4gICAgLy8gMS4gQ3Jpc3AgMTYtYml0IHR3aWxpZ2h0IHJvb2Z0b3AgYmFja2dyb3VuZFxuICAgIGN0eC5kcmF3SW1hZ2UodGhpcy5hc3NldHMuYmcsIDAsIDAsIFZJUlRVQUxfVywgVklSVFVBTF9IKTtcblxuICAgIC8vIDIuIFR3aW5rbGluZyBwaXhlbCBzdGFycyBpbiB1cHBlciB0d2lsaWdodCBza3lcbiAgICBmb3IgKGNvbnN0IHMgb2YgZ2FtZS5zdGFycykge1xuICAgICAgY29uc3QgcHVsc2UgPSBNYXRoLnNpbihnYW1lLmVsYXBzZWQgKiBzLnNwZWVkICsgcy5waGFzZSk7XG4gICAgICBpZiAocHVsc2UgPiAtMC4yNSkge1xuICAgICAgICBjdHguZmlsbFN0eWxlID0gcHVsc2UgPiAwLjY1ID8gJyNGRkZGRkYnIDogcy50aW50O1xuICAgICAgICBjdHguZ2xvYmFsQWxwaGEgPSBwdWxzZSA+IDAuNjUgPyAwLjk1IDogMC40NTtcbiAgICAgICAgY3R4LmZpbGxSZWN0KHMueCwgcy55LCBzLnNpemUsIHMuc2l6ZSk7XG4gICAgICB9XG4gICAgfVxuICAgIGN0eC5nbG9iYWxBbHBoYSA9IDE7XG5cbiAgICAvLyAzLiBTdWJ0bGUgcGl4ZWwtYXJ0IGRyaWZ0aW5nIGNsb3VkcyAmIG5pZ2h0IG1pc3QgaW4gdGhlIHR3aWxpZ2h0IHNreSAoYmVoaW5kIG1hc3QgJiBkcm9uZXMpXG4gICAgdGhpcy5kcmF3Q2xvdWRzKGN0eCwgZ2FtZS5jbG91ZHMpO1xuICAgIHRoaXMuZHJhd01pc3RCYW5kcyhjdHgsIGdhbWUubWlzdEJhbmRzLCBnYW1lLmVsYXBzZWQpO1xuXG4gICAgLy8gNC4gUmUtY29tcG9zaXRlIHJhZGlvIG1hc3QgbGF0dGljZSBpbiBmcm9udCBvZiBjbG91ZHMgJiBtaXN0LCB0aGVuIGRyYXcgaXRzIGF2aWF0aW9uIGJlYWNvblxuICAgIGN0eC5kcmF3SW1hZ2UodGhpcy5tYXN0T3ZlcmxheSwgMCwgMCk7XG4gICAgdGhpcy5kcmF3UmFkaW9CZWFjb24oY3R4LCBnYW1lLmVsYXBzZWQpO1xuXG4gICAgLy8gNS4gU2lnbmFsIEJvb3N0IGFjdGl2ZSBjeWFuIHJhZGFyIGF1cmFcbiAgICBpZiAoZ2FtZS5ib29zdFRpbWVMZWZ0ID4gMCkge1xuICAgICAgY3R4LmZpbGxTdHlsZSA9ICdyZ2JhKDEyNiwgMjAwLCAyMjcsIDAuMDgpJztcbiAgICAgIGN0eC5maWxsUmVjdCgwLCAwLCBWSVJUVUFMX1csIDMzMCk7XG4gICAgICBjb25zdCBzY2FuWSA9IE1hdGguZmxvb3IoKGdhbWUuZWxhcHNlZCAqIDk1KSAlIDI5MCkgKyA0MDtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSAncmdiYSgxMjYsIDIwMCwgMjI3LCAwLjI1KSc7XG4gICAgICBjdHguZmlsbFJlY3QoMCwgc2NhblksIFZJUlRVQUxfVywgMik7XG4gICAgfVxuXG4gICAgLy8gNi4gRmx5aW5nIFVBViBkcm9uZXMgd2l0aCBzcGlubmluZyBwaXhlbCByb3RvcnMgYW5kIGJsaW5raW5nIG5hdiBsaWdodHNcbiAgICBmb3IgKGNvbnN0IGQgb2YgZ2FtZS5kcm9uZXMpIHtcbiAgICAgIHRoaXMuZHJhd0Ryb25lKGN0eCwgZCwgZ2FtZS5lbGFwc2VkKTtcbiAgICB9XG5cbiAgICAvLyA3LiBJbnRlcmNlcHQgZmxhc2ggcmluZ3MgKHN0ZXBwZWQgcGl4ZWwgY2lyY2xlKVxuICAgIGZvciAoY29uc3QgciBvZiBnYW1lLnJpbmdzKSB7XG4gICAgICBjb25zdCBhbHBoYSA9IE1hdGgubWF4KDAsIHIubGlmZSAvIHIubWF4TGlmZSk7XG4gICAgICBjdHguZ2xvYmFsQWxwaGEgPSBhbHBoYTtcbiAgICAgIHRoaXMuZHJhd1BpeGVsUmluZyhjdHgsIE1hdGgucm91bmQoci54KSwgTWF0aC5yb3VuZChyLnkpLCBNYXRoLnJvdW5kKHIucmFkaXVzKSwgci5jb2xvcik7XG4gICAgfVxuICAgIGN0eC5nbG9iYWxBbHBoYSA9IDE7XG5cbiAgICAvLyA4LiBSaWNoIDE2LWJpdCBwaXhlbCBleHBsb3Npb24gc21va2UgcHVmZnMsIGZsYXNoIGNvcmUgJiBncmF2aXR5IHNwYXJrc1xuICAgIHRoaXMuZHJhd1BhcnRpY2xlcyhjdHgsIGdhbWUucGFydGljbGVzKTtcblxuICAgIC8vIDkuIEZsb2F0aW5nIGNyaXNwIHBpeGVsIHNjb3JlIHRleHQgKGRyYXduIGNsZWFubHkgb24gdG9wIG9mIHNtb2tlICYgc3BhcmtzKVxuICAgIGZvciAoY29uc3QgZnQgb2YgZ2FtZS5mbG9hdGluZ1RleHRzKSB7XG4gICAgICBjb25zdCBhbHBoYSA9IE1hdGgubWluKDEsIChmdC5saWZlIC8gZnQubWF4TGlmZSkgKiAxLjQ1KTtcbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IE1hdGgubWF4KDAsIGFscGhhKTtcbiAgICAgIGN0eC5mb250ID0gJzhweCBQaXhlbEN5ciwgbW9ub3NwYWNlJztcbiAgICAgIGN0eC50ZXh0QWxpZ24gPSAnY2VudGVyJztcbiAgICAgIGN0eC50ZXh0QmFzZWxpbmUgPSAnbWlkZGxlJztcbiAgICAgIGNvbnN0IHR4ID0gTWF0aC5yb3VuZChmdC54KTtcbiAgICAgIGNvbnN0IHR5ID0gTWF0aC5yb3VuZChmdC55KTtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSAnIzA1MEExMic7XG4gICAgICBjdHguZmlsbFRleHQoZnQudGV4dCwgdHggLSAxLCB0eSk7XG4gICAgICBjdHguZmlsbFRleHQoZnQudGV4dCwgdHggKyAxLCB0eSk7XG4gICAgICBjdHguZmlsbFRleHQoZnQudGV4dCwgdHgsIHR5IC0gMSk7XG4gICAgICBjdHguZmlsbFRleHQoZnQudGV4dCwgdHgsIHR5ICsgMSk7XG4gICAgICBjdHguZmlsbFRleHQoZnQudGV4dCwgdHggKyAxLCB0eSArIDEpO1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IGZ0LmNvbG9yO1xuICAgICAgY3R4LmZpbGxUZXh0KGZ0LnRleHQsIHR4LCB0eSk7XG4gICAgfVxuICAgIGN0eC5nbG9iYWxBbHBoYSA9IDE7XG5cbiAgICAvLyAxMC4gU29sZGllciBvYnNlcnZlciBiZWhpbmQgc2FuZGJhZyBwYXJhcGV0XG4gICAgdGhpcy5kcmF3T2JzZXJ2ZXIoY3R4LCBnYW1lKTtcblxuICAgIC8vIDExLiBTY3JlZW4gZWRnZSBmZWVkYmFjayBmbGFzaGVzIChlc2NhcGUgcmVkIC8gYm9vc3QgY3lhbiAvIGphbW1lciBzdGF0aWMpXG4gICAgaWYgKGdhbWUuZGFtYWdlRmxhc2hUaW1lciA+IDApIHtcbiAgICAgIGNvbnN0IGEgPSAoZ2FtZS5kYW1hZ2VGbGFzaFRpbWVyIC8gMC4zNSkgKiAwLjQ1O1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IGByZ2JhKDIyNCwgOTAsIDc5LCAke2EudG9GaXhlZCgyKX0pYDtcbiAgICAgIGN0eC5maWxsUmVjdCgwLCAwLCBWSVJUVUFMX1csIDUpO1xuICAgICAgY3R4LmZpbGxSZWN0KDAsIFZJUlRVQUxfSCAtIDUsIFZJUlRVQUxfVywgNSk7XG4gICAgICBjdHguZmlsbFJlY3QoMCwgMCwgNSwgVklSVFVBTF9IKTtcbiAgICAgIGN0eC5maWxsUmVjdChWSVJUVUFMX1cgLSA1LCAwLCA1LCBWSVJUVUFMX0gpO1xuICAgIH1cblxuICAgIGlmIChnYW1lLmJvb3N0Rmxhc2hUaW1lciA+IDApIHtcbiAgICAgIGNvbnN0IGEgPSAoZ2FtZS5ib29zdEZsYXNoVGltZXIgLyAwLjM1KSAqIDAuMjU7XG4gICAgICBjdHguZmlsbFN0eWxlID0gYHJnYmEoMTI2LCAyMDAsIDIyNywgJHthLnRvRml4ZWQoMil9KWA7XG4gICAgICBjdHguZmlsbFJlY3QoMCwgMCwgVklSVFVBTF9XLCBWSVJUVUFMX0gpO1xuICAgIH1cblxuICAgIGlmIChnYW1lLmlzSmFtbWVkKCkpIHtcbiAgICAgIC8vIFN1YnRsZSBwaXhlbCByYWRpbyBzdGF0aWMgbGluZXMgbmVhciB0b3AgSFVEXG4gICAgICBmb3IgKGxldCBpID0gMDsgaSA8IDY7IGkrKykge1xuICAgICAgICBjb25zdCBzeSA9IE1hdGguZmxvb3IoTWF0aC5yYW5kb20oKSAqIDQ0KSArIDY7XG4gICAgICAgIGNvbnN0IHN4ID0gTWF0aC5mbG9vcihNYXRoLnJhbmRvbSgpICogOTApICsgNjtcbiAgICAgICAgY29uc3Qgc3cgPSA4ICsgTWF0aC5mbG9vcihNYXRoLnJhbmRvbSgpICogMjQpO1xuICAgICAgICBjdHguZmlsbFN0eWxlID0gaSAlIDIgPT09IDAgPyAncmdiYSgyMTcsIDcwLCAxNDMsIDAuMzUpJyA6ICdyZ2JhKDI1NSwgMjU1LCAyNTUsIDAuMjUpJztcbiAgICAgICAgY3R4LmZpbGxSZWN0KHN4LCBzeSwgc3csIDEpO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIEJsaXQgY3Jpc3AgMjcweDQ4MCBwaXhlbCBidWZmZXIgdG8gZGlzcGxheSBjYW52YXMgd2l0aCBzdHJpY3QgbmVhcmVzdC1uZWlnaGJvciBzY2FsaW5nXG4gICAgdGhpcy5kY3R4LmltYWdlU21vb3RoaW5nRW5hYmxlZCA9IGZhbHNlO1xuICAgIHRoaXMuZGN0eC5kcmF3SW1hZ2UoXG4gICAgICB0aGlzLmJ1ZmZlcixcbiAgICAgIDAsXG4gICAgICAwLFxuICAgICAgVklSVFVBTF9XLFxuICAgICAgVklSVFVBTF9ILFxuICAgICAgMCxcbiAgICAgIDAsXG4gICAgICB0aGlzLmRpc3BsYXlDYW52YXMud2lkdGgsXG4gICAgICB0aGlzLmRpc3BsYXlDYW52YXMuaGVpZ2h0LFxuICAgICk7XG4gIH1cblxuICBwcml2YXRlIGRyYXdDbG91ZHMoY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsIGNsb3VkczogQ2xvdWRbXSk6IHZvaWQge1xuICAgIGZvciAoY29uc3QgYyBvZiBjbG91ZHMpIHtcbiAgICAgIGNvbnN0IGN4ID0gTWF0aC5mbG9vcihjLngpO1xuICAgICAgY29uc3QgY3kgPSBNYXRoLmZsb29yKGMueSk7XG4gICAgICBjb25zdCB3ID0gYy53aWR0aDtcbiAgICAgIGNvbnN0IGggPSBjLmhlaWdodDtcblxuICAgICAgLy8gSGFybW9uaXplZCB0d2lsaWdodCBwYWxldHRlICgjMEQxNjI0IHRvICMyQzRBNkIgJiBzb2Z0IHN0ZWVsLWJsdWUgaGlnaGxpZ2h0cylcbiAgICAgIGNvbnN0IGJhc2VDb2wgPSBjLmxheWVyID09PSAwID8gJyMxNjI3M0QnIDogJyMyMDM4NTQnO1xuICAgICAgY29uc3QgbWlkQ29sID0gYy5sYXllciA9PT0gMCA/ICcjMjAzODU2JyA6ICcjMkQ0RDcwJztcbiAgICAgIGNvbnN0IGhpQ29sID0gYy5sYXllciA9PT0gMCA/ICcjMkM0QTZCJyA6ICcjM0Y2NThDJztcblxuICAgICAgY3R4Lmdsb2JhbEFscGhhID0gYy5hbHBoYTtcblxuICAgICAgLy8gU3RlcHBlZCAxNi1iaXQgY2xvdWQgc2lsaG91ZXR0ZSAoMyBkaXN0aW5jdCBwaXhlbCB2YXJpYW50cylcbiAgICAgIGlmIChjLnZhcmlhbnQgPT09IDApIHtcbiAgICAgICAgLy8gV2lkZSBmbGF0LWJvdHRvbSBzdHJhdHVzIGNsb3VkIHdpdGggdHdpbiBwdWZmc1xuICAgICAgICBjdHguZmlsbFN0eWxlID0gYmFzZUNvbDtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgNCwgY3kgKyBoIC0gNCwgdyAtIDgsIDMpO1xuICAgICAgICBjdHguZmlsbFJlY3QoY3gsIGN5ICsgaCAtIDYsIHcsIDMpO1xuICAgICAgICBjdHguZmlsbFN0eWxlID0gbWlkQ29sO1xuICAgICAgICBjdHguZmlsbFJlY3QoY3ggKyA2LCBjeSArIGggLSA5LCB3IC0gMTQsIDQpO1xuICAgICAgICBjdHguZmlsbFJlY3QoY3ggKyAxNCwgY3kgKyBoIC0gMTIsIE1hdGguZmxvb3IodyAqIDAuNDIpLCA0KTtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgTWF0aC5mbG9vcih3ICogMC41NiksIGN5ICsgaCAtIDExLCBNYXRoLmZsb29yKHcgKiAwLjI4KSwgMyk7XG4gICAgICAgIGN0eC5maWxsU3R5bGUgPSBoaUNvbDtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgMTYsIGN5ICsgaCAtIDEzLCBNYXRoLmZsb29yKHcgKiAwLjM0KSwgMik7XG4gICAgICAgIGN0eC5maWxsUmVjdChjeCArIE1hdGguZmxvb3IodyAqIDAuNTgpLCBjeSArIGggLSAxMiwgTWF0aC5mbG9vcih3ICogMC4yKSwgMSk7XG4gICAgICB9IGVsc2UgaWYgKGMudmFyaWFudCA9PT0gMSkge1xuICAgICAgICAvLyBMb25nZXIgZHJpZnRpbmcgdHdpbGlnaHQgYmFuayB3aXRoIHNvZnQgY2VudHJhbCBjcmVzdFxuICAgICAgICBjdHguZmlsbFN0eWxlID0gYmFzZUNvbDtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgNiwgY3kgKyBoIC0gMywgdyAtIDEyLCAyKTtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgMiwgY3kgKyBoIC0gNiwgdyAtIDQsIDQpO1xuICAgICAgICBjdHguZmlsbFN0eWxlID0gbWlkQ29sO1xuICAgICAgICBjdHguZmlsbFJlY3QoY3ggKyAxMCwgY3kgKyBoIC0gMTAsIHcgLSAyMiwgNSk7XG4gICAgICAgIGN0eC5maWxsUmVjdChjeCArIE1hdGguZmxvb3IodyAqIDAuMjYpLCBjeSArIGggLSAxNCwgTWF0aC5mbG9vcih3ICogMC40NCksIDUpO1xuICAgICAgICBjdHguZmlsbFN0eWxlID0gaGlDb2w7XG4gICAgICAgIGN0eC5maWxsUmVjdChjeCArIE1hdGguZmxvb3IodyAqIDAuMyksIGN5ICsgaCAtIDE1LCBNYXRoLmZsb29yKHcgKiAwLjM0KSwgMik7XG4gICAgICAgIGN0eC5maWxsUmVjdChjeCArIDEyLCBjeSArIGggLSAxMSwgTWF0aC5mbG9vcih3ICogMC4xNiksIDEpO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgLy8gVGhpbiB3aXNweSBuaWdodCBjbG91ZFxuICAgICAgICBjdHguZmlsbFN0eWxlID0gYmFzZUNvbDtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgMiwgY3kgKyBoIC0gNCwgdyAtIDQsIDIpO1xuICAgICAgICBjdHguZmlsbFN0eWxlID0gbWlkQ29sO1xuICAgICAgICBjdHguZmlsbFJlY3QoY3ggKyA4LCBjeSArIGggLSA3LCB3IC0gMTgsIDQpO1xuICAgICAgICBjdHguZmlsbFJlY3QoY3ggKyBNYXRoLmZsb29yKHcgKiAwLjM1KSwgY3kgKyBoIC0gMTAsIE1hdGguZmxvb3IodyAqIDAuMzYpLCAzKTtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IGhpQ29sO1xuICAgICAgICBjdHguZmlsbFJlY3QoY3ggKyBNYXRoLmZsb29yKHcgKiAwLjM4KSwgY3kgKyBoIC0gMTEsIE1hdGguZmxvb3IodyAqIDAuMjYpLCAxKTtcbiAgICAgIH1cblxuICAgICAgLy8gQ3Jpc3AgMS1waXhlbCBCYXllci1zdHlsZSBkaXRoZXIgd2lzcHMgb24gbGVhZGluZy90cmFpbGluZyBlZGdlc1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IG1pZENvbDtcbiAgICAgIGN0eC5maWxsUmVjdChjeCAtIDIsIGN5ICsgaCAtIDUsIDEsIDEpO1xuICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgdyArIDEsIGN5ICsgaCAtIDUsIDEsIDEpO1xuICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgMiwgY3kgKyBoIC0gMiwgMiwgMSk7XG4gICAgICBjdHguZmlsbFJlY3QoY3ggKyB3IC0gNSwgY3kgKyBoIC0gMiwgMiwgMSk7XG4gICAgfVxuICAgIGN0eC5nbG9iYWxBbHBoYSA9IDE7XG4gIH1cblxuICBwcml2YXRlIGRyYXdNaXN0QmFuZHMoXG4gICAgY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsXG4gICAgbWlzdEJhbmRzOiBNaXN0QmFuZFtdLFxuICAgIGVsYXBzZWQ6IG51bWJlcixcbiAgKTogdm9pZCB7XG4gICAgZm9yIChjb25zdCBtIG9mIG1pc3RCYW5kcykge1xuICAgICAgY29uc3QgbXggPSBNYXRoLmZsb29yKG0ueCk7XG4gICAgICBjb25zdCBteSA9IE1hdGguZmxvb3IobS55ICsgTWF0aC5zaW4oZWxhcHNlZCAqIDAuNDUgKyBtLnBoYXNlKSAqIDEuMik7XG4gICAgICBjb25zdCB3ID0gbS53aWR0aDtcbiAgICAgIGNvbnN0IGggPSBtLmhlaWdodDtcblxuICAgICAgLy8gTGF5ZXJlZCBob3Jpem9udGFsIHBpeGVsIG1pc3QgcmliYm9ucyB3aXRoIHNvZnQgZGl0aGVyZWQgdG9wL2JvdHRvbSBlZGdlc1xuICAgICAgY3R4Lmdsb2JhbEFscGhhID0gbS5hbHBoYSAqIDAuNjU7XG4gICAgICBjdHguZmlsbFN0eWxlID0gJyM1RThDQUUnO1xuICAgICAgY3R4LmZpbGxSZWN0KG14ICsgMTQsIG15LCB3IC0gMjgsIDIpO1xuICAgICAgY3R4LmZpbGxSZWN0KG14ICsgMTIsIG15ICsgaCAtIDIsIHcgLSAyNCwgMik7XG5cbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IG0uYWxwaGE7XG4gICAgICBjdHguZmlsbFN0eWxlID0gJyM3NUEzQzInO1xuICAgICAgY3R4LmZpbGxSZWN0KG14ICsgNiwgbXkgKyAyLCB3IC0gMTIsIGggLSA0KTtcblxuICAgICAgY3R4Lmdsb2JhbEFscGhhID0gbS5hbHBoYSAqIDAuODtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSAnIzkyQkRENic7XG4gICAgICBjdHguZmlsbFJlY3QobXggKyAxOCwgbXkgKyBNYXRoLmZsb29yKGggKiAwLjM1KSwgdyAtIDM2LCBNYXRoLm1heCgyLCBNYXRoLmZsb29yKGggKiAwLjMpKSk7XG5cbiAgICAgIC8vIFN1YnRsZSAycHggcGl4ZWwgZGl0aGVyIHRhcHMgYXQgbGVmdCAmIHJpZ2h0IHRhcGVyZWQgZW5kc1xuICAgICAgY3R4Lmdsb2JhbEFscGhhID0gbS5hbHBoYSAqIDAuNTU7XG4gICAgICBjdHguZmlsbFN0eWxlID0gJyM3NUEzQzInO1xuICAgICAgZm9yIChsZXQgZHkgPSAzOyBkeSA8IGggLSAzOyBkeSArPSAzKSB7XG4gICAgICAgIGN0eC5maWxsUmVjdChteCArIChkeSAlIDIpICogMiwgbXkgKyBkeSwgMywgMSk7XG4gICAgICAgIGN0eC5maWxsUmVjdChteCArIHcgLSA0IC0gKGR5ICUgMikgKiAyLCBteSArIGR5LCAzLCAxKTtcbiAgICAgIH1cbiAgICB9XG4gICAgY3R4Lmdsb2JhbEFscGhhID0gMTtcbiAgfVxuXG4gIHByaXZhdGUgZHJhd1BhcnRpY2xlcyhjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRCwgcGFydGljbGVzOiBQYXJ0aWNsZVtdKTogdm9pZCB7XG4gICAgLy8gUGFzcyAxOiBFeHBhbmRpbmcgJiBkaXNzaXBhdGluZyBwaXhlbCBzbW9rZSBwdWZmcyAoYmVoaW5kIGZsYXNoICYgc3BhcmtzKVxuICAgIGZvciAoY29uc3QgcCBvZiBwYXJ0aWNsZXMpIHtcbiAgICAgIGlmIChwLmtpbmQgIT09ICdzbW9rZScpIGNvbnRpbnVlO1xuICAgICAgY29uc3QgdCA9IDEgLSBwLmxpZmUgLyBwLm1heExpZmU7IC8vIDAgPSBmcmVzaCwgMSA9IGRpc3NpcGF0ZWRcbiAgICAgIGNvbnN0IGFscGhhID0gTWF0aC5tYXgoMCwgKDEgLSB0KSAqICgxIC0gdCAqIDAuMzUpICogMC43OCk7XG4gICAgICBjb25zdCBjdXJTaXplID0gTWF0aC5tYXgoMSwgTWF0aC5yb3VuZChwLnNpemUgKyAocC5lbmRTaXplIC0gcC5zaXplKSAqIE1hdGgubWluKDEsIHQgKiAxLjE1KSkpO1xuICAgICAgY29uc3QgcHggPSBNYXRoLnJvdW5kKHAueCk7XG4gICAgICBjb25zdCBweSA9IE1hdGgucm91bmQocC55KTtcbiAgICAgIGNvbnN0IGhhbGYgPSBNYXRoLmZsb29yKGN1clNpemUgLyAyKTtcblxuICAgICAgY3R4Lmdsb2JhbEFscGhhID0gYWxwaGE7XG4gICAgICBjdHguZmlsbFN0eWxlID0gdCA8IDAuMjUgPyBwLmNvbG9yIDogdCA8IDAuNjUgPyAocC5jb2xvck1pZCA/PyBwLmNvbG9yKSA6IChwLmNvbG9yRW5kID8/IHAuY29sb3IpO1xuXG4gICAgICBpZiAodCA8IDAuNzIpIHtcbiAgICAgICAgLy8gU3RlcHBlZCAxNi1iaXQgcGl4ZWwgY2xvdWQvc21va2UgcHVmZiAocm91bmRlZCBjcm9zcyArIGNvcmUpXG4gICAgICAgIGN0eC5maWxsUmVjdChweCAtIGhhbGYsIHB5IC0gaGFsZiArIDEsIGN1clNpemUsIE1hdGgubWF4KDEsIGN1clNpemUgLSAyKSk7XG4gICAgICAgIGN0eC5maWxsUmVjdChweCAtIGhhbGYgKyAxLCBweSAtIGhhbGYsIE1hdGgubWF4KDEsIGN1clNpemUgLSAyKSwgY3VyU2l6ZSk7XG4gICAgICAgIGlmIChjdXJTaXplID49IDUgJiYgdCA8IDAuNDUpIHtcbiAgICAgICAgICAvLyBTdWJ0bGUgaW5uZXIgaGlnaGxpZ2h0IHBpeGVsXG4gICAgICAgICAgY3R4LmZpbGxTdHlsZSA9IHAuY29sb3I7XG4gICAgICAgICAgY3R4LmZpbGxSZWN0KHB4IC0gMSwgcHkgLSAxLCAyLCAyKTtcbiAgICAgICAgfVxuICAgICAgfSBlbHNlIHtcbiAgICAgICAgLy8gQnJlYWtpbmcgYXBhcnQgaW50byBjcmlzcCBkaXNzaXBhdGluZyBwaXhlbCBzcGVja3NcbiAgICAgICAgY29uc3Qgc3ByZWFkID0gTWF0aC5tYXgoMSwgaGFsZik7XG4gICAgICAgIGN0eC5maWxsUmVjdChweCAtIHNwcmVhZCwgcHkgLSAxLCAyLCAxKTtcbiAgICAgICAgY3R4LmZpbGxSZWN0KHB4ICsgc3ByZWFkIC0gMSwgcHkgKyAxLCAxLCAyKTtcbiAgICAgICAgY3R4LmZpbGxSZWN0KHB4LCBweSAtIHNwcmVhZCwgMSwgMSk7XG4gICAgICB9XG4gICAgfVxuXG4gICAgLy8gUGFzcyAyOiBDZW50cmFsIGRldG9uYXRpb24gZmxhc2ggY29yZXNcbiAgICBmb3IgKGNvbnN0IHAgb2YgcGFydGljbGVzKSB7XG4gICAgICBpZiAocC5raW5kICE9PSAnZmxhc2gnKSBjb250aW51ZTtcbiAgICAgIGNvbnN0IHQgPSAxIC0gcC5saWZlIC8gcC5tYXhMaWZlO1xuICAgICAgY29uc3QgciA9IE1hdGgubWF4KDEsIE1hdGgucm91bmQocC5zaXplICogKDEgLSB0ICogMC43NSkpKTtcbiAgICAgIGNvbnN0IHB4ID0gTWF0aC5yb3VuZChwLngpO1xuICAgICAgY29uc3QgcHkgPSBNYXRoLnJvdW5kKHAueSk7XG5cbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IE1hdGgubWF4KDAsIDEgLSB0ICogMC44NSk7XG4gICAgICAvLyBPdXRlciB3YXJtL2FjY2VudCBwaXhlbCBjcm9zc1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IHQgPCAwLjQ1ID8gKHAuY29sb3JNaWQgPz8gcC5jb2xvcikgOiAocC5jb2xvckVuZCA/PyBwLmNvbG9yKTtcbiAgICAgIGN0eC5maWxsUmVjdChweCAtIHIsIHB5IC0gMSwgciAqIDIgKyAxLCAzKTtcbiAgICAgIGN0eC5maWxsUmVjdChweCAtIDEsIHB5IC0gciwgMywgciAqIDIgKyAxKTtcbiAgICAgIC8vIElubmVyIHB1cmUgd2hpdGUgY29yZVxuICAgICAgY29uc3QgaW5uZXIgPSBNYXRoLm1heCgxLCBNYXRoLmZsb29yKHIgKiAwLjU1KSk7XG4gICAgICBjdHguZmlsbFN0eWxlID0gcC5jb2xvcjtcbiAgICAgIGN0eC5maWxsUmVjdChweCAtIGlubmVyLCBweSAtIGlubmVyLCBpbm5lciAqIDIgKyAxLCBpbm5lciAqIDIgKyAxKTtcbiAgICB9XG5cbiAgICAvLyBQYXNzIDM6IENyaXNwIDE2LWJpdCBncmF2aXR5IHNwYXJrcyB3aXRoIGNvb2xpbmcgY29sb3IgcmFtcCAmIDFweCB0cmFpbFxuICAgIGZvciAoY29uc3QgcCBvZiBwYXJ0aWNsZXMpIHtcbiAgICAgIGlmIChwLmtpbmQgIT09ICdzcGFyaycpIGNvbnRpbnVlO1xuICAgICAgY29uc3QgdCA9IDEgLSBwLmxpZmUgLyBwLm1heExpZmU7XG4gICAgICBjb25zdCBhbHBoYSA9IE1hdGgubWF4KDAsIDEgLSB0ICogdCk7XG4gICAgICBjb25zdCBweCA9IE1hdGgucm91bmQocC54KTtcbiAgICAgIGNvbnN0IHB5ID0gTWF0aC5yb3VuZChwLnkpO1xuICAgICAgY29uc3QgcHJldlggPSBNYXRoLnJvdW5kKHAucHJldlgpO1xuICAgICAgY29uc3QgcHJldlkgPSBNYXRoLnJvdW5kKHAucHJldlkpO1xuXG4gICAgICBjb25zdCBoZWFkQ29sID1cbiAgICAgICAgdCA8IDAuMjIgPyBwLmNvbG9yIDogdCA8IDAuNjIgPyAocC5jb2xvck1pZCA/PyBwLmNvbG9yKSA6IChwLmNvbG9yRW5kID8/IHAuY29sb3IpO1xuICAgICAgY29uc3QgdGFpbENvbCA9IHAuY29sb3JFbmQgPz8gcC5jb2xvck1pZCA/PyBwLmNvbG9yO1xuXG4gICAgICAvLyAxLXBpeGVsIHRyYWlsaW5nIGVtYmVyIGJlaGluZCBmYXN0IHNwYXJrc1xuICAgICAgaWYgKE1hdGguYWJzKHB4IC0gcHJldlgpICsgTWF0aC5hYnMocHkgLSBwcmV2WSkgPj0gMSAmJiB0IDwgMC44NSkge1xuICAgICAgICBjdHguZ2xvYmFsQWxwaGEgPSBhbHBoYSAqIDAuNjtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IHRhaWxDb2w7XG4gICAgICAgIGN0eC5maWxsUmVjdChwcmV2WCwgcHJldlksIDEsIDEpO1xuICAgICAgfVxuXG4gICAgICAvLyBCcmlnaHQgc3BhcmsgaGVhZFxuICAgICAgY3R4Lmdsb2JhbEFscGhhID0gYWxwaGE7XG4gICAgICBjdHguZmlsbFN0eWxlID0gaGVhZENvbDtcbiAgICAgIGNvbnN0IHN6ID0gdCA+IDAuNjUgPyAxIDogcC5zaXplO1xuICAgICAgY3R4LmZpbGxSZWN0KHB4LCBweSwgc3osIHN6KTtcbiAgICB9XG5cbiAgICBjdHguZ2xvYmFsQWxwaGEgPSAxO1xuICB9XG5cbiAgcHJpdmF0ZSBkcmF3UmFkaW9CZWFjb24oY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsIGVsYXBzZWQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IHdhdmUgPSAoTWF0aC5zaW4oZWxhcHNlZCAqIDIuNikgKyAxKSAqIDAuNTsgLy8gc21vb3RoIHNsb3cgYXZpYXRpb24gYmxpbmtcbiAgICBpZiAod2F2ZSA+IDAuMjUpIHtcbiAgICAgIGNvbnN0IG91dGVyQWxwaGEgPSAod2F2ZSAtIDAuMjUpICogMC40NTtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSBgcmdiYSgyMjQsIDkwLCA3OSwgJHtvdXRlckFscGhhLnRvRml4ZWQoMil9KWA7XG4gICAgICBjdHguZmlsbFJlY3QoQkVBQ09OX1ggLSA0LCBCRUFDT05fWSAtIDQsIDksIDkpO1xuXG4gICAgICBjdHguZmlsbFN0eWxlID0gYHJnYmEoMjI0LCA5MCwgNzksICR7TWF0aC5taW4oMC44NSwgd2F2ZSkudG9GaXhlZCgyKX0pYDtcbiAgICAgIGN0eC5maWxsUmVjdChCRUFDT05fWCAtIDIsIEJFQUNPTl9ZIC0gMiwgNSwgNSk7XG5cbiAgICAgIGlmICh3YXZlID4gMC42NSkge1xuICAgICAgICBjdHguZmlsbFN0eWxlID0gJyNGRkUwREMnO1xuICAgICAgICBjdHguZmlsbFJlY3QoQkVBQ09OX1gsIEJFQUNPTl9ZLCAxLCAxKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGRyYXdEcm9uZShjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRCwgZDogRHJvbmUsIGVsYXBzZWQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IHNwcml0ZSA9IHRoaXMuYXNzZXRzLmRyb25lc1tkLnR5cGVdO1xuICAgIGNvbnN0IHggPSBNYXRoLnJvdW5kKGQueCk7XG4gICAgY29uc3QgeSA9IE1hdGgucm91bmQoZC55KTtcbiAgICBjb25zdCBodyA9IE1hdGguZmxvb3Ioc3ByaXRlLndpZHRoIC8gMik7XG4gICAgY29uc3QgaGggPSBNYXRoLmZsb29yKHNwcml0ZS5oZWlnaHQgLyAyKTtcblxuICAgIC8vIEphbW1lciBlbWl0cyBwdWxzaW5nIGludGVyZmVyZW5jZSByaW5nc1xuICAgIGlmIChkLnR5cGUgPT09ICdqYW1tZXInICYmICFkLmFtYmllbnQpIHtcbiAgICAgIGNvbnN0IHB1bHNlUiA9IDE0ICsgTWF0aC5mbG9vcigoKGVsYXBzZWQgKiAyNikgJSAyMCkpO1xuICAgICAgY29uc3QgcHVsc2VBbHBoYSA9IE1hdGgubWF4KDAuMSwgMSAtIChwdWxzZVIgLSAxNCkgLyAyMCkgKiAwLjU1O1xuICAgICAgY3R4Lmdsb2JhbEFscGhhID0gcHVsc2VBbHBoYTtcbiAgICAgIHRoaXMuZHJhd1BpeGVsUmluZyhjdHgsIHgsIHksIHB1bHNlUiwgJyNEOTQ2OEYnKTtcbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IDE7XG4gICAgfVxuXG4gICAgLy8gRHJhdyBzcHJpdGUgKGZsaXBwZWQgaG9yaXpvbnRhbGx5IHdoZW4gZmx5aW5nIGxlZnQpXG4gICAgY3R4LnNhdmUoKTtcbiAgICBjdHgudHJhbnNsYXRlKHgsIHkpO1xuICAgIGlmIChkLmRpciA9PT0gLTEpIHtcbiAgICAgIGN0eC5zY2FsZSgtMSwgMSk7XG4gICAgfVxuICAgIGN0eC5kcmF3SW1hZ2Uoc3ByaXRlLCAtaHcsIC1oaCk7XG5cbiAgICAvLyBBbmltYXRlZCBzcGlubmluZyBwaXhlbCByb3RvciBzdHJlYWtzXG4gICAgY29uc3Qgcm90b3JPbiA9IE1hdGguZmxvb3IoZC5yb3RvclBoYXNlKSAlIDIgPT09IDA7XG4gICAgaWYgKGQudHlwZSA9PT0gJ3N0YW5kYXJkJykge1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IHJvdG9yT24gPyAnI0RDRUVGRicgOiAnIzdFQzhFMyc7XG4gICAgICBjdHguZmlsbFJlY3Qocm90b3JPbiA/IC0xNyA6IC0xNCwgLWhoICsgMSwgcm90b3JPbiA/IDEwIDogNiwgMSk7XG4gICAgICBjdHguZmlsbFJlY3Qocm90b3JPbiA/IDcgOiA5LCAtaGggKyAxLCByb3Rvck9uID8gMTAgOiA2LCAxKTtcbiAgICB9IGVsc2UgaWYgKGQudHlwZSA9PT0gJ3JlY29uJykge1xuICAgICAgLy8gUmVhciBwdXNoZXIgcHJvcCBmbGlja2VyXG4gICAgICBjdHguZmlsbFN0eWxlID0gcm90b3JPbiA/ICcjRENFRUZGJyA6ICcjNUU4N0IwJztcbiAgICAgIGN0eC5maWxsUmVjdCgtaHcgKyAxLCByb3Rvck9uID8gLTQgOiAtMiwgMSwgcm90b3JPbiA/IDggOiA0KTtcbiAgICB9IGVsc2UgaWYgKGQudHlwZSA9PT0gJ3N0ZWFsdGgnKSB7XG4gICAgICBjdHguZmlsbFN0eWxlID0gcm90b3JPbiA/ICcjN0VDOEUzJyA6ICcjMkM0QTZCJztcbiAgICAgIGN0eC5maWxsUmVjdCgtNiwgLTIsIDQsIDEpO1xuICAgICAgY3R4LmZpbGxSZWN0KDIsIDEsIDQsIDEpO1xuICAgIH0gZWxzZSBpZiAoZC50eXBlID09PSAnamFtbWVyJykge1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IHJvdG9yT24gPyAnI0ZGRDZFQScgOiAnI0Q5NDY4Ric7XG4gICAgICBjdHguZmlsbFJlY3Qocm90b3JPbiA/IC0xOSA6IC0xNSwgLWhoICsgMiwgcm90b3JPbiA/IDEwIDogNiwgMSk7XG4gICAgICBjdHguZmlsbFJlY3Qocm90b3JPbiA/IDkgOiAxMSwgLWhoICsgMiwgcm90b3JPbiA/IDEwIDogNiwgMSk7XG4gICAgfVxuXG4gICAgLy8gQmxpbmtpbmcgbmF2aWdhdGlvbiBMRUQgbGlnaHRcbiAgICBjb25zdCBsZWRPbiA9IE1hdGguc2luKGQuYmxpbmtQaGFzZSkgPiAwO1xuICAgIGlmIChsZWRPbikge1xuICAgICAgbGV0IGxlZENvbG9yID0gJyNFMDVBNEYnO1xuICAgICAgbGV0IGx4ID0gaHcgLSAzO1xuICAgICAgbGV0IGx5ID0gMDtcbiAgICAgIGlmIChkLnR5cGUgPT09ICdyZWNvbicpIHtcbiAgICAgICAgbGVkQ29sb3IgPSAnI0U4QjA1NCc7XG4gICAgICAgIGx4ID0gaHcgLSAzO1xuICAgICAgICBseSA9IDE7XG4gICAgICB9IGVsc2UgaWYgKGQudHlwZSA9PT0gJ3N0ZWFsdGgnKSB7XG4gICAgICAgIGxlZENvbG9yID0gJyM3RUM4RTMnO1xuICAgICAgICBseCA9IGh3IC0gNDtcbiAgICAgICAgbHkgPSAwO1xuICAgICAgfSBlbHNlIGlmIChkLnR5cGUgPT09ICdqYW1tZXInKSB7XG4gICAgICAgIGxlZENvbG9yID0gJyNGRjREOUUnO1xuICAgICAgICBseCA9IDA7XG4gICAgICAgIGx5ID0gNDtcbiAgICAgIH1cbiAgICAgIGN0eC5maWxsU3R5bGUgPSBsZWRDb2xvcjtcbiAgICAgIGN0eC5maWxsUmVjdChseCAtIDEsIGx5IC0gMSwgMywgMyk7XG4gICAgICBjdHguZmlsbFN0eWxlID0gJyNGRkZGRkYnO1xuICAgICAgY3R4LmZpbGxSZWN0KGx4LCBseSwgMSwgMSk7XG4gICAgfVxuXG4gICAgY3R4LnJlc3RvcmUoKTtcbiAgfVxuXG4gIHByaXZhdGUgZHJhd09ic2VydmVyKGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELCBnYW1lOiBQb3N0VnZuR2FtZSk6IHZvaWQge1xuICAgIGNvbnN0IGJyZWF0aGVZID0gTWF0aC5zaW4oZ2FtZS5lbGFwc2VkICogMi4yKSA+IDAuNjUgPyAxIDogMDtcbiAgICBjb25zdCBzeCA9IGdhbWUub2JzZXJ2ZXJQb3NlICogT0JTRVJWRVJfQ0VMTF9TSVpFO1xuICAgIGN0eC5kcmF3SW1hZ2UoXG4gICAgICB0aGlzLmFzc2V0cy5vYnNlcnZlcixcbiAgICAgIHN4LFxuICAgICAgMCxcbiAgICAgIE9CU0VSVkVSX0NFTExfU0laRSxcbiAgICAgIE9CU0VSVkVSX0NFTExfU0laRSxcbiAgICAgIE9CU0VSVkVSX0RSQVdfWCxcbiAgICAgIE9CU0VSVkVSX0RSQVdfWSArIGJyZWF0aGVZLFxuICAgICAgT0JTRVJWRVJfQ0VMTF9TSVpFLFxuICAgICAgT0JTRVJWRVJfQ0VMTF9TSVpFLFxuICAgICk7XG5cbiAgICAvLyBTdWJ0bGUgYmlub2N1bGFyIGxlbnMgY3lhbiBnbGludCB3aGVuIHRyYWNraW5nIGEgdGFwXG4gICAgaWYgKGdhbWUub2JzZXJ2ZXJHbGludFRpbWVyID4gMCkge1xuICAgICAgY29uc3QgZ3ggPVxuICAgICAgICBnYW1lLm9ic2VydmVyUG9zZSA9PT0gMFxuICAgICAgICAgID8gT0JTRVJWRVJfRFJBV19YICsgMjZcbiAgICAgICAgICA6IGdhbWUub2JzZXJ2ZXJQb3NlID09PSAyXG4gICAgICAgICAgICA/IE9CU0VSVkVSX0RSQVdfWCArIDUyXG4gICAgICAgICAgICA6IE9CU0VSVkVSX0RSQVdfWCArIDM5O1xuICAgICAgY29uc3QgZ3kgPSBPQlNFUlZFUl9EUkFXX1kgKyAxMiArIGJyZWF0aGVZO1xuICAgICAgY3R4LmZpbGxTdHlsZSA9ICcjN0VDOEUzJztcbiAgICAgIGN0eC5maWxsUmVjdChneCAtIDIsIGd5LCA1LCAxKTtcbiAgICAgIGN0eC5maWxsUmVjdChneCwgZ3kgLSAyLCAxLCA1KTtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSAnI0ZGRkZGRic7XG4gICAgICBjdHguZmlsbFJlY3QoZ3gsIGd5LCAxLCAxKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGRyYXdQaXhlbFJpbmcoXG4gICAgY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsXG4gICAgY3g6IG51bWJlcixcbiAgICBjeTogbnVtYmVyLFxuICAgIHI6IG51bWJlcixcbiAgICBjb2xvcjogc3RyaW5nLFxuICApOiB2b2lkIHtcbiAgICBpZiAociA8PSAwKSByZXR1cm47XG4gICAgY3R4LmZpbGxTdHlsZSA9IGNvbG9yO1xuICAgIGxldCB4ID0gcjtcbiAgICBsZXQgeSA9IDA7XG4gICAgbGV0IGVyciA9IDEgLSB4O1xuICAgIHdoaWxlICh4ID49IHkpIHtcbiAgICAgIGN0eC5maWxsUmVjdChjeCArIHgsIGN5ICsgeSwgMSwgMSk7XG4gICAgICBjdHguZmlsbFJlY3QoY3ggKyB5LCBjeSArIHgsIDEsIDEpO1xuICAgICAgY3R4LmZpbGxSZWN0KGN4IC0geSwgY3kgKyB4LCAxLCAxKTtcbiAgICAgIGN0eC5maWxsUmVjdChjeCAtIHgsIGN5ICsgeSwgMSwgMSk7XG4gICAgICBjdHguZmlsbFJlY3QoY3ggLSB4LCBjeSAtIHksIDEsIDEpO1xuICAgICAgY3R4LmZpbGxSZWN0KGN4IC0geSwgY3kgLSB4LCAxLCAxKTtcbiAgICAgIGN0eC5maWxsUmVjdChjeCArIHksIGN5IC0geCwgMSwgMSk7XG4gICAgICBjdHguZmlsbFJlY3QoY3ggKyB4LCBjeSAtIHksIDEsIDEpO1xuICAgICAgeSsrO1xuICAgICAgaWYgKGVyciA8IDApIHtcbiAgICAgICAgZXJyICs9IDIgKiB5ICsgMTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHgtLTtcbiAgICAgICAgZXJyICs9IDIgKiAoeSAtIHggKyAxKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cbn1cbiIsICJpbXBvcnQgeyBTb3VuZFN5c3RlbSB9IGZyb20gJy4vYXVkaW8nO1xuaW1wb3J0IHsgbm90aWZ5RXhpdCB9IGZyb20gJy4vYnJpZGdlJztcbmltcG9ydCB7IFBvc3RWdm5HYW1lLCBWSVJUVUFMX0gsIFZJUlRVQUxfVyB9IGZyb20gJy4vZ2FtZSc7XG5pbXBvcnQgeyBsb2FkR2FtZUFzc2V0cywgUGl4ZWxSZW5kZXJlciB9IGZyb20gJy4vcmVuZGVyZXInO1xuaW1wb3J0IHsgbG9hZEJlc3RTY29yZSB9IGZyb20gJy4vc3RvcmFnZSc7XG5cbmNvbnN0IEFTUEVDVCA9IFZJUlRVQUxfVyAvIFZJUlRVQUxfSDsgLy8gOSAvIDE2XG5cbmZ1bmN0aW9uIGdldEVsPFQgZXh0ZW5kcyBIVE1MRWxlbWVudD4oaWQ6IHN0cmluZyk6IFQge1xuICBjb25zdCBlbCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKGlkKTtcbiAgaWYgKCFlbCkgdGhyb3cgbmV3IEVycm9yKGBNaXNzaW5nIERPTSBlbGVtZW50ICMke2lkfWApO1xuICByZXR1cm4gZWwgYXMgVDtcbn1cblxuYXN5bmMgZnVuY3Rpb24gYm9vdHN0cmFwKCk6IFByb21pc2U8dm9pZD4ge1xuICBjb25zdCBzdGFnZSA9IGdldEVsPEhUTUxEaXZFbGVtZW50Pignc3RhZ2UnKTtcbiAgY29uc3QgY2FudmFzID0gZ2V0RWw8SFRNTENhbnZhc0VsZW1lbnQ+KCdnYW1lLWNhbnZhcycpO1xuXG4gIGNvbnN0IHRpdGxlU2NyZWVuID0gZ2V0RWw8SFRNTERpdkVsZW1lbnQ+KCd0aXRsZS1zY3JlZW4nKTtcbiAgY29uc3QgZW5kU2NyZWVuID0gZ2V0RWw8SFRNTERpdkVsZW1lbnQ+KCdlbmQtc2NyZWVuJyk7XG4gIGNvbnN0IGh1ZFRvcCA9IGdldEVsPEhUTUxEaXZFbGVtZW50PignaHVkLXRvcCcpO1xuICBjb25zdCBodWRTdGF0dXNSb3cgPSBnZXRFbDxIVE1MRGl2RWxlbWVudD4oJ2h1ZC1zdGF0dXMtcm93Jyk7XG4gIGNvbnN0IGh1ZEJvdHRvbSA9IGdldEVsPEhUTUxEaXZFbGVtZW50PignaHVkLWJvdHRvbScpO1xuXG4gIGNvbnN0IHRpdGxlQmVzdEVsID0gZ2V0RWw8SFRNTERpdkVsZW1lbnQ+KCd0aXRsZS1iZXN0Jyk7XG4gIGNvbnN0IGh1ZFNjb3JlQm94ID0gZ2V0RWw8SFRNTERpdkVsZW1lbnQ+KCdodWQtc2NvcmUtYm94Jyk7XG4gIGNvbnN0IGh1ZFNjb3JlRWwgPSBnZXRFbDxIVE1MRGl2RWxlbWVudD4oJ2h1ZC1zY29yZScpO1xuICBjb25zdCBodWRUaW1lckJveCA9IGdldEVsPEhUTUxEaXZFbGVtZW50PignaHVkLXRpbWVyLWJveCcpO1xuICBjb25zdCBodWRUaW1lckVsID0gZ2V0RWw8SFRNTERpdkVsZW1lbnQ+KCdodWQtdGltZXInKTtcbiAgY29uc3Qgc2lnbmFsTGl2ZXNFbCA9IGdldEVsPEhUTUxEaXZFbGVtZW50Pignc2lnbmFsLWxpdmVzJyk7XG4gIGNvbnN0IGphbW1lckJhbm5lciA9IGdldEVsPEhUTUxEaXZFbGVtZW50PignamFtbWVyLWJhbm5lcicpO1xuICBjb25zdCBib29zdEJhbm5lciA9IGdldEVsPEhUTUxEaXZFbGVtZW50PignYm9vc3QtYmFubmVyJyk7XG4gIGNvbnN0IGJvb3N0QnRuID0gZ2V0RWw8SFRNTEJ1dHRvbkVsZW1lbnQ+KCdib29zdC1idG4nKTtcbiAgY29uc3QgYm9vc3RCdG5MYWJlbCA9IGdldEVsPEhUTUxTcGFuRWxlbWVudD4oJ2Jvb3N0LWJ0bi1sYWJlbCcpO1xuICBjb25zdCBib29zdEJhckZpbGwgPSBnZXRFbDxIVE1MU3BhbkVsZW1lbnQ+KCdib29zdC1iYXItZmlsbCcpO1xuXG4gIGNvbnN0IGVuZFRpdGxlRWwgPSBnZXRFbDxIVE1MSGVhZGluZ0VsZW1lbnQ+KCdlbmQtdGl0bGUnKTtcbiAgY29uc3QgZW5kUmVhc29uRWwgPSBnZXRFbDxIVE1MRGl2RWxlbWVudD4oJ2VuZC1yZWFzb24nKTtcbiAgY29uc3QgZW5kU2NvcmVFbCA9IGdldEVsPEhUTUxTcGFuRWxlbWVudD4oJ2VuZC1zY29yZScpO1xuICBjb25zdCBlbmRJbnRlcmNlcHRlZEVsID0gZ2V0RWw8SFRNTFNwYW5FbGVtZW50PignZW5kLWludGVyY2VwdGVkJyk7XG4gIGNvbnN0IGVuZEJlc3RFbCA9IGdldEVsPEhUTUxTcGFuRWxlbWVudD4oJ2VuZC1iZXN0Jyk7XG5cbiAgY29uc3QgYnRuU3RhcnQgPSBnZXRFbDxIVE1MQnV0dG9uRWxlbWVudD4oJ2J0bi1zdGFydCcpO1xuICBjb25zdCBidG5SZXRyeSA9IGdldEVsPEhUTUxCdXR0b25FbGVtZW50PignYnRuLXJldHJ5Jyk7XG4gIGNvbnN0IGJ0bkhvbWUgPSBnZXRFbDxIVE1MQnV0dG9uRWxlbWVudD4oJ2J0bi1ob21lJyk7XG4gIGNvbnN0IG11dGVCdXR0b25zID0gW1xuICAgIGdldEVsPEhUTUxCdXR0b25FbGVtZW50PigndGl0bGUtbXV0ZS1idG4nKSxcbiAgICBnZXRFbDxIVE1MQnV0dG9uRWxlbWVudD4oJ2h1ZC1tdXRlLWJ0bicpLFxuICAgIGdldEVsPEhUTUxCdXR0b25FbGVtZW50PignZW5kLW11dGUtYnRuJyksXG4gIF07XG5cbiAgLy8gV2FpdCBmb3IgbG9jYWwgb2ZmbGluZSBwaXhlbCBmb250ICYgcmFzdGVyIGFzc2V0c1xuICBjb25zdCBzb3VuZCA9IG5ldyBTb3VuZFN5c3RlbSgpO1xuICBjb25zdCBbYXNzZXRzLCBiZXN0U2NvcmVdID0gYXdhaXQgUHJvbWlzZS5hbGwoW1xuICAgIGxvYWRHYW1lQXNzZXRzKCksXG4gICAgbG9hZEJlc3RTY29yZSgpLFxuICAgIHNvdW5kLnByZWxvYWQoKSxcbiAgICBkb2N1bWVudC5mb250cyA/IGRvY3VtZW50LmZvbnRzLnJlYWR5IDogUHJvbWlzZS5yZXNvbHZlKCksXG4gIF0pO1xuXG4gIGxldCByZW5kZXJlcjogUGl4ZWxSZW5kZXJlciB8IG51bGwgPSBudWxsO1xuICBsZXQgbGFzdEh1ZFN5bmMgPSAwO1xuXG4gIGNvbnN0IHN5bmNVaSA9ICgpOiB2b2lkID0+IHtcbiAgICBjb25zdCBzbmFwID0gZ2FtZS5nZXRTbmFwc2hvdCgpO1xuXG4gICAgLy8gU2NyZWVuIHZpc2liaWxpdHlcbiAgICB0aXRsZVNjcmVlbi5jbGFzc0xpc3QudG9nZ2xlKCd2aXNpYmxlJywgc25hcC5zY3JlZW4gPT09ICd0aXRsZScpO1xuICAgIGVuZFNjcmVlbi5jbGFzc0xpc3QudG9nZ2xlKCd2aXNpYmxlJywgc25hcC5zY3JlZW4gPT09ICdnYW1lb3ZlcicpO1xuICAgIGNvbnN0IHBsYXlpbmcgPSBzbmFwLnNjcmVlbiA9PT0gJ3BsYXlpbmcnO1xuICAgIGh1ZFRvcC5jbGFzc0xpc3QudG9nZ2xlKCd2aXNpYmxlJywgcGxheWluZyk7XG4gICAgaHVkU3RhdHVzUm93LmNsYXNzTGlzdC50b2dnbGUoJ3Zpc2libGUnLCBwbGF5aW5nKTtcbiAgICBodWRCb3R0b20uY2xhc3NMaXN0LnRvZ2dsZSgndmlzaWJsZScsIHBsYXlpbmcpO1xuXG4gICAgLy8gTXV0ZSBidXR0b25zXG4gICAgZm9yIChjb25zdCBidG4gb2YgbXV0ZUJ1dHRvbnMpIHtcbiAgICAgIGJ0bi50ZXh0Q29udGVudCA9IHNuYXAubXV0ZWQgPyAnXHUwNDIyXHUwNDE4XHUwNDI1XHUwNDFFJyA6ICdcdTA0MTdcdTA0MTJcdTA0MjNcdTA0MUEnO1xuICAgICAgYnRuLmNsYXNzTGlzdC50b2dnbGUoJ211dGVkJywgc25hcC5tdXRlZCk7XG4gICAgfVxuXG4gICAgLy8gVGl0bGUgc2NyZWVuIGJlc3Qgc2NvcmVcbiAgICB0aXRsZUJlc3RFbC50ZXh0Q29udGVudCA9IGBcdTA0MjBcdTA0MTVcdTA0MUFcdTA0MUVcdTA0MjBcdTA0MTQ6ICR7c25hcC5iZXN0U2NvcmV9YDtcblxuICAgIC8vIEdhbWVwbGF5IEhVRFxuICAgIGlmIChwbGF5aW5nKSB7XG4gICAgICBodWRTY29yZUJveC5jbGFzc0xpc3QudG9nZ2xlKCdqYW1tZWQnLCBzbmFwLmphbW1lZCk7XG4gICAgICBpZiAoc25hcC5qYW1tZWQpIHtcbiAgICAgICAgY29uc3QgZ2x5cGhzID0gWydcdTI1ODgnLCAnXHUyNTkzJywgJ1x1MjU5MicsICc/JywgJyMnXTtcbiAgICAgICAgY29uc3QgdGljayA9IE1hdGguZmxvb3IoZ2FtZS5lbGFwc2VkICogMTQpO1xuICAgICAgICBodWRTY29yZUVsLnRleHRDb250ZW50ID1cbiAgICAgICAgICBnbHlwaHNbdGljayAlIGdseXBocy5sZW5ndGhdICtcbiAgICAgICAgICBnbHlwaHNbKHRpY2sgKyAyKSAlIGdseXBocy5sZW5ndGhdICtcbiAgICAgICAgICBnbHlwaHNbKHRpY2sgKyA0KSAlIGdseXBocy5sZW5ndGhdO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgaHVkU2NvcmVFbC50ZXh0Q29udGVudCA9IFN0cmluZyhzbmFwLnNjb3JlKTtcbiAgICAgIH1cblxuICAgICAgY29uc3Qgc2VjRGlzcGxheSA9IE1hdGgubWF4KDAsIE1hdGguY2VpbChzbmFwLnRpbWVMZWZ0KSk7XG4gICAgICBodWRUaW1lckVsLnRleHRDb250ZW50ID0gYCR7c2VjRGlzcGxheX0gXHUwNDQxYDtcbiAgICAgIGh1ZFRpbWVyQm94LmNsYXNzTGlzdC50b2dnbGUoJ3VyZ2VudCcsIHNlY0Rpc3BsYXkgPD0gNSk7XG5cbiAgICAgIGNvbnN0IGxpZmVOb2RlcyA9IHNpZ25hbExpdmVzRWwuY2hpbGRyZW47XG4gICAgICBmb3IgKGxldCBpID0gMDsgaSA8IGxpZmVOb2Rlcy5sZW5ndGg7IGkrKykge1xuICAgICAgICBsaWZlTm9kZXNbaV0uY2xhc3NMaXN0LnRvZ2dsZSgnbG9zdCcsIGkgPj0gc25hcC5saXZlcyk7XG4gICAgICB9XG5cbiAgICAgIGphbW1lckJhbm5lci5jbGFzc0xpc3QudG9nZ2xlKCd2aXNpYmxlJywgc25hcC5qYW1tZWQpO1xuICAgICAgY29uc3QgYm9vc3RBY3RpdmUgPSBzbmFwLmJvb3N0VGltZUxlZnQgPiAwO1xuICAgICAgYm9vc3RCYW5uZXIuY2xhc3NMaXN0LnRvZ2dsZSgndmlzaWJsZScsIGJvb3N0QWN0aXZlKTtcbiAgICAgIGlmIChib29zdEFjdGl2ZSkge1xuICAgICAgICBib29zdEJhbm5lci50ZXh0Q29udGVudCA9IGBcdTA0MjFcdTA0MThcdTA0MTNcdTA0MURcdTA0MTBcdTA0MUIgXHUwMEQ3MiBcdTAwQjcgJHtNYXRoLmNlaWwoc25hcC5ib29zdFRpbWVMZWZ0KX0gXHUwNDQxYDtcbiAgICAgIH1cblxuICAgICAgY29uc3QgYm9vc3RSZWFkeSA9IHNuYXAuYm9vc3RDaGFyZ2UgPj0gMTAwICYmICFib29zdEFjdGl2ZTtcbiAgICAgIGJvb3N0QnRuLmNsYXNzTGlzdC50b2dnbGUoJ3JlYWR5JywgYm9vc3RSZWFkeSk7XG4gICAgICBib29zdEJ0bi5jbGFzc0xpc3QudG9nZ2xlKCdhY3RpdmUnLCBib29zdEFjdGl2ZSk7XG5cbiAgICAgIGlmIChib29zdEFjdGl2ZSkge1xuICAgICAgICBib29zdEJ0bkxhYmVsLnRleHRDb250ZW50ID0gYFx1MDBENzIgXHUwNDEwXHUwNDFBXHUwNDIyXHUwNDE4XHUwNDEyXHUwNDFEXHUwNDFFYDtcbiAgICAgICAgYm9vc3RCYXJGaWxsLnN0eWxlLndpZHRoID0gYCR7TWF0aC5yb3VuZCgoc25hcC5ib29zdFRpbWVMZWZ0IC8gNikgKiAxMDApfSVgO1xuICAgICAgfSBlbHNlIGlmIChib29zdFJlYWR5KSB7XG4gICAgICAgIGJvb3N0QnRuTGFiZWwudGV4dENvbnRlbnQgPSBgXHUwNDIzXHUwNDIxXHUwNDE4XHUwNDFCXHUwNDE1XHUwNDFEXHUwNDE4XHUwNDE1IFx1MDBENzIhYDtcbiAgICAgICAgYm9vc3RCYXJGaWxsLnN0eWxlLndpZHRoID0gJzEwMCUnO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgYm9vc3RCdG5MYWJlbC50ZXh0Q29udGVudCA9IGBcdTA0MjNcdTA0MjFcdTA0MThcdTA0MUJcdTA0MTVcdTA0MURcdTA0MThcdTA0MTUgJHtzbmFwLmJvb3N0Q2hhcmdlfSVgO1xuICAgICAgICBib29zdEJhckZpbGwuc3R5bGUud2lkdGggPSBgJHtzbmFwLmJvb3N0Q2hhcmdlfSVgO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIEVuZCBzY3JlZW5cbiAgICBpZiAoc25hcC5zY3JlZW4gPT09ICdnYW1lb3ZlcicpIHtcbiAgICAgIGVuZFRpdGxlRWwudGV4dENvbnRlbnQgPSBzbmFwLmlzTmV3UmVjb3JkID8gJ1x1MDQxRFx1MDQxRVx1MDQxMlx1MDQyQlx1MDQxOSBcdTA0MjBcdTA0MTVcdTA0MUFcdTA0MUVcdTA0MjBcdTA0MTQhJyA6ICdcdTA0MjFcdTA0MUNcdTA0MTVcdTA0MURcdTA0MTAgXHUwNDFFXHUwNDFBXHUwNDFFXHUwNDFEXHUwNDI3XHUwNDE1XHUwNDFEXHUwNDEwJztcbiAgICAgIGVuZFRpdGxlRWwuY2xhc3NMaXN0LnRvZ2dsZSgncmVjb3JkJywgc25hcC5pc05ld1JlY29yZCk7XG4gICAgICBlbmRSZWFzb25FbC50ZXh0Q29udGVudCA9XG4gICAgICAgIHNuYXAuZW5kUmVhc29uID09PSAnbGl2ZXMnID8gJ1x1MDQyMVx1MDQzOFx1MDQzM1x1MDQzRFx1MDQzMFx1MDQzQiBcdTA0M0ZcdTA0M0VcdTA0NDJcdTA0MzVcdTA0NDBcdTA0NEZcdTA0M0QgKDMgXHUwNDNGXHUwNDQwXHUwNDNFXHUwNDNGXHUwNDQzXHUwNDQxXHUwNDNBXHUwNDMwKScgOiAnXHUwNDEyXHUwNDQwXHUwNDM1XHUwNDNDXHUwNDRGIFx1MDQ0MVx1MDQzQ1x1MDQzNVx1MDQzRFx1MDQ0QiBcdTA0MzhcdTA0NDFcdTA0NDJcdTA0MzVcdTA0M0FcdTA0M0JcdTA0M0UnO1xuICAgICAgZW5kU2NvcmVFbC50ZXh0Q29udGVudCA9IFN0cmluZyhzbmFwLnNjb3JlKTtcbiAgICAgIGVuZEludGVyY2VwdGVkRWwudGV4dENvbnRlbnQgPSBTdHJpbmcoc25hcC5pbnRlcmNlcHRlZCk7XG4gICAgICBlbmRCZXN0RWwudGV4dENvbnRlbnQgPSBTdHJpbmcoc25hcC5iZXN0U2NvcmUpO1xuICAgIH1cbiAgfTtcblxuICBjb25zdCBnYW1lID0gbmV3IFBvc3RWdm5HYW1lKHNvdW5kLCB7IG9uU3RhdGVDaGFuZ2U6IHN5bmNVaSB9KTtcbiAgZ2FtZS5zZXRCZXN0U2NvcmUoYmVzdFNjb3JlKTtcblxuICByZW5kZXJlciA9IG5ldyBQaXhlbFJlbmRlcmVyKGNhbnZhcywgYXNzZXRzKTtcblxuICAvLyBSZXNwb25zaXZlIDk6MTYgaW50ZWdlci9EUFItY3Jpc3Agc3RhZ2UgbGF5b3V0XG4gIGNvbnN0IHVwZGF0ZUxheW91dCA9ICgpOiB2b2lkID0+IHtcbiAgICBjb25zdCB2dyA9IHdpbmRvdy5pbm5lcldpZHRoO1xuICAgIGNvbnN0IHZoID0gd2luZG93LmlubmVySGVpZ2h0O1xuICAgIGNvbnN0IGRwciA9IE1hdGgubWluKHdpbmRvdy5kZXZpY2VQaXhlbFJhdGlvIHx8IDEsIDIpO1xuXG4gICAgbGV0IGNzc1cgPSB2dztcbiAgICBsZXQgY3NzSCA9IGNzc1cgLyBBU1BFQ1Q7XG4gICAgaWYgKGNzc0ggPiB2aCkge1xuICAgICAgY3NzSCA9IHZoO1xuICAgICAgY3NzVyA9IGNzc0ggKiBBU1BFQ1Q7XG4gICAgfVxuXG4gICAgLy8gU25hcCBiYWNraW5nIHN0b3JlIHRvIGNyaXNwIGludGVnZXIgbXVsdGlwbGVzIG9mIDI3MHg0ODAgd2hlbiBwb3NzaWJsZVxuICAgIGNvbnN0IHBoeXNXID0gTWF0aC5mbG9vcihjc3NXICogZHByKTtcbiAgICBjb25zdCBwaHlzSCA9IE1hdGguZmxvb3IoY3NzSCAqIGRwcik7XG4gICAgY29uc3QgaW50U2NhbGUgPSBNYXRoLm1heCgxLCBNYXRoLmZsb29yKE1hdGgubWluKHBoeXNXIC8gVklSVFVBTF9XLCBwaHlzSCAvIFZJUlRVQUxfSCkpKTtcblxuICAgIHN0YWdlLnN0eWxlLndpZHRoID0gYCR7TWF0aC5mbG9vcihjc3NXKX1weGA7XG4gICAgc3RhZ2Uuc3R5bGUuaGVpZ2h0ID0gYCR7TWF0aC5mbG9vcihjc3NIKX1weGA7XG5cbiAgICByZW5kZXJlcj8uc3luY0Rpc3BsYXlTaXplKFZJUlRVQUxfVyAqIGludFNjYWxlLCBWSVJUVUFMX0ggKiBpbnRTY2FsZSk7XG4gIH07XG5cbiAgdXBkYXRlTGF5b3V0KCk7XG4gIHdpbmRvdy5hZGRFdmVudExpc3RlbmVyKCdyZXNpemUnLCB1cGRhdGVMYXlvdXQpO1xuICB3aW5kb3cuYWRkRXZlbnRMaXN0ZW5lcignb3JpZW50YXRpb25jaGFuZ2UnLCB1cGRhdGVMYXlvdXQpO1xuXG4gIC8vIFRvdWNoIC8gcG9pbnRlciBpbnRlcmNlcHRpb24gb24gdGhlIGNhbnZhc1xuICBjYW52YXMuYWRkRXZlbnRMaXN0ZW5lcihcbiAgICAncG9pbnRlcmRvd24nLFxuICAgIChldjogUG9pbnRlckV2ZW50KSA9PiB7XG4gICAgICBpZiAoZ2FtZS5zY3JlZW4gIT09ICdwbGF5aW5nJykgcmV0dXJuO1xuICAgICAgZXYucHJldmVudERlZmF1bHQoKTtcbiAgICAgIGNvbnN0IHJlY3QgPSBjYW52YXMuZ2V0Qm91bmRpbmdDbGllbnRSZWN0KCk7XG4gICAgICBpZiAocmVjdC53aWR0aCA8PSAwIHx8IHJlY3QuaGVpZ2h0IDw9IDApIHJldHVybjtcbiAgICAgIGNvbnN0IHZ4ID0gKChldi5jbGllbnRYIC0gcmVjdC5sZWZ0KSAvIHJlY3Qud2lkdGgpICogVklSVFVBTF9XO1xuICAgICAgY29uc3QgdnkgPSAoKGV2LmNsaWVudFkgLSByZWN0LnRvcCkgLyByZWN0LmhlaWdodCkgKiBWSVJUVUFMX0g7XG4gICAgICBnYW1lLmhhbmRsZVRhcCh2eCwgdnkpO1xuICAgIH0sXG4gICAgeyBwYXNzaXZlOiBmYWxzZSB9LFxuICApO1xuXG4gIC8vIFVJIGJ1dHRvbnNcbiAgYnRuU3RhcnQuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiBnYW1lLnN0YXJ0Um91bmQoKSk7XG4gIGJ0blJldHJ5LmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4gZ2FtZS5zdGFydFJvdW5kKCkpO1xuICBidG5Ib21lLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4ge1xuICAgIG5vdGlmeUV4aXQoKTtcbiAgICBnYW1lLnJldHVyblRvVGl0bGUoKTtcbiAgfSk7XG5cbiAgYm9vc3RCdG4uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoZXYpID0+IHtcbiAgICBldi5zdG9wUHJvcGFnYXRpb24oKTtcbiAgICBnYW1lLmFjdGl2YXRlQm9vc3QoKTtcbiAgfSk7XG5cbiAgZm9yIChjb25zdCBidG4gb2YgbXV0ZUJ1dHRvbnMpIHtcbiAgICBidG4uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoZXYpID0+IHtcbiAgICAgIGV2LnN0b3BQcm9wYWdhdGlvbigpO1xuICAgICAgc291bmQudG9nZ2xlTXV0ZSgpO1xuICAgICAgc3luY1VpKCk7XG4gICAgfSk7XG4gIH1cblxuICAvLyBLZXlib2FyZCBzaG9ydGN1dHMgZm9yIGRlc2t0b3AgJiBoYXJkd2FyZSBrZXlib2FyZCB0ZXN0aW5nXG4gIHdpbmRvdy5hZGRFdmVudExpc3RlbmVyKCdrZXlkb3duJywgKGV2OiBLZXlib2FyZEV2ZW50KSA9PiB7XG4gICAgaWYgKGV2LmNvZGUgPT09ICdTcGFjZScgfHwgZXYuY29kZSA9PT0gJ0VudGVyJykge1xuICAgICAgaWYgKGdhbWUuc2NyZWVuID09PSAndGl0bGUnIHx8IGdhbWUuc2NyZWVuID09PSAnZ2FtZW92ZXInKSB7XG4gICAgICAgIGV2LnByZXZlbnREZWZhdWx0KCk7XG4gICAgICAgIGdhbWUuc3RhcnRSb3VuZCgpO1xuICAgICAgfSBlbHNlIGlmIChnYW1lLnNjcmVlbiA9PT0gJ3BsYXlpbmcnKSB7XG4gICAgICAgIGV2LnByZXZlbnREZWZhdWx0KCk7XG4gICAgICAgIGdhbWUuYWN0aXZhdGVCb29zdCgpO1xuICAgICAgfVxuICAgIH0gZWxzZSBpZiAoZXYuY29kZSA9PT0gJ0tleUInICYmIGdhbWUuc2NyZWVuID09PSAncGxheWluZycpIHtcbiAgICAgIGdhbWUuYWN0aXZhdGVCb29zdCgpO1xuICAgIH0gZWxzZSBpZiAoZXYuY29kZSA9PT0gJ0tleU0nKSB7XG4gICAgICBzb3VuZC50b2dnbGVNdXRlKCk7XG4gICAgICBzeW5jVWkoKTtcbiAgICB9XG4gIH0pO1xuXG4gIC8vIEV4cG9zZSBkZXRlcm1pbmlzdGljIGhhbmRsZSBvbiB3aW5kb3cuZ2FtZVxuICB3aW5kb3cuZ2FtZSA9IHtcbiAgICBnZXQgc3RhdGUoKSB7XG4gICAgICByZXR1cm4gZ2FtZS5nZXRTbmFwc2hvdCgpO1xuICAgIH0sXG4gICAgc2ltKHNlY29uZHM6IG51bWJlcikge1xuICAgICAgZ2FtZS5zaW0oc2Vjb25kcyk7XG4gICAgICBzeW5jVWkoKTtcbiAgICAgIHJlbmRlcmVyPy5yZW5kZXIoZ2FtZSk7XG4gICAgfSxcbiAgICBwYXVzZSgpIHtcbiAgICAgIGdhbWUucGF1c2UoKTtcbiAgICB9LFxuICAgIHJlc3VtZSgpIHtcbiAgICAgIGdhbWUucmVzdW1lKCk7XG4gICAgfSxcbiAgICBzdGFydCgpIHtcbiAgICAgIGdhbWUuc3RhcnRSb3VuZCgpO1xuICAgICAgcmVuZGVyZXI/LnJlbmRlcihnYW1lKTtcbiAgICB9LFxuICAgIGFjdGl2YXRlQm9vc3QoKSB7XG4gICAgICBjb25zdCBvayA9IGdhbWUuYWN0aXZhdGVCb29zdCgpO1xuICAgICAgcmVuZGVyZXI/LnJlbmRlcihnYW1lKTtcbiAgICAgIHJldHVybiBvaztcbiAgICB9LFxuICAgIHRhcEF0KHZ4OiBudW1iZXIsIHZ5OiBudW1iZXIpIHtcbiAgICAgIGNvbnN0IGhpdCA9IGdhbWUuaGFuZGxlVGFwKHZ4LCB2eSk7XG4gICAgICBzeW5jVWkoKTtcbiAgICAgIHJlbmRlcmVyPy5yZW5kZXIoZ2FtZSk7XG4gICAgICByZXR1cm4gaGl0O1xuICAgIH0sXG4gIH07XG5cbiAgc3luY1VpKCk7XG5cbiAgLy8gTWFpbiA2MCBGUFMgbG9vcFxuICBsZXQgbGFzdFRzID0gcGVyZm9ybWFuY2Uubm93KCk7XG4gIGNvbnN0IGxvb3AgPSAobm93OiBudW1iZXIpOiB2b2lkID0+IHtcbiAgICBjb25zdCBkdCA9IE1hdGgubWluKDAuMDUsIE1hdGgubWF4KDAsIChub3cgLSBsYXN0VHMpIC8gMTAwMCkpO1xuICAgIGxhc3RUcyA9IG5vdztcblxuICAgIGdhbWUuc3RlcChkdCk7XG5cbiAgICAvLyBLZWVwIGphbW1lZCBzY29yZSBzdGF0aWMgYW5kIGJvb3N0IHRpbWVyIHNtb290aGx5IHJlZnJlc2hlZCBpbiBIVURcbiAgICBpZiAoZ2FtZS5zY3JlZW4gPT09ICdwbGF5aW5nJyAmJiAoZ2FtZS5pc0phbW1lZCgpIHx8IGdhbWUuYm9vc3RUaW1lTGVmdCA+IDApKSB7XG4gICAgICBpZiAobm93IC0gbGFzdEh1ZFN5bmMgPiA3MCkge1xuICAgICAgICBsYXN0SHVkU3luYyA9IG5vdztcbiAgICAgICAgc3luY1VpKCk7XG4gICAgICB9XG4gICAgfVxuXG4gICAgcmVuZGVyZXI/LnJlbmRlcihnYW1lKTtcbiAgICByZXF1ZXN0QW5pbWF0aW9uRnJhbWUobG9vcCk7XG4gIH07XG5cbiAgcmVuZGVyZXIucmVuZGVyKGdhbWUpO1xuICByZXF1ZXN0QW5pbWF0aW9uRnJhbWUobG9vcCk7XG59XG5cbmJvb3RzdHJhcCgpLmNhdGNoKChlcnIpID0+IHtcbiAgY29uc29sZS5lcnJvcignUG9zdCBWVk4gYm9vdCBlcnJvcjonLCBlcnIpO1xufSk7XG4iXSwKICAibWFwcGluZ3MiOiAiOztBQTREQSxNQUFNLDBCQUEwQjtBQUdoQyxNQUFNLG1CQUFtQixvQkFBSSxRQUEyQjtBQUV4RCxXQUFTLGdCQUE4QztBQUNyRCxXQUFRLFdBQStDO0FBQUEsRUFDekQ7QUFFQSxXQUFTLGdCQUNQLFNBQ0EsSUFDWTtBQUNaLFFBQUksaUJBQWlCLElBQUksT0FBTyxHQUFHO0FBQ2pDLGFBQU8sUUFBUSxPQUFPLElBQUksTUFBTSx3QkFBd0IsQ0FBQztBQUFBLElBQzNEO0FBQ0EsV0FBTyxJQUFJLFFBQVcsQ0FBQyxTQUFTLFdBQVc7QUFDekMsVUFBSSxVQUFVO0FBQ2QsWUFBTSxRQUFRLFdBQVcsTUFBTTtBQUM3QixZQUFJLFFBQVM7QUFDYixrQkFBVTtBQUNWLHlCQUFpQixJQUFJLE9BQU87QUFDNUIsZ0JBQVE7QUFBQSxVQUNOO0FBQUEsUUFDRjtBQUNBLGVBQU8sSUFBSSxNQUFNLHdCQUF3QixDQUFDO0FBQUEsTUFDNUMsR0FBRyx1QkFBdUI7QUFFMUIsY0FBUSxRQUFRLEVBQ2IsS0FBSyxFQUFFLEVBQ1A7QUFBQSxRQUNDLENBQUMsVUFBVTtBQUNULHVCQUFhLEtBQUs7QUFDbEIsY0FBSSxDQUFDLFNBQVM7QUFDWixzQkFBVTtBQUNWLG9CQUFRLEtBQUs7QUFBQSxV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
