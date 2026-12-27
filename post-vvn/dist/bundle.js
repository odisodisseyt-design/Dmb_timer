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
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vLi4vb3B0L3BpbGxvd2ZvcnQvd2ViLWtpdC9wbGF0Zm9ybS50cyIsICIuLi8uLi9vcHQvcGlsbG93Zm9ydC93ZWIta2l0L2F1ZGlvLnRzIiwgIi4uL3NyYy9zdG9yYWdlLnRzIiwgIi4uL3NyYy9hdWRpby50cyIsICIuLi9zcmMvYnJpZGdlLnRzIiwgIi4uL3NyYy9nYW1lLnRzIiwgIi4uL3NyYy9yZW5kZXJlci50cyIsICIuLi9zcmMvbWFpbi50cyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiLyoqXG4gKiBAZmlsZW92ZXJ2aWV3IFBsYXRmb3JtIHN0b3JhZ2UsIGF1dG8tc2F2ZSwgYW5kIHRvdWNoLWdhbWVwYWQgaGVscGVycyBmb3JcbiAqIFBpbGxvd2ZvcnQgV2ViIGdhbWVzLlxuICpcbiAqIFdyYXBzIGB3aW5kb3cucGlsbG93Zm9ydD8uc3RvcmFnZWAgKHdpdGggYSBzYWZlIGBsb2NhbFN0b3JhZ2VgIGZhbGxiYWNrIGZvclxuICogbG9jYWwgcGxheXRlc3RzIGFuZCBzdGFuZGFsb25lIHByZXZpZXdzKSBhbmQgYHdpbmRvdy5waWxsb3dmb3J0Py5nYW1lcGFkYFxuICogc28gZ2FtZXMgZG8gbm90IG5lZWQgdG8gcmUtaW1wbGVtZW50IHBlcnNpc3RlbmNlIHBsdW1iaW5nIG9yIHJlYWQgU0RLIGAuZC50c2BcbiAqIGZpbGVzIG9uIGV2ZXJ5IGJ1aWxkLlxuICovXG5cbi8qKiBBIHRvdWNoLWdhbWVwYWQgYnV0dG9uIHNwZWMgbWF0Y2hpbmcgYHBpbGxvd2ZvcnQvZ2FtZXBhZC5kLnRzYC4gKi9cbmV4cG9ydCB0eXBlIEdhbWVwYWRCdXR0b24gPSB0cnVlIHwgc3RyaW5nIHwge2xhYmVsOiBzdHJpbmc7IGtleTogc3RyaW5nfTtcblxuLyoqIFRvdWNoLWdhbWVwYWQgY29udHJvbCBsYXlvdXQgbWF0Y2hpbmcgYHBpbGxvd2ZvcnQvZ2FtZXBhZC5kLnRzYC4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgR2FtZXBhZENvbnRyb2xzIHtcbiAgZHBhZD86IHRydWUgfCAnYXJyb3dzJyB8ICd3YXNkJztcbiAgYT86IEdhbWVwYWRCdXR0b247XG4gIGI/OiBHYW1lcGFkQnV0dG9uO1xuICB4PzogR2FtZXBhZEJ1dHRvbjtcbiAgeT86IEdhbWVwYWRCdXR0b247XG4gIGxvb2s/OiAoZHg6IG51bWJlciwgZHk6IG51bWJlcikgPT4gdm9pZDtcbiAgem9vbT86IHRydWU7XG59XG5cbi8qKiBPcHRpb25zIGZvciByZWdpc3RlckF1dG9TYXZlKCksIG1hdGNoaW5nIGBwaWxsb3dmb3J0L3N0b3JhZ2UuZC50c2AuICovXG5leHBvcnQgaW50ZXJmYWNlIEF1dG9TYXZlT3B0aW9ucyB7XG4gIC8qKiBQZXJpb2RpYyBzYXZlIGludGVydmFsIGluIG1zIChkZWZhdWx0IDEwMDAwLCBtaW4gMTAwMDsgMCBkaXNhYmxlcykuICovXG4gIGludGVydmFsTXM/OiBudW1iZXI7XG4gIC8qKiBXaGVuIHNldCwgcGVyc2lzdHMgdGhlIGNhbGxiYWNrJ3MgcmV0dXJuIHZhbHVlIHVuZGVyIHRoaXMgc2luZ2xlIGtleS4gKi9cbiAga2V5Pzogc3RyaW5nO1xufVxuXG4vKiogQ2FsbGJhY2sgcGFzc2VkIHRvIHJlZ2lzdGVyQXV0b1NhdmUoKS4gKi9cbmV4cG9ydCB0eXBlIEF1dG9TYXZlQ2FsbGJhY2sgPSAoXG4gIHJlYXNvbjogc3RyaW5nLFxuKSA9PlxuICB8IFJlY29yZDxzdHJpbmcsIHVua25vd24+XG4gIHwgdW5rbm93blxuICB8IHZvaWRcbiAgfCBQcm9taXNlPFJlY29yZDxzdHJpbmcsIHVua25vd24+IHwgdW5rbm93biB8IHZvaWQ+O1xuXG5pbnRlcmZhY2UgUGlsbG93Zm9ydFN0b3JhZ2Uge1xuICBnZXQ8VCA9IHVua25vd24+KGtleTogc3RyaW5nLCBkZWZhdWx0VmFsdWU/OiBUKTogUHJvbWlzZTxUIHwgbnVsbD47XG4gIHNldDxUPihrZXk6IHN0cmluZywgdmFsdWU6IFQpOiBQcm9taXNlPFQ+O1xuICBkZWxldGUoa2V5OiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+O1xuICBvbkF1dG9TYXZlKGNhbGxiYWNrOiBBdXRvU2F2ZUNhbGxiYWNrLCBvcHRpb25zPzogQXV0b1NhdmVPcHRpb25zKTogKCkgPT4gdm9pZDtcbn1cblxuaW50ZXJmYWNlIFBpbGxvd2ZvcnRHbG9iYWwge1xuICBzdG9yYWdlPzogUGlsbG93Zm9ydFN0b3JhZ2U7XG4gIGdhbWVwYWQ/OiB7XG4gICAgc2V0Q29udHJvbHMoY29udHJvbHM6IEdhbWVwYWRDb250cm9scyB8IG51bGwpOiB2b2lkO1xuICB9O1xufVxuXG4vKipcbiAqIE1heCB0aW1lIChtcykgdG8gd2FpdCBmb3IgdGhlIHBhcmVudC1mcmFtZSBzdG9yYWdlIGJyaWRnZSBiZWZvcmUgZmFsbGluZyBiYWNrXG4gKiB0byBgbG9jYWxTdG9yYWdlYC4gUHJldmVudHMgMTVzIGZyZWV6ZXMgd2hlbiBhIGdhbWUgaXMgZW1iZWRkZWQgaW4gYW4gaWZyYW1lXG4gKiB3aXRob3V0IFBpbGxvd2ZvcnQncyBzdG9yYWdlIGhvc3QgKGUuZy4gWmlwbGluZSBTeFMgb3IgQ3Jvd2RQaXgpLlxuICovXG5jb25zdCBIT1NUX1NUT1JBR0VfVElNRU9VVF9NUyA9IDIwMDA7XG5cbi8qKiBTdG9yYWdlIGluc3RhbmNlcyB0aGF0IHRpbWVkIG91dCB3aXRoIG5vIGhvc3QgcmVzcG9uZGVyIChjaXJjdWl0IGJyZWFrZXIpLiAqL1xuY29uc3QgdGltZWRPdXRTdG9yYWdlcyA9IG5ldyBXZWFrU2V0PFBpbGxvd2ZvcnRTdG9yYWdlPigpO1xuXG5mdW5jdGlvbiBnZXRQaWxsb3dmb3J0KCk6IFBpbGxvd2ZvcnRHbG9iYWwgfCB1bmRlZmluZWQge1xuICByZXR1cm4gKGdsb2JhbFRoaXMgYXMge3BpbGxvd2ZvcnQ/OiBQaWxsb3dmb3J0R2xvYmFsfSkucGlsbG93Zm9ydDtcbn1cblxuZnVuY3Rpb24gY2FsbEhvc3RTdG9yYWdlPFQ+KFxuICBzdG9yYWdlOiBQaWxsb3dmb3J0U3RvcmFnZSxcbiAgZm46ICgpID0+IFByb21pc2U8VD4sXG4pOiBQcm9taXNlPFQ+IHtcbiAgaWYgKHRpbWVkT3V0U3RvcmFnZXMuaGFzKHN0b3JhZ2UpKSB7XG4gICAgcmV0dXJuIFByb21pc2UucmVqZWN0KG5ldyBFcnJvcignSG9zdCBzdG9yYWdlIHRpbWVkIG91dCcpKTtcbiAgfVxuICByZXR1cm4gbmV3IFByb21pc2U8VD4oKHJlc29sdmUsIHJlamVjdCkgPT4ge1xuICAgIGxldCBzZXR0bGVkID0gZmFsc2U7XG4gICAgY29uc3QgdGltZXIgPSBzZXRUaW1lb3V0KCgpID0+IHtcbiAgICAgIGlmIChzZXR0bGVkKSByZXR1cm47XG4gICAgICBzZXR0bGVkID0gdHJ1ZTtcbiAgICAgIHRpbWVkT3V0U3RvcmFnZXMuYWRkKHN0b3JhZ2UpO1xuICAgICAgY29uc29sZS53YXJuKFxuICAgICAgICAnW3dlYi1raXRdIGhvc3Qgc3RvcmFnZSB0aW1lZCBvdXQ7IGZhbGxpbmcgYmFjayB0byBsb2NhbFN0b3JhZ2UgZm9yIHRoaXMgc2Vzc2lvbi4nLFxuICAgICAgKTtcbiAgICAgIHJlamVjdChuZXcgRXJyb3IoJ0hvc3Qgc3RvcmFnZSB0aW1lZCBvdXQnKSk7XG4gICAgfSwgSE9TVF9TVE9SQUdFX1RJTUVPVVRfTVMpO1xuXG4gICAgUHJvbWlzZS5yZXNvbHZlKClcbiAgICAgIC50aGVuKGZuKVxuICAgICAgLnRoZW4oXG4gICAgICAgICh2YWx1ZSkgPT4ge1xuICAgICAgICAgIGNsZWFyVGltZW91dCh0aW1lcik7XG4gICAgICAgICAgaWYgKCFzZXR0bGVkKSB7XG4gICAgICAgICAgICBzZXR0bGVkID0gdHJ1ZTtcbiAgICAgICAgICAgIHJlc29sdmUodmFsdWUpO1xuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICAgKGVycikgPT4ge1xuICAgICAgICAgIGNsZWFyVGltZW91dCh0aW1lcik7XG4gICAgICAgICAgaWYgKCFzZXR0bGVkKSB7XG4gICAgICAgICAgICBzZXR0bGVkID0gdHJ1ZTtcbiAgICAgICAgICAgIHJlamVjdChlcnIpO1xuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICk7XG4gIH0pO1xufVxuXG5mdW5jdGlvbiByZWFkTG9jYWxTdG9yYWdlPFQ+KGtleTogc3RyaW5nLCBkZWZhdWx0VmFsdWU6IFQpOiBUIHtcbiAgdHJ5IHtcbiAgICBjb25zdCByYXcgPSBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8uZ2V0SXRlbShrZXkpO1xuICAgIGlmIChyYXcgPT09IG51bGwgfHwgcmF3ID09PSB1bmRlZmluZWQpIHJldHVybiBkZWZhdWx0VmFsdWU7XG4gICAgcmV0dXJuIEpTT04ucGFyc2UocmF3KSBhcyBUO1xuICB9IGNhdGNoIHtcbiAgICByZXR1cm4gZGVmYXVsdFZhbHVlO1xuICB9XG59XG5cbmZ1bmN0aW9uIHdyaXRlTG9jYWxTdG9yYWdlKGtleTogc3RyaW5nLCB2YWx1ZTogdW5rbm93bik6IHZvaWQge1xuICB0cnkge1xuICAgIGlmICh2YWx1ZSA9PT0gdW5kZWZpbmVkKSB7XG4gICAgICBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8ucmVtb3ZlSXRlbShrZXkpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cbiAgICBjb25zdCBzZXJpYWxpemVkID0gSlNPTi5zdHJpbmdpZnkodmFsdWUpO1xuICAgIGlmIChzZXJpYWxpemVkICE9PSB1bmRlZmluZWQpIHtcbiAgICAgIGdsb2JhbFRoaXMubG9jYWxTdG9yYWdlPy5zZXRJdGVtKGtleSwgc2VyaWFsaXplZCk7XG4gICAgfVxuICB9IGNhdGNoIHtcbiAgICAvLyBPcGFxdWUgYmxvYjogaWZyYW1lcyBhbmQgcXVvdGEgZXJyb3JzIHRocm93OyBpZ25vcmUgc2FmZWx5LlxuICB9XG59XG5cbi8qKlxuICogUmVhZHMgcGVyc2lzdGVkIEpTT04gZm9yIGBrZXlgLCBmYWxsaW5nIGJhY2sgdG8gYGxvY2FsU3RvcmFnZWAgYW5kIHRoZW5cbiAqIGBkZWZhdWx0VmFsdWVgIHdoZW4gbWlzc2luZyBvciB1bnJlYWRhYmxlLlxuICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gbG9hZFN0YXRlPFQ+KGtleTogc3RyaW5nLCBkZWZhdWx0VmFsdWU6IFQpOiBQcm9taXNlPFQ+IHtcbiAgY29uc3Qgc3RvcmFnZSA9IGdldFBpbGxvd2ZvcnQoKT8uc3RvcmFnZTtcbiAgaWYgKHN0b3JhZ2U/LmdldCkge1xuICAgIHRyeSB7XG4gICAgICBjb25zdCB2YWx1ZSA9IGF3YWl0IGNhbGxIb3N0U3RvcmFnZShzdG9yYWdlLCAoKSA9PlxuICAgICAgICBzdG9yYWdlLmdldDxUPihrZXksIGRlZmF1bHRWYWx1ZSksXG4gICAgICApO1xuICAgICAgcmV0dXJuIHZhbHVlID09PSBudWxsIHx8IHZhbHVlID09PSB1bmRlZmluZWQgPyBkZWZhdWx0VmFsdWUgOiB2YWx1ZTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIEZhbGwgdGhyb3VnaCB0byBsb2NhbFN0b3JhZ2UgZmFsbGJhY2suXG4gICAgfVxuICB9XG4gIHJldHVybiByZWFkTG9jYWxTdG9yYWdlKGtleSwgZGVmYXVsdFZhbHVlKTtcbn1cblxuLyoqXG4gKiBQZXJzaXN0cyBKU09OLXNlcmlhbGl6YWJsZSBgdmFsdWVgIHVuZGVyIGBrZXlgIHZpYSBwbGF0Zm9ybSBzdG9yYWdlLCBmYWxsaW5nXG4gKiBiYWNrIHRvIGBsb2NhbFN0b3JhZ2VgLiBOZXZlciB0aHJvd3Mgb24gc3RvcmFnZSB1bmF2YWlsYWJpbGl0eS5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHNhdmVTdGF0ZTxUPihrZXk6IHN0cmluZywgdmFsdWU6IFQpOiBQcm9taXNlPFQ+IHtcbiAgY29uc3Qgc3RvcmFnZSA9IGdldFBpbGxvd2ZvcnQoKT8uc3RvcmFnZTtcbiAgaWYgKHN0b3JhZ2U/LnNldCkge1xuICAgIHRyeSB7XG4gICAgICByZXR1cm4gYXdhaXQgY2FsbEhvc3RTdG9yYWdlKHN0b3JhZ2UsICgpID0+IHN0b3JhZ2Uuc2V0KGtleSwgdmFsdWUpKTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIEZhbGwgdGhyb3VnaCB0byBsb2NhbFN0b3JhZ2UgZmFsbGJhY2suXG4gICAgfVxuICB9XG4gIHdyaXRlTG9jYWxTdG9yYWdlKGtleSwgdmFsdWUpO1xuICByZXR1cm4gdmFsdWU7XG59XG5cbi8qKiBEZWxldGVzIGBrZXlgIGZyb20gcGxhdGZvcm0gc3RvcmFnZSAob3IgYGxvY2FsU3RvcmFnZWAgZmFsbGJhY2spLiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGRlbGV0ZVN0YXRlKGtleTogc3RyaW5nKTogUHJvbWlzZTx2b2lkPiB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5kZWxldGUpIHtcbiAgICB0cnkge1xuICAgICAgYXdhaXQgY2FsbEhvc3RTdG9yYWdlKHN0b3JhZ2UsICgpID0+IHN0b3JhZ2UuZGVsZXRlKGtleSkpO1xuICAgICAgcmV0dXJuO1xuICAgIH0gY2F0Y2gge1xuICAgICAgLy8gRmFsbCB0aHJvdWdoIHRvIGxvY2FsU3RvcmFnZSBmYWxsYmFjay5cbiAgICB9XG4gIH1cbiAgdHJ5IHtcbiAgICBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8ucmVtb3ZlSXRlbShrZXkpO1xuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgaW4gb3BhcXVlIGlmcmFtZXMuXG4gIH1cbn1cblxuZnVuY3Rpb24gbWlycm9yQXV0b1NhdmVUb0xvY2FsU3RvcmFnZShcbiAgZGF0YTogdW5rbm93bixcbiAgb3B0aW9uczogQXV0b1NhdmVPcHRpb25zLFxuKTogdm9pZCB7XG4gIGlmIChkYXRhID09PSB1bmRlZmluZWQgfHwgZGF0YSA9PT0gbnVsbCkgcmV0dXJuO1xuICBpZiAob3B0aW9ucy5rZXkpIHtcbiAgICB3cml0ZUxvY2FsU3RvcmFnZShvcHRpb25zLmtleSwgZGF0YSk7XG4gIH0gZWxzZSBpZiAodHlwZW9mIGRhdGEgPT09ICdvYmplY3QnICYmICFBcnJheS5pc0FycmF5KGRhdGEpKSB7XG4gICAgZm9yIChjb25zdCBbaywgdl0gb2YgT2JqZWN0LmVudHJpZXMoZGF0YSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPikpIHtcbiAgICAgIGlmICh2ICE9PSB1bmRlZmluZWQpIHdyaXRlTG9jYWxTdG9yYWdlKGssIHYpO1xuICAgIH1cbiAgfVxufVxuXG5hc3luYyBmdW5jdGlvbiBwZXJzaXN0QXV0b1NhdmVSZXN1bHQoXG4gIGRhdGE6IHVua25vd24sXG4gIG9wdGlvbnM6IEF1dG9TYXZlT3B0aW9ucyxcbik6IFByb21pc2U8dm9pZD4ge1xuICBpZiAoZGF0YSA9PT0gdW5kZWZpbmVkIHx8IGRhdGEgPT09IG51bGwpIHJldHVybjtcbiAgaWYgKG9wdGlvbnMua2V5KSB7XG4gICAgYXdhaXQgc2F2ZVN0YXRlKG9wdGlvbnMua2V5LCBkYXRhKTtcbiAgfSBlbHNlIGlmICh0eXBlb2YgZGF0YSA9PT0gJ29iamVjdCcgJiYgIUFycmF5LmlzQXJyYXkoZGF0YSkpIHtcbiAgICBhd2FpdCBQcm9taXNlLmFsbChcbiAgICAgIE9iamVjdC5lbnRyaWVzKGRhdGEgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4pXG4gICAgICAgIC5maWx0ZXIoKFssIHZdKSA9PiB2ICE9PSB1bmRlZmluZWQpXG4gICAgICAgIC5tYXAoKFtrLCB2XSkgPT4gc2F2ZVN0YXRlKGssIHYpKSxcbiAgICApO1xuICB9XG59XG5cbi8qKlxuICogUmVnaXN0ZXJzIGFuIGF1dG8tc2F2ZSBjYWxsYmFjayB1c2luZyBgcGlsbG93Zm9ydC5zdG9yYWdlLm9uQXV0b1NhdmVgIHdoZW5cbiAqIGF2YWlsYWJsZSwgb3IgZmFsbHMgYmFjayB0byBgdmlzaWJpbGl0eWNoYW5nZWAsIGBwYWdlaGlkZWAsIGFuZCBhIHBlcmlvZGljXG4gKiB0aW1lciB3cml0aW5nIHRocm91Z2ggYHNhdmVTdGF0ZWAuIFJldHVybnMgYHVuc3Vic2NyaWJlKClgLlxuICovXG5leHBvcnQgZnVuY3Rpb24gcmVnaXN0ZXJBdXRvU2F2ZShcbiAgY2FsbGJhY2s6IEF1dG9TYXZlQ2FsbGJhY2ssXG4gIG9wdGlvbnM6IEF1dG9TYXZlT3B0aW9ucyA9IHt9LFxuKTogKCkgPT4gdm9pZCB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5vbkF1dG9TYXZlICYmICF0aW1lZE91dFN0b3JhZ2VzLmhhcyhzdG9yYWdlKSkge1xuICAgIHJldHVybiBzdG9yYWdlLm9uQXV0b1NhdmUoYXN5bmMgKHJlYXNvbikgPT4ge1xuICAgICAgY29uc3QgZGF0YSA9IGF3YWl0IGNhbGxiYWNrKHJlYXNvbik7XG4gICAgICBpZiAodGltZWRPdXRTdG9yYWdlcy5oYXMoc3RvcmFnZSkpIHtcbiAgICAgICAgYXdhaXQgcGVyc2lzdEF1dG9TYXZlUmVzdWx0KGRhdGEsIG9wdGlvbnMpO1xuICAgICAgICByZXR1cm4gdW5kZWZpbmVkO1xuICAgICAgfVxuICAgICAgLy8gTWlycm9yIHRvIGxvY2FsU3RvcmFnZSAoY2F1Z2h0IG5vLW9wIGluIHJlYWwgUGlsbG93Zm9ydCBnYW1lIGlmcmFtZXMpXG4gICAgICAvLyBzbyBob3N0bGVzcyBpZnJhbWVzIHN0aWxsIHBlcnNpc3QgaWYgbm8gZWFybGllciByZWFkIHRpbWVkIG91dCwgd2hpbGVcbiAgICAgIC8vIHJldHVybmluZyBgZGF0YWAgcHJlc2VydmVzIHN0b3JhZ2UuanMncyBzZXRCYXRjaCArIGZsdXNoSW1tZWRpYXRlLlxuICAgICAgbWlycm9yQXV0b1NhdmVUb0xvY2FsU3RvcmFnZShkYXRhLCBvcHRpb25zKTtcbiAgICAgIHJldHVybiBkYXRhO1xuICAgIH0sIG9wdGlvbnMpO1xuICB9XG5cbiAgbGV0IGRpc3Bvc2VkID0gZmFsc2U7XG4gIGNvbnN0IHJ1biA9IGFzeW5jIChyZWFzb246IHN0cmluZykgPT4ge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuO1xuICAgIHRyeSB7XG4gICAgICBjb25zdCBkYXRhID0gYXdhaXQgY2FsbGJhY2socmVhc29uKTtcbiAgICAgIGF3YWl0IHBlcnNpc3RBdXRvU2F2ZVJlc3VsdChkYXRhLCBvcHRpb25zKTtcbiAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgY29uc29sZS5lcnJvcignW3dlYi1raXRdIGF1dG8tc2F2ZTonLCBlcnJvcik7XG4gICAgfVxuICB9O1xuXG4gIGNvbnN0IGFib3J0ID0gbmV3IEFib3J0Q29udHJvbGxlcigpO1xuICBjb25zdCBsaXN0ZW5lck9wdHMgPSB7c2lnbmFsOiBhYm9ydC5zaWduYWx9O1xuICBjb25zdCBkb2MgPSAoZ2xvYmFsVGhpcyBhcyB7ZG9jdW1lbnQ/OiBEb2N1bWVudH0pLmRvY3VtZW50O1xuICBjb25zdCB3aW4gPSAoZ2xvYmFsVGhpcyBhcyB7d2luZG93PzogV2luZG93fSkud2luZG93O1xuICBkb2M/LmFkZEV2ZW50TGlzdGVuZXIoXG4gICAgJ3Zpc2liaWxpdHljaGFuZ2UnLFxuICAgICgpID0+IHtcbiAgICAgIGlmIChkb2M/LnZpc2liaWxpdHlTdGF0ZSA9PT0gJ2hpZGRlbicpIHZvaWQgcnVuKCd2aXNpYmlsaXR5Y2hhbmdlJyk7XG4gICAgfSxcbiAgICBsaXN0ZW5lck9wdHMsXG4gICk7XG4gIHdpbj8uYWRkRXZlbnRMaXN0ZW5lcigncGFnZWhpZGUnLCAoKSA9PiB2b2lkIHJ1bigncGFnZWhpZGUnKSwgbGlzdGVuZXJPcHRzKTtcblxuICBjb25zdCByYXdJbnRlcnZhbCA9IG9wdGlvbnMuaW50ZXJ2YWxNcyA/PyAxMDAwMDtcbiAgbGV0IHRpbWVyOiBSZXR1cm5UeXBlPHR5cGVvZiBzZXRJbnRlcnZhbD4gfCBudWxsID0gbnVsbDtcbiAgaWYgKE51bWJlci5pc0Zpbml0ZShyYXdJbnRlcnZhbCkgJiYgcmF3SW50ZXJ2YWwgPiAwKSB7XG4gICAgY29uc3QgY2xhbXBlZE1zID0gTWF0aC5tYXgoMTAwMCwgcmF3SW50ZXJ2YWwpO1xuICAgIHRpbWVyID0gc2V0SW50ZXJ2YWwoKCkgPT4gdm9pZCBydW4oJ2ludGVydmFsJyksIGNsYW1wZWRNcyk7XG4gIH1cblxuICByZXR1cm4gKCkgPT4ge1xuICAgIGRpc3Bvc2VkID0gdHJ1ZTtcbiAgICBhYm9ydC5hYm9ydCgpO1xuICAgIGlmICh0aW1lciAhPT0gbnVsbCkgY2xlYXJJbnRlcnZhbCh0aW1lcik7XG4gIH07XG59XG5cbi8qKlxuICogU2hvd3Mgb3IgdXBkYXRlcyB0b3VjaCBjb250cm9scyBvbiBwaG9uZXMsIG9yIGhpZGVzIHRoZW0gd2hlbiBgbnVsbGAuXG4gKiBTYWZlIG5vLW9wIHdoZW4gdGhlIHRvdWNoLWdhbWVwYWQgc2NyaXB0IGlzIG5vdCBsb2FkZWQuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBzZXRUb3VjaENvbnRyb2xzKGNvbnRyb2xzOiBHYW1lcGFkQ29udHJvbHMgfCBudWxsKTogdm9pZCB7XG4gIHRyeSB7XG4gICAgKFxuICAgICAgZ2xvYmFsVGhpcyBhcyB7cGlsbG93Zm9ydD86IFBpbGxvd2ZvcnRHbG9iYWx9XG4gICAgKS5waWxsb3dmb3J0Py5nYW1lcGFkPy5zZXRDb250cm9scyhjb250cm9scyk7XG4gIH0gY2F0Y2gge1xuICAgIC8vIElnbm9yZSBpZiB0b3VjaC1nYW1lcGFkIGhvc3Qgc2NyaXB0IGlzIHVuYXZhaWxhYmxlLlxuICB9XG59XG4iLCAiLyoqXG4gKiBAZmlsZW92ZXJ2aWV3IEVuZ2luZS1hZ25vc3RpYyBXZWIgQXVkaW8gcGx1bWJpbmcgZm9yIFBpbGxvd2ZvcnQgV2ViIGdhbWVzLlxuICpcbiAqIEhhbmRsZXMgZmlyc3QtZ2VzdHVyZSBBdWRpb0NvbnRleHQgdW5sb2NrLCBpZnJhbWUtc2FmZSBgZmV0Y2goc3RyaW5nKWAgYXVkaW9cbiAqIGxvYWRpbmcsIGxvb3BpbmcgQkdNIHdpdGggY3Jvc3NmYWRlL3N0b3AsIHJhdGUtbGltaXRlZCBvbmUtc2hvdCBTRlgsIHZvbHVtZVxuICogYnVzZXMsIGFuZCBvcHRpb25hbCBtdXRlIHBlcnNpc3RlbmNlLiBDb250YWlucyBubyBwcmVzZXQgc291bmRzOyBleHBvc2VzXG4gKiBgY29udGV4dGAgYW5kIGBzZnhHYWluYC9gYmdtR2FpbmAgc28gZ2FtZXMgd2l0aCBjdXN0b20gV2ViIEF1ZGlvIHN5bnRocyBjYW5cbiAqIGNvbm5lY3QgaW50byB0aGUgc2FtZSB1bmxvY2tlZCwgbXV0ZS1hd2FyZSBidXMuXG4gKi9cblxuaW1wb3J0IHtsb2FkU3RhdGUsIHNhdmVTdGF0ZX0gZnJvbSAnQHBpbGxvd2ZvcnQvd2ViLWtpdC9wbGF0Zm9ybSc7XG5cbi8qKiBPcHRpb25zIGZvciBjcmVhdGVBdWRpbygpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBBdWRpb09wdGlvbnMge1xuICAvKiogSW5pdGlhbCBCR00gYnVzIGdhaW4gaW4gWzAsIDFdLiBEZWZhdWx0IDAuNS4gKi9cbiAgYmdtVm9sdW1lPzogbnVtYmVyO1xuICAvKiogSW5pdGlhbCBTRlggYnVzIGdhaW4gaW4gWzAsIDFdLiBEZWZhdWx0IDAuOC4gKi9cbiAgc2Z4Vm9sdW1lPzogbnVtYmVyO1xuICAvKiogSW5pdGlhbCBtdXRlIHN0YXRlIChvdmVycmlkZGVuIGlmIGBtdXRlU3RvcmFnZUtleWAgaGFzIGEgc2F2ZWQgdmFsdWUpLiAqL1xuICBtdXRlZD86IGJvb2xlYW47XG4gIC8qKiBXaGVuIHNldCwgbG9hZHMgYW5kIHBlcnNpc3RzIHRoZSBtdXRlIGJvb2xlYW4gdW5kZXIgdGhpcyBzdG9yYWdlIGtleS4gKi9cbiAgbXV0ZVN0b3JhZ2VLZXk/OiBzdHJpbmc7XG4gIC8qKiBEZWZhdWx0IG1pbmltdW0gbXMgYmV0d2VlbiBpZGVudGljYWwgU0ZYIHBsYXlzLiBEZWZhdWx0IDQwLiAqL1xuICBkZWZhdWx0U2Z4TWluR2FwTXM/OiBudW1iZXI7XG4gIC8qKiBUZXN0IGhvb2sgZm9yIHN1cHBseWluZyBhIGZha2UgQXVkaW9Db250ZXh0LiAqL1xuICBjcmVhdGVDb250ZXh0PzogKCkgPT4gQXVkaW9Db250ZXh0O1xuICAvKiogVGVzdCBob29rIGZvciB0aGUgbW9ub3RvbmljIGNsb2NrIChtcykuIERlZmF1bHRzIHRvIGBwZXJmb3JtYW5jZS5ub3dgLiAqL1xuICBub3c/OiAoKSA9PiBudW1iZXI7XG59XG5cbi8qKiBPcHRpb25zIGZvciBwbGF5QmdtKCkuICovXG5leHBvcnQgaW50ZXJmYWNlIEJnbVBsYXlPcHRpb25zIHtcbiAgbG9vcD86IGJvb2xlYW47XG4gIC8qKiBQZXItdHJhY2sgZ2FpbiBtdWx0aXBsaWVyIGluIFswLCAxXS4gRGVmYXVsdCAxLiAqL1xuICB2b2x1bWU/OiBudW1iZXI7XG4gIC8qKiBPcHRpb25hbCBmYWRlLWluL291dCBkdXJhdGlvbiBpbiBtcy4gRGVmYXVsdCAwLiAqL1xuICBmYWRlTXM/OiBudW1iZXI7XG59XG5cbi8qKiBPcHRpb25zIGZvciBwbGF5U2Z4KCkuICovXG5leHBvcnQgaW50ZXJmYWNlIFNmeFBsYXlPcHRpb25zIHtcbiAgLyoqIFBlci1wbGF5IGdhaW4gbXVsdGlwbGllciBpbiBbMCwgMV0uIERlZmF1bHQgMS4gKi9cbiAgdm9sdW1lPzogbnVtYmVyO1xuICAvKiogQmFzZSBwbGF5YmFjayByYXRlLiBEZWZhdWx0IDEuICovXG4gIHJhdGU/OiBudW1iZXI7XG4gIC8qKiBSYW5kb20gXHUwMEIxIHBsYXliYWNrIHJhdGUgc3ByZWFkIChlLmcuIDAuMDggXHUyMTkyIFtyYXRlLTAuMDgsIHJhdGUrMC4wOF0pLiAqL1xuICBqaXR0ZXI/OiBudW1iZXI7XG4gIC8qKiBNaW5pbXVtIG1zIGJldHdlZW4gcGxheXMgb2YgdGhlIHNhbWUga2V5LiBEZWZhdWx0cyB0byBgZGVmYXVsdFNmeE1pbkdhcE1zYC4gKi9cbiAgbWluR2FwTXM/OiBudW1iZXI7XG59XG5cbi8qKiBIYW5kbGUgcmV0dXJuZWQgYnkgY3JlYXRlQXVkaW8oKS4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgQXVkaW9NYW5hZ2VyIHtcbiAgLyoqIFVubG9ja2VkIEF1ZGlvQ29udGV4dCAobnVsbCBiZWZvcmUgZmlyc3QgdW5sb2NrIG9yIHdoZW4gdW5zdXBwb3J0ZWQpLiAqL1xuICByZWFkb25seSBjb250ZXh0OiBBdWRpb0NvbnRleHQgfCBudWxsO1xuICAvKiogQkdNIGdhaW4gYnVzIGZvciBjdXN0b20gcm91dGluZy4gKi9cbiAgcmVhZG9ubHkgYmdtR2FpbjogR2Fpbk5vZGUgfCBudWxsO1xuICAvKiogU0ZYIGdhaW4gYnVzIGZvciBjdXN0b20gV2ViIEF1ZGlvIHN5bnRocy4gKi9cbiAgcmVhZG9ubHkgc2Z4R2FpbjogR2Fpbk5vZGUgfCBudWxsO1xuICAvKiogTGF6aWx5IGNyZWF0ZXMgYW5kIHJlc3VtZXMgdGhlIEF1ZGlvQ29udGV4dDsgc2FmZSB0byBjYWxsIHJlcGVhdGVkbHkuICovXG4gIHVubG9jaygpOiBQcm9taXNlPHZvaWQ+O1xuICAvKiogUHJlbG9hZHMgbmFtZWQgYXVkaW8gVVJMcyBpbiBwYXJhbGxlbDsgbmV2ZXIgcmVqZWN0cyBvbiBtaXNzaW5nIGZpbGVzLiAqL1xuICBsb2FkKFxuICAgIHRyYWNrczogUmVjb3JkPHN0cmluZywgc3RyaW5nIHwgVVJMPixcbiAgKTogUHJvbWlzZTx7bG9hZGVkOiBzdHJpbmdbXTsgZmFpbGVkOiBzdHJpbmdbXX0+O1xuICAvKiogUGxheXMgYSBwcmVsb2FkZWQga2V5IG9yIFVSTCBhcyBsb29waW5nIEJHTS4gKi9cbiAgcGxheUJnbShrZXlPclVybDogc3RyaW5nLCBvcHRpb25zPzogQmdtUGxheU9wdGlvbnMpOiB2b2lkO1xuICAvKiogU3RvcHMgYWN0aXZlIEJHTSAod2l0aCBvcHRpb25hbCBmYWRlLW91dCBpbiBtcykuICovXG4gIHN0b3BCZ20oZmFkZU1zPzogbnVtYmVyKTogdm9pZDtcbiAgLyoqIFBsYXlzIGEgcHJlbG9hZGVkIGtleSBvciBVUkwgYXMgYSBvbmUtc2hvdCBTRlguICovXG4gIHBsYXlTZngoa2V5T3JVcmw6IHN0cmluZywgb3B0aW9ucz86IFNmeFBsYXlPcHRpb25zKTogdm9pZDtcbiAgc2V0TXV0ZWQobXV0ZWQ6IGJvb2xlYW4pOiB2b2lkO1xuICB0b2dnbGVNdXRlKCk6IGJvb2xlYW47XG4gIGlzTXV0ZWQoKTogYm9vbGVhbjtcbiAgc2V0QmdtVm9sdW1lKHZvbHVtZTogbnVtYmVyKTogdm9pZDtcbiAgc2V0U2Z4Vm9sdW1lKHZvbHVtZTogbnVtYmVyKTogdm9pZDtcbiAgLyoqIFN0b3BzIGF1ZGlvLCByZW1vdmVzIGdlc3R1cmUgbGlzdGVuZXJzLCBhbmQgY2xvc2VzIHRoZSBBdWRpb0NvbnRleHQuICovXG4gIGRpc3Bvc2UoKTogdm9pZDtcbn1cblxuZnVuY3Rpb24gY2xhbXAwMSh2OiBudW1iZXIpOiBudW1iZXIge1xuICByZXR1cm4gTnVtYmVyLmlzRmluaXRlKHYpID8gTWF0aC5taW4oMSwgTWF0aC5tYXgoMCwgdikpIDogMDtcbn1cblxuYXN5bmMgZnVuY3Rpb24gcmVhZFNhdmVkTXV0ZShrZXk6IHN0cmluZyk6IFByb21pc2U8Ym9vbGVhbiB8IG51bGw+IHtcbiAgY29uc3QgdmFsID0gYXdhaXQgbG9hZFN0YXRlPGJvb2xlYW4gfCBudWxsPihrZXksIG51bGwpO1xuICByZXR1cm4gdHlwZW9mIHZhbCA9PT0gJ2Jvb2xlYW4nID8gdmFsIDogbnVsbDtcbn1cblxuZnVuY3Rpb24gd3JpdGVTYXZlZE11dGUoa2V5OiBzdHJpbmcsIG11dGVkOiBib29sZWFuKTogdm9pZCB7XG4gIHZvaWQgc2F2ZVN0YXRlKGtleSwgbXV0ZWQpO1xufVxuXG4vKiogQ3JlYXRlcyBhbiBlbmdpbmUtYWdub3N0aWMgV2ViIEF1ZGlvIG1hbmFnZXIgd2l0aCBhdXRvbWF0aWMgZ2VzdHVyZSB1bmxvY2suICovXG5leHBvcnQgZnVuY3Rpb24gY3JlYXRlQXVkaW8ob3B0aW9uczogQXVkaW9PcHRpb25zID0ge30pOiBBdWRpb01hbmFnZXIge1xuICBsZXQgYmdtVm9sdW1lID0gY2xhbXAwMShvcHRpb25zLmJnbVZvbHVtZSA/PyAwLjUpO1xuICBsZXQgc2Z4Vm9sdW1lID0gY2xhbXAwMShvcHRpb25zLnNmeFZvbHVtZSA/PyAwLjgpO1xuICBsZXQgbXV0ZWQgPSBCb29sZWFuKG9wdGlvbnMubXV0ZWQgPz8gZmFsc2UpO1xuICBjb25zdCBtdXRlU3RvcmFnZUtleSA9IG9wdGlvbnMubXV0ZVN0b3JhZ2VLZXk7XG4gIGNvbnN0IGRlZmF1bHRTZnhNaW5HYXBNcyA9IE1hdGgubWF4KDAsIG9wdGlvbnMuZGVmYXVsdFNmeE1pbkdhcE1zID8/IDQwKTtcbiAgY29uc3Qgbm93ID0gb3B0aW9ucy5ub3cgPz8gKCgpID0+IHBlcmZvcm1hbmNlLm5vdygpKTtcblxuICBsZXQgY3R4OiBBdWRpb0NvbnRleHQgfCBudWxsID0gbnVsbDtcbiAgbGV0IG1hc3RlckdhaW46IEdhaW5Ob2RlIHwgbnVsbCA9IG51bGw7XG4gIGxldCBiZ21HYWluOiBHYWluTm9kZSB8IG51bGwgPSBudWxsO1xuICBsZXQgc2Z4R2FpbjogR2Fpbk5vZGUgfCBudWxsID0gbnVsbDtcbiAgbGV0IGRpc3Bvc2VkID0gZmFsc2U7XG4gIGxldCBtdXRlRXhwbGljaXRseVNldCA9IGZhbHNlO1xuXG4gIGNvbnN0IHJhd0J5dGVzID0gbmV3IE1hcDxzdHJpbmcsIEFycmF5QnVmZmVyPigpO1xuICBjb25zdCBkZWNvZGVkID0gbmV3IE1hcDxzdHJpbmcsIEF1ZGlvQnVmZmVyPigpO1xuICBjb25zdCBwZW5kaW5nTG9hZHMgPSBuZXcgTWFwPHN0cmluZywgUHJvbWlzZTx2b2lkPj4oKTtcbiAgY29uc3QgcmVnaXN0ZXJlZEtleXMgPSBuZXcgU2V0PHN0cmluZz4oKTtcbiAgY29uc3QgcGVuZGluZ0RlY29kZXMgPSBuZXcgTWFwPHN0cmluZywgUHJvbWlzZTxBdWRpb0J1ZmZlciB8IG51bGw+PigpO1xuICBjb25zdCBsYXN0U2Z4QXQgPSBuZXcgTWFwPHN0cmluZywgbnVtYmVyPigpO1xuXG4gIGxldCBjdXJyZW50QmdtOiB7XG4gICAga2V5OiBzdHJpbmc7XG4gICAgc291cmNlOiBBdWRpb0J1ZmZlclNvdXJjZU5vZGU7XG4gICAgZ2FpbjogR2Fpbk5vZGU7XG4gIH0gfCBudWxsID0gbnVsbDtcbiAgbGV0IHBlbmRpbmdCZ206IHtrZXk6IHN0cmluZzsgb3B0czogQmdtUGxheU9wdGlvbnN9IHwgbnVsbCA9IG51bGw7XG4gIGxldCBsb2FkaW5nQmdtS2V5OiBzdHJpbmcgfCBudWxsID0gbnVsbDtcbiAgbGV0IGJnbUdlbmVyYXRpb24gPSAwO1xuXG4gIGlmIChtdXRlU3RvcmFnZUtleSkge1xuICAgIHZvaWQgcmVhZFNhdmVkTXV0ZShtdXRlU3RvcmFnZUtleSkudGhlbigoc2F2ZWQpID0+IHtcbiAgICAgIGlmICghZGlzcG9zZWQgJiYgIW11dGVFeHBsaWNpdGx5U2V0ICYmIHNhdmVkICE9PSBudWxsKSB7XG4gICAgICAgIG11dGVkID0gc2F2ZWQ7XG4gICAgICAgIHN5bmNHYWlucygpO1xuICAgICAgfVxuICAgIH0pO1xuICB9XG5cbiAgZnVuY3Rpb24gc3luY0dhaW5zKCk6IHZvaWQge1xuICAgIGlmIChtYXN0ZXJHYWluKSBtYXN0ZXJHYWluLmdhaW4udmFsdWUgPSBtdXRlZCA/IDAgOiAxO1xuICAgIGlmIChiZ21HYWluKSBiZ21HYWluLmdhaW4udmFsdWUgPSBiZ21Wb2x1bWU7XG4gICAgaWYgKHNmeEdhaW4pIHNmeEdhaW4uZ2Fpbi52YWx1ZSA9IHNmeFZvbHVtZTtcbiAgfVxuXG4gIGZ1bmN0aW9uIGVuc3VyZUNvbnRleHQoKTogQXVkaW9Db250ZXh0IHwgbnVsbCB7XG4gICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICBpZiAoY3R4KSByZXR1cm4gY3R4O1xuICAgIGNvbnN0IGN0b3IgPVxuICAgICAgb3B0aW9ucy5jcmVhdGVDb250ZXh0ID8/XG4gICAgICAoKCkgPT4ge1xuICAgICAgICBjb25zdCBBdWRpb0N0eCA9XG4gICAgICAgICAgZ2xvYmFsVGhpcy5BdWRpb0NvbnRleHQgPz9cbiAgICAgICAgICAoZ2xvYmFsVGhpcyBhcyB7d2Via2l0QXVkaW9Db250ZXh0PzogdHlwZW9mIEF1ZGlvQ29udGV4dH0pXG4gICAgICAgICAgICAud2Via2l0QXVkaW9Db250ZXh0O1xuICAgICAgICBpZiAoIUF1ZGlvQ3R4KSB0aHJvdyBuZXcgRXJyb3IoJ0F1ZGlvQ29udGV4dCB1bmF2YWlsYWJsZScpO1xuICAgICAgICByZXR1cm4gbmV3IEF1ZGlvQ3R4KCk7XG4gICAgICB9KTtcbiAgICB0cnkge1xuICAgICAgY3R4ID0gY3RvcigpO1xuICAgICAgbWFzdGVyR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBiZ21HYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIHNmeEdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgYmdtR2Fpbi5jb25uZWN0KG1hc3RlckdhaW4pO1xuICAgICAgc2Z4R2Fpbi5jb25uZWN0KG1hc3RlckdhaW4pO1xuICAgICAgbWFzdGVyR2Fpbi5jb25uZWN0KGN0eC5kZXN0aW5hdGlvbik7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICAgIHJldHVybiBjdHg7XG4gICAgfSBjYXRjaCB7XG4gICAgICBjdHggPSBudWxsO1xuICAgICAgcmV0dXJuIG51bGw7XG4gICAgfVxuICB9XG5cbiAgYXN5bmMgZnVuY3Rpb24gZmV0Y2hCeXRlcyh1cmw6IHN0cmluZyB8IFVSTCk6IFByb21pc2U8QXJyYXlCdWZmZXIgfCBudWxsPiB7XG4gICAgdHJ5IHtcbiAgICAgIC8vIFBsYWluIHN0cmluZyBmZXRjaCgpIHdvcmtzIGluc2lkZSB0aGUgYmxvYjogcHJldmlldyBpZnJhbWUgYnJpZGdlLlxuICAgICAgY29uc3QgcmVzID0gYXdhaXQgZmV0Y2goU3RyaW5nKHVybCkpO1xuICAgICAgaWYgKCFyZXMub2spIHJldHVybiBudWxsO1xuICAgICAgcmV0dXJuIGF3YWl0IHJlcy5hcnJheUJ1ZmZlcigpO1xuICAgIH0gY2F0Y2gge1xuICAgICAgcmV0dXJuIG51bGw7XG4gICAgfVxuICB9XG5cbiAgYXN5bmMgZnVuY3Rpb24gcmVzb2x2ZUJ1ZmZlcihrZXlPclVybDogc3RyaW5nKTogUHJvbWlzZTxBdWRpb0J1ZmZlciB8IG51bGw+IHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybiBudWxsO1xuICAgIGNvbnN0IGNhY2hlZCA9IGRlY29kZWQuZ2V0KGtleU9yVXJsKTtcbiAgICBpZiAoY2FjaGVkKSByZXR1cm4gY2FjaGVkO1xuICAgIGNvbnN0IGluZmxpZ2h0ID0gcGVuZGluZ0RlY29kZXMuZ2V0KGtleU9yVXJsKTtcbiAgICBpZiAoaW5mbGlnaHQpIHJldHVybiBpbmZsaWdodDtcblxuICAgIGNvbnN0IHRhc2sgPSAoYXN5bmMgKCkgPT4ge1xuICAgICAgdHJ5IHtcbiAgICAgICAgY29uc3QgcGVuZGluZ0xvYWQgPSBwZW5kaW5nTG9hZHMuZ2V0KGtleU9yVXJsKTtcbiAgICAgICAgaWYgKHBlbmRpbmdMb2FkKSB7XG4gICAgICAgICAgYXdhaXQgcGVuZGluZ0xvYWQ7XG4gICAgICAgICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICAgICAgICBjb25zdCBhZnRlckxvYWQgPSBkZWNvZGVkLmdldChrZXlPclVybCk7XG4gICAgICAgICAgaWYgKGFmdGVyTG9hZCkgcmV0dXJuIGFmdGVyTG9hZDtcbiAgICAgICAgfVxuICAgICAgICBjb25zdCBhdWRpb0N0eCA9IGVuc3VyZUNvbnRleHQoKTtcbiAgICAgICAgaWYgKCFhdWRpb0N0eCkgcmV0dXJuIG51bGw7XG4gICAgICAgIGxldCBieXRlcyA9IHJhd0J5dGVzLmdldChrZXlPclVybCk7XG4gICAgICAgIGlmICghYnl0ZXMpIHtcbiAgICAgICAgICBpZiAocmVnaXN0ZXJlZEtleXMuaGFzKGtleU9yVXJsKSkgcmV0dXJuIG51bGw7XG4gICAgICAgICAgY29uc3QgZmV0Y2hlZCA9IGF3YWl0IGZldGNoQnl0ZXMoa2V5T3JVcmwpO1xuICAgICAgICAgIGlmICghZmV0Y2hlZCB8fCBkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgICAgICAgYnl0ZXMgPSBmZXRjaGVkO1xuICAgICAgICB9XG4gICAgICAgIC8vIFNsaWNlIHNvIGRlY29kZUF1ZGlvRGF0YSBkZXRhY2hpbmcgdGhlIGJ1ZmZlciBkb2VzIG5vdCBjb3JydXB0IGNhY2hlLlxuICAgICAgICBjb25zdCBidWYgPSBhd2FpdCBhdWRpb0N0eC5kZWNvZGVBdWRpb0RhdGEoYnl0ZXMuc2xpY2UoMCkpO1xuICAgICAgICBpZiAoZGlzcG9zZWQpIHJldHVybiBudWxsO1xuICAgICAgICByYXdCeXRlcy5kZWxldGUoa2V5T3JVcmwpO1xuICAgICAgICBkZWNvZGVkLnNldChrZXlPclVybCwgYnVmKTtcbiAgICAgICAgcmV0dXJuIGJ1ZjtcbiAgICAgIH0gY2F0Y2gge1xuICAgICAgICByYXdCeXRlcy5kZWxldGUoa2V5T3JVcmwpO1xuICAgICAgICByZXR1cm4gbnVsbDtcbiAgICAgIH0gZmluYWxseSB7XG4gICAgICAgIHBlbmRpbmdEZWNvZGVzLmRlbGV0ZShrZXlPclVybCk7XG4gICAgICB9XG4gICAgfSkoKTtcbiAgICBwZW5kaW5nRGVjb2Rlcy5zZXQoa2V5T3JVcmwsIHRhc2spO1xuICAgIHJldHVybiB0YXNrO1xuICB9XG5cbiAgZnVuY3Rpb24gc3RvcEJnbShmYWRlTXMgPSAwKTogdm9pZCB7XG4gICAgYmdtR2VuZXJhdGlvbisrO1xuICAgIHBlbmRpbmdCZ20gPSBudWxsO1xuICAgIGxvYWRpbmdCZ21LZXkgPSBudWxsO1xuICAgIGlmICghY3VycmVudEJnbSkgcmV0dXJuO1xuICAgIGNvbnN0IGFjdGl2ZSA9IGN1cnJlbnRCZ207XG4gICAgY3VycmVudEJnbSA9IG51bGw7XG4gICAgdHJ5IHtcbiAgICAgIGlmIChmYWRlTXMgPiAwICYmIGN0eCAmJiBhY3RpdmUuZ2Fpbi5nYWluLmxpbmVhclJhbXBUb1ZhbHVlQXRUaW1lKSB7XG4gICAgICAgIGNvbnN0IHQgPSBjdHguY3VycmVudFRpbWU7XG4gICAgICAgIGFjdGl2ZS5nYWluLmdhaW4uY2FuY2VsU2NoZWR1bGVkVmFsdWVzPy4odCk7XG4gICAgICAgIGFjdGl2ZS5nYWluLmdhaW4uc2V0VmFsdWVBdFRpbWU/LihhY3RpdmUuZ2Fpbi5nYWluLnZhbHVlLCB0KTtcbiAgICAgICAgYWN0aXZlLmdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSgwLCB0ICsgZmFkZU1zIC8gMTAwMCk7XG4gICAgICAgIGFjdGl2ZS5zb3VyY2Uuc3RvcCh0ICsgZmFkZU1zIC8gMTAwMCk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBhY3RpdmUuc291cmNlLnN0b3AoKTtcbiAgICAgIH1cbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIFNvdXJjZSBtYXkgYWxyZWFkeSBoYXZlIGVuZGVkLlxuICAgIH1cbiAgfVxuXG4gIGZ1bmN0aW9uIHN0YXJ0QmdtTm93KGtleTogc3RyaW5nLCBvcHRzOiBCZ21QbGF5T3B0aW9ucywgZ2VuOiBudW1iZXIpOiB2b2lkIHtcbiAgICBsb2FkaW5nQmdtS2V5ID0ga2V5O1xuICAgIHZvaWQgcmVzb2x2ZUJ1ZmZlcihrZXkpLnRoZW4oKGJ1ZmZlcikgPT4ge1xuICAgICAgaWYgKGdlbiA9PT0gYmdtR2VuZXJhdGlvbiAmJiBsb2FkaW5nQmdtS2V5ID09PSBrZXkpIHtcbiAgICAgICAgbG9hZGluZ0JnbUtleSA9IG51bGw7XG4gICAgICB9XG4gICAgICBpZiAoZGlzcG9zZWQgfHwgZ2VuICE9PSBiZ21HZW5lcmF0aW9uIHx8ICFidWZmZXIgfHwgIWN0eCB8fCAhYmdtR2Fpbikge1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgICBpZiAoY3R4LnN0YXRlID09PSAnc3VzcGVuZGVkJykge1xuICAgICAgICBwZW5kaW5nQmdtID0ge2tleSwgb3B0c307XG4gICAgICAgIHJldHVybjtcbiAgICAgIH1cbiAgICAgIGNvbnN0IHNvdXJjZSA9IGN0eC5jcmVhdGVCdWZmZXJTb3VyY2UoKTtcbiAgICAgIGNvbnN0IGdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgY29uc3QgdGFyZ2V0Vm9sID0gY2xhbXAwMShvcHRzLnZvbHVtZSA/PyAxKTtcbiAgICAgIHNvdXJjZS5idWZmZXIgPSBidWZmZXI7XG4gICAgICBzb3VyY2UubG9vcCA9IG9wdHMubG9vcCA/PyB0cnVlO1xuICAgICAgc291cmNlLmNvbm5lY3QoZ2Fpbik7XG4gICAgICBnYWluLmNvbm5lY3QoYmdtR2Fpbik7XG4gICAgICBjb25zdCBmYWRlTXMgPSBNYXRoLm1heCgwLCBvcHRzLmZhZGVNcyA/PyAwKTtcbiAgICAgIGlmIChmYWRlTXMgPiAwICYmIGdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSkge1xuICAgICAgICBjb25zdCB0ID0gY3R4LmN1cnJlbnRUaW1lO1xuICAgICAgICBnYWluLmdhaW4uc2V0VmFsdWVBdFRpbWU/LigwLCB0KTtcbiAgICAgICAgZ2Fpbi5nYWluLmxpbmVhclJhbXBUb1ZhbHVlQXRUaW1lKHRhcmdldFZvbCwgdCArIGZhZGVNcyAvIDEwMDApO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgZ2Fpbi5nYWluLnZhbHVlID0gdGFyZ2V0Vm9sO1xuICAgICAgfVxuICAgICAgc291cmNlLm9uZW5kZWQgPSAoKSA9PiB7XG4gICAgICAgIGlmIChjdXJyZW50QmdtPy5zb3VyY2UgPT09IHNvdXJjZSkge1xuICAgICAgICAgIGN1cnJlbnRCZ20gPSBudWxsO1xuICAgICAgICB9XG4gICAgICB9O1xuICAgICAgc291cmNlLnN0YXJ0KCk7XG4gICAgICBjdXJyZW50QmdtID0ge2tleSwgc291cmNlLCBnYWlufTtcbiAgICB9KTtcbiAgfVxuXG4gIGZ1bmN0aW9uIHBsYXlCZ20oa2V5T3JVcmw6IHN0cmluZywgb3B0czogQmdtUGxheU9wdGlvbnMgPSB7fSk6IHZvaWQge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuO1xuICAgIGlmIChjdXJyZW50QmdtPy5rZXkgPT09IGtleU9yVXJsIHx8IGxvYWRpbmdCZ21LZXkgPT09IGtleU9yVXJsKSByZXR1cm47XG4gICAgc3RvcEJnbShvcHRzLmZhZGVNcyA/PyAwKTtcbiAgICBjb25zdCBnZW4gPSArK2JnbUdlbmVyYXRpb247XG4gICAgY29uc3QgYXVkaW9DdHggPSBlbnN1cmVDb250ZXh0KCk7XG4gICAgaWYgKCFhdWRpb0N0eCB8fCBhdWRpb0N0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcpIHtcbiAgICAgIHBlbmRpbmdCZ20gPSB7a2V5OiBrZXlPclVybCwgb3B0c307XG4gICAgICByZXR1cm47XG4gICAgfVxuICAgIHN0YXJ0QmdtTm93KGtleU9yVXJsLCBvcHRzLCBnZW4pO1xuICB9XG5cbiAgYXN5bmMgZnVuY3Rpb24gdW5sb2NrKCk6IFByb21pc2U8dm9pZD4ge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuO1xuICAgIGNvbnN0IGF1ZGlvQ3R4ID0gZW5zdXJlQ29udGV4dCgpO1xuICAgIGlmICghYXVkaW9DdHgpIHJldHVybjtcbiAgICBpZiAoYXVkaW9DdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnKSB7XG4gICAgICB0cnkge1xuICAgICAgICBhd2FpdCBhdWRpb0N0eC5yZXN1bWUoKTtcbiAgICAgIH0gY2F0Y2gge1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgfVxuICAgIGlmIChhdWRpb0N0eC5zdGF0ZSA9PT0gJ3J1bm5pbmcnKSB7XG4gICAgICBhYm9ydC5hYm9ydCgpO1xuICAgICAgaWYgKHBlbmRpbmdCZ20gJiYgIWRpc3Bvc2VkKSB7XG4gICAgICAgIGNvbnN0IHtrZXksIG9wdHN9ID0gcGVuZGluZ0JnbTtcbiAgICAgICAgcGVuZGluZ0JnbSA9IG51bGw7XG4gICAgICAgIHN0YXJ0QmdtTm93KGtleSwgb3B0cywgYmdtR2VuZXJhdGlvbik7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgY29uc3QgYWJvcnQgPSBuZXcgQWJvcnRDb250cm9sbGVyKCk7XG4gIGNvbnN0IHdpbiA9IChnbG9iYWxUaGlzIGFzIHt3aW5kb3c/OiBXaW5kb3d9KS53aW5kb3c7XG4gIGlmICh3aW4/LmFkZEV2ZW50TGlzdGVuZXIpIHtcbiAgICBjb25zdCBvbkdlc3R1cmUgPSAoKSA9PiB7XG4gICAgICB2b2lkIHVubG9jaygpO1xuICAgIH07XG4gICAgd2luLmFkZEV2ZW50TGlzdGVuZXIoJ3BvaW50ZXJkb3duJywgb25HZXN0dXJlLCB7c2lnbmFsOiBhYm9ydC5zaWduYWx9KTtcbiAgICB3aW4uYWRkRXZlbnRMaXN0ZW5lcigna2V5ZG93bicsIG9uR2VzdHVyZSwge3NpZ25hbDogYWJvcnQuc2lnbmFsfSk7XG4gIH1cblxuICByZXR1cm4ge1xuICAgIGdldCBjb250ZXh0KCkge1xuICAgICAgcmV0dXJuIGN0eDtcbiAgICB9LFxuICAgIGdldCBiZ21HYWluKCkge1xuICAgICAgcmV0dXJuIGJnbUdhaW47XG4gICAgfSxcbiAgICBnZXQgc2Z4R2FpbigpIHtcbiAgICAgIHJldHVybiBzZnhHYWluO1xuICAgIH0sXG4gICAgdW5sb2NrLFxuICAgIGFzeW5jIGxvYWQodHJhY2tzKSB7XG4gICAgICBpZiAoZGlzcG9zZWQpIHJldHVybiB7bG9hZGVkOiBbXSwgZmFpbGVkOiBPYmplY3Qua2V5cyh0cmFja3MpfTtcbiAgICAgIGNvbnN0IGxvYWRlZDogc3RyaW5nW10gPSBbXTtcbiAgICAgIGNvbnN0IGZhaWxlZDogc3RyaW5nW10gPSBbXTtcbiAgICAgIGF3YWl0IFByb21pc2UuYWxsKFxuICAgICAgICBPYmplY3QuZW50cmllcyh0cmFja3MpLm1hcCgoW2tleSwgdXJsXSkgPT4ge1xuICAgICAgICAgIHJlZ2lzdGVyZWRLZXlzLmFkZChrZXkpO1xuICAgICAgICAgIGNvbnN0IHRhc2sgPSAoYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgY29uc3QgYnl0ZXMgPSBhd2FpdCBmZXRjaEJ5dGVzKHVybCk7XG4gICAgICAgICAgICBpZiAoIWJ5dGVzIHx8IGRpc3Bvc2VkKSB7XG4gICAgICAgICAgICAgIGZhaWxlZC5wdXNoKGtleSk7XG4gICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGlmIChjdHgpIHtcbiAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBjb25zdCBidWYgPSBhd2FpdCBjdHguZGVjb2RlQXVkaW9EYXRhKGJ5dGVzLnNsaWNlKDApKTtcbiAgICAgICAgICAgICAgICBpZiAoZGlzcG9zZWQpIHtcbiAgICAgICAgICAgICAgICAgIGZhaWxlZC5wdXNoKGtleSk7XG4gICAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIGRlY29kZWQuc2V0KGtleSwgYnVmKTtcbiAgICAgICAgICAgICAgICBsb2FkZWQucHVzaChrZXkpO1xuICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgICAgICAgZmFpbGVkLnB1c2goa2V5KTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJhd0J5dGVzLnNldChrZXksIGJ5dGVzKTtcbiAgICAgICAgICAgIGxvYWRlZC5wdXNoKGtleSk7XG4gICAgICAgICAgfSkoKTtcbiAgICAgICAgICBjb25zdCB0cmFja2VkID0gdGFzay5maW5hbGx5KCgpID0+IHtcbiAgICAgICAgICAgIGlmIChwZW5kaW5nTG9hZHMuZ2V0KGtleSkgPT09IHRyYWNrZWQpIHtcbiAgICAgICAgICAgICAgcGVuZGluZ0xvYWRzLmRlbGV0ZShrZXkpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgIH0pO1xuICAgICAgICAgIHBlbmRpbmdMb2Fkcy5zZXQoa2V5LCB0cmFja2VkKTtcbiAgICAgICAgICByZXR1cm4gdHJhY2tlZDtcbiAgICAgICAgfSksXG4gICAgICApO1xuICAgICAgcmV0dXJuIHtsb2FkZWQsIGZhaWxlZH07XG4gICAgfSxcbiAgICBwbGF5QmdtLFxuICAgIHN0b3BCZ20sXG4gICAgcGxheVNmeChrZXlPclVybCwgb3B0cyA9IHt9KSB7XG4gICAgICBpZiAoZGlzcG9zZWQgfHwgbXV0ZWQpIHJldHVybjtcbiAgICAgIGNvbnN0IGF1ZGlvQ3R4ID0gZW5zdXJlQ29udGV4dCgpO1xuICAgICAgaWYgKCFhdWRpb0N0eCB8fCBhdWRpb0N0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcgfHwgIXNmeEdhaW4pIHJldHVybjtcbiAgICAgIGNvbnN0IG1pbkdhcCA9IG9wdHMubWluR2FwTXMgPz8gZGVmYXVsdFNmeE1pbkdhcE1zO1xuICAgICAgY29uc3QgdCA9IG5vdygpO1xuICAgICAgY29uc3QgcHJldiA9IGxhc3RTZnhBdC5nZXQoa2V5T3JVcmwpO1xuICAgICAgaWYgKG1pbkdhcCA+IDAgJiYgcHJldiAhPT0gdW5kZWZpbmVkICYmIHQgLSBwcmV2IDwgbWluR2FwKSByZXR1cm47XG4gICAgICBsYXN0U2Z4QXQuc2V0KGtleU9yVXJsLCB0KTtcblxuICAgICAgdm9pZCByZXNvbHZlQnVmZmVyKGtleU9yVXJsKS50aGVuKChidWZmZXIpID0+IHtcbiAgICAgICAgaWYgKGRpc3Bvc2VkIHx8IG11dGVkIHx8ICFidWZmZXIgfHwgIWN0eCB8fCAhc2Z4R2FpbikgcmV0dXJuO1xuICAgICAgICBjb25zdCBzb3VyY2UgPSBjdHguY3JlYXRlQnVmZmVyU291cmNlKCk7XG4gICAgICAgIGNvbnN0IGdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgICBzb3VyY2UuYnVmZmVyID0gYnVmZmVyO1xuICAgICAgICBjb25zdCBiYXNlUmF0ZSA9IG9wdHMucmF0ZSA/PyAxO1xuICAgICAgICBjb25zdCBqaXR0ZXIgPSBvcHRzLmppdHRlciA/PyAwO1xuICAgICAgICBpZiAoc291cmNlLnBsYXliYWNrUmF0ZSkge1xuICAgICAgICAgIHNvdXJjZS5wbGF5YmFja1JhdGUudmFsdWUgPVxuICAgICAgICAgICAgaml0dGVyID4gMFxuICAgICAgICAgICAgICA/IE1hdGgubWF4KDAuMjUsIGJhc2VSYXRlICsgKE1hdGgucmFuZG9tKCkgKiAyIC0gMSkgKiBqaXR0ZXIpXG4gICAgICAgICAgICAgIDogYmFzZVJhdGU7XG4gICAgICAgIH1cbiAgICAgICAgZ2Fpbi5nYWluLnZhbHVlID0gY2xhbXAwMShvcHRzLnZvbHVtZSA/PyAxKTtcbiAgICAgICAgc291cmNlLmNvbm5lY3QoZ2Fpbik7XG4gICAgICAgIGdhaW4uY29ubmVjdChzZnhHYWluKTtcbiAgICAgICAgc291cmNlLnN0YXJ0KCk7XG4gICAgICB9KTtcbiAgICB9LFxuICAgIHNldE11dGVkKG5leHQpIHtcbiAgICAgIG11dGVFeHBsaWNpdGx5U2V0ID0gdHJ1ZTtcbiAgICAgIG11dGVkID0gQm9vbGVhbihuZXh0KTtcbiAgICAgIHN5bmNHYWlucygpO1xuICAgICAgaWYgKG11dGVTdG9yYWdlS2V5KSB3cml0ZVNhdmVkTXV0ZShtdXRlU3RvcmFnZUtleSwgbXV0ZWQpO1xuICAgIH0sXG4gICAgdG9nZ2xlTXV0ZSgpIHtcbiAgICAgIG11dGVFeHBsaWNpdGx5U2V0ID0gdHJ1ZTtcbiAgICAgIG11dGVkID0gIW11dGVkO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgICBpZiAobXV0ZVN0b3JhZ2VLZXkpIHdyaXRlU2F2ZWRNdXRlKG11dGVTdG9yYWdlS2V5LCBtdXRlZCk7XG4gICAgICByZXR1cm4gbXV0ZWQ7XG4gICAgfSxcbiAgICBpc011dGVkOiAoKSA9PiBtdXRlZCxcbiAgICBzZXRCZ21Wb2x1bWUodm9sdW1lKSB7XG4gICAgICBiZ21Wb2x1bWUgPSBjbGFtcDAxKHZvbHVtZSk7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICB9LFxuICAgIHNldFNmeFZvbHVtZSh2b2x1bWUpIHtcbiAgICAgIHNmeFZvbHVtZSA9IGNsYW1wMDEodm9sdW1lKTtcbiAgICAgIHN5bmNHYWlucygpO1xuICAgIH0sXG4gICAgZGlzcG9zZSgpIHtcbiAgICAgIGRpc3Bvc2VkID0gdHJ1ZTtcbiAgICAgIHN0b3BCZ20oKTtcbiAgICAgIGFib3J0LmFib3J0KCk7XG4gICAgICBjb25zdCB0b0Nsb3NlID0gY3R4O1xuICAgICAgY3R4ID0gbnVsbDtcbiAgICAgIG1hc3RlckdhaW4gPSBudWxsO1xuICAgICAgYmdtR2FpbiA9IG51bGw7XG4gICAgICBzZnhHYWluID0gbnVsbDtcbiAgICAgIHZvaWQgdG9DbG9zZT8uY2xvc2U/LigpLmNhdGNoKCgpID0+IHt9KTtcbiAgICB9LFxuICB9O1xufVxuIiwgImltcG9ydCB7IGxvYWRTdGF0ZSwgc2F2ZVN0YXRlIH0gZnJvbSAnQHBpbGxvd2ZvcnQvd2ViLWtpdC9wbGF0Zm9ybSc7XG5cbmNvbnN0IEhJR0hfU0NPUkVfS0VZID0gJ3Bvc3RfdnZuX2hpZ2hfc2NvcmUnO1xuY29uc3QgTVVURURfS0VZID0gJ3Bvc3RfdnZuX211dGVkJztcblxuZnVuY3Rpb24gcmVhZExvY2FsTnVtYmVyKGtleTogc3RyaW5nLCBmYWxsYmFjazogbnVtYmVyKTogbnVtYmVyIHtcbiAgdHJ5IHtcbiAgICBjb25zdCByYXcgPSB3aW5kb3cubG9jYWxTdG9yYWdlLmdldEl0ZW0oa2V5KTtcbiAgICBpZiAocmF3ID09PSBudWxsKSByZXR1cm4gZmFsbGJhY2s7XG4gICAgY29uc3QgcGFyc2VkID0gTnVtYmVyKHJhdyk7XG4gICAgcmV0dXJuIE51bWJlci5pc0Zpbml0ZShwYXJzZWQpICYmIHBhcnNlZCA+PSAwID8gTWF0aC5mbG9vcihwYXJzZWQpIDogZmFsbGJhY2s7XG4gIH0gY2F0Y2gge1xuICAgIHJldHVybiBmYWxsYmFjaztcbiAgfVxufVxuXG5mdW5jdGlvbiB3cml0ZUxvY2FsU3RyaW5nKGtleTogc3RyaW5nLCB2YWx1ZTogc3RyaW5nKTogdm9pZCB7XG4gIHRyeSB7XG4gICAgd2luZG93LmxvY2FsU3RvcmFnZS5zZXRJdGVtKGtleSwgdmFsdWUpO1xuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgc2FuZGJveGVkIGlmcmFtZSBTZWN1cml0eUVycm9yXG4gIH1cbn1cblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGxvYWRCZXN0U2NvcmUoKTogUHJvbWlzZTxudW1iZXI+IHtcbiAgY29uc3QgbG9jYWwgPSByZWFkTG9jYWxOdW1iZXIoSElHSF9TQ09SRV9LRVksIDApO1xuICB0cnkge1xuICAgIGNvbnN0IHJlbW90ZSA9IGF3YWl0IGxvYWRTdGF0ZTxudW1iZXI+KEhJR0hfU0NPUkVfS0VZLCBsb2NhbCk7XG4gICAgY29uc3QgdmFsaWRSZW1vdGUgPSBOdW1iZXIuaXNGaW5pdGUocmVtb3RlKSAmJiByZW1vdGUgPj0gMCA/IE1hdGguZmxvb3IocmVtb3RlKSA6IDA7XG4gICAgY29uc3QgYmVzdCA9IE1hdGgubWF4KGxvY2FsLCB2YWxpZFJlbW90ZSk7XG4gICAgd3JpdGVMb2NhbFN0cmluZyhISUdIX1NDT1JFX0tFWSwgU3RyaW5nKGJlc3QpKTtcbiAgICByZXR1cm4gYmVzdDtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIGxvY2FsO1xuICB9XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBzYXZlQmVzdFNjb3JlKHNjb3JlOiBudW1iZXIpOiBQcm9taXNlPHZvaWQ+IHtcbiAgY29uc3QgY2xlYW4gPSBNYXRoLm1heCgwLCBNYXRoLmZsb29yKHNjb3JlKSk7XG4gIHdyaXRlTG9jYWxTdHJpbmcoSElHSF9TQ09SRV9LRVksIFN0cmluZyhjbGVhbikpO1xuICB0cnkge1xuICAgIGF3YWl0IHNhdmVTdGF0ZShISUdIX1NDT1JFX0tFWSwgY2xlYW4pO1xuICB9IGNhdGNoIHtcbiAgICAvLyBMb2NhbCBzdG9yYWdlIGFscmVhZHkgd3JpdHRlblxuICB9XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBsb2FkTXV0ZWRTeW5jKCk6IGJvb2xlYW4ge1xuICB0cnkge1xuICAgIHJldHVybiB3aW5kb3cubG9jYWxTdG9yYWdlLmdldEl0ZW0oTVVURURfS0VZKSA9PT0gJzEnO1xuICB9IGNhdGNoIHtcbiAgICByZXR1cm4gZmFsc2U7XG4gIH1cbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHNhdmVNdXRlZChtdXRlZDogYm9vbGVhbik6IHZvaWQge1xuICB3cml0ZUxvY2FsU3RyaW5nKE1VVEVEX0tFWSwgbXV0ZWQgPyAnMScgOiAnMCcpO1xuICBzYXZlU3RhdGUoTVVURURfS0VZLCBtdXRlZCkuY2F0Y2goKCkgPT4ge30pO1xufVxuIiwgImltcG9ydCB7IGNyZWF0ZUF1ZGlvLCB0eXBlIEF1ZGlvTWFuYWdlciB9IGZyb20gJ0BwaWxsb3dmb3J0L3dlYi1raXQvYXVkaW8nO1xuaW1wb3J0IHR5cGUgeyBEcm9uZVR5cGUgfSBmcm9tICcuL3R5cGVzJztcbmltcG9ydCB7IGxvYWRNdXRlZFN5bmMsIHNhdmVNdXRlZCB9IGZyb20gJy4vc3RvcmFnZSc7XG5cbmV4cG9ydCBjbGFzcyBTb3VuZFN5c3RlbSB7XG4gIHByaXZhdGUgYXVkaW86IEF1ZGlvTWFuYWdlcjtcbiAgcHJpdmF0ZSBiZ21Mb2FkZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSBiZ21TdGFydGVkID0gZmFsc2U7XG5cbiAgY29uc3RydWN0b3IoKSB7XG4gICAgY29uc3QgaW5pdGlhbE11dGVkID0gbG9hZE11dGVkU3luYygpO1xuICAgIHRoaXMuYXVkaW8gPSBjcmVhdGVBdWRpbyh7XG4gICAgICBiZ21Wb2x1bWU6IDAuMzQsXG4gICAgICBzZnhWb2x1bWU6IDAuNTUsXG4gICAgICBtdXRlZDogaW5pdGlhbE11dGVkLFxuICAgICAgbXV0ZVN0b3JhZ2VLZXk6ICdwb3N0X3Z2bl9hdWRpb19tdXRlZCcsXG4gICAgICBkZWZhdWx0U2Z4TWluR2FwTXM6IDM1LFxuICAgIH0pO1xuICB9XG5cbiAgcHVibGljIGFzeW5jIHByZWxvYWQoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IHJlcyA9IGF3YWl0IHRoaXMuYXVkaW8ubG9hZCh7XG4gICAgICAgIGJnbTogJ2Fzc2V0cy9hdWRpby9iZ21fdHdpbGlnaHQubXAzJyxcbiAgICAgIH0pO1xuICAgICAgdGhpcy5iZ21Mb2FkZWQgPSByZXMubG9hZGVkLmluY2x1ZGVzKCdiZ20nKTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIHRoaXMuYmdtTG9hZGVkID0gZmFsc2U7XG4gICAgfVxuICB9XG5cbiAgcHVibGljIHVubG9ja0FuZFN0YXJ0QmdtKCk6IHZvaWQge1xuICAgIHRoaXMuYXVkaW8udW5sb2NrKCk7XG4gICAgaWYgKHRoaXMuYmdtTG9hZGVkICYmICF0aGlzLmJnbVN0YXJ0ZWQpIHtcbiAgICAgIHRoaXMuYmdtU3RhcnRlZCA9IHRydWU7XG4gICAgICB0aGlzLmF1ZGlvLnBsYXlCZ20oJ2JnbScsIHsgbG9vcDogdHJ1ZSwgdm9sdW1lOiAwLjMyLCBmYWRlTXM6IDQwMCB9KTtcbiAgICB9XG4gIH1cblxuICBwdWJsaWMgaXNNdXRlZCgpOiBib29sZWFuIHtcbiAgICByZXR1cm4gdGhpcy5hdWRpby5pc011dGVkKCk7XG4gIH1cblxuICBwdWJsaWMgdG9nZ2xlTXV0ZSgpOiBib29sZWFuIHtcbiAgICB0aGlzLmF1ZGlvLnVubG9jaygpO1xuICAgIGNvbnN0IG11dGVkID0gdGhpcy5hdWRpby50b2dnbGVNdXRlKCk7XG4gICAgc2F2ZU11dGVkKG11dGVkKTtcbiAgICBpZiAoIW11dGVkICYmIHRoaXMuYmdtTG9hZGVkICYmICF0aGlzLmJnbVN0YXJ0ZWQpIHtcbiAgICAgIHRoaXMuYmdtU3RhcnRlZCA9IHRydWU7XG4gICAgICB0aGlzLmF1ZGlvLnBsYXlCZ20oJ2JnbScsIHsgbG9vcDogdHJ1ZSwgdm9sdW1lOiAwLjMyLCBmYWRlTXM6IDI1MCB9KTtcbiAgICB9XG4gICAgcmV0dXJuIG11dGVkO1xuICB9XG5cbiAgcHJpdmF0ZSBwbGF5VG9uZShcbiAgICBmcmVxU3RhcnQ6IG51bWJlcixcbiAgICBmcmVxRW5kOiBudW1iZXIsXG4gICAgZHVyYXRpb246IG51bWJlcixcbiAgICB0eXBlOiBPc2NpbGxhdG9yVHlwZSxcbiAgICB2b2x1bWU6IG51bWJlcixcbiAgICBkZWxheSA9IDAsXG4gICk6IHZvaWQge1xuICAgIGlmICh0aGlzLmF1ZGlvLmlzTXV0ZWQoKSkgcmV0dXJuO1xuICAgIGNvbnN0IGN0eCA9IHRoaXMuYXVkaW8uY29udGV4dDtcbiAgICBjb25zdCBkZXN0ID0gdGhpcy5hdWRpby5zZnhHYWluO1xuICAgIGlmICghY3R4IHx8ICFkZXN0KSByZXR1cm47XG5cbiAgICBjb25zdCBub3cgPSBjdHguY3VycmVudFRpbWUgKyBkZWxheTtcbiAgICBjb25zdCBvc2MgPSBjdHguY3JlYXRlT3NjaWxsYXRvcigpO1xuICAgIGNvbnN0IGdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgIG9zYy50eXBlID0gdHlwZTtcbiAgICBvc2MuZnJlcXVlbmN5LnNldFZhbHVlQXRUaW1lKGZyZXFTdGFydCwgbm93KTtcbiAgICBpZiAoZnJlcUVuZCAhPT0gZnJlcVN0YXJ0KSB7XG4gICAgICBvc2MuZnJlcXVlbmN5LmV4cG9uZW50aWFsUmFtcFRvVmFsdWVBdFRpbWUoTWF0aC5tYXgoNDAsIGZyZXFFbmQpLCBub3cgKyBkdXJhdGlvbik7XG4gICAgfVxuXG4gICAgZ2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lKDAuMDAwMSwgbm93KTtcbiAgICBnYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUodm9sdW1lLCBub3cgKyAwLjAwOCk7XG4gICAgZ2Fpbi5nYWluLmV4cG9uZW50aWFsUmFtcFRvVmFsdWVBdFRpbWUoMC4wMDAxLCBub3cgKyBkdXJhdGlvbik7XG5cbiAgICBvc2MuY29ubmVjdChnYWluKTtcbiAgICBnYWluLmNvbm5lY3QoZGVzdCk7XG4gICAgb3NjLnN0YXJ0KG5vdyk7XG4gICAgb3NjLnN0b3Aobm93ICsgZHVyYXRpb24gKyAwLjAxKTtcbiAgfVxuXG4gIHByaXZhdGUgcGxheU5vaXNlKGR1cmF0aW9uOiBudW1iZXIsIHZvbHVtZTogbnVtYmVyLCBoaWdocGFzc0h6ID0gMTIwMCwgZGVsYXkgPSAwKTogdm9pZCB7XG4gICAgaWYgKHRoaXMuYXVkaW8uaXNNdXRlZCgpKSByZXR1cm47XG4gICAgY29uc3QgY3R4ID0gdGhpcy5hdWRpby5jb250ZXh0O1xuICAgIGNvbnN0IGRlc3QgPSB0aGlzLmF1ZGlvLnNmeEdhaW47XG4gICAgaWYgKCFjdHggfHwgIWRlc3QpIHJldHVybjtcblxuICAgIGNvbnN0IHNhbXBsZUNvdW50ID0gTWF0aC5tYXgoMSwgTWF0aC5mbG9vcihjdHguc2FtcGxlUmF0ZSAqIGR1cmF0aW9uKSk7XG4gICAgY29uc3QgYnVmZmVyID0gY3R4LmNyZWF0ZUJ1ZmZlcigxLCBzYW1wbGVDb3VudCwgY3R4LnNhbXBsZVJhdGUpO1xuICAgIGNvbnN0IGRhdGEgPSBidWZmZXIuZ2V0Q2hhbm5lbERhdGEoMCk7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBzYW1wbGVDb3VudDsgaSsrKSB7XG4gICAgICBkYXRhW2ldID0gTWF0aC5yYW5kb20oKSAqIDIgLSAxO1xuICAgIH1cblxuICAgIGNvbnN0IG5vdyA9IGN0eC5jdXJyZW50VGltZSArIGRlbGF5O1xuICAgIGNvbnN0IHNyYyA9IGN0eC5jcmVhdGVCdWZmZXJTb3VyY2UoKTtcbiAgICBzcmMuYnVmZmVyID0gYnVmZmVyO1xuXG4gICAgY29uc3QgZmlsdGVyID0gY3R4LmNyZWF0ZUJpcXVhZEZpbHRlcigpO1xuICAgIGZpbHRlci50eXBlID0gJ2hpZ2hwYXNzJztcbiAgICBmaWx0ZXIuZnJlcXVlbmN5LnNldFZhbHVlQXRUaW1lKGhpZ2hwYXNzSHosIG5vdyk7XG5cbiAgICBjb25zdCBnYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICBnYWluLmdhaW4uc2V0VmFsdWVBdFRpbWUodm9sdW1lLCBub3cpO1xuICAgIGdhaW4uZ2Fpbi5leHBvbmVudGlhbFJhbXBUb1ZhbHVlQXRUaW1lKDAuMDAwMSwgbm93ICsgZHVyYXRpb24pO1xuXG4gICAgc3JjLmNvbm5lY3QoZmlsdGVyKTtcbiAgICBmaWx0ZXIuY29ubmVjdChnYWluKTtcbiAgICBnYWluLmNvbm5lY3QoZGVzdCk7XG4gICAgc3JjLnN0YXJ0KG5vdyk7XG4gICAgc3JjLnN0b3Aobm93ICsgZHVyYXRpb24gKyAwLjAxKTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5SW50ZXJjZXB0KHR5cGU6IERyb25lVHlwZSwgYm9vc3RlZDogYm9vbGVhbik6IHZvaWQge1xuICAgIGNvbnN0IHBpdGNoTXVsdCA9IGJvb3N0ZWQgPyAxLjE4IDogMS4wO1xuICAgIGlmICh0eXBlID09PSAnc3RhbmRhcmQnKSB7XG4gICAgICB0aGlzLnBsYXlUb25lKDU0MCAqIHBpdGNoTXVsdCwgODgwICogcGl0Y2hNdWx0LCAwLjA4NSwgJ3NxdWFyZScsIDAuMjQpO1xuICAgICAgdGhpcy5wbGF5Tm9pc2UoMC4wNiwgMC4xNCwgMTgwMCwgMC4wMSk7XG4gICAgfSBlbHNlIGlmICh0eXBlID09PSAncmVjb24nKSB7XG4gICAgICB0aGlzLnBsYXlUb25lKDY2MCAqIHBpdGNoTXVsdCwgMTEyMCAqIHBpdGNoTXVsdCwgMC4wOCwgJ3NxdWFyZScsIDAuMjQpO1xuICAgICAgdGhpcy5wbGF5VG9uZSg5OTAgKiBwaXRjaE11bHQsIDEzMjAgKiBwaXRjaE11bHQsIDAuMDcsICd0cmlhbmdsZScsIDAuMjIsIDAuMDUpO1xuICAgICAgdGhpcy5wbGF5Tm9pc2UoMC4wNiwgMC4xNCwgMjEwMCwgMC4wMSk7XG4gICAgfSBlbHNlIGlmICh0eXBlID09PSAnc3RlYWx0aCcpIHtcbiAgICAgIHRoaXMucGxheVRvbmUoODgwICogcGl0Y2hNdWx0LCAxNDgwICogcGl0Y2hNdWx0LCAwLjA3LCAnc3F1YXJlJywgMC4yMik7XG4gICAgICB0aGlzLnBsYXlUb25lKDEzMjAgKiBwaXRjaE11bHQsIDE3NjAgKiBwaXRjaE11bHQsIDAuMDksICdzcXVhcmUnLCAwLjIsIDAuMDU1KTtcbiAgICAgIHRoaXMucGxheU5vaXNlKDAuMDcsIDAuMTUsIDI2MDAsIDAuMDEpO1xuICAgIH0gZWxzZSB7XG4gICAgICAvLyBKYW1tZXIgY2xlYXJlZCFcbiAgICAgIHRoaXMucGxheU5vaXNlKDAuMTEsIDAuMTgsIDkwMCk7XG4gICAgICB0aGlzLnBsYXlUb25lKDQ0MCwgODgwLCAwLjA5LCAnc2F3dG9vdGgnLCAwLjIyLCAwLjAyKTtcbiAgICAgIHRoaXMucGxheVRvbmUoODgwLCAxMzIwLCAwLjEyLCAnc3F1YXJlJywgMC4yMiwgMC4wOSk7XG4gICAgfVxuICB9XG5cbiAgcHVibGljIHBsYXlTaG90Z3VuU2hvdCgpOiB2b2lkIHtcbiAgICAvLyBDcmlzcCAxNi1iaXQgc2hvdGd1biByZXBvcnQ6IHB1bmNoeSBsb3cgdGh1bXAgKyBmaWx0ZXJlZCBub2lzZSBjcmFja1xuICAgIHRoaXMucGxheVRvbmUoMTU1LCA0OCwgMC4wOTUsICd0cmlhbmdsZScsIDAuMjQpO1xuICAgIHRoaXMucGxheU5vaXNlKDAuMTEsIDAuMjIsIDY1MCwgMCk7XG4gICAgdGhpcy5wbGF5Tm9pc2UoMC4wNTUsIDAuMTIsIDIyMDAsIDAuMDA4KTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5TWlzc1RhcCgpOiB2b2lkIHtcbiAgICB0aGlzLnBsYXlUb25lKDIxMCwgMTQwLCAwLjA1LCAndHJpYW5nbGUnLCAwLjA5KTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5RXNjYXBlKCk6IHZvaWQge1xuICAgIHRoaXMucGxheVRvbmUoMzIwLCAxOTAsIDAuMTMsICdzYXd0b290aCcsIDAuMjQpO1xuICAgIHRoaXMucGxheVRvbmUoMjMwLCAxMzAsIDAuMTUsICdzYXd0b290aCcsIDAuMjIsIDAuMTIpO1xuICB9XG5cbiAgcHVibGljIHBsYXlCb29zdEFjdGl2YXRlKCk6IHZvaWQge1xuICAgIHRoaXMucGxheVRvbmUoNTIzLCA2NTksIDAuMDcsICdzcXVhcmUnLCAwLjIyLCAwKTtcbiAgICB0aGlzLnBsYXlUb25lKDY1OSwgNzg0LCAwLjA3LCAnc3F1YXJlJywgMC4yMiwgMC4wNik7XG4gICAgdGhpcy5wbGF5VG9uZSg3ODQsIDEwNDYsIDAuMTQsICdzcXVhcmUnLCAwLjI0LCAwLjEyKTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5SmFtbWVyQWxlcnQoKTogdm9pZCB7XG4gICAgdGhpcy5wbGF5Tm9pc2UoMC4xNCwgMC4xNiwgMTUwMCk7XG4gICAgdGhpcy5wbGF5VG9uZSgxOTAsIDE2MCwgMC4xMiwgJ3Nhd3Rvb3RoJywgMC4xNiwgMC4wMik7XG4gIH1cblxuICBwdWJsaWMgcGxheVJvdW5kRW5kKGlzUmVjb3JkOiBib29sZWFuLCBsb3N0TGl2ZXM6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICBpZiAoaXNSZWNvcmQpIHtcbiAgICAgIHRoaXMucGxheVRvbmUoNTIzLCA1MjMsIDAuMDksICdzcXVhcmUnLCAwLjIyLCAwKTtcbiAgICAgIHRoaXMucGxheVRvbmUoNjU5LCA2NTksIDAuMDksICdzcXVhcmUnLCAwLjIyLCAwLjEpO1xuICAgICAgdGhpcy5wbGF5VG9uZSg3ODQsIDc4NCwgMC4wOSwgJ3NxdWFyZScsIDAuMjIsIDAuMik7XG4gICAgICB0aGlzLnBsYXlUb25lKDEwNDYsIDEwNDYsIDAuMjQsICdzcXVhcmUnLCAwLjI0LCAwLjMpO1xuICAgIH0gZWxzZSBpZiAobG9zdExpdmVzKSB7XG4gICAgICB0aGlzLnBsYXlUb25lKDMzMCwgMjYwLCAwLjE0LCAnc2F3dG9vdGgnLCAwLjIyLCAwKTtcbiAgICAgIHRoaXMucGxheVRvbmUoMjQwLCAxNjAsIDAuMjQsICdzYXd0b290aCcsIDAuMjIsIDAuMTUpO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLnBsYXlUb25lKDQ0MCwgNDQwLCAwLjA5LCAnc3F1YXJlJywgMC4yLCAwKTtcbiAgICAgIHRoaXMucGxheVRvbmUoNTU0LCA1NTQsIDAuMDksICdzcXVhcmUnLCAwLjIsIDAuMSk7XG4gICAgICB0aGlzLnBsYXlUb25lKDY1OSwgNjU5LCAwLjE4LCAnc3F1YXJlJywgMC4yLCAwLjIpO1xuICAgIH1cbiAgfVxuXG4gIHB1YmxpYyBwbGF5QnV0dG9uKCk6IHZvaWQge1xuICAgIHRoaXMucGxheVRvbmUoNjIwLCA3ODAsIDAuMDU1LCAnc3F1YXJlJywgMC4xNik7XG4gIH1cbn1cbiIsICJleHBvcnQgZnVuY3Rpb24gbm90aWZ5Um91bmRDb21wbGV0ZShzY29yZTogbnVtYmVyLCBpbnRlcmNlcHRlZENvdW50OiBudW1iZXIpOiB2b2lkIHtcbiAgdHJ5IHtcbiAgICB3aW5kb3cuQW5kcm9pZEJyaWRnZT8ub25Sb3VuZENvbXBsZXRlPy4oc2NvcmUsIGludGVyY2VwdGVkQ291bnQpO1xuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgYnJpZGdlIGVycm9ycyBpbiBzdGFuZGFyZCBicm93c2Vyc1xuICB9XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBub3RpZnlFeGl0KCk6IHZvaWQge1xuICB0cnkge1xuICAgIHdpbmRvdy5BbmRyb2lkQnJpZGdlPy5vbkV4aXQ/LigpO1xuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgYnJpZGdlIGVycm9ycyBpbiBzdGFuZGFyZCBicm93c2Vyc1xuICB9XG59XG4iLCAiaW1wb3J0IHR5cGUge1xuICBDbG91ZCxcbiAgRHJvbmUsXG4gIERyb25lVHlwZSxcbiAgRmxhc2hSaW5nLFxuICBGbG9hdGluZ1RleHQsXG4gIEdhbWVTbmFwc2hvdCxcbiAgTWlzdEJhbmQsXG4gIE9ic2VydmVyUG9zZSxcbiAgUGFydGljbGUsXG4gIFNjcmVlblN0YXRlLFxuICBTdGFyLFxufSBmcm9tICcuL3R5cGVzJztcbmltcG9ydCB0eXBlIHsgU291bmRTeXN0ZW0gfSBmcm9tICcuL2F1ZGlvJztcbmltcG9ydCB7IG5vdGlmeVJvdW5kQ29tcGxldGUgfSBmcm9tICcuL2JyaWRnZSc7XG5pbXBvcnQgeyBzYXZlQmVzdFNjb3JlIH0gZnJvbSAnLi9zdG9yYWdlJztcblxuZXhwb3J0IGNvbnN0IFZJUlRVQUxfVyA9IDI3MDtcbmV4cG9ydCBjb25zdCBWSVJUVUFMX0ggPSA0ODA7XG5leHBvcnQgY29uc3QgUk9VTkRfRFVSQVRJT04gPSAzMDtcbmV4cG9ydCBjb25zdCBNQVhfTElWRVMgPSAzO1xuZXhwb3J0IGNvbnN0IEJPT1NUX0RVUkFUSU9OID0gNjtcblxuY29uc3QgRFJPTkVfQ09ORklHOiBSZWNvcmQ8XG4gIERyb25lVHlwZSxcbiAge1xuICAgIHBvaW50czogbnVtYmVyO1xuICAgIG1pblNwZWVkOiBudW1iZXI7XG4gICAgbWF4U3BlZWQ6IG51bWJlcjtcbiAgICBoaXRSYWRpdXM6IG51bWJlcjtcbiAgICB3YXZlQW1wOiBudW1iZXI7XG4gICAgd2F2ZUZyZXE6IG51bWJlcjtcbiAgICBjb2xvcjogc3RyaW5nO1xuICAgIGJvb3N0Q2hhcmdlOiBudW1iZXI7XG4gIH1cbj4gPSB7XG4gIHN0YW5kYXJkOiB7XG4gICAgcG9pbnRzOiAxLFxuICAgIG1pblNwZWVkOiAzOCxcbiAgICBtYXhTcGVlZDogNTQsXG4gICAgaGl0UmFkaXVzOiAzNixcbiAgICB3YXZlQW1wOiAyLjUsXG4gICAgd2F2ZUZyZXE6IDIuMixcbiAgICBjb2xvcjogJyNFMDVBNEYnLFxuICAgIGJvb3N0Q2hhcmdlOiAyNSxcbiAgfSxcbiAgcmVjb246IHtcbiAgICBwb2ludHM6IDIsXG4gICAgbWluU3BlZWQ6IDY0LFxuICAgIG1heFNwZWVkOiA4NCxcbiAgICBoaXRSYWRpdXM6IDM2LFxuICAgIHdhdmVBbXA6IDQsXG4gICAgd2F2ZUZyZXE6IDMuMSxcbiAgICBjb2xvcjogJyNFOEIwNTQnLFxuICAgIGJvb3N0Q2hhcmdlOiAyNSxcbiAgfSxcbiAgc3RlYWx0aDoge1xuICAgIHBvaW50czogMyxcbiAgICBtaW5TcGVlZDogNzYsXG4gICAgbWF4U3BlZWQ6IDEwMCxcbiAgICBoaXRSYWRpdXM6IDM0LFxuICAgIHdhdmVBbXA6IDgsXG4gICAgd2F2ZUZyZXE6IDQuMixcbiAgICBjb2xvcjogJyM3RUM4RTMnLFxuICAgIGJvb3N0Q2hhcmdlOiAzMCxcbiAgfSxcbiAgamFtbWVyOiB7XG4gICAgcG9pbnRzOiA0LFxuICAgIG1pblNwZWVkOiA0MCxcbiAgICBtYXhTcGVlZDogNTQsXG4gICAgaGl0UmFkaXVzOiAzOCxcbiAgICB3YXZlQW1wOiAzLFxuICAgIHdhdmVGcmVxOiAxLjgsXG4gICAgY29sb3I6ICcjRDk0NjhGJyxcbiAgICBib29zdENoYXJnZTogNTAsXG4gIH0sXG59O1xuXG5leHBvcnQgaW50ZXJmYWNlIEdhbWVDYWxsYmFja3Mge1xuICBvblN0YXRlQ2hhbmdlOiAoKSA9PiB2b2lkO1xufVxuXG5leHBvcnQgY2xhc3MgUG9zdFZ2bkdhbWUge1xuICBwdWJsaWMgc2NyZWVuOiBTY3JlZW5TdGF0ZSA9ICd0aXRsZSc7XG4gIHB1YmxpYyBzY29yZSA9IDA7XG4gIHB1YmxpYyBiZXN0U2NvcmUgPSAwO1xuICBwdWJsaWMgaW50ZXJjZXB0ZWQgPSAwO1xuICBwdWJsaWMgbGl2ZXMgPSBNQVhfTElWRVM7XG4gIHB1YmxpYyB0aW1lTGVmdCA9IFJPVU5EX0RVUkFUSU9OO1xuICBwdWJsaWMgaXNOZXdSZWNvcmQgPSBmYWxzZTtcbiAgcHVibGljIGVuZFJlYXNvbjogJ3RpbWUnIHwgJ2xpdmVzJyB8IG51bGwgPSBudWxsO1xuXG4gIHB1YmxpYyBib29zdENoYXJnZSA9IDA7XG4gIHB1YmxpYyBib29zdFRpbWVMZWZ0ID0gMDtcblxuICBwdWJsaWMgZHJvbmVzOiBEcm9uZVtdID0gW107XG4gIHB1YmxpYyBwYXJ0aWNsZXM6IFBhcnRpY2xlW10gPSBbXTtcbiAgcHVibGljIHJpbmdzOiBGbGFzaFJpbmdbXSA9IFtdO1xuICBwdWJsaWMgZmxvYXRpbmdUZXh0czogRmxvYXRpbmdUZXh0W10gPSBbXTtcbiAgcHVibGljIHN0YXJzOiBTdGFyW10gPSBbXTtcbiAgcHVibGljIGNsb3VkczogQ2xvdWRbXSA9IFtdO1xuICBwdWJsaWMgbWlzdEJhbmRzOiBNaXN0QmFuZFtdID0gW107XG5cbiAgcHVibGljIGVsYXBzZWQgPSAwO1xuICBwdWJsaWMgcm91bmRFbGFwc2VkID0gMDtcbiAgcHVibGljIG9ic2VydmVyUG9zZTogT2JzZXJ2ZXJQb3NlID0gMTtcbiAgcHVibGljIG9ic2VydmVySG9sZFRpbWVyID0gMDtcbiAgcHVibGljIG9ic2VydmVyR2xpbnRUaW1lciA9IDA7XG4gIHB1YmxpYyBtdXp6bGVGbGFzaFRpbWVyID0gMDtcbiAgcHVibGljIHJlY29pbFRpbWVyID0gMDtcbiAgcHVibGljIHNob3RUYXJnZXRYID0gVklSVFVBTF9XICogMC41O1xuICBwdWJsaWMgc2hvdFRhcmdldFkgPSAxNDA7XG4gIHB1YmxpYyBsb29rWCA9IFZJUlRVQUxfVyAqIDAuNTtcbiAgcHVibGljIGxvb2tZID0gMTQwO1xuXG4gIHB1YmxpYyBkYW1hZ2VGbGFzaFRpbWVyID0gMDtcbiAgcHVibGljIGJvb3N0Rmxhc2hUaW1lciA9IDA7XG5cbiAgcHJpdmF0ZSBuZXh0RHJvbmVJZCA9IDE7XG4gIHByaXZhdGUgc3Bhd25UaW1lciA9IDAuMztcbiAgcHJpdmF0ZSBhbWJpZW50U3Bhd25UaW1lciA9IDEuMjtcbiAgcHJpdmF0ZSBqYW1tZXJzU3Bhd25lZCA9IDA7XG4gIHByaXZhdGUgbGFzdFdhdmVBbGVydFRpbWUgPSAtMTA7XG4gIHByaXZhdGUgcGF1c2VkID0gZmFsc2U7XG5cbiAgY29uc3RydWN0b3IoXG4gICAgcHJpdmF0ZSBzb3VuZDogU291bmRTeXN0ZW0sXG4gICAgcHJpdmF0ZSBjYWxsYmFja3M6IEdhbWVDYWxsYmFja3MsXG4gICkge1xuICAgIHRoaXMuaW5pdFN0YXJzKCk7XG4gICAgdGhpcy5pbml0QXRtb3NwaGVyZSgpO1xuICAgIHRoaXMuc2VlZEFtYmllbnREcm9uZXMoKTtcbiAgfVxuXG4gIHByaXZhdGUgaW5pdFN0YXJzKCk6IHZvaWQge1xuICAgIGNvbnN0IHRpbnRzID0gWycjRkZGRkZGJywgJyNEQ0VFRkYnLCAnIzdFQzhFMycsICcjRkZFOEI4J107XG4gICAgdGhpcy5zdGFycyA9IFtdO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgMzg7IGkrKykge1xuICAgICAgLy8gRGV0ZXJtaW5pc3RpYyBwbGVhc2FudCBzcHJlYWQgYWNyb3NzIHRoZSB1cHBlciB0d2lsaWdodCBza3lcbiAgICAgIGNvbnN0IHN4ID0gTWF0aC5mbG9vcigoKGkgKiA3MyArIDE5KSAlIChWSVJUVUFMX1cgLSAxMikpICsgNik7XG4gICAgICBjb25zdCBzeSA9IE1hdGguZmxvb3IoKChpICogNDEgKyAxMSkgJSAyMTApICsgOCk7XG4gICAgICB0aGlzLnN0YXJzLnB1c2goe1xuICAgICAgICB4OiBzeCxcbiAgICAgICAgeTogc3ksXG4gICAgICAgIHNpemU6IGkgJSA3ID09PSAwID8gMiA6IDEsXG4gICAgICAgIHBoYXNlOiBpICogMS4xNyxcbiAgICAgICAgc3BlZWQ6IDEuNCArIChpICUgNSkgKiAwLjQ1LFxuICAgICAgICB0aW50OiB0aW50c1tpICUgdGludHMubGVuZ3RoXSxcbiAgICAgIH0pO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgaW5pdEF0bW9zcGhlcmUoKTogdm9pZCB7XG4gICAgLy8gU3VidGxlIGRyaWZ0aW5nIHBpeGVsLWFydCBjbG91ZHMgaW4gdGhlIHR3aWxpZ2h0IHNreSAoaGlnaCAmIG1pZCBsYXllcnMpXG4gICAgdGhpcy5jbG91ZHMgPSBbXG4gICAgICB7IHg6IDE0LCB5OiA1OCwgd2lkdGg6IDY0LCBoZWlnaHQ6IDE0LCBzcGVlZDogMy40LCBsYXllcjogMCwgdmFyaWFudDogMCwgYWxwaGE6IDAuNDQgfSxcbiAgICAgIHsgeDogMTU4LCB5OiA5Miwgd2lkdGg6IDc4LCBoZWlnaHQ6IDE2LCBzcGVlZDogNC4xLCBsYXllcjogMCwgdmFyaWFudDogMSwgYWxwaGE6IDAuNCB9LFxuICAgICAgeyB4OiA3NiwgeTogMTM4LCB3aWR0aDogNTgsIGhlaWdodDogMTIsIHNwZWVkOiA1LjIsIGxheWVyOiAwLCB2YXJpYW50OiAyLCBhbHBoYTogMC4zNiB9LFxuICAgICAgeyB4OiAtMTgsIHk6IDE3OCwgd2lkdGg6IDg0LCBoZWlnaHQ6IDE4LCBzcGVlZDogNi40LCBsYXllcjogMSwgdmFyaWFudDogMSwgYWxwaGE6IDAuMzQgfSxcbiAgICAgIHsgeDogMTQ0LCB5OiAyMTQsIHdpZHRoOiA3MiwgaGVpZ2h0OiAxNSwgc3BlZWQ6IDcuNCwgbGF5ZXI6IDEsIHZhcmlhbnQ6IDAsIGFscGhhOiAwLjMyIH0sXG4gICAgICB7IHg6IDQyLCB5OiAyNDgsIHdpZHRoOiA2OCwgaGVpZ2h0OiAxMywgc3BlZWQ6IDguMiwgbGF5ZXI6IDEsIHZhcmlhbnQ6IDIsIGFscGhhOiAwLjI4IH0sXG4gICAgXTtcblxuICAgIC8vIExpZ2h0IG5pZ2h0IG1pc3QgLyBoYXplIHJpYmJvbnMgZHJpZnRpbmcgZ2VudGx5IG5lYXIgdGhlIGxvd2VyIHR3aWxpZ2h0IGhvcml6b25cbiAgICB0aGlzLm1pc3RCYW5kcyA9IFtcbiAgICAgIHsgeDogMCwgeTogMjY2LCB3aWR0aDogMTUwLCBoZWlnaHQ6IDE2LCBzcGVlZDogNS41LCBhbHBoYTogMC4xNiwgcGhhc2U6IDAuMCB9LFxuICAgICAgeyB4OiAxNDUsIHk6IDI4MCwgd2lkdGg6IDE3NSwgaGVpZ2h0OiAxOCwgc3BlZWQ6IDcuOCwgYWxwaGE6IDAuMTksIHBoYXNlOiAxLjcgfSxcbiAgICAgIHsgeDogNTUsIHk6IDI5NCwgd2lkdGg6IDE2NSwgaGVpZ2h0OiAxNiwgc3BlZWQ6IDkuNiwgYWxwaGE6IDAuMjEsIHBoYXNlOiAzLjQgfSxcbiAgICBdO1xuICB9XG5cbiAgcHJpdmF0ZSBzZWVkQW1iaWVudERyb25lcygpOiB2b2lkIHtcbiAgICB0aGlzLmRyb25lcyA9IFtdO1xuICAgIHRoaXMuc3Bhd25Ecm9uZSgnc3RhbmRhcmQnLCB0cnVlLCA3NSwgMTMwLCAxKTtcbiAgICB0aGlzLnNwYXduRHJvbmUoJ3JlY29uJywgdHJ1ZSwgMjAwLCAxOTUsIC0xKTtcbiAgfVxuXG4gIHB1YmxpYyBzZXRCZXN0U2NvcmUoYmVzdDogbnVtYmVyKTogdm9pZCB7XG4gICAgdGhpcy5iZXN0U2NvcmUgPSBNYXRoLm1heCgwLCBNYXRoLmZsb29yKGJlc3QpKTtcbiAgICB0aGlzLmNhbGxiYWNrcy5vblN0YXRlQ2hhbmdlKCk7XG4gIH1cblxuICBwdWJsaWMgaXNKYW1tZWQoKTogYm9vbGVhbiB7XG4gICAgaWYgKHRoaXMuc2NyZWVuICE9PSAncGxheWluZycpIHJldHVybiBmYWxzZTtcbiAgICByZXR1cm4gdGhpcy5kcm9uZXMuc29tZSgoZCkgPT4gZC50eXBlID09PSAnamFtbWVyJyAmJiAhZC5hbWJpZW50KTtcbiAgfVxuXG4gIHB1YmxpYyBwYXVzZSgpOiB2b2lkIHtcbiAgICB0aGlzLnBhdXNlZCA9IHRydWU7XG4gIH1cblxuICBwdWJsaWMgcmVzdW1lKCk6IHZvaWQge1xuICAgIHRoaXMucGF1c2VkID0gZmFsc2U7XG4gIH1cblxuICBwdWJsaWMgc3RhcnRSb3VuZCgpOiB2b2lkIHtcbiAgICB0aGlzLnNvdW5kLnVubG9ja0FuZFN0YXJ0QmdtKCk7XG4gICAgdGhpcy5zb3VuZC5wbGF5QnV0dG9uKCk7XG5cbiAgICB0aGlzLnNjcmVlbiA9ICdwbGF5aW5nJztcbiAgICB0aGlzLnNjb3JlID0gMDtcbiAgICB0aGlzLmludGVyY2VwdGVkID0gMDtcbiAgICB0aGlzLmxpdmVzID0gTUFYX0xJVkVTO1xuICAgIHRoaXMudGltZUxlZnQgPSBST1VORF9EVVJBVElPTjtcbiAgICB0aGlzLmlzTmV3UmVjb3JkID0gZmFsc2U7XG4gICAgdGhpcy5lbmRSZWFzb24gPSBudWxsO1xuICAgIHRoaXMuYm9vc3RDaGFyZ2UgPSAwO1xuICAgIHRoaXMuYm9vc3RUaW1lTGVmdCA9IDA7XG4gICAgdGhpcy5yb3VuZEVsYXBzZWQgPSAwO1xuICAgIHRoaXMuamFtbWVyc1NwYXduZWQgPSAwO1xuICAgIHRoaXMubGFzdFdhdmVBbGVydFRpbWUgPSAtMTA7XG4gICAgdGhpcy5kYW1hZ2VGbGFzaFRpbWVyID0gMDtcbiAgICB0aGlzLmJvb3N0Rmxhc2hUaW1lciA9IDA7XG4gICAgdGhpcy5vYnNlcnZlclBvc2UgPSAxO1xuICAgIHRoaXMub2JzZXJ2ZXJIb2xkVGltZXIgPSAwO1xuICAgIHRoaXMub2JzZXJ2ZXJHbGludFRpbWVyID0gMDtcbiAgICB0aGlzLm11enpsZUZsYXNoVGltZXIgPSAwO1xuICAgIHRoaXMucmVjb2lsVGltZXIgPSAwO1xuXG4gICAgdGhpcy5kcm9uZXMgPSBbXTtcbiAgICB0aGlzLnBhcnRpY2xlcyA9IFtdO1xuICAgIHRoaXMucmluZ3MgPSBbXTtcbiAgICB0aGlzLmZsb2F0aW5nVGV4dHMgPSBbXTtcbiAgICB0aGlzLnNwYXduVGltZXIgPSAwLjg1O1xuXG4gICAgLy8gU3Bhd24gYW4gaW1tZWRpYXRlIGZpcnN0IHRhcmdldCBzbyBnYW1lcGxheSBzdGFydHMgYnJpc2tseVxuICAgIHRoaXMuc3Bhd25Ecm9uZSgnc3RhbmRhcmQnLCBmYWxzZSk7XG4gICAgdGhpcy5jYWxsYmFja3Mub25TdGF0ZUNoYW5nZSgpO1xuICB9XG5cbiAgcHVibGljIHJldHVyblRvVGl0bGUoKTogdm9pZCB7XG4gICAgdGhpcy5zb3VuZC5wbGF5QnV0dG9uKCk7XG4gICAgdGhpcy5zY3JlZW4gPSAndGl0bGUnO1xuICAgIHRoaXMuZW5kUmVhc29uID0gbnVsbDtcbiAgICB0aGlzLmJvb3N0VGltZUxlZnQgPSAwO1xuICAgIHRoaXMuZGFtYWdlRmxhc2hUaW1lciA9IDA7XG4gICAgdGhpcy5tdXp6bGVGbGFzaFRpbWVyID0gMDtcbiAgICB0aGlzLnJlY29pbFRpbWVyID0gMDtcbiAgICB0aGlzLm9ic2VydmVyUG9zZSA9IDE7XG4gICAgdGhpcy5vYnNlcnZlckhvbGRUaW1lciA9IDA7XG4gICAgdGhpcy5wYXJ0aWNsZXMgPSBbXTtcbiAgICB0aGlzLnJpbmdzID0gW107XG4gICAgdGhpcy5mbG9hdGluZ1RleHRzID0gW107XG4gICAgdGhpcy5zZWVkQW1iaWVudERyb25lcygpO1xuICAgIHRoaXMuY2FsbGJhY2tzLm9uU3RhdGVDaGFuZ2UoKTtcbiAgfVxuXG4gIHB1YmxpYyBhY3RpdmF0ZUJvb3N0KCk6IGJvb2xlYW4ge1xuICAgIGlmICh0aGlzLnNjcmVlbiAhPT0gJ3BsYXlpbmcnKSByZXR1cm4gZmFsc2U7XG4gICAgaWYgKHRoaXMuYm9vc3RDaGFyZ2UgPCAxMDAgfHwgdGhpcy5ib29zdFRpbWVMZWZ0ID4gMCkgcmV0dXJuIGZhbHNlO1xuXG4gICAgdGhpcy5ib29zdENoYXJnZSA9IDA7XG4gICAgdGhpcy5ib29zdFRpbWVMZWZ0ID0gQk9PU1RfRFVSQVRJT047XG4gICAgdGhpcy5ib29zdEZsYXNoVGltZXIgPSAwLjM1O1xuICAgIHRoaXMuc291bmQucGxheUJvb3N0QWN0aXZhdGUoKTtcblxuICAgIHRoaXMuZmxvYXRpbmdUZXh0cy5wdXNoKHtcbiAgICAgIHg6IFZJUlRVQUxfVyAqIDAuNSxcbiAgICAgIHk6IDI3MCxcbiAgICAgIHZ5OiAtMjYsXG4gICAgICB0ZXh0OiAnXHUwNDIxXHUwNDE4XHUwNDEzXHUwNDFEXHUwNDEwXHUwNDFCIFx1MDBENzIhJyxcbiAgICAgIGNvbG9yOiAnIzdFQzhFMycsXG4gICAgICBsaWZlOiAxLjAsXG4gICAgICBtYXhMaWZlOiAxLjAsXG4gICAgfSk7XG5cbiAgICB0aGlzLnZpYnJhdGUoMjUpO1xuICAgIHRoaXMuY2FsbGJhY2tzLm9uU3RhdGVDaGFuZ2UoKTtcbiAgICByZXR1cm4gdHJ1ZTtcbiAgfVxuXG4gIHB1YmxpYyBoYW5kbGVUYXAodmlydHVhbFg6IG51bWJlciwgdmlydHVhbFk6IG51bWJlcik6IGJvb2xlYW4ge1xuICAgIHRoaXMuc291bmQudW5sb2NrQW5kU3RhcnRCZ20oKTtcbiAgICBpZiAodGhpcy5zY3JlZW4gIT09ICdwbGF5aW5nJykgcmV0dXJuIGZhbHNlO1xuXG4gICAgdGhpcy5haW1PYnNlcnZlcih2aXJ0dWFsWCwgdmlydHVhbFkpO1xuXG4gICAgLy8gRmluZCBjbG9zZXN0IGRyb25lIHdpdGhpbiBnZW5lcm91cyB0b3VjaCBoaXRib3hcbiAgICBsZXQgYmVzdElkeCA9IC0xO1xuICAgIGxldCBiZXN0RGlzdFNxID0gSW5maW5pdHk7XG5cbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMuZHJvbmVzLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBkID0gdGhpcy5kcm9uZXNbaV07XG4gICAgICBpZiAoZC5hbWJpZW50KSBjb250aW51ZTtcbiAgICAgIGNvbnN0IGR4ID0gdmlydHVhbFggLSBkLng7XG4gICAgICBjb25zdCBkeSA9IHZpcnR1YWxZIC0gZC55O1xuICAgICAgY29uc3QgZGlzdFNxID0gZHggKiBkeCArIGR5ICogZHk7XG4gICAgICBjb25zdCByU3EgPSBkLmhpdFJhZGl1cyAqIGQuaGl0UmFkaXVzO1xuICAgICAgaWYgKGRpc3RTcSA8PSByU3EgJiYgZGlzdFNxIDwgYmVzdERpc3RTcSkge1xuICAgICAgICBiZXN0RGlzdFNxID0gZGlzdFNxO1xuICAgICAgICBiZXN0SWR4ID0gaTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICBpZiAoYmVzdElkeCA+PSAwKSB7XG4gICAgICBjb25zdCBkcm9uZSA9IHRoaXMuZHJvbmVzW2Jlc3RJZHhdO1xuICAgICAgdGhpcy5kcm9uZXMuc3BsaWNlKGJlc3RJZHgsIDEpO1xuICAgICAgdGhpcy5vbkludGVyY2VwdERyb25lKGRyb25lKTtcbiAgICAgIHJldHVybiB0cnVlO1xuICAgIH1cblxuICAgIC8vIFN1YnRsZSBtaXNzIHJpbmcgb24gZW1wdHkgc2t5IHRhcFxuICAgIHRoaXMucmluZ3MucHVzaCh7XG4gICAgICB4OiB2aXJ0dWFsWCxcbiAgICAgIHk6IHZpcnR1YWxZLFxuICAgICAgcmFkaXVzOiAzLFxuICAgICAgbWF4UmFkaXVzOiAxMixcbiAgICAgIGNvbG9yOiAnIzRGNzI5NicsXG4gICAgICBsaWZlOiAwLjE4LFxuICAgICAgbWF4TGlmZTogMC4xOCxcbiAgICB9KTtcbiAgICB0aGlzLnNvdW5kLnBsYXlNaXNzVGFwKCk7XG4gICAgcmV0dXJuIGZhbHNlO1xuICB9XG5cbiAgcHJpdmF0ZSBhaW1PYnNlcnZlcih4OiBudW1iZXIsIHk6IG51bWJlcik6IHZvaWQge1xuICAgIHRoaXMubG9va1ggPSB4O1xuICAgIHRoaXMubG9va1kgPSB5O1xuICAgIHRoaXMuc2hvdFRhcmdldFggPSB4O1xuICAgIHRoaXMuc2hvdFRhcmdldFkgPSB5O1xuICAgIGlmICh4IDwgVklSVFVBTF9XICogMC4zOCkge1xuICAgICAgdGhpcy5vYnNlcnZlclBvc2UgPSAwO1xuICAgIH0gZWxzZSBpZiAoeCA+IFZJUlRVQUxfVyAqIDAuNjIpIHtcbiAgICAgIHRoaXMub2JzZXJ2ZXJQb3NlID0gMjtcbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5vYnNlcnZlclBvc2UgPSAxO1xuICAgIH1cbiAgICB0aGlzLm9ic2VydmVySG9sZFRpbWVyID0gMC41NTtcbiAgICB0aGlzLm9ic2VydmVyR2xpbnRUaW1lciA9IDAuMjI7XG4gICAgdGhpcy5tdXp6bGVGbGFzaFRpbWVyID0gMC4xMTtcbiAgICB0aGlzLnJlY29pbFRpbWVyID0gMC4xNjtcbiAgICB0aGlzLnNvdW5kLnBsYXlTaG90Z3VuU2hvdCgpO1xuXG4gICAgLy8gU3VidGxlIGNyaXNwIHBpeGVsIGd1bnNtb2tlIHdpc3BzIGRyaWZ0aW5nIGZyb20gdGhlIE1QLTE1MyBtdXp6bGUgdGlwXG4gICAgY29uc3QgbXV6emxlT2Zmc2V0czogUmVjb3JkPE9ic2VydmVyUG9zZSwgW251bWJlciwgbnVtYmVyLCBudW1iZXIsIG51bWJlcl0+ID0ge1xuICAgICAgMDogWzg1ICsgNiwgMzgwICsgMjAsIC0wLjc4LCAtMC42Ml0sXG4gICAgICAxOiBbODUgKyA5MSwgMzgwICsgNSwgMC41NiwgLTAuODNdLFxuICAgICAgMjogWzg1ICsgOTUsIDM4MCArIDIxLCAwLjc4LCAtMC42Ml0sXG4gICAgfTtcbiAgICBjb25zdCBbbXgsIG15LCBkaXJYLCBkaXJZXSA9IG11enpsZU9mZnNldHNbdGhpcy5vYnNlcnZlclBvc2VdO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgMzsgaSsrKSB7XG4gICAgICBjb25zdCBzcGVlZCA9IDE0ICsgaSAqIDcgKyBNYXRoLnJhbmRvbSgpICogODtcbiAgICAgIGNvbnN0IHNwcmVhZCA9IChNYXRoLnJhbmRvbSgpIC0gMC41KSAqIDAuNDU7XG4gICAgICBjb25zdCB2eCA9IChkaXJYICsgc3ByZWFkKSAqIHNwZWVkO1xuICAgICAgY29uc3QgdnkgPSAoZGlyWSArIHNwcmVhZCAqIDAuNSkgKiBzcGVlZCAtIDY7XG4gICAgICBjb25zdCBtYXhMaWZlID0gMC4yOCArIE1hdGgucmFuZG9tKCkgKiAwLjE2O1xuICAgICAgdGhpcy5wYXJ0aWNsZXMucHVzaCh7XG4gICAgICAgIGtpbmQ6ICdzbW9rZScsXG4gICAgICAgIHg6IG14ICsgZGlyWCAqIDMsXG4gICAgICAgIHk6IG15ICsgZGlyWSAqIDMsXG4gICAgICAgIHByZXZYOiBteCxcbiAgICAgICAgcHJldlk6IG15LFxuICAgICAgICB2eCxcbiAgICAgICAgdnksXG4gICAgICAgIGdyYXZpdHk6IC0xNCxcbiAgICAgICAgZHJhZzogMC45MSxcbiAgICAgICAgc2l6ZTogMixcbiAgICAgICAgZW5kU2l6ZTogNSxcbiAgICAgICAgY29sb3I6ICcjRTZFRUY1JyxcbiAgICAgICAgY29sb3JNaWQ6ICcjOEZBNEI4JyxcbiAgICAgICAgY29sb3JFbmQ6ICcjM0I1MTY4JyxcbiAgICAgICAgbGlmZTogbWF4TGlmZSxcbiAgICAgICAgbWF4TGlmZSxcbiAgICAgICAgc2VlZDogTWF0aC5yYW5kb20oKSxcbiAgICAgIH0pO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgb25JbnRlcmNlcHREcm9uZShkcm9uZTogRHJvbmUpOiB2b2lkIHtcbiAgICBjb25zdCBjZmcgPSBEUk9ORV9DT05GSUdbZHJvbmUudHlwZV07XG4gICAgY29uc3QgYm9vc3RlZCA9IHRoaXMuYm9vc3RUaW1lTGVmdCA+IDA7XG4gICAgY29uc3QgZ2FpbmVkID0gY2ZnLnBvaW50cyAqIChib29zdGVkID8gMiA6IDEpO1xuXG4gICAgdGhpcy5zY29yZSArPSBnYWluZWQ7XG4gICAgdGhpcy5pbnRlcmNlcHRlZCArPSAxO1xuXG4gICAgaWYgKCFib29zdGVkKSB7XG4gICAgICB0aGlzLmJvb3N0Q2hhcmdlID0gTWF0aC5taW4oMTAwLCB0aGlzLmJvb3N0Q2hhcmdlICsgY2ZnLmJvb3N0Q2hhcmdlKTtcbiAgICB9XG5cbiAgICB0aGlzLnNvdW5kLnBsYXlJbnRlcmNlcHQoZHJvbmUudHlwZSwgYm9vc3RlZCk7XG4gICAgdGhpcy52aWJyYXRlKDE1KTtcblxuICAgIC8vIFBpeGVsIHNob2Nrd2F2ZSByaW5nc1xuICAgIHRoaXMucmluZ3MucHVzaCh7XG4gICAgICB4OiBkcm9uZS54LFxuICAgICAgeTogZHJvbmUueSxcbiAgICAgIHJhZGl1czogMyxcbiAgICAgIG1heFJhZGl1czogYm9vc3RlZCA/IDI3IDogMjEsXG4gICAgICBjb2xvcjogYm9vc3RlZCA/ICcjN0VDOEUzJyA6IGNmZy5jb2xvcixcbiAgICAgIGxpZmU6IDAuMjYsXG4gICAgICBtYXhMaWZlOiAwLjI2LFxuICAgIH0pO1xuXG4gICAgdGhpcy5yaW5ncy5wdXNoKHtcbiAgICAgIHg6IGRyb25lLngsXG4gICAgICB5OiBkcm9uZS55LFxuICAgICAgcmFkaXVzOiAyLFxuICAgICAgbWF4UmFkaXVzOiAxMixcbiAgICAgIGNvbG9yOiAnI0ZGRjZENicsXG4gICAgICBsaWZlOiAwLjE0LFxuICAgICAgbWF4TGlmZTogMC4xNCxcbiAgICB9KTtcblxuICAgIC8vIDEuIENyaXNwIGNlbnRyYWwgZGV0b25hdGlvbiBmbGFzaCBjb3JlXG4gICAgdGhpcy5wYXJ0aWNsZXMucHVzaCh7XG4gICAgICBraW5kOiAnZmxhc2gnLFxuICAgICAgeDogZHJvbmUueCxcbiAgICAgIHk6IGRyb25lLnksXG4gICAgICBwcmV2WDogZHJvbmUueCxcbiAgICAgIHByZXZZOiBkcm9uZS55LFxuICAgICAgdng6IDAsXG4gICAgICB2eTogMCxcbiAgICAgIGdyYXZpdHk6IDAsXG4gICAgICBkcmFnOiAxLFxuICAgICAgc2l6ZTogYm9vc3RlZCA/IDkgOiA3LFxuICAgICAgZW5kU2l6ZTogMSxcbiAgICAgIGNvbG9yOiAnI0ZGRkZGRicsXG4gICAgICBjb2xvck1pZDogYm9vc3RlZCA/ICcjQThFQ0ZGJyA6ICcjRkZFNjgwJyxcbiAgICAgIGNvbG9yRW5kOiBjZmcuY29sb3IsXG4gICAgICBsaWZlOiAwLjEzLFxuICAgICAgbWF4TGlmZTogMC4xMyxcbiAgICAgIHNlZWQ6IE1hdGgucmFuZG9tKCksXG4gICAgfSk7XG5cbiAgICAvLyAyLiBFeHBhbmRpbmcgJiBkaXNzaXBhdGluZyBwaXhlbCBzbW9rZSBwdWZmcyAoZHJpZnQgZ2VudGx5IHVwd2FyZCAmIHdpdGggYnJlZXplKVxuICAgIGNvbnN0IHNtb2tlQ291bnQgPSA4O1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgc21va2VDb3VudDsgaSsrKSB7XG4gICAgICBjb25zdCBhbmdsZSA9IChNYXRoLlBJICogMiAqIGkpIC8gc21va2VDb3VudCArIChNYXRoLnJhbmRvbSgpIC0gMC41KSAqIDAuNTU7XG4gICAgICBjb25zdCBzcGVlZCA9IDEwICsgTWF0aC5yYW5kb20oKSAqIDIwO1xuICAgICAgY29uc3QgcHggPSBkcm9uZS54ICsgKE1hdGgucmFuZG9tKCkgLSAwLjUpICogODtcbiAgICAgIGNvbnN0IHB5ID0gZHJvbmUueSArIChNYXRoLnJhbmRvbSgpIC0gMC41KSAqIDY7XG4gICAgICBjb25zdCBtYXhMaWZlID0gMC40OCArIE1hdGgucmFuZG9tKCkgKiAwLjM0O1xuICAgICAgY29uc3Qgd2FybVRpbnQgPSBpICUgMyA9PT0gMDtcbiAgICAgIHRoaXMucGFydGljbGVzLnB1c2goe1xuICAgICAgICBraW5kOiAnc21va2UnLFxuICAgICAgICB4OiBweCxcbiAgICAgICAgeTogcHksXG4gICAgICAgIHByZXZYOiBweCxcbiAgICAgICAgcHJldlk6IHB5LFxuICAgICAgICB2eDogTWF0aC5jb3MoYW5nbGUpICogc3BlZWQgKyA1LFxuICAgICAgICB2eTogTWF0aC5zaW4oYW5nbGUpICogc3BlZWQgLSA2LFxuICAgICAgICBncmF2aXR5OiAtMTYgLSBNYXRoLnJhbmRvbSgpICogMTAsXG4gICAgICAgIGRyYWc6IDAuOTMsXG4gICAgICAgIHNpemU6IDMgKyAoaSAlIDIpLFxuICAgICAgICBlbmRTaXplOiA3ICsgTWF0aC5mbG9vcihNYXRoLnJhbmRvbSgpICogMyksXG4gICAgICAgIGNvbG9yOiB3YXJtVGludCA/ICcjRTREQ0M4JyA6ICcjQzZENEUyJyxcbiAgICAgICAgY29sb3JNaWQ6ICcjNzY4QkEwJyxcbiAgICAgICAgY29sb3JFbmQ6ICcjMzU0QTYxJyxcbiAgICAgICAgbGlmZTogbWF4TGlmZSxcbiAgICAgICAgbWF4TGlmZSxcbiAgICAgICAgc2VlZDogaSAqIDEuMzcgKyBNYXRoLnJhbmRvbSgpLFxuICAgICAgfSk7XG4gICAgfVxuXG4gICAgLy8gMy4gQ3Jpc3AgMTYtYml0IGZpZXJ5ICYgYWNjZW50IHBpeGVsIHNwYXJrcyB3aXRoIHZlbG9jaXR5ICsgZ3Jhdml0eVxuICAgIGNvbnN0IHNwYXJrUGFsZXR0ZXM6IFJlY29yZDxEcm9uZVR5cGUsIFtzdHJpbmcsIHN0cmluZywgc3RyaW5nXT4gPSB7XG4gICAgICBzdGFuZGFyZDogWycjRkZGRkZGJywgJyNGRkUyN0EnLCAnI0ZGN0IzMyddLFxuICAgICAgcmVjb246IFsnI0ZGRkZGRicsICcjRkZGMEEwJywgJyNFOEIwNTQnXSxcbiAgICAgIHN0ZWFsdGg6IFsnI0ZGRkZGRicsICcjQUVFQkZGJywgJyM3RUM4RTMnXSxcbiAgICAgIGphbW1lcjogWycjRkZGRkZGJywgJyNGRkI4REMnLCAnI0Q5NDY4RiddLFxuICAgIH07XG4gICAgY29uc3QgW2hvdENvbCwgbWlkQ29sLCBjb29sQ29sXSA9IHNwYXJrUGFsZXR0ZXNbZHJvbmUudHlwZV07XG4gICAgY29uc3Qgc3BhcmtDb3VudCA9IGJvb3N0ZWQgPyAyMiA6IDE4O1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgc3BhcmtDb3VudDsgaSsrKSB7XG4gICAgICBjb25zdCBhbmdsZSA9IChNYXRoLlBJICogMiAqIGkpIC8gc3BhcmtDb3VudCArIChNYXRoLnJhbmRvbSgpIC0gMC41KSAqIDAuNDU7XG4gICAgICBjb25zdCBzcGVlZCA9IDQ0ICsgTWF0aC5yYW5kb20oKSAqIDg0O1xuICAgICAgY29uc3QgcHggPSBkcm9uZS54ICsgKE1hdGgucmFuZG9tKCkgLSAwLjUpICogNjtcbiAgICAgIGNvbnN0IHB5ID0gZHJvbmUueSArIChNYXRoLnJhbmRvbSgpIC0gMC41KSAqIDU7XG4gICAgICBjb25zdCBtYXhMaWZlID0gMC4zNiArIE1hdGgucmFuZG9tKCkgKiAwLjM0O1xuICAgICAgY29uc3QgaXNDeWFuQm9vc3RTcGFyayA9IGJvb3N0ZWQgJiYgaSAlIDMgPT09IDA7XG4gICAgICBjb25zdCBpc0ZpZXJ5QWNjZW50ID0gZHJvbmUudHlwZSA9PT0gJ3N0ZWFsdGgnICYmIGkgJSAzID09PSAwO1xuICAgICAgdGhpcy5wYXJ0aWNsZXMucHVzaCh7XG4gICAgICAgIGtpbmQ6ICdzcGFyaycsXG4gICAgICAgIHg6IHB4LFxuICAgICAgICB5OiBweSxcbiAgICAgICAgcHJldlg6IHB4LFxuICAgICAgICBwcmV2WTogcHksXG4gICAgICAgIHZ4OiBNYXRoLmNvcyhhbmdsZSkgKiBzcGVlZCArIGRyb25lLnZ4ICogMC4xOCxcbiAgICAgICAgdnk6IE1hdGguc2luKGFuZ2xlKSAqIHNwZWVkIC0gMjIsXG4gICAgICAgIGdyYXZpdHk6IDExOCArIE1hdGgucmFuZG9tKCkgKiA1MixcbiAgICAgICAgZHJhZzogMC45NTUsXG4gICAgICAgIHNpemU6IGkgJSAyID09PSAwID8gMiA6IDEsXG4gICAgICAgIGVuZFNpemU6IDEsXG4gICAgICAgIGNvbG9yOiBob3RDb2wsXG4gICAgICAgIGNvbG9yTWlkOiBpc0N5YW5Cb29zdFNwYXJrID8gJyM3RUM4RTMnIDogaXNGaWVyeUFjY2VudCA/ICcjRkZFMjdBJyA6IG1pZENvbCxcbiAgICAgICAgY29sb3JFbmQ6IGlzQ3lhbkJvb3N0U3BhcmsgPyAnIzNBOUVDNCcgOiBpc0ZpZXJ5QWNjZW50ID8gJyNGRjdCMzMnIDogY29vbENvbCxcbiAgICAgICAgbGlmZTogbWF4TGlmZSxcbiAgICAgICAgbWF4TGlmZSxcbiAgICAgICAgc2VlZDogTWF0aC5yYW5kb20oKSxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIENhcCBwYXJ0aWNsZSBwb29sIGZvciByb2NrLXNvbGlkIDYwIEZQUyBvbiBtb2JpbGVcbiAgICBpZiAodGhpcy5wYXJ0aWNsZXMubGVuZ3RoID4gMjAwKSB7XG4gICAgICB0aGlzLnBhcnRpY2xlcy5zcGxpY2UoMCwgdGhpcy5wYXJ0aWNsZXMubGVuZ3RoIC0gMjAwKTtcbiAgICB9XG5cbiAgICAvLyBGbG9hdGluZyBzY29yZSBwb3B1cCAoa2VwdCBjcmlzcCAmIHJlYWRhYmxlIGFib3ZlIHNwYXJrcy9zbW9rZSlcbiAgICBjb25zdCB0ZXh0Q29sb3IgPSBib29zdGVkID8gJyM3RUM4RTMnIDogZHJvbmUudHlwZSA9PT0gJ3N0YW5kYXJkJyA/ICcjRkZFNkE4JyA6IGNmZy5jb2xvcjtcbiAgICB0aGlzLmZsb2F0aW5nVGV4dHMucHVzaCh7XG4gICAgICB4OiBNYXRoLm1heCgyNCwgTWF0aC5taW4oVklSVFVBTF9XIC0gMjQsIGRyb25lLngpKSxcbiAgICAgIHk6IE1hdGgubWF4KDY2LCBkcm9uZS55IC0gOCksXG4gICAgICB2eTogLTM0LFxuICAgICAgdGV4dDogYCske2dhaW5lZH1gLFxuICAgICAgY29sb3I6IHRleHRDb2xvcixcbiAgICAgIGxpZmU6IDAuODIsXG4gICAgICBtYXhMaWZlOiAwLjgyLFxuICAgIH0pO1xuXG4gICAgdGhpcy5jYWxsYmFja3Mub25TdGF0ZUNoYW5nZSgpO1xuICB9XG5cbiAgcHJpdmF0ZSBlbmRSb3VuZChyZWFzb246ICd0aW1lJyB8ICdsaXZlcycpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5zY3JlZW4gIT09ICdwbGF5aW5nJykgcmV0dXJuO1xuXG4gICAgdGhpcy5zY3JlZW4gPSAnZ2FtZW92ZXInO1xuICAgIHRoaXMuZW5kUmVhc29uID0gcmVhc29uO1xuICAgIHRoaXMuYm9vc3RUaW1lTGVmdCA9IDA7XG5cbiAgICBpZiAodGhpcy5zY29yZSA+IHRoaXMuYmVzdFNjb3JlKSB7XG4gICAgICB0aGlzLmJlc3RTY29yZSA9IHRoaXMuc2NvcmU7XG4gICAgICB0aGlzLmlzTmV3UmVjb3JkID0gdGhpcy5zY29yZSA+IDA7XG4gICAgICBzYXZlQmVzdFNjb3JlKHRoaXMuYmVzdFNjb3JlKS5jYXRjaCgoKSA9PiB7fSk7XG4gICAgfSBlbHNlIHtcbiAgICAgIHRoaXMuaXNOZXdSZWNvcmQgPSBmYWxzZTtcbiAgICB9XG5cbiAgICB0aGlzLnNvdW5kLnBsYXlSb3VuZEVuZCh0aGlzLmlzTmV3UmVjb3JkLCByZWFzb24gPT09ICdsaXZlcycpO1xuICAgIG5vdGlmeVJvdW5kQ29tcGxldGUodGhpcy5zY29yZSwgdGhpcy5pbnRlcmNlcHRlZCk7XG4gICAgdGhpcy5jYWxsYmFja3Mub25TdGF0ZUNoYW5nZSgpO1xuICB9XG5cbiAgcHVibGljIGdldERpZmZpY3VsdHlJbnRlbnNpdHkoKTogbnVtYmVyIHtcbiAgICBjb25zdCB0aW1lUHJvZ3Jlc3MgPSBNYXRoLm1pbigxLCB0aGlzLnJvdW5kRWxhcHNlZCAvIFJPVU5EX0RVUkFUSU9OKTtcbiAgICBjb25zdCBwZXJmQm9udXMgPSBNYXRoLm1pbigwLjI0LCB0aGlzLmludGVyY2VwdGVkICogMC4wMTIpO1xuICAgIHJldHVybiBNYXRoLm1pbigxLjE4LCB0aW1lUHJvZ3Jlc3MgKiAwLjk0ICsgcGVyZkJvbnVzKTtcbiAgfVxuXG4gIHB1YmxpYyBnZXREaWZmaWN1bHR5UGhhc2UoKTogMSB8IDIgfCAzIHtcbiAgICBjb25zdCBpbnRlbnNpdHkgPSB0aGlzLmdldERpZmZpY3VsdHlJbnRlbnNpdHkoKTtcbiAgICBpZiAodGhpcy5yb3VuZEVsYXBzZWQgPj0gMTkgfHwgaW50ZW5zaXR5ID49IDAuNjgpIHJldHVybiAzO1xuICAgIGlmICh0aGlzLnJvdW5kRWxhcHNlZCA+PSA5LjUgfHwgaW50ZW5zaXR5ID49IDAuMzQpIHJldHVybiAyO1xuICAgIHJldHVybiAxO1xuICB9XG5cbiAgcHJpdmF0ZSBjaG9vc2VEcm9uZVR5cGUoYWxsb3dKYW1tZXIgPSB0cnVlKTogRHJvbmVUeXBlIHtcbiAgICAvLyBTcGF3biB1cCB0byAzIGphbW1lciBkcm9uZXMgYXQgZXNjYWxhdGluZyBtb21lbnRzIGR1cmluZyB0aGUgMzBzIHNoaWZ0XG4gICAgY29uc3QgaGFzSmFtbWVyID0gdGhpcy5kcm9uZXMuc29tZSgoZCkgPT4gZC50eXBlID09PSAnamFtbWVyJyAmJiAhZC5hbWJpZW50KTtcbiAgICBpZiAoYWxsb3dKYW1tZXIgJiYgIWhhc0phbW1lcikge1xuICAgICAgaWYgKHRoaXMuamFtbWVyc1NwYXduZWQgPT09IDAgJiYgdGhpcy5yb3VuZEVsYXBzZWQgPj0gNy41KSB7XG4gICAgICAgIHRoaXMuamFtbWVyc1NwYXduZWQgPSAxO1xuICAgICAgICByZXR1cm4gJ2phbW1lcic7XG4gICAgICB9XG4gICAgICBpZiAodGhpcy5qYW1tZXJzU3Bhd25lZCA9PT0gMSAmJiB0aGlzLnJvdW5kRWxhcHNlZCA+PSAxNi4wKSB7XG4gICAgICAgIHRoaXMuamFtbWVyc1NwYXduZWQgPSAyO1xuICAgICAgICByZXR1cm4gJ2phbW1lcic7XG4gICAgICB9XG4gICAgICBpZiAodGhpcy5qYW1tZXJzU3Bhd25lZCA9PT0gMiAmJiB0aGlzLnJvdW5kRWxhcHNlZCA+PSAyMy4wKSB7XG4gICAgICAgIHRoaXMuamFtbWVyc1NwYXduZWQgPSAzO1xuICAgICAgICByZXR1cm4gJ2phbW1lcic7XG4gICAgICB9XG4gICAgfVxuXG4gICAgY29uc3QgaW50ZW5zaXR5ID0gdGhpcy5nZXREaWZmaWN1bHR5SW50ZW5zaXR5KCk7XG4gICAgY29uc3QgciA9IE1hdGgucmFuZG9tKCk7XG5cbiAgICBpZiAoaW50ZW5zaXR5IDwgMC4yMikge1xuICAgICAgLy8gRWFybHkgd2FybS11cDogbW9zdGx5IHN0YW5kYXJkLCBzb21lIHJlY29uXG4gICAgICBpZiAociA8IDAuNjYpIHJldHVybiAnc3RhbmRhcmQnO1xuICAgICAgaWYgKHIgPCAwLjkzKSByZXR1cm4gJ3JlY29uJztcbiAgICAgIHJldHVybiAnc3RlYWx0aCc7XG4gICAgfVxuICAgIGlmIChpbnRlbnNpdHkgPCAwLjU4KSB7XG4gICAgICAvLyBNaWQgc2hpZnQ6IGZhc3RlciByZWNvbiAmIHN0ZWFsdGggYXBwZWFyIGZyZXF1ZW50bHlcbiAgICAgIGlmIChyIDwgMC4zNikgcmV0dXJuICdzdGFuZGFyZCc7XG4gICAgICBpZiAociA8IDAuNzQpIHJldHVybiAncmVjb24nO1xuICAgICAgcmV0dXJuICdzdGVhbHRoJztcbiAgICB9XG4gICAgLy8gTGF0ZSBzaGlmdCAvIGhpZ2ggaW50ZXJjZXB0IHN0cmVhazogaW50ZW5zZSBtaXggb2YgcmVjb24gKCsyKSAmIHN0ZWFsdGggKCszKVxuICAgIGlmIChyIDwgMC4yKSByZXR1cm4gJ3N0YW5kYXJkJztcbiAgICBpZiAociA8IDAuNTgpIHJldHVybiAncmVjb24nO1xuICAgIHJldHVybiAnc3RlYWx0aCc7XG4gIH1cblxuICBwcml2YXRlIHNwYXduRHJvbmUoXG4gICAgdHlwZTogRHJvbmVUeXBlLFxuICAgIGFtYmllbnQgPSBmYWxzZSxcbiAgICBmb3JjZWRYPzogbnVtYmVyLFxuICAgIGZvcmNlZFk/OiBudW1iZXIsXG4gICAgZm9yY2VkRGlyPzogMSB8IC0xLFxuICAgIHNwZWVkTXVsdGlwbGllciA9IDEsXG4gICk6IHZvaWQge1xuICAgIGNvbnN0IGNmZyA9IERST05FX0NPTkZJR1t0eXBlXTtcbiAgICBjb25zdCBkaXI6IDEgfCAtMSA9IGZvcmNlZERpciA/PyAoTWF0aC5yYW5kb20oKSA8IDAuNSA/IDEgOiAtMSk7XG4gICAgY29uc3QgaW50ZW5zaXR5ID0gdGhpcy5nZXREaWZmaWN1bHR5SW50ZW5zaXR5KCk7XG4gICAgY29uc3Qgc3BlZWRGYWN0b3IgPSBhbWJpZW50XG4gICAgICA/IDAuNTVcbiAgICAgIDogKDEuMDIgKyBNYXRoLm1pbigwLjU2LCBpbnRlbnNpdHkgKiAwLjQ4KSkgKiBzcGVlZE11bHRpcGxpZXI7XG4gICAgY29uc3Qgc3BlZWQgPVxuICAgICAgKGNmZy5taW5TcGVlZCArIE1hdGgucmFuZG9tKCkgKiAoY2ZnLm1heFNwZWVkIC0gY2ZnLm1pblNwZWVkKSkgKiBzcGVlZEZhY3RvcjtcblxuICAgIGNvbnN0IG1pblkgPSA3NDtcbiAgICBjb25zdCBtYXhZID0gMjc2O1xuICAgIGxldCBiYXNlWSA9IGZvcmNlZFkgPz8gbWluWSArIE1hdGgucmFuZG9tKCkgKiAobWF4WSAtIG1pblkpO1xuXG4gICAgLy8gQXZvaWQgc3Bhd25pbmcgZGlyZWN0bHkgb24gdG9wIG9mIGFub3RoZXIgZHJvbmUncyBhbHRpdHVkZVxuICAgIGlmIChmb3JjZWRZID09PSB1bmRlZmluZWQgJiYgdGhpcy5kcm9uZXMubGVuZ3RoID4gMCkge1xuICAgICAgZm9yIChsZXQgYXR0ZW1wdCA9IDA7IGF0dGVtcHQgPCA2OyBhdHRlbXB0KyspIHtcbiAgICAgICAgY29uc3QgdG9vQ2xvc2UgPSB0aGlzLmRyb25lcy5zb21lKChkKSA9PiBNYXRoLmFicyhkLmJhc2VZIC0gYmFzZVkpIDwgMzApO1xuICAgICAgICBpZiAoIXRvb0Nsb3NlKSBicmVhaztcbiAgICAgICAgYmFzZVkgPSBtaW5ZICsgTWF0aC5yYW5kb20oKSAqIChtYXhZIC0gbWluWSk7XG4gICAgICB9XG4gICAgfVxuXG4gICAgY29uc3Qgc3RhcnRYID0gZm9yY2VkWCA/PyAoZGlyID09PSAxID8gLTIyIDogVklSVFVBTF9XICsgMjIpO1xuICAgIGNvbnN0IHdhdmVCb29zdCA9IGFtYmllbnQgPyAxIDogMSArIE1hdGgubWluKDAuMzUsIGludGVuc2l0eSAqIDAuMyk7XG5cbiAgICB0aGlzLmRyb25lcy5wdXNoKHtcbiAgICAgIGlkOiB0aGlzLm5leHREcm9uZUlkKyssXG4gICAgICB0eXBlLFxuICAgICAgeDogc3RhcnRYLFxuICAgICAgeTogYmFzZVksXG4gICAgICBiYXNlWSxcbiAgICAgIHZ4OiBzcGVlZCAqIGRpcixcbiAgICAgIGRpcixcbiAgICAgIHBvaW50czogY2ZnLnBvaW50cyxcbiAgICAgIGhpdFJhZGl1czogY2ZnLmhpdFJhZGl1cyxcbiAgICAgIHdhdmVBbXA6IGNmZy53YXZlQW1wICogd2F2ZUJvb3N0LFxuICAgICAgd2F2ZUZyZXE6IGNmZy53YXZlRnJlcSAqIChhbWJpZW50ID8gMSA6IDEgKyBNYXRoLm1pbigwLjI1LCBpbnRlbnNpdHkgKiAwLjIyKSksXG4gICAgICBwaGFzZTogTWF0aC5yYW5kb20oKSAqIE1hdGguUEkgKiAyLFxuICAgICAgYmxpbmtQaGFzZTogTWF0aC5yYW5kb20oKSAqIE1hdGguUEkgKiAyLFxuICAgICAgcm90b3JQaGFzZTogTWF0aC5yYW5kb20oKSAqIE1hdGguUEkgKiAyLFxuICAgICAgYW1iaWVudCxcbiAgICB9KTtcblxuICAgIGlmICghYW1iaWVudCAmJiB0eXBlID09PSAnamFtbWVyJykge1xuICAgICAgdGhpcy5zb3VuZC5wbGF5SmFtbWVyQWxlcnQoKTtcbiAgICAgIHRoaXMuY2FsbGJhY2tzLm9uU3RhdGVDaGFuZ2UoKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHNwYXduV2F2ZShjb3VudDogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgbWluWSA9IDc2O1xuICAgIGNvbnN0IG1heFkgPSAyNzI7XG4gICAgY29uc3QgYmFuZEhlaWdodCA9IChtYXhZIC0gbWluWSkgLyBNYXRoLm1heCgxLCBjb3VudCk7XG4gICAgY29uc3QgZmlyc3REaXI6IDEgfCAtMSA9IE1hdGgucmFuZG9tKCkgPCAwLjUgPyAxIDogLTE7XG5cbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IGNvdW50OyBpKyspIHtcbiAgICAgIGNvbnN0IGJhbmRNaW4gPSBtaW5ZICsgaSAqIGJhbmRIZWlnaHQgKyA2O1xuICAgICAgY29uc3QgYmFuZE1heCA9IG1pblkgKyAoaSArIDEpICogYmFuZEhlaWdodCAtIDY7XG4gICAgICBjb25zdCB5ID0gYmFuZE1pbiArIE1hdGgucmFuZG9tKCkgKiBNYXRoLm1heCg0LCBiYW5kTWF4IC0gYmFuZE1pbik7XG4gICAgICAvLyBBbHRlcm5hdGUgbGVmdC9yaWdodCBlbnRyeSBvbiBtdWx0aS1kcm9uZSB3YXZlcyBzbyBwbGF5ZXIgc2NhbnMgYm90aCBmbGFua3NcbiAgICAgIGNvbnN0IGRpcjogMSB8IC0xID0gaSAlIDIgPT09IDAgPyBmaXJzdERpciA6IChmaXJzdERpciA9PT0gMSA/IC0xIDogMSk7XG4gICAgICAvLyBTbGlnaHQgaG9yaXpvbnRhbCBzdGFnZ2VyIHNvIHdhdmUgZHJvbmVzIGVudGVyIGNyaXNwbHkgaW4gZm9ybWF0aW9uXG4gICAgICBjb25zdCBzdGFnZ2VyID0gaSAqICgxNCArIE1hdGgucmFuZG9tKCkgKiAxNCk7XG4gICAgICBjb25zdCB4ID0gZGlyID09PSAxID8gLTIyIC0gc3RhZ2dlciA6IFZJUlRVQUxfVyArIDIyICsgc3RhZ2dlcjtcbiAgICAgIGNvbnN0IHR5cGUgPSB0aGlzLmNob29zZURyb25lVHlwZShpID09PSAwKTtcbiAgICAgIHRoaXMuc3Bhd25Ecm9uZSh0eXBlLCBmYWxzZSwgeCwgeSwgZGlyLCBjb3VudCA+PSAzID8gMS4wNCA6IDEuMCk7XG4gICAgfVxuXG4gICAgaWYgKGNvdW50ID49IDMgJiYgdGhpcy5yb3VuZEVsYXBzZWQgLSB0aGlzLmxhc3RXYXZlQWxlcnRUaW1lID4gNC41KSB7XG4gICAgICB0aGlzLmxhc3RXYXZlQWxlcnRUaW1lID0gdGhpcy5yb3VuZEVsYXBzZWQ7XG4gICAgICB0aGlzLmZsb2F0aW5nVGV4dHMucHVzaCh7XG4gICAgICAgIHg6IFZJUlRVQUxfVyAqIDAuNSxcbiAgICAgICAgeTogOTYsXG4gICAgICAgIHZ5OiAtMTQsXG4gICAgICAgIHRleHQ6ICdcdTA0MTJcdTA0MUVcdTA0MUJcdTA0MURcdTA0MTAgXHUwNDExXHUwNDFGXHUwNDFCXHUwNDEwIScsXG4gICAgICAgIGNvbG9yOiAnI0U4QjA1NCcsXG4gICAgICAgIGxpZmU6IDEuMDUsXG4gICAgICAgIG1heExpZmU6IDEuMDUsXG4gICAgICB9KTtcbiAgICB9XG4gIH1cblxuICBwdWJsaWMgc3RlcChkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgaWYgKHRoaXMucGF1c2VkKSByZXR1cm47XG4gICAgY29uc3QgY2xhbXBlZER0ID0gTWF0aC5taW4oMC4wNSwgTWF0aC5tYXgoMCwgZHQpKTtcbiAgICB0aGlzLmVsYXBzZWQgKz0gY2xhbXBlZER0O1xuXG4gICAgLy8gRHJpZnQgdHdpbGlnaHQgY2xvdWRzIHNsb3dseSBhY3Jvc3MgdGhlIHNreVxuICAgIGZvciAoY29uc3QgYyBvZiB0aGlzLmNsb3Vkcykge1xuICAgICAgYy54ICs9IGMuc3BlZWQgKiBjbGFtcGVkRHQ7XG4gICAgICBpZiAoYy54ID4gVklSVFVBTF9XICsgMjQpIHtcbiAgICAgICAgYy54ID0gLWMud2lkdGggLSAxODtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBEcmlmdCBzdWJ0bGUgbmlnaHQgbWlzdCBiYW5kcyBhbG9uZyB0aGUgbG93ZXIgaG9yaXpvblxuICAgIGZvciAoY29uc3QgbSBvZiB0aGlzLm1pc3RCYW5kcykge1xuICAgICAgbS54ICs9IG0uc3BlZWQgKiBjbGFtcGVkRHQ7XG4gICAgICBpZiAobS54ID4gVklSVFVBTF9XICsgMzApIHtcbiAgICAgICAgbS54ID0gLW0ud2lkdGggLSAyMDtcbiAgICAgIH1cbiAgICB9XG5cbiAgICBpZiAodGhpcy5kYW1hZ2VGbGFzaFRpbWVyID4gMCkge1xuICAgICAgdGhpcy5kYW1hZ2VGbGFzaFRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5kYW1hZ2VGbGFzaFRpbWVyIC0gY2xhbXBlZER0KTtcbiAgICB9XG4gICAgaWYgKHRoaXMuYm9vc3RGbGFzaFRpbWVyID4gMCkge1xuICAgICAgdGhpcy5ib29zdEZsYXNoVGltZXIgPSBNYXRoLm1heCgwLCB0aGlzLmJvb3N0Rmxhc2hUaW1lciAtIGNsYW1wZWREdCk7XG4gICAgfVxuICAgIGlmICh0aGlzLm9ic2VydmVyR2xpbnRUaW1lciA+IDApIHtcbiAgICAgIHRoaXMub2JzZXJ2ZXJHbGludFRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5vYnNlcnZlckdsaW50VGltZXIgLSBjbGFtcGVkRHQpO1xuICAgIH1cbiAgICBpZiAodGhpcy5tdXp6bGVGbGFzaFRpbWVyID4gMCkge1xuICAgICAgdGhpcy5tdXp6bGVGbGFzaFRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5tdXp6bGVGbGFzaFRpbWVyIC0gY2xhbXBlZER0KTtcbiAgICB9XG4gICAgaWYgKHRoaXMucmVjb2lsVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLnJlY29pbFRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5yZWNvaWxUaW1lciAtIGNsYW1wZWREdCk7XG4gICAgfVxuXG4gICAgLy8gT2JzZXJ2ZXIgaWRsZSBzY2FuIG9yIGhvbGQgdGltZXJcbiAgICBpZiAodGhpcy5vYnNlcnZlckhvbGRUaW1lciA+IDApIHtcbiAgICAgIHRoaXMub2JzZXJ2ZXJIb2xkVGltZXIgPSBNYXRoLm1heCgwLCB0aGlzLm9ic2VydmVySG9sZFRpbWVyIC0gY2xhbXBlZER0KTtcbiAgICAgIGlmICh0aGlzLm9ic2VydmVySG9sZFRpbWVyID09PSAwKSB7XG4gICAgICAgIHRoaXMub2JzZXJ2ZXJQb3NlID0gMTtcbiAgICAgIH1cbiAgICB9IGVsc2UgaWYgKHRoaXMuc2NyZWVuICE9PSAncGxheWluZycpIHtcbiAgICAgIGNvbnN0IHNjYW5DeWNsZSA9IE1hdGguZmxvb3IodGhpcy5lbGFwc2VkICogMC41NSkgJSA0O1xuICAgICAgdGhpcy5vYnNlcnZlclBvc2UgPSBzY2FuQ3ljbGUgPT09IDEgPyAwIDogc2NhbkN5Y2xlID09PSAzID8gMiA6IDE7XG4gICAgfVxuXG4gICAgLy8gVXBkYXRlIGV4cGxvc2lvbiBzcGFya3MsIHNtb2tlIHB1ZmZzICYgZmxhc2ggY29yZXNcbiAgICBjb25zdCBkcmFnUG93ID0gY2xhbXBlZER0ICogNjA7XG4gICAgZm9yIChsZXQgaSA9IHRoaXMucGFydGljbGVzLmxlbmd0aCAtIDE7IGkgPj0gMDsgaS0tKSB7XG4gICAgICBjb25zdCBwID0gdGhpcy5wYXJ0aWNsZXNbaV07XG4gICAgICBwLmxpZmUgLT0gY2xhbXBlZER0O1xuICAgICAgaWYgKHAubGlmZSA8PSAwKSB7XG4gICAgICAgIHRoaXMucGFydGljbGVzLnNwbGljZShpLCAxKTtcbiAgICAgICAgY29udGludWU7XG4gICAgICB9XG4gICAgICBwLnByZXZYID0gcC54O1xuICAgICAgcC5wcmV2WSA9IHAueTtcbiAgICAgIHAudnkgKz0gcC5ncmF2aXR5ICogY2xhbXBlZER0O1xuICAgICAgcC54ICs9IHAudnggKiBjbGFtcGVkRHQ7XG4gICAgICBwLnkgKz0gcC52eSAqIGNsYW1wZWREdDtcbiAgICAgIGlmIChwLmRyYWcgPCAxKSB7XG4gICAgICAgIGNvbnN0IGRhbXBpbmcgPSBNYXRoLnBvdyhwLmRyYWcsIGRyYWdQb3cpO1xuICAgICAgICBwLnZ4ICo9IGRhbXBpbmc7XG4gICAgICAgIHAudnkgKj0gZGFtcGluZztcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBVcGRhdGUgZmxhc2ggcmluZ3NcbiAgICBmb3IgKGxldCBpID0gdGhpcy5yaW5ncy5sZW5ndGggLSAxOyBpID49IDA7IGktLSkge1xuICAgICAgY29uc3QgciA9IHRoaXMucmluZ3NbaV07XG4gICAgICByLmxpZmUgLT0gY2xhbXBlZER0O1xuICAgICAgaWYgKHIubGlmZSA8PSAwKSB7XG4gICAgICAgIHRoaXMucmluZ3Muc3BsaWNlKGksIDEpO1xuICAgICAgICBjb250aW51ZTtcbiAgICAgIH1cbiAgICAgIGNvbnN0IHByb2dyZXNzID0gMSAtIHIubGlmZSAvIHIubWF4TGlmZTtcbiAgICAgIHIucmFkaXVzID0gMyArIChyLm1heFJhZGl1cyAtIDMpICogcHJvZ3Jlc3M7XG4gICAgfVxuXG4gICAgLy8gVXBkYXRlIGZsb2F0aW5nIHNjb3JlIHRleHRzXG4gICAgZm9yIChsZXQgaSA9IHRoaXMuZmxvYXRpbmdUZXh0cy5sZW5ndGggLSAxOyBpID49IDA7IGktLSkge1xuICAgICAgY29uc3QgdCA9IHRoaXMuZmxvYXRpbmdUZXh0c1tpXTtcbiAgICAgIHQubGlmZSAtPSBjbGFtcGVkRHQ7XG4gICAgICBpZiAodC5saWZlIDw9IDApIHtcbiAgICAgICAgdGhpcy5mbG9hdGluZ1RleHRzLnNwbGljZShpLCAxKTtcbiAgICAgICAgY29udGludWU7XG4gICAgICB9XG4gICAgICB0LnkgKz0gdC52eSAqIGNsYW1wZWREdDtcbiAgICAgIHQudnkgKj0gMC45NTtcbiAgICB9XG5cbiAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdwbGF5aW5nJykge1xuICAgICAgdGhpcy5zdGVwUGxheWluZyhjbGFtcGVkRHQpO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLnN0ZXBBbWJpZW50KGNsYW1wZWREdCk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBzdGVwQW1iaWVudChkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgdGhpcy5hbWJpZW50U3Bhd25UaW1lciAtPSBkdDtcbiAgICBpZiAodGhpcy5hbWJpZW50U3Bhd25UaW1lciA8PSAwICYmIHRoaXMuZHJvbmVzLmxlbmd0aCA8IDIpIHtcbiAgICAgIGNvbnN0IHR5cGVzOiBEcm9uZVR5cGVbXSA9IFsnc3RhbmRhcmQnLCAncmVjb24nLCAnc3RlYWx0aCddO1xuICAgICAgdGhpcy5zcGF3bkRyb25lKHR5cGVzW01hdGguZmxvb3IoTWF0aC5yYW5kb20oKSAqIHR5cGVzLmxlbmd0aCldLCB0cnVlKTtcbiAgICAgIHRoaXMuYW1iaWVudFNwYXduVGltZXIgPSAyLjQgKyBNYXRoLnJhbmRvbSgpICogMS44O1xuICAgIH1cblxuICAgIGZvciAobGV0IGkgPSB0aGlzLmRyb25lcy5sZW5ndGggLSAxOyBpID49IDA7IGktLSkge1xuICAgICAgY29uc3QgZCA9IHRoaXMuZHJvbmVzW2ldO1xuICAgICAgZC54ICs9IGQudnggKiBkdDtcbiAgICAgIGQucGhhc2UgKz0gZC53YXZlRnJlcSAqIGR0O1xuICAgICAgZC5ibGlua1BoYXNlICs9IGR0ICogNztcbiAgICAgIGQucm90b3JQaGFzZSArPSBkdCAqIDMyO1xuICAgICAgZC55ID0gZC5iYXNlWSArIE1hdGguc2luKGQucGhhc2UpICogZC53YXZlQW1wO1xuXG4gICAgICBpZiAoKGQuZGlyID09PSAxICYmIGQueCA+IFZJUlRVQUxfVyArIDMwKSB8fCAoZC5kaXIgPT09IC0xICYmIGQueCA8IC0zMCkpIHtcbiAgICAgICAgdGhpcy5kcm9uZXMuc3BsaWNlKGksIDEpO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc3RlcFBsYXlpbmcoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IHByZXZTZWNvbmQgPSBNYXRoLmNlaWwodGhpcy50aW1lTGVmdCk7XG4gICAgdGhpcy5yb3VuZEVsYXBzZWQgKz0gZHQ7XG4gICAgdGhpcy50aW1lTGVmdCA9IE1hdGgubWF4KDAsIHRoaXMudGltZUxlZnQgLSBkdCk7XG5cbiAgICBpZiAodGhpcy5ib29zdFRpbWVMZWZ0ID4gMCkge1xuICAgICAgdGhpcy5ib29zdFRpbWVMZWZ0ID0gTWF0aC5tYXgoMCwgdGhpcy5ib29zdFRpbWVMZWZ0IC0gZHQpO1xuICAgIH1cblxuICAgIGlmICh0aGlzLnRpbWVMZWZ0IDw9IDApIHtcbiAgICAgIHRoaXMuZW5kUm91bmQoJ3RpbWUnKTtcbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICAvLyBQcm9ncmVzc2l2ZSBkaWZmaWN1bHR5IHJhbXAgb3ZlciB0aGUgMzBzIHNoaWZ0ICsgaW50ZXJjZXB0IG1vbWVudHVtXG4gICAgY29uc3QgaW50ZW5zaXR5ID0gdGhpcy5nZXREaWZmaWN1bHR5SW50ZW5zaXR5KCk7XG4gICAgY29uc3QgbWF4Q29uY3VycmVudCA9XG4gICAgICBpbnRlbnNpdHkgPj0gMC43OCA/IDggOiBpbnRlbnNpdHkgPj0gMC40OCA/IDYgOiBpbnRlbnNpdHkgPj0gMC4yMiA/IDUgOiAzO1xuXG4gICAgdGhpcy5zcGF3blRpbWVyIC09IGR0O1xuICAgIGlmICh0aGlzLnNwYXduVGltZXIgPD0gMCAmJiB0aGlzLmRyb25lcy5sZW5ndGggPCBtYXhDb25jdXJyZW50KSB7XG4gICAgICBjb25zdCBzbG90c0F2YWlsYWJsZSA9IG1heENvbmN1cnJlbnQgLSB0aGlzLmRyb25lcy5sZW5ndGg7XG4gICAgICBsZXQgd2F2ZUNvdW50ID0gMTtcblxuICAgICAgaWYgKHRoaXMucm91bmRFbGFwc2VkID49IDE4LjUgJiYgc2xvdHNBdmFpbGFibGUgPj0gMyAmJiBNYXRoLnJhbmRvbSgpIDwgMC4yNikge1xuICAgICAgICB3YXZlQ291bnQgPSAzO1xuICAgICAgfSBlbHNlIGlmIChcbiAgICAgICAgKHRoaXMucm91bmRFbGFwc2VkID49IDEwLjUgfHwgaW50ZW5zaXR5ID49IDAuMzgpICYmXG4gICAgICAgIHNsb3RzQXZhaWxhYmxlID49IDIgJiZcbiAgICAgICAgTWF0aC5yYW5kb20oKSA8ICh0aGlzLnJvdW5kRWxhcHNlZCA+PSAxOC41ID8gMC41MiA6IDAuMzQpXG4gICAgICApIHtcbiAgICAgICAgd2F2ZUNvdW50ID0gMjtcbiAgICAgIH1cblxuICAgICAgaWYgKHdhdmVDb3VudCA+IDEpIHtcbiAgICAgICAgdGhpcy5zcGF3bldhdmUod2F2ZUNvdW50KTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGNvbnN0IHR5cGUgPSB0aGlzLmNob29zZURyb25lVHlwZSgpO1xuICAgICAgICB0aGlzLnNwYXduRHJvbmUodHlwZSwgZmFsc2UpO1xuICAgICAgfVxuXG4gICAgICAvLyBCYXNlIGludGVydmFsIHRpZ2h0ZW5zIGZyb20gfjAuOTVzIGRvd24gdG8gfjAuMzZzIGluIHRoZSBmaW5hbCBzdHJldGNoXG4gICAgICBjb25zdCBiYXNlSW50ZXJ2YWwgPSBNYXRoLm1heCgwLjM2LCAwLjk2IC0gaW50ZW5zaXR5ICogMC41Nik7XG4gICAgICBjb25zdCB3YXZlUGF1c2VGYWN0b3IgPSB3YXZlQ291bnQgPT09IDMgPyAxLjM4IDogd2F2ZUNvdW50ID09PSAyID8gMS4xOCA6IDEuMDtcbiAgICAgIHRoaXMuc3Bhd25UaW1lciA9IGJhc2VJbnRlcnZhbCAqIHdhdmVQYXVzZUZhY3RvciAqICgwLjgyICsgTWF0aC5yYW5kb20oKSAqIDAuMzYpO1xuICAgIH1cblxuICAgIGxldCBzdGF0ZURpcnR5ID0gTWF0aC5jZWlsKHRoaXMudGltZUxlZnQpICE9PSBwcmV2U2Vjb25kO1xuXG4gICAgZm9yIChsZXQgaSA9IHRoaXMuZHJvbmVzLmxlbmd0aCAtIDE7IGkgPj0gMDsgaS0tKSB7XG4gICAgICBjb25zdCBkID0gdGhpcy5kcm9uZXNbaV07XG4gICAgICBkLnggKz0gZC52eCAqIGR0O1xuICAgICAgZC5waGFzZSArPSBkLndhdmVGcmVxICogZHQ7XG4gICAgICBkLmJsaW5rUGhhc2UgKz0gZHQgKiA4LjU7XG4gICAgICBkLnJvdG9yUGhhc2UgKz0gZHQgKiAzNjtcbiAgICAgIGQueSA9IGQuYmFzZVkgKyBNYXRoLnNpbihkLnBoYXNlKSAqIGQud2F2ZUFtcDtcblxuICAgICAgY29uc3QgZXNjYXBlZCA9XG4gICAgICAgIChkLmRpciA9PT0gMSAmJiBkLnggPiBWSVJUVUFMX1cgKyAyNCkgfHwgKGQuZGlyID09PSAtMSAmJiBkLnggPCAtMjQpO1xuICAgICAgaWYgKGVzY2FwZWQpIHtcbiAgICAgICAgdGhpcy5kcm9uZXMuc3BsaWNlKGksIDEpO1xuICAgICAgICB0aGlzLmxpdmVzID0gTWF0aC5tYXgoMCwgdGhpcy5saXZlcyAtIDEpO1xuICAgICAgICB0aGlzLmRhbWFnZUZsYXNoVGltZXIgPSAwLjM1O1xuICAgICAgICB0aGlzLnNvdW5kLnBsYXlFc2NhcGUoKTtcbiAgICAgICAgdGhpcy52aWJyYXRlKDM1KTtcbiAgICAgICAgc3RhdGVEaXJ0eSA9IHRydWU7XG5cbiAgICAgICAgaWYgKHRoaXMubGl2ZXMgPD0gMCkge1xuICAgICAgICAgIHRoaXMuZW5kUm91bmQoJ2xpdmVzJyk7XG4gICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuXG4gICAgaWYgKHN0YXRlRGlydHkgfHwgdGhpcy5ib29zdFRpbWVMZWZ0ID4gMCkge1xuICAgICAgdGhpcy5jYWxsYmFja3Mub25TdGF0ZUNoYW5nZSgpO1xuICAgIH1cbiAgfVxuXG4gIHB1YmxpYyBzaW0oc2Vjb25kczogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgZml4ZWRTdGVwID0gMSAvIDYwO1xuICAgIGxldCByZW1haW5pbmcgPSBNYXRoLm1heCgwLCBzZWNvbmRzKTtcbiAgICB3aGlsZSAocmVtYWluaW5nID4gMC4wMDAxKSB7XG4gICAgICBjb25zdCBjaHVuayA9IE1hdGgubWluKGZpeGVkU3RlcCwgcmVtYWluaW5nKTtcbiAgICAgIHRoaXMuc3RlcChjaHVuayk7XG4gICAgICByZW1haW5pbmcgLT0gY2h1bms7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSB2aWJyYXRlKG1zOiBudW1iZXIpOiB2b2lkIHtcbiAgICB0cnkge1xuICAgICAgbmF2aWdhdG9yLnZpYnJhdGU/Lihtcyk7XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBJZ25vcmUgdW5zdXBwb3J0ZWQgZGV2aWNlc1xuICAgIH1cbiAgfVxuXG4gIHB1YmxpYyBnZXRTbmFwc2hvdCgpOiBHYW1lU25hcHNob3Qge1xuICAgIHJldHVybiB7XG4gICAgICBzY3JlZW46IHRoaXMuc2NyZWVuLFxuICAgICAgc2NvcmU6IHRoaXMuc2NvcmUsXG4gICAgICBiZXN0U2NvcmU6IHRoaXMuYmVzdFNjb3JlLFxuICAgICAgaW50ZXJjZXB0ZWQ6IHRoaXMuaW50ZXJjZXB0ZWQsXG4gICAgICBsaXZlczogdGhpcy5saXZlcyxcbiAgICAgIHRpbWVMZWZ0OiBOdW1iZXIodGhpcy50aW1lTGVmdC50b0ZpeGVkKDIpKSxcbiAgICAgIGlzTmV3UmVjb3JkOiB0aGlzLmlzTmV3UmVjb3JkLFxuICAgICAgZW5kUmVhc29uOiB0aGlzLmVuZFJlYXNvbixcbiAgICAgIGJvb3N0Q2hhcmdlOiBNYXRoLnJvdW5kKHRoaXMuYm9vc3RDaGFyZ2UpLFxuICAgICAgYm9vc3RUaW1lTGVmdDogTnVtYmVyKHRoaXMuYm9vc3RUaW1lTGVmdC50b0ZpeGVkKDIpKSxcbiAgICAgIGphbW1lZDogdGhpcy5pc0phbW1lZCgpLFxuICAgICAgbXV0ZWQ6IHRoaXMuc291bmQuaXNNdXRlZCgpLFxuICAgICAgYWN0aXZlRHJvbmVzOiB0aGlzLmRyb25lcy5maWx0ZXIoKGQpID0+ICFkLmFtYmllbnQpLmxlbmd0aCxcbiAgICAgIGRpZmZpY3VsdHlQaGFzZTogdGhpcy5nZXREaWZmaWN1bHR5UGhhc2UoKSxcbiAgICAgIHBsYXllcjoge1xuICAgICAgICBwb3NlOiB0aGlzLm9ic2VydmVyUG9zZSxcbiAgICAgICAgbG9va1g6IE1hdGgucm91bmQodGhpcy5sb29rWCksXG4gICAgICAgIGxvb2tZOiBNYXRoLnJvdW5kKHRoaXMubG9va1kpLFxuICAgICAgfSxcbiAgICB9O1xuICB9XG59XG4iLCAiaW1wb3J0IHR5cGUgeyBDbG91ZCwgRHJvbmUsIERyb25lVHlwZSwgTWlzdEJhbmQsIFBhcnRpY2xlIH0gZnJvbSAnLi90eXBlcyc7XG5pbXBvcnQgeyBQb3N0VnZuR2FtZSwgVklSVFVBTF9ILCBWSVJUVUFMX1cgfSBmcm9tICcuL2dhbWUnO1xuXG5leHBvcnQgaW50ZXJmYWNlIExvYWRlZEFzc2V0cyB7XG4gIGJnOiBIVE1MSW1hZ2VFbGVtZW50O1xuICBvYnNlcnZlcjogSFRNTEltYWdlRWxlbWVudDtcbiAgZHJvbmVzOiBSZWNvcmQ8RHJvbmVUeXBlLCBIVE1MSW1hZ2VFbGVtZW50Pjtcbn1cblxuY29uc3QgQkVBQ09OX1ggPSAyNDI7XG5jb25zdCBCRUFDT05fWSA9IDgxO1xuXG5jb25zdCBPQlNFUlZFUl9DRUxMX1NJWkUgPSAxMDA7XG5jb25zdCBPQlNFUlZFUl9EUkFXX1ggPSA4NTtcbmNvbnN0IE9CU0VSVkVSX0RSQVdfWSA9IDM4MDtcblxuY29uc3QgTVVaWkxFX09GRlNFVFM6IFJlY29yZDwwIHwgMSB8IDIsIHsgeDogbnVtYmVyOyB5OiBudW1iZXI7IGRpclg6IG51bWJlcjsgZGlyWTogbnVtYmVyIH0+ID0ge1xuICAwOiB7IHg6IDYsIHk6IDIwLCBkaXJYOiAtMC43OCwgZGlyWTogLTAuNjIgfSxcbiAgMTogeyB4OiA5MSwgeTogNSwgZGlyWDogMC41NiwgZGlyWTogLTAuODMgfSxcbiAgMjogeyB4OiA5NSwgeTogMjEsIGRpclg6IDAuNzgsIGRpclk6IC0wLjYyIH0sXG59O1xuXG5mdW5jdGlvbiBsb2FkSW1hZ2Uoc3JjOiBzdHJpbmcpOiBQcm9taXNlPEhUTUxJbWFnZUVsZW1lbnQ+IHtcbiAgcmV0dXJuIG5ldyBQcm9taXNlKChyZXNvbHZlLCByZWplY3QpID0+IHtcbiAgICBjb25zdCBpbWcgPSBuZXcgSW1hZ2UoKTtcbiAgICBpbWcub25sb2FkID0gKCkgPT4gcmVzb2x2ZShpbWcpO1xuICAgIGltZy5vbmVycm9yID0gKCkgPT4gcmVqZWN0KG5ldyBFcnJvcihgRmFpbGVkIHRvIGxvYWQgJHtzcmN9YCkpO1xuICAgIGltZy5zcmMgPSBzcmM7XG4gIH0pO1xufVxuXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gbG9hZEdhbWVBc3NldHMoKTogUHJvbWlzZTxMb2FkZWRBc3NldHM+IHtcbiAgY29uc3QgW2JnLCBvYnNlcnZlciwgc3RhbmRhcmQsIHJlY29uLCBzdGVhbHRoLCBqYW1tZXJdID0gYXdhaXQgUHJvbWlzZS5hbGwoW1xuICAgIGxvYWRJbWFnZSgnYXNzZXRzL2JhY2tncm91bmRzL3Jvb2Z0b3BfcGl4ZWwucG5nJyksXG4gICAgbG9hZEltYWdlKCdhc3NldHMvc3ByaXRlcy9vYnNlcnZlcl9waXhlbC5wbmcnKSxcbiAgICBsb2FkSW1hZ2UoJ2Fzc2V0cy9zcHJpdGVzL2Ryb25lX3N0YW5kYXJkX3BpeGVsLnBuZycpLFxuICAgIGxvYWRJbWFnZSgnYXNzZXRzL3Nwcml0ZXMvZHJvbmVfcmVjb25fcGl4ZWwucG5nJyksXG4gICAgbG9hZEltYWdlKCdhc3NldHMvc3ByaXRlcy9kcm9uZV9zdGVhbHRoX3BpeGVsLnBuZycpLFxuICAgIGxvYWRJbWFnZSgnYXNzZXRzL3Nwcml0ZXMvZHJvbmVfamFtbWVyX3BpeGVsLnBuZycpLFxuICBdKTtcblxuICByZXR1cm4ge1xuICAgIGJnLFxuICAgIG9ic2VydmVyLFxuICAgIGRyb25lczoge1xuICAgICAgc3RhbmRhcmQsXG4gICAgICByZWNvbixcbiAgICAgIHN0ZWFsdGgsXG4gICAgICBqYW1tZXIsXG4gICAgfSxcbiAgfTtcbn1cblxuZXhwb3J0IGNsYXNzIFBpeGVsUmVuZGVyZXIge1xuICBwcml2YXRlIGJ1ZmZlcjogSFRNTENhbnZhc0VsZW1lbnQ7XG4gIHByaXZhdGUgYmN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJEO1xuICBwcml2YXRlIGRjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRDtcbiAgcHJpdmF0ZSBtYXN0T3ZlcmxheTogSFRNTENhbnZhc0VsZW1lbnQ7XG5cbiAgY29uc3RydWN0b3IoXG4gICAgcHJpdmF0ZSBkaXNwbGF5Q2FudmFzOiBIVE1MQ2FudmFzRWxlbWVudCxcbiAgICBwcml2YXRlIGFzc2V0czogTG9hZGVkQXNzZXRzLFxuICApIHtcbiAgICB0aGlzLmJ1ZmZlciA9IGRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoJ2NhbnZhcycpO1xuICAgIHRoaXMuYnVmZmVyLndpZHRoID0gVklSVFVBTF9XO1xuICAgIHRoaXMuYnVmZmVyLmhlaWdodCA9IFZJUlRVQUxfSDtcblxuICAgIGNvbnN0IGJjdHggPSB0aGlzLmJ1ZmZlci5nZXRDb250ZXh0KCcyZCcsIHsgYWxwaGE6IGZhbHNlIH0pO1xuICAgIGNvbnN0IGRjdHggPSB0aGlzLmRpc3BsYXlDYW52YXMuZ2V0Q29udGV4dCgnMmQnLCB7IGFscGhhOiBmYWxzZSB9KTtcbiAgICBpZiAoIWJjdHggfHwgIWRjdHgpIHtcbiAgICAgIHRocm93IG5ldyBFcnJvcignMkQgY2FudmFzIGNvbnRleHQgdW5hdmFpbGFibGUnKTtcbiAgICB9XG4gICAgdGhpcy5iY3R4ID0gYmN0eDtcbiAgICB0aGlzLmRjdHggPSBkY3R4O1xuICAgIHRoaXMuYmN0eC5pbWFnZVNtb290aGluZ0VuYWJsZWQgPSBmYWxzZTtcbiAgICB0aGlzLmRjdHguaW1hZ2VTbW9vdGhpbmdFbmFibGVkID0gZmFsc2U7XG5cbiAgICB0aGlzLm1hc3RPdmVybGF5ID0gdGhpcy5leHRyYWN0UmFkaW9NYXN0T3ZlcmxheShhc3NldHMuYmcpO1xuICB9XG5cbiAgLyoqXG4gICAqIEV4dHJhY3RzIHRoZSByYWRpbyBtYXN0IGxhdHRpY2UgcGl4ZWxzIGZyb20gdGhlIHN0YXRpYyAyNzB4NDgwIHJvb2Z0b3AgYmFja2dyb3VuZFxuICAgKiBzbyBkcmlmdGluZyB0d2lsaWdodCBjbG91ZHMgYW5kIG5pZ2h0IG1pc3QgcGFzcyBjbGVhbmx5IGJlaGluZCB0aGUgbWFzdC5cbiAgICovXG4gIHByaXZhdGUgZXh0cmFjdFJhZGlvTWFzdE92ZXJsYXkoYmc6IEhUTUxJbWFnZUVsZW1lbnQpOiBIVE1MQ2FudmFzRWxlbWVudCB7XG4gICAgY29uc3Qgb3V0ID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnY2FudmFzJyk7XG4gICAgb3V0LndpZHRoID0gVklSVFVBTF9XO1xuICAgIG91dC5oZWlnaHQgPSBWSVJUVUFMX0g7XG4gICAgY29uc3Qgb2N0eCA9IG91dC5nZXRDb250ZXh0KCcyZCcpO1xuICAgIGlmICghb2N0eCkgcmV0dXJuIG91dDtcblxuICAgIGNvbnN0IHRtcCA9IGRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoJ2NhbnZhcycpO1xuICAgIHRtcC53aWR0aCA9IFZJUlRVQUxfVztcbiAgICB0bXAuaGVpZ2h0ID0gVklSVFVBTF9IO1xuICAgIGNvbnN0IHRjdHggPSB0bXAuZ2V0Q29udGV4dCgnMmQnKTtcbiAgICBpZiAoIXRjdHgpIHJldHVybiBvdXQ7XG5cbiAgICB0Y3R4LmltYWdlU21vb3RoaW5nRW5hYmxlZCA9IGZhbHNlO1xuICAgIHRjdHguZHJhd0ltYWdlKGJnLCAwLCAwLCBWSVJUVUFMX1csIFZJUlRVQUxfSCk7XG5cbiAgICB0cnkge1xuICAgICAgY29uc3Qgc3JjID0gdGN0eC5nZXRJbWFnZURhdGEoMCwgMCwgVklSVFVBTF9XLCBWSVJUVUFMX0gpO1xuICAgICAgY29uc3QgZHN0ID0gb2N0eC5jcmVhdGVJbWFnZURhdGEoVklSVFVBTF9XLCBWSVJUVUFMX0gpO1xuICAgICAgY29uc3QgcyA9IHNyYy5kYXRhO1xuICAgICAgY29uc3QgZCA9IGRzdC5kYXRhO1xuXG4gICAgICBjb25zdCBtZWRpYW4zID0gKGE6IG51bWJlciwgYjogbnVtYmVyLCBjOiBudW1iZXIpOiBudW1iZXIgPT4ge1xuICAgICAgICBpZiAoYSA+IGIpIFthLCBiXSA9IFtiLCBhXTtcbiAgICAgICAgaWYgKGIgPiBjKSBbYiwgY10gPSBbYywgYl07XG4gICAgICAgIGlmIChhID4gYikgW2EsIGJdID0gW2IsIGFdO1xuICAgICAgICByZXR1cm4gYjtcbiAgICAgIH07XG5cbiAgICAgIGZvciAobGV0IHkgPSA2NjsgeSA8PSAzMTI7IHkrKykge1xuICAgICAgICAvLyBTYW1wbGUgY2xlYW4gc2t5IHJlZmVyZW5jZSBjb2xvciBhd2F5IGZyb20gdGhlIG1hc3QgKG1lZGlhbiBvZiAzIGNvbHVtbnMgdG8gc2tpcCBzdGFycylcbiAgICAgICAgY29uc3QgaTEgPSAoeSAqIFZJUlRVQUxfVyArIDE1NCkgKiA0O1xuICAgICAgICBjb25zdCBpMiA9ICh5ICogVklSVFVBTF9XICsgMTYyKSAqIDQ7XG4gICAgICAgIGNvbnN0IGkzID0gKHkgKiBWSVJUVUFMX1cgKyAxNzApICogNDtcbiAgICAgICAgY29uc3Qgc3IgPSBtZWRpYW4zKHNbaTFdLCBzW2kyXSwgc1tpM10pO1xuICAgICAgICBjb25zdCBzZyA9IG1lZGlhbjMoc1tpMSArIDFdLCBzW2kyICsgMV0sIHNbaTMgKyAxXSk7XG4gICAgICAgIGNvbnN0IHNiID0gbWVkaWFuMyhzW2kxICsgMl0sIHNbaTIgKyAyXSwgc1tpMyArIDJdKTtcblxuICAgICAgICBmb3IgKGxldCB4ID0gMjIwOyB4IDwgVklSVFVBTF9XOyB4KyspIHtcbiAgICAgICAgICBjb25zdCBpZHggPSAoeSAqIFZJUlRVQUxfVyArIHgpICogNDtcbiAgICAgICAgICBjb25zdCBkaWZmID1cbiAgICAgICAgICAgIE1hdGguYWJzKHNbaWR4XSAtIHNyKSArXG4gICAgICAgICAgICBNYXRoLmFicyhzW2lkeCArIDFdIC0gc2cpICtcbiAgICAgICAgICAgIE1hdGguYWJzKHNbaWR4ICsgMl0gLSBzYik7XG4gICAgICAgICAgaWYgKGRpZmYgPiAyMikge1xuICAgICAgICAgICAgZFtpZHhdID0gc1tpZHhdO1xuICAgICAgICAgICAgZFtpZHggKyAxXSA9IHNbaWR4ICsgMV07XG4gICAgICAgICAgICBkW2lkeCArIDJdID0gc1tpZHggKyAyXTtcbiAgICAgICAgICAgIGRbaWR4ICsgM10gPSAyNTU7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIG9jdHgucHV0SW1hZ2VEYXRhKGRzdCwgMCwgMCk7XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBGYWxsYmFjayBzYWZlbHkgaWYgY2FudmFzIHJlYWRiYWNrIGlzIHJlc3RyaWN0ZWRcbiAgICB9XG5cbiAgICByZXR1cm4gb3V0O1xuICB9XG5cbiAgcHVibGljIHN5bmNEaXNwbGF5U2l6ZShwaXhlbFdpZHRoOiBudW1iZXIsIHBpeGVsSGVpZ2h0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBpZiAoXG4gICAgICB0aGlzLmRpc3BsYXlDYW52YXMud2lkdGggIT09IHBpeGVsV2lkdGggfHxcbiAgICAgIHRoaXMuZGlzcGxheUNhbnZhcy5oZWlnaHQgIT09IHBpeGVsSGVpZ2h0XG4gICAgKSB7XG4gICAgICB0aGlzLmRpc3BsYXlDYW52YXMud2lkdGggPSBwaXhlbFdpZHRoO1xuICAgICAgdGhpcy5kaXNwbGF5Q2FudmFzLmhlaWdodCA9IHBpeGVsSGVpZ2h0O1xuICAgIH1cbiAgICB0aGlzLmRjdHguaW1hZ2VTbW9vdGhpbmdFbmFibGVkID0gZmFsc2U7XG4gIH1cblxuICBwdWJsaWMgcmVuZGVyKGdhbWU6IFBvc3RWdm5HYW1lKTogdm9pZCB7XG4gICAgY29uc3QgY3R4ID0gdGhpcy5iY3R4O1xuICAgIGN0eC5pbWFnZVNtb290aGluZ0VuYWJsZWQgPSBmYWxzZTtcblxuICAgIC8vIDEuIENyaXNwIDE2LWJpdCB0d2lsaWdodCByb29mdG9wIGJhY2tncm91bmRcbiAgICBjdHguZHJhd0ltYWdlKHRoaXMuYXNzZXRzLmJnLCAwLCAwLCBWSVJUVUFMX1csIFZJUlRVQUxfSCk7XG5cbiAgICAvLyAyLiBUd2lua2xpbmcgcGl4ZWwgc3RhcnMgaW4gdXBwZXIgdHdpbGlnaHQgc2t5XG4gICAgZm9yIChjb25zdCBzIG9mIGdhbWUuc3RhcnMpIHtcbiAgICAgIGNvbnN0IHB1bHNlID0gTWF0aC5zaW4oZ2FtZS5lbGFwc2VkICogcy5zcGVlZCArIHMucGhhc2UpO1xuICAgICAgaWYgKHB1bHNlID4gLTAuMjUpIHtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IHB1bHNlID4gMC42NSA/ICcjRkZGRkZGJyA6IHMudGludDtcbiAgICAgICAgY3R4Lmdsb2JhbEFscGhhID0gcHVsc2UgPiAwLjY1ID8gMC45NSA6IDAuNDU7XG4gICAgICAgIGN0eC5maWxsUmVjdChzLngsIHMueSwgcy5zaXplLCBzLnNpemUpO1xuICAgICAgfVxuICAgIH1cbiAgICBjdHguZ2xvYmFsQWxwaGEgPSAxO1xuXG4gICAgLy8gMy4gU3VidGxlIHBpeGVsLWFydCBkcmlmdGluZyBjbG91ZHMgJiBuaWdodCBtaXN0IGluIHRoZSB0d2lsaWdodCBza3kgKGJlaGluZCBtYXN0ICYgZHJvbmVzKVxuICAgIHRoaXMuZHJhd0Nsb3VkcyhjdHgsIGdhbWUuY2xvdWRzKTtcbiAgICB0aGlzLmRyYXdNaXN0QmFuZHMoY3R4LCBnYW1lLm1pc3RCYW5kcywgZ2FtZS5lbGFwc2VkKTtcblxuICAgIC8vIDQuIFJlLWNvbXBvc2l0ZSByYWRpbyBtYXN0IGxhdHRpY2UgaW4gZnJvbnQgb2YgY2xvdWRzICYgbWlzdCwgdGhlbiBkcmF3IGl0cyBhdmlhdGlvbiBiZWFjb25cbiAgICBjdHguZHJhd0ltYWdlKHRoaXMubWFzdE92ZXJsYXksIDAsIDApO1xuICAgIHRoaXMuZHJhd1JhZGlvQmVhY29uKGN0eCwgZ2FtZS5lbGFwc2VkKTtcblxuICAgIC8vIDUuIFNpZ25hbCBCb29zdCBhY3RpdmUgY3lhbiByYWRhciBhdXJhXG4gICAgaWYgKGdhbWUuYm9vc3RUaW1lTGVmdCA+IDApIHtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSAncmdiYSgxMjYsIDIwMCwgMjI3LCAwLjA4KSc7XG4gICAgICBjdHguZmlsbFJlY3QoMCwgMCwgVklSVFVBTF9XLCAzMzApO1xuICAgICAgY29uc3Qgc2NhblkgPSBNYXRoLmZsb29yKChnYW1lLmVsYXBzZWQgKiA5NSkgJSAyOTApICsgNDA7XG4gICAgICBjdHguZmlsbFN0eWxlID0gJ3JnYmEoMTI2LCAyMDAsIDIyNywgMC4yNSknO1xuICAgICAgY3R4LmZpbGxSZWN0KDAsIHNjYW5ZLCBWSVJUVUFMX1csIDIpO1xuICAgIH1cblxuICAgIC8vIDYuIEZseWluZyBVQVYgZHJvbmVzIHdpdGggc3Bpbm5pbmcgcGl4ZWwgcm90b3JzIGFuZCBibGlua2luZyBuYXYgbGlnaHRzXG4gICAgZm9yIChjb25zdCBkIG9mIGdhbWUuZHJvbmVzKSB7XG4gICAgICB0aGlzLmRyYXdEcm9uZShjdHgsIGQsIGdhbWUuZWxhcHNlZCk7XG4gICAgfVxuXG4gICAgLy8gNy4gSW50ZXJjZXB0IGZsYXNoIHJpbmdzIChzdGVwcGVkIHBpeGVsIGNpcmNsZSlcbiAgICBmb3IgKGNvbnN0IHIgb2YgZ2FtZS5yaW5ncykge1xuICAgICAgY29uc3QgYWxwaGEgPSBNYXRoLm1heCgwLCByLmxpZmUgLyByLm1heExpZmUpO1xuICAgICAgY3R4Lmdsb2JhbEFscGhhID0gYWxwaGE7XG4gICAgICB0aGlzLmRyYXdQaXhlbFJpbmcoY3R4LCBNYXRoLnJvdW5kKHIueCksIE1hdGgucm91bmQoci55KSwgTWF0aC5yb3VuZChyLnJhZGl1cyksIHIuY29sb3IpO1xuICAgIH1cbiAgICBjdHguZ2xvYmFsQWxwaGEgPSAxO1xuXG4gICAgLy8gOC4gUmljaCAxNi1iaXQgcGl4ZWwgZXhwbG9zaW9uIHNtb2tlIHB1ZmZzLCBmbGFzaCBjb3JlICYgZ3Jhdml0eSBzcGFya3NcbiAgICB0aGlzLmRyYXdQYXJ0aWNsZXMoY3R4LCBnYW1lLnBhcnRpY2xlcyk7XG5cbiAgICAvLyA5LiBGbG9hdGluZyBjcmlzcCBwaXhlbCBzY29yZSB0ZXh0IChkcmF3biBjbGVhbmx5IG9uIHRvcCBvZiBzbW9rZSAmIHNwYXJrcylcbiAgICBmb3IgKGNvbnN0IGZ0IG9mIGdhbWUuZmxvYXRpbmdUZXh0cykge1xuICAgICAgY29uc3QgYWxwaGEgPSBNYXRoLm1pbigxLCAoZnQubGlmZSAvIGZ0Lm1heExpZmUpICogMS40NSk7XG4gICAgICBjdHguZ2xvYmFsQWxwaGEgPSBNYXRoLm1heCgwLCBhbHBoYSk7XG4gICAgICBjdHguZm9udCA9ICc4cHggUGl4ZWxDeXIsIG1vbm9zcGFjZSc7XG4gICAgICBjdHgudGV4dEFsaWduID0gJ2NlbnRlcic7XG4gICAgICBjdHgudGV4dEJhc2VsaW5lID0gJ21pZGRsZSc7XG4gICAgICBjb25zdCB0eCA9IE1hdGgucm91bmQoZnQueCk7XG4gICAgICBjb25zdCB0eSA9IE1hdGgucm91bmQoZnQueSk7XG4gICAgICBjdHguZmlsbFN0eWxlID0gJyMwNTBBMTInO1xuICAgICAgY3R4LmZpbGxUZXh0KGZ0LnRleHQsIHR4IC0gMSwgdHkpO1xuICAgICAgY3R4LmZpbGxUZXh0KGZ0LnRleHQsIHR4ICsgMSwgdHkpO1xuICAgICAgY3R4LmZpbGxUZXh0KGZ0LnRleHQsIHR4LCB0eSAtIDEpO1xuICAgICAgY3R4LmZpbGxUZXh0KGZ0LnRleHQsIHR4LCB0eSArIDEpO1xuICAgICAgY3R4LmZpbGxUZXh0KGZ0LnRleHQsIHR4ICsgMSwgdHkgKyAxKTtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSBmdC5jb2xvcjtcbiAgICAgIGN0eC5maWxsVGV4dChmdC50ZXh0LCB0eCwgdHkpO1xuICAgIH1cbiAgICBjdHguZ2xvYmFsQWxwaGEgPSAxO1xuXG4gICAgLy8gMTAuIFNvbGRpZXIgb2JzZXJ2ZXIgYmVoaW5kIHNhbmRiYWcgcGFyYXBldFxuICAgIHRoaXMuZHJhd09ic2VydmVyKGN0eCwgZ2FtZSk7XG5cbiAgICAvLyAxMS4gU2NyZWVuIGVkZ2UgZmVlZGJhY2sgZmxhc2hlcyAoZXNjYXBlIHJlZCAvIGJvb3N0IGN5YW4gLyBqYW1tZXIgc3RhdGljKVxuICAgIGlmIChnYW1lLmRhbWFnZUZsYXNoVGltZXIgPiAwKSB7XG4gICAgICBjb25zdCBhID0gKGdhbWUuZGFtYWdlRmxhc2hUaW1lciAvIDAuMzUpICogMC40NTtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSBgcmdiYSgyMjQsIDkwLCA3OSwgJHthLnRvRml4ZWQoMil9KWA7XG4gICAgICBjdHguZmlsbFJlY3QoMCwgMCwgVklSVFVBTF9XLCA1KTtcbiAgICAgIGN0eC5maWxsUmVjdCgwLCBWSVJUVUFMX0ggLSA1LCBWSVJUVUFMX1csIDUpO1xuICAgICAgY3R4LmZpbGxSZWN0KDAsIDAsIDUsIFZJUlRVQUxfSCk7XG4gICAgICBjdHguZmlsbFJlY3QoVklSVFVBTF9XIC0gNSwgMCwgNSwgVklSVFVBTF9IKTtcbiAgICB9XG5cbiAgICBpZiAoZ2FtZS5ib29zdEZsYXNoVGltZXIgPiAwKSB7XG4gICAgICBjb25zdCBhID0gKGdhbWUuYm9vc3RGbGFzaFRpbWVyIC8gMC4zNSkgKiAwLjI1O1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IGByZ2JhKDEyNiwgMjAwLCAyMjcsICR7YS50b0ZpeGVkKDIpfSlgO1xuICAgICAgY3R4LmZpbGxSZWN0KDAsIDAsIFZJUlRVQUxfVywgVklSVFVBTF9IKTtcbiAgICB9XG5cbiAgICBpZiAoZ2FtZS5pc0phbW1lZCgpKSB7XG4gICAgICAvLyBTdWJ0bGUgcGl4ZWwgcmFkaW8gc3RhdGljIGxpbmVzIG5lYXIgdG9wIEhVRFxuICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCA2OyBpKyspIHtcbiAgICAgICAgY29uc3Qgc3kgPSBNYXRoLmZsb29yKE1hdGgucmFuZG9tKCkgKiA0NCkgKyA2O1xuICAgICAgICBjb25zdCBzeCA9IE1hdGguZmxvb3IoTWF0aC5yYW5kb20oKSAqIDkwKSArIDY7XG4gICAgICAgIGNvbnN0IHN3ID0gOCArIE1hdGguZmxvb3IoTWF0aC5yYW5kb20oKSAqIDI0KTtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IGkgJSAyID09PSAwID8gJ3JnYmEoMjE3LCA3MCwgMTQzLCAwLjM1KScgOiAncmdiYSgyNTUsIDI1NSwgMjU1LCAwLjI1KSc7XG4gICAgICAgIGN0eC5maWxsUmVjdChzeCwgc3ksIHN3LCAxKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBCbGl0IGNyaXNwIDI3MHg0ODAgcGl4ZWwgYnVmZmVyIHRvIGRpc3BsYXkgY2FudmFzIHdpdGggc3RyaWN0IG5lYXJlc3QtbmVpZ2hib3Igc2NhbGluZ1xuICAgIHRoaXMuZGN0eC5pbWFnZVNtb290aGluZ0VuYWJsZWQgPSBmYWxzZTtcbiAgICB0aGlzLmRjdHguZHJhd0ltYWdlKFxuICAgICAgdGhpcy5idWZmZXIsXG4gICAgICAwLFxuICAgICAgMCxcbiAgICAgIFZJUlRVQUxfVyxcbiAgICAgIFZJUlRVQUxfSCxcbiAgICAgIDAsXG4gICAgICAwLFxuICAgICAgdGhpcy5kaXNwbGF5Q2FudmFzLndpZHRoLFxuICAgICAgdGhpcy5kaXNwbGF5Q2FudmFzLmhlaWdodCxcbiAgICApO1xuICB9XG5cbiAgcHJpdmF0ZSBkcmF3Q2xvdWRzKGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELCBjbG91ZHM6IENsb3VkW10pOiB2b2lkIHtcbiAgICBmb3IgKGNvbnN0IGMgb2YgY2xvdWRzKSB7XG4gICAgICBjb25zdCBjeCA9IE1hdGguZmxvb3IoYy54KTtcbiAgICAgIGNvbnN0IGN5ID0gTWF0aC5mbG9vcihjLnkpO1xuICAgICAgY29uc3QgdyA9IGMud2lkdGg7XG4gICAgICBjb25zdCBoID0gYy5oZWlnaHQ7XG5cbiAgICAgIC8vIEhhcm1vbml6ZWQgdHdpbGlnaHQgcGFsZXR0ZSAoIzBEMTYyNCB0byAjMkM0QTZCICYgc29mdCBzdGVlbC1ibHVlIGhpZ2hsaWdodHMpXG4gICAgICBjb25zdCBiYXNlQ29sID0gYy5sYXllciA9PT0gMCA/ICcjMTYyNzNEJyA6ICcjMjAzODU0JztcbiAgICAgIGNvbnN0IG1pZENvbCA9IGMubGF5ZXIgPT09IDAgPyAnIzIwMzg1NicgOiAnIzJENEQ3MCc7XG4gICAgICBjb25zdCBoaUNvbCA9IGMubGF5ZXIgPT09IDAgPyAnIzJDNEE2QicgOiAnIzNGNjU4Qyc7XG5cbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IGMuYWxwaGE7XG5cbiAgICAgIC8vIFN0ZXBwZWQgMTYtYml0IGNsb3VkIHNpbGhvdWV0dGUgKDMgZGlzdGluY3QgcGl4ZWwgdmFyaWFudHMpXG4gICAgICBpZiAoYy52YXJpYW50ID09PSAwKSB7XG4gICAgICAgIC8vIFdpZGUgZmxhdC1ib3R0b20gc3RyYXR1cyBjbG91ZCB3aXRoIHR3aW4gcHVmZnNcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IGJhc2VDb2w7XG4gICAgICAgIGN0eC5maWxsUmVjdChjeCArIDQsIGN5ICsgaCAtIDQsIHcgLSA4LCAzKTtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4LCBjeSArIGggLSA2LCB3LCAzKTtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IG1pZENvbDtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgNiwgY3kgKyBoIC0gOSwgdyAtIDE0LCA0KTtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgMTQsIGN5ICsgaCAtIDEyLCBNYXRoLmZsb29yKHcgKiAwLjQyKSwgNCk7XG4gICAgICAgIGN0eC5maWxsUmVjdChjeCArIE1hdGguZmxvb3IodyAqIDAuNTYpLCBjeSArIGggLSAxMSwgTWF0aC5mbG9vcih3ICogMC4yOCksIDMpO1xuICAgICAgICBjdHguZmlsbFN0eWxlID0gaGlDb2w7XG4gICAgICAgIGN0eC5maWxsUmVjdChjeCArIDE2LCBjeSArIGggLSAxMywgTWF0aC5mbG9vcih3ICogMC4zNCksIDIpO1xuICAgICAgICBjdHguZmlsbFJlY3QoY3ggKyBNYXRoLmZsb29yKHcgKiAwLjU4KSwgY3kgKyBoIC0gMTIsIE1hdGguZmxvb3IodyAqIDAuMiksIDEpO1xuICAgICAgfSBlbHNlIGlmIChjLnZhcmlhbnQgPT09IDEpIHtcbiAgICAgICAgLy8gTG9uZ2VyIGRyaWZ0aW5nIHR3aWxpZ2h0IGJhbmsgd2l0aCBzb2Z0IGNlbnRyYWwgY3Jlc3RcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IGJhc2VDb2w7XG4gICAgICAgIGN0eC5maWxsUmVjdChjeCArIDYsIGN5ICsgaCAtIDMsIHcgLSAxMiwgMik7XG4gICAgICAgIGN0eC5maWxsUmVjdChjeCArIDIsIGN5ICsgaCAtIDYsIHcgLSA0LCA0KTtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IG1pZENvbDtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgMTAsIGN5ICsgaCAtIDEwLCB3IC0gMjIsIDUpO1xuICAgICAgICBjdHguZmlsbFJlY3QoY3ggKyBNYXRoLmZsb29yKHcgKiAwLjI2KSwgY3kgKyBoIC0gMTQsIE1hdGguZmxvb3IodyAqIDAuNDQpLCA1KTtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IGhpQ29sO1xuICAgICAgICBjdHguZmlsbFJlY3QoY3ggKyBNYXRoLmZsb29yKHcgKiAwLjMpLCBjeSArIGggLSAxNSwgTWF0aC5mbG9vcih3ICogMC4zNCksIDIpO1xuICAgICAgICBjdHguZmlsbFJlY3QoY3ggKyAxMiwgY3kgKyBoIC0gMTEsIE1hdGguZmxvb3IodyAqIDAuMTYpLCAxKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIC8vIFRoaW4gd2lzcHkgbmlnaHQgY2xvdWRcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IGJhc2VDb2w7XG4gICAgICAgIGN0eC5maWxsUmVjdChjeCArIDIsIGN5ICsgaCAtIDQsIHcgLSA0LCAyKTtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IG1pZENvbDtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgOCwgY3kgKyBoIC0gNywgdyAtIDE4LCA0KTtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgTWF0aC5mbG9vcih3ICogMC4zNSksIGN5ICsgaCAtIDEwLCBNYXRoLmZsb29yKHcgKiAwLjM2KSwgMyk7XG4gICAgICAgIGN0eC5maWxsU3R5bGUgPSBoaUNvbDtcbiAgICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgTWF0aC5mbG9vcih3ICogMC4zOCksIGN5ICsgaCAtIDExLCBNYXRoLmZsb29yKHcgKiAwLjI2KSwgMSk7XG4gICAgICB9XG5cbiAgICAgIC8vIENyaXNwIDEtcGl4ZWwgQmF5ZXItc3R5bGUgZGl0aGVyIHdpc3BzIG9uIGxlYWRpbmcvdHJhaWxpbmcgZWRnZXNcbiAgICAgIGN0eC5maWxsU3R5bGUgPSBtaWRDb2w7XG4gICAgICBjdHguZmlsbFJlY3QoY3ggLSAyLCBjeSArIGggLSA1LCAxLCAxKTtcbiAgICAgIGN0eC5maWxsUmVjdChjeCArIHcgKyAxLCBjeSArIGggLSA1LCAxLCAxKTtcbiAgICAgIGN0eC5maWxsUmVjdChjeCArIDIsIGN5ICsgaCAtIDIsIDIsIDEpO1xuICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgdyAtIDUsIGN5ICsgaCAtIDIsIDIsIDEpO1xuICAgIH1cbiAgICBjdHguZ2xvYmFsQWxwaGEgPSAxO1xuICB9XG5cbiAgcHJpdmF0ZSBkcmF3TWlzdEJhbmRzKFxuICAgIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICAgIG1pc3RCYW5kczogTWlzdEJhbmRbXSxcbiAgICBlbGFwc2VkOiBudW1iZXIsXG4gICk6IHZvaWQge1xuICAgIGZvciAoY29uc3QgbSBvZiBtaXN0QmFuZHMpIHtcbiAgICAgIGNvbnN0IG14ID0gTWF0aC5mbG9vcihtLngpO1xuICAgICAgY29uc3QgbXkgPSBNYXRoLmZsb29yKG0ueSArIE1hdGguc2luKGVsYXBzZWQgKiAwLjQ1ICsgbS5waGFzZSkgKiAxLjIpO1xuICAgICAgY29uc3QgdyA9IG0ud2lkdGg7XG4gICAgICBjb25zdCBoID0gbS5oZWlnaHQ7XG5cbiAgICAgIC8vIExheWVyZWQgaG9yaXpvbnRhbCBwaXhlbCBtaXN0IHJpYmJvbnMgd2l0aCBzb2Z0IGRpdGhlcmVkIHRvcC9ib3R0b20gZWRnZXNcbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IG0uYWxwaGEgKiAwLjY1O1xuICAgICAgY3R4LmZpbGxTdHlsZSA9ICcjNUU4Q0FFJztcbiAgICAgIGN0eC5maWxsUmVjdChteCArIDE0LCBteSwgdyAtIDI4LCAyKTtcbiAgICAgIGN0eC5maWxsUmVjdChteCArIDEyLCBteSArIGggLSAyLCB3IC0gMjQsIDIpO1xuXG4gICAgICBjdHguZ2xvYmFsQWxwaGEgPSBtLmFscGhhO1xuICAgICAgY3R4LmZpbGxTdHlsZSA9ICcjNzVBM0MyJztcbiAgICAgIGN0eC5maWxsUmVjdChteCArIDYsIG15ICsgMiwgdyAtIDEyLCBoIC0gNCk7XG5cbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IG0uYWxwaGEgKiAwLjg7XG4gICAgICBjdHguZmlsbFN0eWxlID0gJyM5MkJERDYnO1xuICAgICAgY3R4LmZpbGxSZWN0KG14ICsgMTgsIG15ICsgTWF0aC5mbG9vcihoICogMC4zNSksIHcgLSAzNiwgTWF0aC5tYXgoMiwgTWF0aC5mbG9vcihoICogMC4zKSkpO1xuXG4gICAgICAvLyBTdWJ0bGUgMnB4IHBpeGVsIGRpdGhlciB0YXBzIGF0IGxlZnQgJiByaWdodCB0YXBlcmVkIGVuZHNcbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IG0uYWxwaGEgKiAwLjU1O1xuICAgICAgY3R4LmZpbGxTdHlsZSA9ICcjNzVBM0MyJztcbiAgICAgIGZvciAobGV0IGR5ID0gMzsgZHkgPCBoIC0gMzsgZHkgKz0gMykge1xuICAgICAgICBjdHguZmlsbFJlY3QobXggKyAoZHkgJSAyKSAqIDIsIG15ICsgZHksIDMsIDEpO1xuICAgICAgICBjdHguZmlsbFJlY3QobXggKyB3IC0gNCAtIChkeSAlIDIpICogMiwgbXkgKyBkeSwgMywgMSk7XG4gICAgICB9XG4gICAgfVxuICAgIGN0eC5nbG9iYWxBbHBoYSA9IDE7XG4gIH1cblxuICBwcml2YXRlIGRyYXdQYXJ0aWNsZXMoY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsIHBhcnRpY2xlczogUGFydGljbGVbXSk6IHZvaWQge1xuICAgIC8vIFBhc3MgMTogRXhwYW5kaW5nICYgZGlzc2lwYXRpbmcgcGl4ZWwgc21va2UgcHVmZnMgKGJlaGluZCBmbGFzaCAmIHNwYXJrcylcbiAgICBmb3IgKGNvbnN0IHAgb2YgcGFydGljbGVzKSB7XG4gICAgICBpZiAocC5raW5kICE9PSAnc21va2UnKSBjb250aW51ZTtcbiAgICAgIGNvbnN0IHQgPSAxIC0gcC5saWZlIC8gcC5tYXhMaWZlOyAvLyAwID0gZnJlc2gsIDEgPSBkaXNzaXBhdGVkXG4gICAgICBjb25zdCBhbHBoYSA9IE1hdGgubWF4KDAsICgxIC0gdCkgKiAoMSAtIHQgKiAwLjM1KSAqIDAuNzgpO1xuICAgICAgY29uc3QgY3VyU2l6ZSA9IE1hdGgubWF4KDEsIE1hdGgucm91bmQocC5zaXplICsgKHAuZW5kU2l6ZSAtIHAuc2l6ZSkgKiBNYXRoLm1pbigxLCB0ICogMS4xNSkpKTtcbiAgICAgIGNvbnN0IHB4ID0gTWF0aC5yb3VuZChwLngpO1xuICAgICAgY29uc3QgcHkgPSBNYXRoLnJvdW5kKHAueSk7XG4gICAgICBjb25zdCBoYWxmID0gTWF0aC5mbG9vcihjdXJTaXplIC8gMik7XG5cbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IGFscGhhO1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IHQgPCAwLjI1ID8gcC5jb2xvciA6IHQgPCAwLjY1ID8gKHAuY29sb3JNaWQgPz8gcC5jb2xvcikgOiAocC5jb2xvckVuZCA/PyBwLmNvbG9yKTtcblxuICAgICAgaWYgKHQgPCAwLjcyKSB7XG4gICAgICAgIC8vIFN0ZXBwZWQgMTYtYml0IHBpeGVsIGNsb3VkL3Ntb2tlIHB1ZmYgKHJvdW5kZWQgY3Jvc3MgKyBjb3JlKVxuICAgICAgICBjdHguZmlsbFJlY3QocHggLSBoYWxmLCBweSAtIGhhbGYgKyAxLCBjdXJTaXplLCBNYXRoLm1heCgxLCBjdXJTaXplIC0gMikpO1xuICAgICAgICBjdHguZmlsbFJlY3QocHggLSBoYWxmICsgMSwgcHkgLSBoYWxmLCBNYXRoLm1heCgxLCBjdXJTaXplIC0gMiksIGN1clNpemUpO1xuICAgICAgICBpZiAoY3VyU2l6ZSA+PSA1ICYmIHQgPCAwLjQ1KSB7XG4gICAgICAgICAgLy8gU3VidGxlIGlubmVyIGhpZ2hsaWdodCBwaXhlbFxuICAgICAgICAgIGN0eC5maWxsU3R5bGUgPSBwLmNvbG9yO1xuICAgICAgICAgIGN0eC5maWxsUmVjdChweCAtIDEsIHB5IC0gMSwgMiwgMik7XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIC8vIEJyZWFraW5nIGFwYXJ0IGludG8gY3Jpc3AgZGlzc2lwYXRpbmcgcGl4ZWwgc3BlY2tzXG4gICAgICAgIGNvbnN0IHNwcmVhZCA9IE1hdGgubWF4KDEsIGhhbGYpO1xuICAgICAgICBjdHguZmlsbFJlY3QocHggLSBzcHJlYWQsIHB5IC0gMSwgMiwgMSk7XG4gICAgICAgIGN0eC5maWxsUmVjdChweCArIHNwcmVhZCAtIDEsIHB5ICsgMSwgMSwgMik7XG4gICAgICAgIGN0eC5maWxsUmVjdChweCwgcHkgLSBzcHJlYWQsIDEsIDEpO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIFBhc3MgMjogQ2VudHJhbCBkZXRvbmF0aW9uIGZsYXNoIGNvcmVzXG4gICAgZm9yIChjb25zdCBwIG9mIHBhcnRpY2xlcykge1xuICAgICAgaWYgKHAua2luZCAhPT0gJ2ZsYXNoJykgY29udGludWU7XG4gICAgICBjb25zdCB0ID0gMSAtIHAubGlmZSAvIHAubWF4TGlmZTtcbiAgICAgIGNvbnN0IHIgPSBNYXRoLm1heCgxLCBNYXRoLnJvdW5kKHAuc2l6ZSAqICgxIC0gdCAqIDAuNzUpKSk7XG4gICAgICBjb25zdCBweCA9IE1hdGgucm91bmQocC54KTtcbiAgICAgIGNvbnN0IHB5ID0gTWF0aC5yb3VuZChwLnkpO1xuXG4gICAgICBjdHguZ2xvYmFsQWxwaGEgPSBNYXRoLm1heCgwLCAxIC0gdCAqIDAuODUpO1xuICAgICAgLy8gT3V0ZXIgd2FybS9hY2NlbnQgcGl4ZWwgY3Jvc3NcbiAgICAgIGN0eC5maWxsU3R5bGUgPSB0IDwgMC40NSA/IChwLmNvbG9yTWlkID8/IHAuY29sb3IpIDogKHAuY29sb3JFbmQgPz8gcC5jb2xvcik7XG4gICAgICBjdHguZmlsbFJlY3QocHggLSByLCBweSAtIDEsIHIgKiAyICsgMSwgMyk7XG4gICAgICBjdHguZmlsbFJlY3QocHggLSAxLCBweSAtIHIsIDMsIHIgKiAyICsgMSk7XG4gICAgICAvLyBJbm5lciBwdXJlIHdoaXRlIGNvcmVcbiAgICAgIGNvbnN0IGlubmVyID0gTWF0aC5tYXgoMSwgTWF0aC5mbG9vcihyICogMC41NSkpO1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IHAuY29sb3I7XG4gICAgICBjdHguZmlsbFJlY3QocHggLSBpbm5lciwgcHkgLSBpbm5lciwgaW5uZXIgKiAyICsgMSwgaW5uZXIgKiAyICsgMSk7XG4gICAgfVxuXG4gICAgLy8gUGFzcyAzOiBDcmlzcCAxNi1iaXQgZ3Jhdml0eSBzcGFya3Mgd2l0aCBjb29saW5nIGNvbG9yIHJhbXAgJiAxcHggdHJhaWxcbiAgICBmb3IgKGNvbnN0IHAgb2YgcGFydGljbGVzKSB7XG4gICAgICBpZiAocC5raW5kICE9PSAnc3BhcmsnKSBjb250aW51ZTtcbiAgICAgIGNvbnN0IHQgPSAxIC0gcC5saWZlIC8gcC5tYXhMaWZlO1xuICAgICAgY29uc3QgYWxwaGEgPSBNYXRoLm1heCgwLCAxIC0gdCAqIHQpO1xuICAgICAgY29uc3QgcHggPSBNYXRoLnJvdW5kKHAueCk7XG4gICAgICBjb25zdCBweSA9IE1hdGgucm91bmQocC55KTtcbiAgICAgIGNvbnN0IHByZXZYID0gTWF0aC5yb3VuZChwLnByZXZYKTtcbiAgICAgIGNvbnN0IHByZXZZID0gTWF0aC5yb3VuZChwLnByZXZZKTtcblxuICAgICAgY29uc3QgaGVhZENvbCA9XG4gICAgICAgIHQgPCAwLjIyID8gcC5jb2xvciA6IHQgPCAwLjYyID8gKHAuY29sb3JNaWQgPz8gcC5jb2xvcikgOiAocC5jb2xvckVuZCA/PyBwLmNvbG9yKTtcbiAgICAgIGNvbnN0IHRhaWxDb2wgPSBwLmNvbG9yRW5kID8/IHAuY29sb3JNaWQgPz8gcC5jb2xvcjtcblxuICAgICAgLy8gMS1waXhlbCB0cmFpbGluZyBlbWJlciBiZWhpbmQgZmFzdCBzcGFya3NcbiAgICAgIGlmIChNYXRoLmFicyhweCAtIHByZXZYKSArIE1hdGguYWJzKHB5IC0gcHJldlkpID49IDEgJiYgdCA8IDAuODUpIHtcbiAgICAgICAgY3R4Lmdsb2JhbEFscGhhID0gYWxwaGEgKiAwLjY7XG4gICAgICAgIGN0eC5maWxsU3R5bGUgPSB0YWlsQ29sO1xuICAgICAgICBjdHguZmlsbFJlY3QocHJldlgsIHByZXZZLCAxLCAxKTtcbiAgICAgIH1cblxuICAgICAgLy8gQnJpZ2h0IHNwYXJrIGhlYWRcbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IGFscGhhO1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IGhlYWRDb2w7XG4gICAgICBjb25zdCBzeiA9IHQgPiAwLjY1ID8gMSA6IHAuc2l6ZTtcbiAgICAgIGN0eC5maWxsUmVjdChweCwgcHksIHN6LCBzeik7XG4gICAgfVxuXG4gICAgY3R4Lmdsb2JhbEFscGhhID0gMTtcbiAgfVxuXG4gIHByaXZhdGUgZHJhd1JhZGlvQmVhY29uKGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELCBlbGFwc2VkOiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCB3YXZlID0gKE1hdGguc2luKGVsYXBzZWQgKiAyLjYpICsgMSkgKiAwLjU7IC8vIHNtb290aCBzbG93IGF2aWF0aW9uIGJsaW5rXG4gICAgaWYgKHdhdmUgPiAwLjI1KSB7XG4gICAgICBjb25zdCBvdXRlckFscGhhID0gKHdhdmUgLSAwLjI1KSAqIDAuNDU7XG4gICAgICBjdHguZmlsbFN0eWxlID0gYHJnYmEoMjI0LCA5MCwgNzksICR7b3V0ZXJBbHBoYS50b0ZpeGVkKDIpfSlgO1xuICAgICAgY3R4LmZpbGxSZWN0KEJFQUNPTl9YIC0gNCwgQkVBQ09OX1kgLSA0LCA5LCA5KTtcblxuICAgICAgY3R4LmZpbGxTdHlsZSA9IGByZ2JhKDIyNCwgOTAsIDc5LCAke01hdGgubWluKDAuODUsIHdhdmUpLnRvRml4ZWQoMil9KWA7XG4gICAgICBjdHguZmlsbFJlY3QoQkVBQ09OX1ggLSAyLCBCRUFDT05fWSAtIDIsIDUsIDUpO1xuXG4gICAgICBpZiAod2F2ZSA+IDAuNjUpIHtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9ICcjRkZFMERDJztcbiAgICAgICAgY3R4LmZpbGxSZWN0KEJFQUNPTl9YLCBCRUFDT05fWSwgMSwgMSk7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBkcmF3RHJvbmUoY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsIGQ6IERyb25lLCBlbGFwc2VkOiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCBzcHJpdGUgPSB0aGlzLmFzc2V0cy5kcm9uZXNbZC50eXBlXTtcbiAgICBjb25zdCB4ID0gTWF0aC5yb3VuZChkLngpO1xuICAgIGNvbnN0IHkgPSBNYXRoLnJvdW5kKGQueSk7XG4gICAgY29uc3QgaHcgPSBNYXRoLmZsb29yKHNwcml0ZS53aWR0aCAvIDIpO1xuICAgIGNvbnN0IGhoID0gTWF0aC5mbG9vcihzcHJpdGUuaGVpZ2h0IC8gMik7XG5cbiAgICAvLyBKYW1tZXIgZW1pdHMgcHVsc2luZyBpbnRlcmZlcmVuY2UgcmluZ3NcbiAgICBpZiAoZC50eXBlID09PSAnamFtbWVyJyAmJiAhZC5hbWJpZW50KSB7XG4gICAgICBjb25zdCBwdWxzZVIgPSAxNCArIE1hdGguZmxvb3IoKChlbGFwc2VkICogMjYpICUgMjApKTtcbiAgICAgIGNvbnN0IHB1bHNlQWxwaGEgPSBNYXRoLm1heCgwLjEsIDEgLSAocHVsc2VSIC0gMTQpIC8gMjApICogMC41NTtcbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IHB1bHNlQWxwaGE7XG4gICAgICB0aGlzLmRyYXdQaXhlbFJpbmcoY3R4LCB4LCB5LCBwdWxzZVIsICcjRDk0NjhGJyk7XG4gICAgICBjdHguZ2xvYmFsQWxwaGEgPSAxO1xuICAgIH1cblxuICAgIC8vIERyYXcgc3ByaXRlIChmbGlwcGVkIGhvcml6b250YWxseSB3aGVuIGZseWluZyBsZWZ0KVxuICAgIGN0eC5zYXZlKCk7XG4gICAgY3R4LnRyYW5zbGF0ZSh4LCB5KTtcbiAgICBpZiAoZC5kaXIgPT09IC0xKSB7XG4gICAgICBjdHguc2NhbGUoLTEsIDEpO1xuICAgIH1cbiAgICBjdHguZHJhd0ltYWdlKHNwcml0ZSwgLWh3LCAtaGgpO1xuXG4gICAgLy8gQW5pbWF0ZWQgc3Bpbm5pbmcgcGl4ZWwgcm90b3Igc3RyZWFrc1xuICAgIGNvbnN0IHJvdG9yT24gPSBNYXRoLmZsb29yKGQucm90b3JQaGFzZSkgJSAyID09PSAwO1xuICAgIGlmIChkLnR5cGUgPT09ICdzdGFuZGFyZCcpIHtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSByb3Rvck9uID8gJyNEQ0VFRkYnIDogJyM3RUM4RTMnO1xuICAgICAgY3R4LmZpbGxSZWN0KHJvdG9yT24gPyAtMTcgOiAtMTQsIC1oaCArIDEsIHJvdG9yT24gPyAxMCA6IDYsIDEpO1xuICAgICAgY3R4LmZpbGxSZWN0KHJvdG9yT24gPyA3IDogOSwgLWhoICsgMSwgcm90b3JPbiA/IDEwIDogNiwgMSk7XG4gICAgfSBlbHNlIGlmIChkLnR5cGUgPT09ICdyZWNvbicpIHtcbiAgICAgIC8vIFJlYXIgcHVzaGVyIHByb3AgZmxpY2tlclxuICAgICAgY3R4LmZpbGxTdHlsZSA9IHJvdG9yT24gPyAnI0RDRUVGRicgOiAnIzVFODdCMCc7XG4gICAgICBjdHguZmlsbFJlY3QoLWh3ICsgMSwgcm90b3JPbiA/IC00IDogLTIsIDEsIHJvdG9yT24gPyA4IDogNCk7XG4gICAgfSBlbHNlIGlmIChkLnR5cGUgPT09ICdzdGVhbHRoJykge1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IHJvdG9yT24gPyAnIzdFQzhFMycgOiAnIzJDNEE2Qic7XG4gICAgICBjdHguZmlsbFJlY3QoLTYsIC0yLCA0LCAxKTtcbiAgICAgIGN0eC5maWxsUmVjdCgyLCAxLCA0LCAxKTtcbiAgICB9IGVsc2UgaWYgKGQudHlwZSA9PT0gJ2phbW1lcicpIHtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSByb3Rvck9uID8gJyNGRkQ2RUEnIDogJyNEOTQ2OEYnO1xuICAgICAgY3R4LmZpbGxSZWN0KHJvdG9yT24gPyAtMTkgOiAtMTUsIC1oaCArIDIsIHJvdG9yT24gPyAxMCA6IDYsIDEpO1xuICAgICAgY3R4LmZpbGxSZWN0KHJvdG9yT24gPyA5IDogMTEsIC1oaCArIDIsIHJvdG9yT24gPyAxMCA6IDYsIDEpO1xuICAgIH1cblxuICAgIC8vIEJsaW5raW5nIG5hdmlnYXRpb24gTEVEIGxpZ2h0XG4gICAgY29uc3QgbGVkT24gPSBNYXRoLnNpbihkLmJsaW5rUGhhc2UpID4gMDtcbiAgICBpZiAobGVkT24pIHtcbiAgICAgIGxldCBsZWRDb2xvciA9ICcjRTA1QTRGJztcbiAgICAgIGxldCBseCA9IGh3IC0gMztcbiAgICAgIGxldCBseSA9IDA7XG4gICAgICBpZiAoZC50eXBlID09PSAncmVjb24nKSB7XG4gICAgICAgIGxlZENvbG9yID0gJyNFOEIwNTQnO1xuICAgICAgICBseCA9IGh3IC0gMztcbiAgICAgICAgbHkgPSAxO1xuICAgICAgfSBlbHNlIGlmIChkLnR5cGUgPT09ICdzdGVhbHRoJykge1xuICAgICAgICBsZWRDb2xvciA9ICcjN0VDOEUzJztcbiAgICAgICAgbHggPSBodyAtIDQ7XG4gICAgICAgIGx5ID0gMDtcbiAgICAgIH0gZWxzZSBpZiAoZC50eXBlID09PSAnamFtbWVyJykge1xuICAgICAgICBsZWRDb2xvciA9ICcjRkY0RDlFJztcbiAgICAgICAgbHggPSAwO1xuICAgICAgICBseSA9IDQ7XG4gICAgICB9XG4gICAgICBjdHguZmlsbFN0eWxlID0gbGVkQ29sb3I7XG4gICAgICBjdHguZmlsbFJlY3QobHggLSAxLCBseSAtIDEsIDMsIDMpO1xuICAgICAgY3R4LmZpbGxTdHlsZSA9ICcjRkZGRkZGJztcbiAgICAgIGN0eC5maWxsUmVjdChseCwgbHksIDEsIDEpO1xuICAgIH1cblxuICAgIGN0eC5yZXN0b3JlKCk7XG4gIH1cblxuICBwcml2YXRlIGRyYXdPYnNlcnZlcihjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRCwgZ2FtZTogUG9zdFZ2bkdhbWUpOiB2b2lkIHtcbiAgICBjb25zdCBicmVhdGhlWSA9IE1hdGguc2luKGdhbWUuZWxhcHNlZCAqIDIuMikgPiAwLjY1ID8gMSA6IDA7XG4gICAgY29uc3QgbXV6emxlID0gTVVaWkxFX09GRlNFVFNbZ2FtZS5vYnNlcnZlclBvc2VdO1xuXG4gICAgLy8gQ3Jpc3AgaW50ZWdlci1waXhlbCByZWNvaWwga2lja2JhY2sgb3Bwb3NpdGUgdG8gYmFycmVsIGF4aXNcbiAgICBsZXQgcmVjb2lsWCA9IDA7XG4gICAgbGV0IHJlY29pbFkgPSAwO1xuICAgIGlmIChnYW1lLnJlY29pbFRpbWVyID4gMCkge1xuICAgICAgY29uc3QgcnAgPSBnYW1lLnJlY29pbFRpbWVyIC8gMC4xNjtcbiAgICAgIGNvbnN0IGtpY2tNYWcgPSBycCA+IDAuNiA/IDMgOiBycCA+IDAuMjUgPyAyIDogMTtcbiAgICAgIHJlY29pbFggPSBNYXRoLnJvdW5kKC1tdXp6bGUuZGlyWCAqIGtpY2tNYWcgKiAwLjY1KTtcbiAgICAgIHJlY29pbFkgPSBNYXRoLnJvdW5kKC1tdXp6bGUuZGlyWSAqIGtpY2tNYWcpO1xuICAgIH1cblxuICAgIGNvbnN0IGRyYXdYID0gT0JTRVJWRVJfRFJBV19YICsgcmVjb2lsWDtcbiAgICBjb25zdCBkcmF3WSA9IE9CU0VSVkVSX0RSQVdfWSArIGJyZWF0aGVZICsgcmVjb2lsWTtcbiAgICBjb25zdCBzeCA9IGdhbWUub2JzZXJ2ZXJQb3NlICogT0JTRVJWRVJfQ0VMTF9TSVpFO1xuXG4gICAgY3R4LmRyYXdJbWFnZShcbiAgICAgIHRoaXMuYXNzZXRzLm9ic2VydmVyLFxuICAgICAgc3gsXG4gICAgICAwLFxuICAgICAgT0JTRVJWRVJfQ0VMTF9TSVpFLFxuICAgICAgT0JTRVJWRVJfQ0VMTF9TSVpFLFxuICAgICAgZHJhd1gsXG4gICAgICBkcmF3WSxcbiAgICAgIE9CU0VSVkVSX0NFTExfU0laRSxcbiAgICAgIE9CU0VSVkVSX0NFTExfU0laRSxcbiAgICApO1xuXG4gICAgLy8gUXVpY2sgMTYtYml0IHBpeGVsIG11enpsZSBmbGFzaCAmIGJyaWVmIHRyYWNlciB0b3dhcmQgdGFwIHBvaW50XG4gICAgaWYgKGdhbWUubXV6emxlRmxhc2hUaW1lciA+IDApIHtcbiAgICAgIGNvbnN0IG14ID0gZHJhd1ggKyBtdXp6bGUueDtcbiAgICAgIGNvbnN0IG15ID0gZHJhd1kgKyBtdXp6bGUueTtcbiAgICAgIGNvbnN0IGR4ID0gbXV6emxlLmRpclg7XG4gICAgICBjb25zdCBkeSA9IG11enpsZS5kaXJZO1xuICAgICAgLy8gUGVycGVuZGljdWxhciB1bml0IHZlY3RvciBmb3IgZmxhc2ggd2lkdGhcbiAgICAgIGNvbnN0IHB4ID0gLWR5O1xuICAgICAgY29uc3QgcHkgPSBkeDtcblxuICAgICAgaWYgKGdhbWUubXV6emxlRmxhc2hUaW1lciA+IDAuMDU1KSB7XG4gICAgICAgIC8vIEJyaWVmIGNyaXNwIHBpeGVsIHNob3Qgc3RyZWFrIGZyb20gbXV6emxlIHRvd2FyZCB0YXAgcG9pbnRcbiAgICAgICAgY29uc3QgdHggPSBnYW1lLnNob3RUYXJnZXRYIC0gbXg7XG4gICAgICAgIGNvbnN0IHR5ID0gZ2FtZS5zaG90VGFyZ2V0WSAtIG15O1xuICAgICAgICBjb25zdCBkaXN0ID0gTWF0aC5oeXBvdCh0eCwgdHkpO1xuICAgICAgICBpZiAoZGlzdCA+IDE0KSB7XG4gICAgICAgICAgY29uc3QgdXggPSB0eCAvIGRpc3Q7XG4gICAgICAgICAgY29uc3QgdXkgPSB0eSAvIGRpc3Q7XG4gICAgICAgICAgY29uc3QgbWF4U3RlcCA9IE1hdGgubWluKGRpc3QgLSA2LCA4Nik7XG4gICAgICAgICAgY3R4LmZpbGxTdHlsZSA9ICcjRkZFMjdBJztcbiAgICAgICAgICBmb3IgKGxldCBzID0gMTI7IHMgPCBtYXhTdGVwOyBzICs9IDExKSB7XG4gICAgICAgICAgICBjdHguZ2xvYmFsQWxwaGEgPSBNYXRoLm1heCgwLjIsIDAuNzIgLSAocyAvIG1heFN0ZXApICogMC41NSk7XG4gICAgICAgICAgICBjdHguZmlsbFJlY3QoTWF0aC5yb3VuZChteCArIHV4ICogcyksIE1hdGgucm91bmQobXkgKyB1eSAqIHMpLCAxLCAxKTtcbiAgICAgICAgICB9XG4gICAgICAgICAgY3R4Lmdsb2JhbEFscGhhID0gMTtcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIFBlYWsgc3RhZ2U6IGRpcmVjdGlvbmFsIGZsYW1lIHBsdW1lICsgY3Jvc3Mgc3Bpa2VzICsgd2hpdGUtaG90IGNvcmVcbiAgICAgICAgLy8gT3V0ZXIgb3JhbmdlIGJsb29tIGFsb25nIGJhcnJlbCBkaXJlY3Rpb25cbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9ICcjRkY3QjMzJztcbiAgICAgICAgZm9yIChsZXQgc3RlcCA9IDE7IHN0ZXAgPD0gODsgc3RlcCsrKSB7XG4gICAgICAgICAgY29uc3QgZnggPSBNYXRoLnJvdW5kKG14ICsgZHggKiBzdGVwKTtcbiAgICAgICAgICBjb25zdCBmeSA9IE1hdGgucm91bmQobXkgKyBkeSAqIHN0ZXApO1xuICAgICAgICAgIGNvbnN0IHNwcmVhZCA9IHN0ZXAgPD0gMyA/IDIgOiBzdGVwIDw9IDYgPyAxIDogMDtcbiAgICAgICAgICBjdHguZmlsbFJlY3QoZnggLSBzcHJlYWQsIGZ5IC0gc3ByZWFkLCBzcHJlYWQgKiAyICsgMSwgc3ByZWFkICogMiArIDEpO1xuICAgICAgICB9XG4gICAgICAgIC8vIFNpZGUgZmxhcmUgc3Bpa2VzIHBlcnBlbmRpY3VsYXIgdG8gYmFycmVsXG4gICAgICAgIGN0eC5maWxsU3R5bGUgPSAnI0ZGRTI3QSc7XG4gICAgICAgIGZvciAobGV0IHNpZGUgPSAtNDsgc2lkZSA8PSA0OyBzaWRlKyspIHtcbiAgICAgICAgICBjb25zdCBzeHAgPSBNYXRoLnJvdW5kKG14ICsgZHggKiAyICsgcHggKiBzaWRlKTtcbiAgICAgICAgICBjb25zdCBzeXAgPSBNYXRoLnJvdW5kKG15ICsgZHkgKiAyICsgcHkgKiBzaWRlKTtcbiAgICAgICAgICBjdHguZmlsbFJlY3Qoc3hwLCBzeXAsIDEsIDEpO1xuICAgICAgICB9XG4gICAgICAgIC8vIEJyaWdodCB5ZWxsb3cgbWlkIGZsYW1lXG4gICAgICAgIGZvciAobGV0IHN0ZXAgPSAwOyBzdGVwIDw9IDU7IHN0ZXArKykge1xuICAgICAgICAgIGNvbnN0IGZ4ID0gTWF0aC5yb3VuZChteCArIGR4ICogc3RlcCk7XG4gICAgICAgICAgY29uc3QgZnkgPSBNYXRoLnJvdW5kKG15ICsgZHkgKiBzdGVwKTtcbiAgICAgICAgICBjb25zdCBzeiA9IHN0ZXAgPD0gMiA/IDMgOiAyO1xuICAgICAgICAgIGNvbnN0IG9mZiA9IE1hdGguZmxvb3Ioc3ogLyAyKTtcbiAgICAgICAgICBjdHguZmlsbFJlY3QoZnggLSBvZmYsIGZ5IC0gb2ZmLCBzeiwgc3opO1xuICAgICAgICB9XG4gICAgICAgIC8vIFB1cmUgd2hpdGUtaG90IG11enpsZSBjb3JlXG4gICAgICAgIGN0eC5maWxsU3R5bGUgPSAnI0ZGRkZGRic7XG4gICAgICAgIGN0eC5maWxsUmVjdChteCAtIDEsIG15IC0gMSwgMywgMyk7XG4gICAgICAgIGN0eC5maWxsUmVjdChNYXRoLnJvdW5kKG14ICsgZHggKiAyKSwgTWF0aC5yb3VuZChteSArIGR5ICogMiksIDIsIDIpO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgLy8gRGVjYXkgc3RhZ2U6IHNtYWxsZXIgYW1iZXIgc3BhcmsgYnVyc3QgKyAyIGhvdCBlbWJlcnMgZmx5aW5nIG91dFxuICAgICAgICBjdHguZmlsbFN0eWxlID0gJyNGRjdCMzMnO1xuICAgICAgICBjdHguZmlsbFJlY3QobXggLSAyLCBteSwgNSwgMSk7XG4gICAgICAgIGN0eC5maWxsUmVjdChteCwgbXkgLSAyLCAxLCA1KTtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9ICcjRkZFMjdBJztcbiAgICAgICAgY3R4LmZpbGxSZWN0KG14IC0gMSwgbXkgLSAxLCAzLCAzKTtcbiAgICAgICAgY3R4LmZpbGxSZWN0KE1hdGgucm91bmQobXggKyBkeCAqIDYgKyBweCAqIDIpLCBNYXRoLnJvdW5kKG15ICsgZHkgKiA2ICsgcHkgKiAyKSwgMSwgMSk7XG4gICAgICAgIGN0eC5maWxsUmVjdChNYXRoLnJvdW5kKG14ICsgZHggKiA3IC0gcHggKiAyKSwgTWF0aC5yb3VuZChteSArIGR5ICogNyAtIHB5ICogMiksIDEsIDEpO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgZHJhd1BpeGVsUmluZyhcbiAgICBjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRCxcbiAgICBjeDogbnVtYmVyLFxuICAgIGN5OiBudW1iZXIsXG4gICAgcjogbnVtYmVyLFxuICAgIGNvbG9yOiBzdHJpbmcsXG4gICk6IHZvaWQge1xuICAgIGlmIChyIDw9IDApIHJldHVybjtcbiAgICBjdHguZmlsbFN0eWxlID0gY29sb3I7XG4gICAgbGV0IHggPSByO1xuICAgIGxldCB5ID0gMDtcbiAgICBsZXQgZXJyID0gMSAtIHg7XG4gICAgd2hpbGUgKHggPj0geSkge1xuICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgeCwgY3kgKyB5LCAxLCAxKTtcbiAgICAgIGN0eC5maWxsUmVjdChjeCArIHksIGN5ICsgeCwgMSwgMSk7XG4gICAgICBjdHguZmlsbFJlY3QoY3ggLSB5LCBjeSArIHgsIDEsIDEpO1xuICAgICAgY3R4LmZpbGxSZWN0KGN4IC0geCwgY3kgKyB5LCAxLCAxKTtcbiAgICAgIGN0eC5maWxsUmVjdChjeCAtIHgsIGN5IC0geSwgMSwgMSk7XG4gICAgICBjdHguZmlsbFJlY3QoY3ggLSB5LCBjeSAtIHgsIDEsIDEpO1xuICAgICAgY3R4LmZpbGxSZWN0KGN4ICsgeSwgY3kgLSB4LCAxLCAxKTtcbiAgICAgIGN0eC5maWxsUmVjdChjeCArIHgsIGN5IC0geSwgMSwgMSk7XG4gICAgICB5Kys7XG4gICAgICBpZiAoZXJyIDwgMCkge1xuICAgICAgICBlcnIgKz0gMiAqIHkgKyAxO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgeC0tO1xuICAgICAgICBlcnIgKz0gMiAqICh5IC0geCArIDEpO1xuICAgICAgfVxuICAgIH1cbiAgfVxufVxuIiwgImltcG9ydCB7IFNvdW5kU3lzdGVtIH0gZnJvbSAnLi9hdWRpbyc7XG5pbXBvcnQgeyBub3RpZnlFeGl0IH0gZnJvbSAnLi9icmlkZ2UnO1xuaW1wb3J0IHsgUG9zdFZ2bkdhbWUsIFZJUlRVQUxfSCwgVklSVFVBTF9XIH0gZnJvbSAnLi9nYW1lJztcbmltcG9ydCB7IGxvYWRHYW1lQXNzZXRzLCBQaXhlbFJlbmRlcmVyIH0gZnJvbSAnLi9yZW5kZXJlcic7XG5pbXBvcnQgeyBsb2FkQmVzdFNjb3JlIH0gZnJvbSAnLi9zdG9yYWdlJztcblxuY29uc3QgQVNQRUNUID0gVklSVFVBTF9XIC8gVklSVFVBTF9IOyAvLyA5IC8gMTZcblxuZnVuY3Rpb24gZ2V0RWw8VCBleHRlbmRzIEhUTUxFbGVtZW50PihpZDogc3RyaW5nKTogVCB7XG4gIGNvbnN0IGVsID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoaWQpO1xuICBpZiAoIWVsKSB0aHJvdyBuZXcgRXJyb3IoYE1pc3NpbmcgRE9NIGVsZW1lbnQgIyR7aWR9YCk7XG4gIHJldHVybiBlbCBhcyBUO1xufVxuXG5hc3luYyBmdW5jdGlvbiBib290c3RyYXAoKTogUHJvbWlzZTx2b2lkPiB7XG4gIGNvbnN0IHN0YWdlID0gZ2V0RWw8SFRNTERpdkVsZW1lbnQ+KCdzdGFnZScpO1xuICBjb25zdCBjYW52YXMgPSBnZXRFbDxIVE1MQ2FudmFzRWxlbWVudD4oJ2dhbWUtY2FudmFzJyk7XG5cbiAgY29uc3QgdGl0bGVTY3JlZW4gPSBnZXRFbDxIVE1MRGl2RWxlbWVudD4oJ3RpdGxlLXNjcmVlbicpO1xuICBjb25zdCBlbmRTY3JlZW4gPSBnZXRFbDxIVE1MRGl2RWxlbWVudD4oJ2VuZC1zY3JlZW4nKTtcbiAgY29uc3QgaHVkVG9wID0gZ2V0RWw8SFRNTERpdkVsZW1lbnQ+KCdodWQtdG9wJyk7XG4gIGNvbnN0IGh1ZFN0YXR1c1JvdyA9IGdldEVsPEhUTUxEaXZFbGVtZW50PignaHVkLXN0YXR1cy1yb3cnKTtcbiAgY29uc3QgaHVkQm90dG9tID0gZ2V0RWw8SFRNTERpdkVsZW1lbnQ+KCdodWQtYm90dG9tJyk7XG5cbiAgY29uc3QgdGl0bGVCZXN0RWwgPSBnZXRFbDxIVE1MRGl2RWxlbWVudD4oJ3RpdGxlLWJlc3QnKTtcbiAgY29uc3QgaHVkU2NvcmVCb3ggPSBnZXRFbDxIVE1MRGl2RWxlbWVudD4oJ2h1ZC1zY29yZS1ib3gnKTtcbiAgY29uc3QgaHVkU2NvcmVFbCA9IGdldEVsPEhUTUxEaXZFbGVtZW50PignaHVkLXNjb3JlJyk7XG4gIGNvbnN0IGh1ZFRpbWVyQm94ID0gZ2V0RWw8SFRNTERpdkVsZW1lbnQ+KCdodWQtdGltZXItYm94Jyk7XG4gIGNvbnN0IGh1ZFRpbWVyRWwgPSBnZXRFbDxIVE1MRGl2RWxlbWVudD4oJ2h1ZC10aW1lcicpO1xuICBjb25zdCBzaWduYWxMaXZlc0VsID0gZ2V0RWw8SFRNTERpdkVsZW1lbnQ+KCdzaWduYWwtbGl2ZXMnKTtcbiAgY29uc3QgamFtbWVyQmFubmVyID0gZ2V0RWw8SFRNTERpdkVsZW1lbnQ+KCdqYW1tZXItYmFubmVyJyk7XG4gIGNvbnN0IGJvb3N0QmFubmVyID0gZ2V0RWw8SFRNTERpdkVsZW1lbnQ+KCdib29zdC1iYW5uZXInKTtcbiAgY29uc3QgYm9vc3RCdG4gPSBnZXRFbDxIVE1MQnV0dG9uRWxlbWVudD4oJ2Jvb3N0LWJ0bicpO1xuICBjb25zdCBib29zdEJ0bkxhYmVsID0gZ2V0RWw8SFRNTFNwYW5FbGVtZW50PignYm9vc3QtYnRuLWxhYmVsJyk7XG4gIGNvbnN0IGJvb3N0QmFyRmlsbCA9IGdldEVsPEhUTUxTcGFuRWxlbWVudD4oJ2Jvb3N0LWJhci1maWxsJyk7XG5cbiAgY29uc3QgZW5kVGl0bGVFbCA9IGdldEVsPEhUTUxIZWFkaW5nRWxlbWVudD4oJ2VuZC10aXRsZScpO1xuICBjb25zdCBlbmRSZWFzb25FbCA9IGdldEVsPEhUTUxEaXZFbGVtZW50PignZW5kLXJlYXNvbicpO1xuICBjb25zdCBlbmRTY29yZUVsID0gZ2V0RWw8SFRNTFNwYW5FbGVtZW50PignZW5kLXNjb3JlJyk7XG4gIGNvbnN0IGVuZEludGVyY2VwdGVkRWwgPSBnZXRFbDxIVE1MU3BhbkVsZW1lbnQ+KCdlbmQtaW50ZXJjZXB0ZWQnKTtcbiAgY29uc3QgZW5kQmVzdEVsID0gZ2V0RWw8SFRNTFNwYW5FbGVtZW50PignZW5kLWJlc3QnKTtcblxuICBjb25zdCBidG5TdGFydCA9IGdldEVsPEhUTUxCdXR0b25FbGVtZW50PignYnRuLXN0YXJ0Jyk7XG4gIGNvbnN0IGJ0blJldHJ5ID0gZ2V0RWw8SFRNTEJ1dHRvbkVsZW1lbnQ+KCdidG4tcmV0cnknKTtcbiAgY29uc3QgYnRuSG9tZSA9IGdldEVsPEhUTUxCdXR0b25FbGVtZW50PignYnRuLWhvbWUnKTtcbiAgY29uc3QgbXV0ZUJ1dHRvbnMgPSBbXG4gICAgZ2V0RWw8SFRNTEJ1dHRvbkVsZW1lbnQ+KCd0aXRsZS1tdXRlLWJ0bicpLFxuICAgIGdldEVsPEhUTUxCdXR0b25FbGVtZW50PignaHVkLW11dGUtYnRuJyksXG4gICAgZ2V0RWw8SFRNTEJ1dHRvbkVsZW1lbnQ+KCdlbmQtbXV0ZS1idG4nKSxcbiAgXTtcblxuICAvLyBXYWl0IGZvciBsb2NhbCBvZmZsaW5lIHBpeGVsIGZvbnQgJiByYXN0ZXIgYXNzZXRzXG4gIGNvbnN0IHNvdW5kID0gbmV3IFNvdW5kU3lzdGVtKCk7XG4gIGNvbnN0IFthc3NldHMsIGJlc3RTY29yZV0gPSBhd2FpdCBQcm9taXNlLmFsbChbXG4gICAgbG9hZEdhbWVBc3NldHMoKSxcbiAgICBsb2FkQmVzdFNjb3JlKCksXG4gICAgc291bmQucHJlbG9hZCgpLFxuICAgIGRvY3VtZW50LmZvbnRzID8gZG9jdW1lbnQuZm9udHMucmVhZHkgOiBQcm9taXNlLnJlc29sdmUoKSxcbiAgXSk7XG5cbiAgbGV0IHJlbmRlcmVyOiBQaXhlbFJlbmRlcmVyIHwgbnVsbCA9IG51bGw7XG4gIGxldCBsYXN0SHVkU3luYyA9IDA7XG5cbiAgY29uc3Qgc3luY1VpID0gKCk6IHZvaWQgPT4ge1xuICAgIGNvbnN0IHNuYXAgPSBnYW1lLmdldFNuYXBzaG90KCk7XG5cbiAgICAvLyBTY3JlZW4gdmlzaWJpbGl0eVxuICAgIHRpdGxlU2NyZWVuLmNsYXNzTGlzdC50b2dnbGUoJ3Zpc2libGUnLCBzbmFwLnNjcmVlbiA9PT0gJ3RpdGxlJyk7XG4gICAgZW5kU2NyZWVuLmNsYXNzTGlzdC50b2dnbGUoJ3Zpc2libGUnLCBzbmFwLnNjcmVlbiA9PT0gJ2dhbWVvdmVyJyk7XG4gICAgY29uc3QgcGxheWluZyA9IHNuYXAuc2NyZWVuID09PSAncGxheWluZyc7XG4gICAgaHVkVG9wLmNsYXNzTGlzdC50b2dnbGUoJ3Zpc2libGUnLCBwbGF5aW5nKTtcbiAgICBodWRTdGF0dXNSb3cuY2xhc3NMaXN0LnRvZ2dsZSgndmlzaWJsZScsIHBsYXlpbmcpO1xuICAgIGh1ZEJvdHRvbS5jbGFzc0xpc3QudG9nZ2xlKCd2aXNpYmxlJywgcGxheWluZyk7XG5cbiAgICAvLyBNdXRlIGJ1dHRvbnNcbiAgICBmb3IgKGNvbnN0IGJ0biBvZiBtdXRlQnV0dG9ucykge1xuICAgICAgYnRuLnRleHRDb250ZW50ID0gc25hcC5tdXRlZCA/ICdcdTA0MjJcdTA0MThcdTA0MjVcdTA0MUUnIDogJ1x1MDQxN1x1MDQxMlx1MDQyM1x1MDQxQSc7XG4gICAgICBidG4uY2xhc3NMaXN0LnRvZ2dsZSgnbXV0ZWQnLCBzbmFwLm11dGVkKTtcbiAgICB9XG5cbiAgICAvLyBUaXRsZSBzY3JlZW4gYmVzdCBzY29yZVxuICAgIHRpdGxlQmVzdEVsLnRleHRDb250ZW50ID0gYFx1MDQyMFx1MDQxNVx1MDQxQVx1MDQxRVx1MDQyMFx1MDQxNDogJHtzbmFwLmJlc3RTY29yZX1gO1xuXG4gICAgLy8gR2FtZXBsYXkgSFVEXG4gICAgaWYgKHBsYXlpbmcpIHtcbiAgICAgIGh1ZFNjb3JlQm94LmNsYXNzTGlzdC50b2dnbGUoJ2phbW1lZCcsIHNuYXAuamFtbWVkKTtcbiAgICAgIGlmIChzbmFwLmphbW1lZCkge1xuICAgICAgICBjb25zdCBnbHlwaHMgPSBbJ1x1MjU4OCcsICdcdTI1OTMnLCAnXHUyNTkyJywgJz8nLCAnIyddO1xuICAgICAgICBjb25zdCB0aWNrID0gTWF0aC5mbG9vcihnYW1lLmVsYXBzZWQgKiAxNCk7XG4gICAgICAgIGh1ZFNjb3JlRWwudGV4dENvbnRlbnQgPVxuICAgICAgICAgIGdseXBoc1t0aWNrICUgZ2x5cGhzLmxlbmd0aF0gK1xuICAgICAgICAgIGdseXBoc1sodGljayArIDIpICUgZ2x5cGhzLmxlbmd0aF0gK1xuICAgICAgICAgIGdseXBoc1sodGljayArIDQpICUgZ2x5cGhzLmxlbmd0aF07XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBodWRTY29yZUVsLnRleHRDb250ZW50ID0gU3RyaW5nKHNuYXAuc2NvcmUpO1xuICAgICAgfVxuXG4gICAgICBjb25zdCBzZWNEaXNwbGF5ID0gTWF0aC5tYXgoMCwgTWF0aC5jZWlsKHNuYXAudGltZUxlZnQpKTtcbiAgICAgIGh1ZFRpbWVyRWwudGV4dENvbnRlbnQgPSBgJHtzZWNEaXNwbGF5fSBcdTA0NDFgO1xuICAgICAgaHVkVGltZXJCb3guY2xhc3NMaXN0LnRvZ2dsZSgndXJnZW50Jywgc2VjRGlzcGxheSA8PSA1KTtcblxuICAgICAgY29uc3QgbGlmZU5vZGVzID0gc2lnbmFsTGl2ZXNFbC5jaGlsZHJlbjtcbiAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgbGlmZU5vZGVzLmxlbmd0aDsgaSsrKSB7XG4gICAgICAgIGxpZmVOb2Rlc1tpXS5jbGFzc0xpc3QudG9nZ2xlKCdsb3N0JywgaSA+PSBzbmFwLmxpdmVzKTtcbiAgICAgIH1cblxuICAgICAgamFtbWVyQmFubmVyLmNsYXNzTGlzdC50b2dnbGUoJ3Zpc2libGUnLCBzbmFwLmphbW1lZCk7XG4gICAgICBjb25zdCBib29zdEFjdGl2ZSA9IHNuYXAuYm9vc3RUaW1lTGVmdCA+IDA7XG4gICAgICBib29zdEJhbm5lci5jbGFzc0xpc3QudG9nZ2xlKCd2aXNpYmxlJywgYm9vc3RBY3RpdmUpO1xuICAgICAgaWYgKGJvb3N0QWN0aXZlKSB7XG4gICAgICAgIGJvb3N0QmFubmVyLnRleHRDb250ZW50ID0gYFx1MDQyMVx1MDQxOFx1MDQxM1x1MDQxRFx1MDQxMFx1MDQxQiBcdTAwRDcyIFx1MDBCNyAke01hdGguY2VpbChzbmFwLmJvb3N0VGltZUxlZnQpfSBcdTA0NDFgO1xuICAgICAgfVxuXG4gICAgICBjb25zdCBib29zdFJlYWR5ID0gc25hcC5ib29zdENoYXJnZSA+PSAxMDAgJiYgIWJvb3N0QWN0aXZlO1xuICAgICAgYm9vc3RCdG4uY2xhc3NMaXN0LnRvZ2dsZSgncmVhZHknLCBib29zdFJlYWR5KTtcbiAgICAgIGJvb3N0QnRuLmNsYXNzTGlzdC50b2dnbGUoJ2FjdGl2ZScsIGJvb3N0QWN0aXZlKTtcblxuICAgICAgaWYgKGJvb3N0QWN0aXZlKSB7XG4gICAgICAgIGJvb3N0QnRuTGFiZWwudGV4dENvbnRlbnQgPSBgXHUwMEQ3MiBcdTA0MTBcdTA0MUFcdTA0MjJcdTA0MThcdTA0MTJcdTA0MURcdTA0MUVgO1xuICAgICAgICBib29zdEJhckZpbGwuc3R5bGUud2lkdGggPSBgJHtNYXRoLnJvdW5kKChzbmFwLmJvb3N0VGltZUxlZnQgLyA2KSAqIDEwMCl9JWA7XG4gICAgICB9IGVsc2UgaWYgKGJvb3N0UmVhZHkpIHtcbiAgICAgICAgYm9vc3RCdG5MYWJlbC50ZXh0Q29udGVudCA9IGBcdTA0MjNcdTA0MjFcdTA0MThcdTA0MUJcdTA0MTVcdTA0MURcdTA0MThcdTA0MTUgXHUwMEQ3MiFgO1xuICAgICAgICBib29zdEJhckZpbGwuc3R5bGUud2lkdGggPSAnMTAwJSc7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBib29zdEJ0bkxhYmVsLnRleHRDb250ZW50ID0gYFx1MDQyM1x1MDQyMVx1MDQxOFx1MDQxQlx1MDQxNVx1MDQxRFx1MDQxOFx1MDQxNSAke3NuYXAuYm9vc3RDaGFyZ2V9JWA7XG4gICAgICAgIGJvb3N0QmFyRmlsbC5zdHlsZS53aWR0aCA9IGAke3NuYXAuYm9vc3RDaGFyZ2V9JWA7XG4gICAgICB9XG4gICAgfVxuXG4gICAgLy8gRW5kIHNjcmVlblxuICAgIGlmIChzbmFwLnNjcmVlbiA9PT0gJ2dhbWVvdmVyJykge1xuICAgICAgZW5kVGl0bGVFbC50ZXh0Q29udGVudCA9IHNuYXAuaXNOZXdSZWNvcmQgPyAnXHUwNDFEXHUwNDFFXHUwNDEyXHUwNDJCXHUwNDE5IFx1MDQyMFx1MDQxNVx1MDQxQVx1MDQxRVx1MDQyMFx1MDQxNCEnIDogJ1x1MDQyMVx1MDQxQ1x1MDQxNVx1MDQxRFx1MDQxMCBcdTA0MUVcdTA0MUFcdTA0MUVcdTA0MURcdTA0MjdcdTA0MTVcdTA0MURcdTA0MTAnO1xuICAgICAgZW5kVGl0bGVFbC5jbGFzc0xpc3QudG9nZ2xlKCdyZWNvcmQnLCBzbmFwLmlzTmV3UmVjb3JkKTtcbiAgICAgIGVuZFJlYXNvbkVsLnRleHRDb250ZW50ID1cbiAgICAgICAgc25hcC5lbmRSZWFzb24gPT09ICdsaXZlcycgPyAnXHUwNDIxXHUwNDM4XHUwNDMzXHUwNDNEXHUwNDMwXHUwNDNCIFx1MDQzRlx1MDQzRVx1MDQ0Mlx1MDQzNVx1MDQ0MFx1MDQ0Rlx1MDQzRCAoMyBcdTA0M0ZcdTA0NDBcdTA0M0VcdTA0M0ZcdTA0NDNcdTA0NDFcdTA0M0FcdTA0MzApJyA6ICdcdTA0MTJcdTA0NDBcdTA0MzVcdTA0M0NcdTA0NEYgXHUwNDQxXHUwNDNDXHUwNDM1XHUwNDNEXHUwNDRCIFx1MDQzOFx1MDQ0MVx1MDQ0Mlx1MDQzNVx1MDQzQVx1MDQzQlx1MDQzRSc7XG4gICAgICBlbmRTY29yZUVsLnRleHRDb250ZW50ID0gU3RyaW5nKHNuYXAuc2NvcmUpO1xuICAgICAgZW5kSW50ZXJjZXB0ZWRFbC50ZXh0Q29udGVudCA9IFN0cmluZyhzbmFwLmludGVyY2VwdGVkKTtcbiAgICAgIGVuZEJlc3RFbC50ZXh0Q29udGVudCA9IFN0cmluZyhzbmFwLmJlc3RTY29yZSk7XG4gICAgfVxuICB9O1xuXG4gIGNvbnN0IGdhbWUgPSBuZXcgUG9zdFZ2bkdhbWUoc291bmQsIHsgb25TdGF0ZUNoYW5nZTogc3luY1VpIH0pO1xuICBnYW1lLnNldEJlc3RTY29yZShiZXN0U2NvcmUpO1xuXG4gIHJlbmRlcmVyID0gbmV3IFBpeGVsUmVuZGVyZXIoY2FudmFzLCBhc3NldHMpO1xuXG4gIC8vIFJlc3BvbnNpdmUgOToxNiBpbnRlZ2VyL0RQUi1jcmlzcCBzdGFnZSBsYXlvdXRcbiAgY29uc3QgdXBkYXRlTGF5b3V0ID0gKCk6IHZvaWQgPT4ge1xuICAgIGNvbnN0IHZ3ID0gd2luZG93LmlubmVyV2lkdGg7XG4gICAgY29uc3QgdmggPSB3aW5kb3cuaW5uZXJIZWlnaHQ7XG4gICAgY29uc3QgZHByID0gTWF0aC5taW4od2luZG93LmRldmljZVBpeGVsUmF0aW8gfHwgMSwgMik7XG5cbiAgICBsZXQgY3NzVyA9IHZ3O1xuICAgIGxldCBjc3NIID0gY3NzVyAvIEFTUEVDVDtcbiAgICBpZiAoY3NzSCA+IHZoKSB7XG4gICAgICBjc3NIID0gdmg7XG4gICAgICBjc3NXID0gY3NzSCAqIEFTUEVDVDtcbiAgICB9XG5cbiAgICAvLyBTbmFwIGJhY2tpbmcgc3RvcmUgdG8gY3Jpc3AgaW50ZWdlciBtdWx0aXBsZXMgb2YgMjcweDQ4MCB3aGVuIHBvc3NpYmxlXG4gICAgY29uc3QgcGh5c1cgPSBNYXRoLmZsb29yKGNzc1cgKiBkcHIpO1xuICAgIGNvbnN0IHBoeXNIID0gTWF0aC5mbG9vcihjc3NIICogZHByKTtcbiAgICBjb25zdCBpbnRTY2FsZSA9IE1hdGgubWF4KDEsIE1hdGguZmxvb3IoTWF0aC5taW4ocGh5c1cgLyBWSVJUVUFMX1csIHBoeXNIIC8gVklSVFVBTF9IKSkpO1xuXG4gICAgc3RhZ2Uuc3R5bGUud2lkdGggPSBgJHtNYXRoLmZsb29yKGNzc1cpfXB4YDtcbiAgICBzdGFnZS5zdHlsZS5oZWlnaHQgPSBgJHtNYXRoLmZsb29yKGNzc0gpfXB4YDtcblxuICAgIHJlbmRlcmVyPy5zeW5jRGlzcGxheVNpemUoVklSVFVBTF9XICogaW50U2NhbGUsIFZJUlRVQUxfSCAqIGludFNjYWxlKTtcbiAgfTtcblxuICB1cGRhdGVMYXlvdXQoKTtcbiAgd2luZG93LmFkZEV2ZW50TGlzdGVuZXIoJ3Jlc2l6ZScsIHVwZGF0ZUxheW91dCk7XG4gIHdpbmRvdy5hZGRFdmVudExpc3RlbmVyKCdvcmllbnRhdGlvbmNoYW5nZScsIHVwZGF0ZUxheW91dCk7XG5cbiAgLy8gVG91Y2ggLyBwb2ludGVyIGludGVyY2VwdGlvbiBvbiB0aGUgY2FudmFzXG4gIGNhbnZhcy5hZGRFdmVudExpc3RlbmVyKFxuICAgICdwb2ludGVyZG93bicsXG4gICAgKGV2OiBQb2ludGVyRXZlbnQpID0+IHtcbiAgICAgIGlmIChnYW1lLnNjcmVlbiAhPT0gJ3BsYXlpbmcnKSByZXR1cm47XG4gICAgICBldi5wcmV2ZW50RGVmYXVsdCgpO1xuICAgICAgY29uc3QgcmVjdCA9IGNhbnZhcy5nZXRCb3VuZGluZ0NsaWVudFJlY3QoKTtcbiAgICAgIGlmIChyZWN0LndpZHRoIDw9IDAgfHwgcmVjdC5oZWlnaHQgPD0gMCkgcmV0dXJuO1xuICAgICAgY29uc3QgdnggPSAoKGV2LmNsaWVudFggLSByZWN0LmxlZnQpIC8gcmVjdC53aWR0aCkgKiBWSVJUVUFMX1c7XG4gICAgICBjb25zdCB2eSA9ICgoZXYuY2xpZW50WSAtIHJlY3QudG9wKSAvIHJlY3QuaGVpZ2h0KSAqIFZJUlRVQUxfSDtcbiAgICAgIGdhbWUuaGFuZGxlVGFwKHZ4LCB2eSk7XG4gICAgfSxcbiAgICB7IHBhc3NpdmU6IGZhbHNlIH0sXG4gICk7XG5cbiAgLy8gVUkgYnV0dG9uc1xuICBidG5TdGFydC5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsICgpID0+IGdhbWUuc3RhcnRSb3VuZCgpKTtcbiAgYnRuUmV0cnkuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiBnYW1lLnN0YXJ0Um91bmQoKSk7XG4gIGJ0bkhvbWUuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiB7XG4gICAgbm90aWZ5RXhpdCgpO1xuICAgIGdhbWUucmV0dXJuVG9UaXRsZSgpO1xuICB9KTtcblxuICBib29zdEJ0bi5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsIChldikgPT4ge1xuICAgIGV2LnN0b3BQcm9wYWdhdGlvbigpO1xuICAgIGdhbWUuYWN0aXZhdGVCb29zdCgpO1xuICB9KTtcblxuICBmb3IgKGNvbnN0IGJ0biBvZiBtdXRlQnV0dG9ucykge1xuICAgIGJ0bi5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsIChldikgPT4ge1xuICAgICAgZXYuc3RvcFByb3BhZ2F0aW9uKCk7XG4gICAgICBzb3VuZC50b2dnbGVNdXRlKCk7XG4gICAgICBzeW5jVWkoKTtcbiAgICB9KTtcbiAgfVxuXG4gIC8vIEtleWJvYXJkIHNob3J0Y3V0cyBmb3IgZGVza3RvcCAmIGhhcmR3YXJlIGtleWJvYXJkIHRlc3RpbmdcbiAgd2luZG93LmFkZEV2ZW50TGlzdGVuZXIoJ2tleWRvd24nLCAoZXY6IEtleWJvYXJkRXZlbnQpID0+IHtcbiAgICBpZiAoZXYuY29kZSA9PT0gJ1NwYWNlJyB8fCBldi5jb2RlID09PSAnRW50ZXInKSB7XG4gICAgICBpZiAoZ2FtZS5zY3JlZW4gPT09ICd0aXRsZScgfHwgZ2FtZS5zY3JlZW4gPT09ICdnYW1lb3ZlcicpIHtcbiAgICAgICAgZXYucHJldmVudERlZmF1bHQoKTtcbiAgICAgICAgZ2FtZS5zdGFydFJvdW5kKCk7XG4gICAgICB9IGVsc2UgaWYgKGdhbWUuc2NyZWVuID09PSAncGxheWluZycpIHtcbiAgICAgICAgZXYucHJldmVudERlZmF1bHQoKTtcbiAgICAgICAgZ2FtZS5hY3RpdmF0ZUJvb3N0KCk7XG4gICAgICB9XG4gICAgfSBlbHNlIGlmIChldi5jb2RlID09PSAnS2V5QicgJiYgZ2FtZS5zY3JlZW4gPT09ICdwbGF5aW5nJykge1xuICAgICAgZ2FtZS5hY3RpdmF0ZUJvb3N0KCk7XG4gICAgfSBlbHNlIGlmIChldi5jb2RlID09PSAnS2V5TScpIHtcbiAgICAgIHNvdW5kLnRvZ2dsZU11dGUoKTtcbiAgICAgIHN5bmNVaSgpO1xuICAgIH1cbiAgfSk7XG5cbiAgLy8gRXhwb3NlIGRldGVybWluaXN0aWMgaGFuZGxlIG9uIHdpbmRvdy5nYW1lXG4gIHdpbmRvdy5nYW1lID0ge1xuICAgIGdldCBzdGF0ZSgpIHtcbiAgICAgIHJldHVybiBnYW1lLmdldFNuYXBzaG90KCk7XG4gICAgfSxcbiAgICBzaW0oc2Vjb25kczogbnVtYmVyKSB7XG4gICAgICBnYW1lLnNpbShzZWNvbmRzKTtcbiAgICAgIHN5bmNVaSgpO1xuICAgICAgcmVuZGVyZXI/LnJlbmRlcihnYW1lKTtcbiAgICB9LFxuICAgIHBhdXNlKCkge1xuICAgICAgZ2FtZS5wYXVzZSgpO1xuICAgIH0sXG4gICAgcmVzdW1lKCkge1xuICAgICAgZ2FtZS5yZXN1bWUoKTtcbiAgICB9LFxuICAgIHN0YXJ0KCkge1xuICAgICAgZ2FtZS5zdGFydFJvdW5kKCk7XG4gICAgICByZW5kZXJlcj8ucmVuZGVyKGdhbWUpO1xuICAgIH0sXG4gICAgYWN0aXZhdGVCb29zdCgpIHtcbiAgICAgIGNvbnN0IG9rID0gZ2FtZS5hY3RpdmF0ZUJvb3N0KCk7XG4gICAgICByZW5kZXJlcj8ucmVuZGVyKGdhbWUpO1xuICAgICAgcmV0dXJuIG9rO1xuICAgIH0sXG4gICAgdGFwQXQodng6IG51bWJlciwgdnk6IG51bWJlcikge1xuICAgICAgY29uc3QgaGl0ID0gZ2FtZS5oYW5kbGVUYXAodngsIHZ5KTtcbiAgICAgIHN5bmNVaSgpO1xuICAgICAgcmVuZGVyZXI/LnJlbmRlcihnYW1lKTtcbiAgICAgIHJldHVybiBoaXQ7XG4gICAgfSxcbiAgfTtcblxuICBzeW5jVWkoKTtcblxuICAvLyBNYWluIDYwIEZQUyBsb29wXG4gIGxldCBsYXN0VHMgPSBwZXJmb3JtYW5jZS5ub3coKTtcbiAgY29uc3QgbG9vcCA9IChub3c6IG51bWJlcik6IHZvaWQgPT4ge1xuICAgIGNvbnN0IGR0ID0gTWF0aC5taW4oMC4wNSwgTWF0aC5tYXgoMCwgKG5vdyAtIGxhc3RUcykgLyAxMDAwKSk7XG4gICAgbGFzdFRzID0gbm93O1xuXG4gICAgZ2FtZS5zdGVwKGR0KTtcblxuICAgIC8vIEtlZXAgamFtbWVkIHNjb3JlIHN0YXRpYyBhbmQgYm9vc3QgdGltZXIgc21vb3RobHkgcmVmcmVzaGVkIGluIEhVRFxuICAgIGlmIChnYW1lLnNjcmVlbiA9PT0gJ3BsYXlpbmcnICYmIChnYW1lLmlzSmFtbWVkKCkgfHwgZ2FtZS5ib29zdFRpbWVMZWZ0ID4gMCkpIHtcbiAgICAgIGlmIChub3cgLSBsYXN0SHVkU3luYyA+IDcwKSB7XG4gICAgICAgIGxhc3RIdWRTeW5jID0gbm93O1xuICAgICAgICBzeW5jVWkoKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICByZW5kZXJlcj8ucmVuZGVyKGdhbWUpO1xuICAgIHJlcXVlc3RBbmltYXRpb25GcmFtZShsb29wKTtcbiAgfTtcblxuICByZW5kZXJlci5yZW5kZXIoZ2FtZSk7XG4gIHJlcXVlc3RBbmltYXRpb25GcmFtZShsb29wKTtcbn1cblxuYm9vdHN0cmFwKCkuY2F0Y2goKGVycikgPT4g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
