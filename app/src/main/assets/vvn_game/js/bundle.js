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
    playShotgunShot() {
      this.playTone(155, 48, 0.095, "triangle", 0.24);
      this.playNoise(0.11, 0.22, 650, 0);
      this.playNoise(0.055, 0.12, 2200, 8e-3);
    }
    playMissTap() {
      this.playTone(210, 140, 0.05, "triangle", 0.09);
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
    muzzleFlashTimer = 0;
    recoilTimer = 0;
    shotTargetX = VIRTUAL_W * 0.5;
    shotTargetY = 140;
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
      this.muzzleFlashTimer = 0;
      this.recoilTimer = 0;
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
      this.muzzleFlashTimer = 0;
      this.recoilTimer = 0;
      this.observerPose = 1;
      this.observerHoldTimer = 0;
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
      this.shotTargetX = x;
      this.shotTargetY = y;
      if (x < VIRTUAL_W * 0.38) {
        this.observerPose = 0;
      } else if (x > VIRTUAL_W * 0.62) {
        this.observerPose = 2;
      } else {
        this.observerPose = 1;
      }
      this.observerHoldTimer = 0.55;
      this.observerGlintTimer = 0.22;
      this.muzzleFlashTimer = 0.11;
      this.recoilTimer = 0.16;
      this.sound.playShotgunShot();
      const muzzleOffsets = {
        0: [85 + 6, 380 + 20, -0.78, -0.62],
        1: [85 + 91, 380 + 5, 0.56, -0.83],
        2: [85 + 95, 380 + 21, 0.78, -0.62]
      };
      const [mx, my, dirX, dirY] = muzzleOffsets[this.observerPose];
      for (let i = 0; i < 3; i++) {
        const speed = 14 + i * 7 + Math.random() * 8;
        const spread = (Math.random() - 0.5) * 0.45;
        const vx = (dirX + spread) * speed;
        const vy = (dirY + spread * 0.5) * speed - 6;
        const maxLife = 0.28 + Math.random() * 0.16;
        this.particles.push({
          kind: "smoke",
          x: mx + dirX * 3,
          y: my + dirY * 3,
          prevX: mx,
          prevY: my,
          vx,
          vy,
          gravity: -14,
          drag: 0.91,
          size: 2,
          endSize: 5,
          color: "#E6EEF5",
          colorMid: "#8FA4B8",
          colorEnd: "#3B5168",
          life: maxLife,
          maxLife,
          seed: Math.random()
        });
      }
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
      if (this.muzzleFlashTimer > 0) {
        this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - clampedDt);
      }
      if (this.recoilTimer > 0) {
        this.recoilTimer = Math.max(0, this.recoilTimer - clampedDt);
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
  var OBSERVER_CELL_SIZE = 100;
  var OBSERVER_DRAW_X = 85;
  var OBSERVER_DRAW_Y = 380;
  var MUZZLE_OFFSETS = {
    0: { x: 6, y: 20, dirX: -0.78, dirY: -0.62 },
    1: { x: 91, y: 5, dirX: 0.56, dirY: -0.83 },
    2: { x: 95, y: 21, dirX: 0.78, dirY: -0.62 }
  };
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
      const muzzle = MUZZLE_OFFSETS[game.observerPose];
      let recoilX = 0;
      let recoilY = 0;
      if (game.recoilTimer > 0) {
        const rp = game.recoilTimer / 0.16;
        const kickMag = rp > 0.6 ? 3 : rp > 0.25 ? 2 : 1;
        recoilX = Math.round(-muzzle.dirX * kickMag * 0.65);
        recoilY = Math.round(-muzzle.dirY * kickMag);
      }
      const drawX = OBSERVER_DRAW_X + recoilX;
      const drawY = OBSERVER_DRAW_Y + breatheY + recoilY;
      const sx = game.observerPose * OBSERVER_CELL_SIZE;
      ctx.drawImage(
        this.assets.observer,
        sx,
        0,
        OBSERVER_CELL_SIZE,
        OBSERVER_CELL_SIZE,
        drawX,
        drawY,
        OBSERVER_CELL_SIZE,
        OBSERVER_CELL_SIZE
      );
      if (game.muzzleFlashTimer > 0) {
        const mx = drawX + muzzle.x;
        const my = drawY + muzzle.y;
        const dx = muzzle.dirX;
        const dy = muzzle.dirY;
        const px = -dy;
        const py = dx;
        if (game.muzzleFlashTimer > 0.055) {
          const tx = game.shotTargetX - mx;
          const ty = game.shotTargetY - my;
          const dist = Math.hypot(tx, ty);
          if (dist > 14) {
            const ux = tx / dist;
            const uy = ty / dist;
            const maxStep = Math.min(dist - 6, 86);
            ctx.fillStyle = "#FFE27A";
            for (let s = 12; s < maxStep; s += 11) {
              ctx.globalAlpha = Math.max(0.2, 0.72 - s / maxStep * 0.55);
              ctx.fillRect(Math.round(mx + ux * s), Math.round(my + uy * s), 1, 1);
            }
            ctx.globalAlpha = 1;
          }
          ctx.fillStyle = "#FF7B33";
          for (let step = 1; step <= 8; step++) {
            const fx = Math.round(mx + dx * step);
            const fy = Math.round(my + dy * step);
            const spread = step <= 3 ? 2 : step <= 6 ? 1 : 0;
            ctx.fillRect(fx - spread, fy - spread, spread * 2 + 1, spread * 2 + 1);
          }
          ctx.fillStyle = "#FFE27A";
          for (let side = -4; side <= 4; side++) {
            const sxp = Math.round(mx + dx * 2 + px * side);
            const syp = Math.round(my + dy * 2 + py * side);
            ctx.fillRect(sxp, syp, 1, 1);
          }
          for (let step = 0; step <= 5; step++) {
            const fx = Math.round(mx + dx * step);
            const fy = Math.round(my + dy * step);
            const sz = step <= 2 ? 3 : 2;
            const off = Math.floor(sz / 2);
            ctx.fillRect(fx - off, fy - off, sz, sz);
          }
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(mx - 1, my - 1, 3, 3);
          ctx.fillRect(Math.round(mx + dx * 2), Math.round(my + dy * 2), 2, 2);
        } else {
          ctx.fillStyle = "#FF7B33";
          ctx.fillRect(mx - 2, my, 5, 1);
          ctx.fillRect(mx, my - 2, 1, 5);
          ctx.fillStyle = "#FFE27A";
          ctx.fillRect(mx - 1, my - 1, 3, 3);
          ctx.fillRect(Math.round(mx + dx * 6 + px * 2), Math.round(my + dy * 6 + py * 2), 1, 1);
          ctx.fillRect(Math.round(mx + dx * 7 - px * 2), Math.round(my + dy * 7 - py * 2), 1, 1);
        }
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
