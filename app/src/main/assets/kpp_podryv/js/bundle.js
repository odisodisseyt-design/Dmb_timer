(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __commonJS = (cb, mod) => function __require() {
    try {
      return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
    } catch (e) {
      throw mod = 0, e;
    }
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // ../tmp/pf-build-phaser-shim-OiIJX7/phaser-global-shim.cjs
  var require_phaser_global_shim = __commonJS({
    "../tmp/pf-build-phaser-shim-OiIJX7/phaser-global-shim.cjs"(exports, module) {
      module.exports = globalThis.Phaser;
    }
  });

  // src/main.ts
  var import_phaser2 = __toESM(require_phaser_global_shim());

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

  // src/audio.ts
  var TRACKS = {
    bgm: "assets/audio/bgm_checkpoint.mp3",
    paper: "assets/audio/sfx_paper.wav",
    stamp: "assets/audio/sfx_stamp.wav",
    barrier: "assets/audio/sfx_barrier.wav",
    approve: "assets/audio/sfx_approve.wav",
    deny: "assets/audio/sfx_deny.wav",
    error: "assets/audio/sfx_error.wav",
    tick: "assets/audio/sfx_tick.wav",
    lens: "assets/audio/sfx_lens.wav",
    shift_end: "assets/audio/sfx_shift_end.wav"
  };
  var AudioController = class {
    mgr;
    loaded = false;
    bgmPlaying = false;
    constructor() {
      this.mgr = createAudio({
        bgmVolume: 0.38,
        sfxVolume: 0.78,
        muteStorageKey: "kpp07_muted",
        defaultSfxMinGapMs: 45
      });
    }
    async preload() {
      if (this.loaded) return;
      await this.mgr.load(TRACKS);
      this.loaded = true;
    }
    unlockAndStartBgm() {
      this.mgr.unlock();
      if (!this.bgmPlaying) {
        this.bgmPlaying = true;
        this.mgr.playBgm("bgm", { loop: true, volume: 0.42, fadeMs: 600 });
      }
    }
    toggleMute() {
      this.mgr.unlock();
      const muted = this.mgr.toggleMute();
      return muted;
    }
    isMuted() {
      return this.mgr.isMuted();
    }
    playPaper() {
      this.mgr.playSfx("paper", { volume: 0.65, jitter: 0.08 });
    }
    playStamp() {
      this.mgr.playSfx("stamp", { volume: 0.9, jitter: 0.05 });
    }
    playBarrier() {
      this.mgr.playSfx("barrier", { volume: 0.72, jitter: 0.04 });
    }
    playApprove() {
      this.mgr.playSfx("approve", { volume: 0.55 });
    }
    playDeny() {
      this.mgr.playSfx("deny", { volume: 0.65 });
    }
    playError() {
      this.mgr.playSfx("error", { volume: 0.8 });
    }
    playTick() {
      this.mgr.playSfx("tick", { volume: 0.62, minGapMs: 120 });
    }
    playLens() {
      this.mgr.playSfx("lens", { volume: 0.35, jitter: 0.12, minGapMs: 90 });
    }
    playShiftEnd() {
      this.mgr.playSfx("shift_end", { volume: 0.85 });
    }
  };

  // src/data.ts
  var SHIFT_DURATION_SECONDS = 180;
  var ENTRY_CODES = ["\u0413\u0420-07", "\u0421\u0412-14", "\u041A\u041C-09", "\u0422\u0420-21", "\u0411\u0420-05", "\u0421\u041A-12"];
  var SHIFT_DATES = [
    { day: 27, month: 12, year: 1984 },
    { day: 14, month: 11, year: 1985 },
    { day: 8, month: 2, year: 1986 },
    { day: 19, month: 10, year: 1984 },
    { day: 23, month: 1, year: 1985 }
  ];
  var VEHICLE_KINDS = [
    { kind: "kamaz", label: "\u0412\u043E\u0435\u043D\u043D\u044B\u0439 \u041A\u0430\u043C\u0410\u0417" },
    { kind: "btr", label: "\u0411\u0440\u043E\u043D\u0435\u0442\u0440\u0430\u043D\u0441\u043F\u043E\u0440\u0442\u0451\u0440" },
    { kind: "armored_car", label: "\u0411\u0440\u043E\u043D\u0435\u0432\u0438\u043A" },
    { kind: "uaz", label: "\u0410\u0440\u043C\u0435\u0439\u0441\u043A\u0438\u0439 \u0423\u0410\u0417" },
    { kind: "fuel_tanker", label: "\u0411\u0435\u043D\u0437\u043E\u0432\u043E\u0437" },
    { kind: "command_van", label: "\u0428\u0442\u0430\u0431\u043D\u043E\u0439 \u0444\u0443\u0440\u0433\u043E\u043D" },
    { kind: "truck", label: "\u0413\u0440\u0443\u0437\u043E\u0432\u0438\u043A" },
    { kind: "jeep", label: "\u0412\u043D\u0435\u0434\u043E\u0440\u043E\u0436\u043D\u0438\u043A" },
    { kind: "van", label: "\u0424\u0443\u0440\u0433\u043E\u043D" },
    { kind: "sedan", label: "\u0421\u0435\u0434\u0430\u043D" }
  ];
  var PORTRAIT_NAMES = [
    ["\u0412. \u0418. \u041A\u041E\u0420\u041D\u0415\u0415\u0412", "\u0418. \u041F. \u0417\u0410\u0425\u0410\u0420\u041E\u0412", "\u041C. \u0410. \u0411\u042B\u041A\u041E\u0412"],
    ["\u041D. \u041F. \u0412\u041E\u041B\u041A\u041E\u0412\u0410", "\u0415. \u0421. \u041C\u041E\u0420\u041E\u0417\u041E\u0412\u0410", "\u0422. \u0412. \u041E\u0420\u041B\u041E\u0412\u0410"],
    ["\u0410. \u0421. \u0413\u0420\u041E\u041C\u041E\u0412", "\u0411. \u041D. \u041A\u0423\u0417\u041D\u0415\u0426\u041E\u0412", "\u0413. \u041B. \u0421\u041E\u0420\u041E\u041A\u0418\u041D"],
    ["\u0414. \u041E. \u041A\u0420\u042B\u041B\u041E\u0412", "\u041A. \u0420. \u0421\u0415\u041C\u0401\u041D\u041E\u0412", "\u0410. \u0412. \u0422\u0418\u0422\u041E\u0412"],
    ["\u0415. \u041C. \u0421\u041E\u041A\u041E\u041B\u041E\u0412\u0410", "\u041E. \u0414. \u041F\u0410\u0412\u041B\u041E\u0412\u0410", "\u0412. \u041A. \u0418\u041B\u042C\u0418\u041D\u0410"],
    ["\u041F. \u0422. \u0416\u0423\u041A\u041E\u0412", "\u041D. \u0424. \u041C\u0415\u0414\u0412\u0415\u0414\u0415\u0412", "\u0421. \u0415. \u0422\u0410\u0420\u0410\u0421\u041E\u0412"],
    ["\u0421. \u0412. \u041C\u041E\u0420\u041E\u0417\u041E\u0412", "\u041B. \u0418. \u0424\u0420\u041E\u041B\u041E\u0412", "\u0420. \u0413. \u0412\u041B\u0410\u0421\u041E\u0412"],
    ["\u041E. \u041B. \u0411\u0415\u041B\u041E\u0412\u0410", "\u0413. \u0410. \u0421\u0422\u0415\u041F\u0410\u041D\u041E\u0412\u0410", "\u0417. \u041C. \u041A\u041E\u0417\u041B\u041E\u0412\u0410"],
    ["\u0424. \u041D. \u0415\u0413\u041E\u0420\u041E\u0412", "\u0415. \u0413. \u0414\u0410\u0412\u042B\u0414\u041E\u0412", "\u0412. \u0421. \u041C\u0410\u041A\u0410\u0420\u041E\u0412"],
    ["\u0418. \u0410. \u041D\u0418\u041A\u0418\u0422\u0418\u041D\u0410", "\u041B. \u0412. \u0413\u041E\u041B\u0423\u0411\u0415\u0412\u0410", "\u041C. \u0418. \u041A\u041E\u0412\u0410\u041B\u0401\u0412\u0410"],
    ["\u042E. \u041F. \u0421\u0410\u0412\u0415\u041B\u042C\u0415\u0412", "\u041E. \u041D. \u0411\u041E\u0420\u0418\u0421\u041E\u0412", "\u0410. \u041C. \u041A\u0410\u0420\u041F\u041E\u0412"],
    ["\u0410. \u041A. \u041D\u041E\u0412\u0418\u041A\u041E\u0412\u0410", "\u0414. \u0421. \u0424\u0415\u0414\u041E\u0420\u041E\u0412\u0410", "\u041A. \u0410. \u0412\u0418\u041D\u041E\u0413\u0420\u0410\u0414\u041E\u0412\u0410"],
    ["\u0413. \u0412. \u041F\u041E\u041B\u042F\u041A\u041E\u0412", "\u0412. \u0414. \u041A\u041E\u041C\u0410\u0420\u041E\u0412", "\u041D. \u0415. \u041B\u0415\u0411\u0415\u0414\u0415\u0412"],
    ["\u0421. \u041F. \u0410\u041D\u0422\u041E\u041D\u041E\u0412", "\u0422. \u041C. \u041E\u0421\u0418\u041F\u041E\u0412", "\u0420. \u0412. \u041C\u0415\u041B\u042C\u041D\u0418\u041A\u041E\u0412"],
    ["\u0422. \u0413. \u0420\u041E\u041C\u0410\u041D\u041E\u0412\u0410", "\u041D. \u0418. \u0410\u041B\u0415\u041A\u0421\u0415\u0415\u0412\u0410", "\u0412. \u0424. \u041A\u0418\u0421\u0415\u041B\u0401\u0412\u0410"],
    ["\u041C. \u0414. \u041A\u0423\u041B\u0418\u041A\u041E\u0412", "\u0410. \u042E. \u0411\u0410\u0420\u0410\u041D\u041E\u0412", "\u0418. \u0412. \u0414\u041C\u0418\u0422\u0420\u0418\u0415\u0412"]
  ];
  var PLATE_LETTERS = ["\u0410", "\u0412", "\u0415", "\u041A", "\u041C", "\u041D", "\u041E", "\u0420", "\u0421", "\u0422", "\u0423", "\u0425"];
  function pad2(n) {
    return n < 10 ? `0${n}` : `${n}`;
  }
  function formatShiftDate(d) {
    return `${pad2(d.day)}.${pad2(d.month)}.${d.year}`;
  }
  function addDays(d, deltaDays) {
    const dt = new Date(Date.UTC(d.year, d.month - 1, d.day));
    dt.setUTCDate(dt.getUTCDate() + deltaDays);
    return {
      day: dt.getUTCDate(),
      month: dt.getUTCMonth() + 1,
      year: dt.getUTCFullYear()
    };
  }
  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }
  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }
  function generateShiftRules() {
    const date = pick(SHIFT_DATES);
    const entryCode = pick(ENTRY_CODES);
    return {
      date,
      dateStr: formatShiftDate(date),
      entryCode,
      postName: "\u041A\u041F\u041F-07 \xAB\u0413\u0420\u0410\u041D\u0418\u0422\xBB"
    };
  }
  function generatePlate() {
    const l1 = pick(PLATE_LETTERS);
    const digits = `${randInt(1, 9)}${randInt(0, 9)}${randInt(0, 9)}`;
    const l2 = pick(PLATE_LETTERS);
    const l3 = pick(PLATE_LETTERS);
    return `${l1} ${digits} ${l2}${l3}`;
  }
  function mutatePlate(plate) {
    const parts = plate.split(" ");
    const digits = parts[1];
    const letters = parts[2];
    const mode = randInt(0, 2);
    if (mode === 0) {
      const d0 = digits[0];
      const d1 = digits[1];
      const d2 = digits[2];
      const alt = d1 !== d2 ? `${d0}${d2}${d1}` : `${d0}${d1}${(Number(d2) + 3) % 10}`;
      return `${parts[0]} ${alt} ${letters}`;
    }
    if (mode === 1) {
      const other = PLATE_LETTERS.filter((l) => l !== letters[1]);
      return `${parts[0]} ${digits} ${letters[0]}${pick(other)}`;
    }
    const otherFirst = PLATE_LETTERS.filter((l) => l !== parts[0]);
    return `${pick(otherFirst)} ${digits} ${letters}`;
  }
  function mutateEntryCode(validCode) {
    const [prefix, numStr] = validCode.split("-");
    const num = parseInt(numStr, 10);
    const mode = randInt(0, 1);
    if (mode === 0) {
      const offsets = [-3, -2, -1, 1, 2, 3];
      const newNum = Math.max(1, Math.min(99, num + pick(offsets)));
      return `${prefix}-${pad2(newNum)}`;
    }
    const otherCodes = ENTRY_CODES.filter((c) => c !== validCode);
    return pick(otherCodes);
  }
  function generateTravelerCase(caseIndex, rules, excludePortraitIndex = -1, excludeVehicleKind = null) {
    const vehiclePool = excludeVehicleKind ? VEHICLE_KINDS.filter((v) => v.kind !== excludeVehicleKind) : VEHICLE_KINDS;
    const veh = pick(vehiclePool);
    const allIndices = PORTRAIT_NAMES.map((_, i) => i);
    const candidateIndices = excludePortraitIndex >= 0 ? allIndices.filter((i) => i !== excludePortraitIndex) : allIndices;
    const actualPortraitIndex = pick(candidateIndices);
    const driverName = pick(PORTRAIT_NAMES[actualPortraitIndex]);
    const actualPlate = generatePlate();
    const serialNumber = `\u2116 ${randInt(10, 99)}-${randInt(1e3, 9999)}`;
    const isViolation = Math.random() < 0.52;
    let violation = "none";
    let violationReasonRu = "";
    let docPlate = actualPlate;
    let docPortraitIndex = actualPortraitIndex;
    let entryCode = rules.entryCode;
    let expiryDate = addDays(rules.date, randInt(12, 180));
    let sealVariant = "valid";
    if (isViolation) {
      const pool = [
        "expired",
        "forged_seal",
        "wrong_code",
        "plate_mismatch",
        "photo_mismatch"
      ];
      violation = pick(pool);
      const harder = caseIndex >= 3;
      switch (violation) {
        case "expired": {
          const daysAgo = harder ? randInt(2, 18) : randInt(25, 160);
          expiryDate = addDays(rules.date, -daysAgo);
          violationReasonRu = `\u041F\u0440\u043E\u0441\u0440\u043E\u0447\u0435\u043D (\u0434\u043E ${formatShiftDate(expiryDate)})`;
          break;
        }
        case "forged_seal": {
          const fakeSeals = ["wrong_post", "cracked_triangle", "fake_transit"];
          sealVariant = pick(fakeSeals);
          violationReasonRu = "\u041F\u043E\u0434\u0434\u0435\u043B\u044C\u043D\u0430\u044F \u043F\u0435\u0447\u0430\u0442\u044C";
          break;
        }
        case "wrong_code": {
          entryCode = mutateEntryCode(rules.entryCode);
          violationReasonRu = `\u041D\u0435\u0432\u0435\u0440\u043D\u044B\u0439 \u043A\u043E\u0434 (${entryCode})`;
          break;
        }
        case "plate_mismatch": {
          docPlate = mutatePlate(actualPlate);
          violationReasonRu = `\u041D\u043E\u043C\u0435\u0440 \u043D\u0435 \u0441\u043E\u0432\u043F\u0430\u043B (${docPlate})`;
          break;
        }
        case "photo_mismatch": {
          const others = allIndices.filter((i) => i !== actualPortraitIndex);
          docPortraitIndex = pick(others);
          violationReasonRu = "\u0427\u0443\u0436\u043E\u0435 \u0444\u043E\u0442\u043E \u0432 \u043F\u0440\u0430\u0432\u0430\u0445";
          break;
        }
      }
    }
    return {
      id: caseIndex,
      serialNumber,
      vehicleKind: veh.kind,
      vehicleLabel: veh.label,
      actualPlate,
      docPlate,
      actualPortraitIndex,
      docPortraitIndex,
      driverName,
      entryCode,
      expiryDateStr: formatShiftDate(expiryDate),
      sealVariant,
      violation,
      violationReasonRu
    };
  }
  function evaluateShiftRank(stats) {
    if (stats.processed === 0) {
      return { rank: "\u0423\u0412\u041E\u041B\u0415\u041D", cssClass: "rank-fired" };
    }
    const accuracy = stats.correct / stats.processed;
    if (stats.correct >= 16 && accuracy >= 0.9 && stats.mistakes <= 2) {
      return { rank: "\u041E\u0422\u041B\u0418\u0427\u041D\u041E", cssClass: "rank-excellent" };
    }
    if (stats.correct >= 9 && accuracy >= 0.72) {
      return { rank: "\u0417\u0410\u0427\u0401\u0422", cssClass: "rank-pass" };
    }
    if (stats.correct >= 4 && accuracy >= 0.5) {
      return { rank: "\u0412\u042B\u0413\u041E\u0412\u041E\u0420", cssClass: "rank-reprimand" };
    }
    return { rank: "\u0423\u0412\u041E\u041B\u0415\u041D", cssClass: "rank-fired" };
  }
  function drawSealCanvas(canvas, variant) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) * 0.43;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(cx, cy);
    const isValid = variant === "valid";
    const inkColor = variant === "valid" ? "#1a3c5c" : variant === "wrong_post" ? "#214059" : variant === "cracked_triangle" ? "#4a2b3d" : "#2e4a37";
    ctx.strokeStyle = inkColor;
    ctx.fillStyle = inkColor;
    ctx.lineWidth = Math.max(1.8, w * 0.032);
    ctx.beginPath();
    if (variant === "cracked_triangle") {
      ctx.setLineDash([6, 3]);
    }
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = Math.max(1.1, w * 0.018);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    if (isValid || variant === "wrong_post") {
      drawStar(ctx, 0, 0, 5, r * 0.31, r * 0.13);
      ctx.fill();
    } else if (variant === "cracked_triangle") {
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, -r * 0.18);
      ctx.lineTo(r * 0.3, -r * 0.18);
      ctx.lineTo(0, r * 0.32);
      ctx.closePath();
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.32);
      ctx.lineTo(r * 0.3, 0);
      ctx.lineTo(0, r * 0.32);
      ctx.lineTo(-r * 0.3, 0);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.font = `700 ${Math.max(6, Math.round(w * 0.105))}px "PixelCyr", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const topLabel = variant === "valid" ? "\u041A\u041F\u041F-07" : variant === "wrong_post" ? "\u041A\u041F\u041F-04" : variant === "cracked_triangle" ? "\u0417\u041E\u041D-99" : "\u0422\u0420-01";
    const botLabel = variant === "valid" ? "\u0413\u0420\u0410\u041D\u0418\u0422" : variant === "wrong_post" ? "\u0413\u0420\u0410\u041D\u0418\u0422" : variant === "cracked_triangle" ? "\u0427\u0410\u0421\u0422\u041D" : "\u0422\u0420\u0410\u041D\u0417";
    ctx.fillText(topLabel, 0, -r * 0.78);
    ctx.fillText(botLabel, 0, r * 0.79);
    ctx.fillStyle = "rgba(220, 211, 188, 0.32)";
    for (let i = 0; i < 10; i++) {
      const ang = i * 2.39996 % (Math.PI * 2);
      const dist = i * 19 % 100 / 100 * r;
      ctx.fillRect(Math.cos(ang) * dist, Math.sin(ang) * dist, 1.5, 1.5);
    }
    ctx.restore();
  }
  function drawStar(ctx, cx, cy, spikes, outerR, innerR) {
    let rot = Math.PI / 2 * 3;
    const step = Math.PI / spikes;
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerR);
    for (let i = 0; i < spikes; i++) {
      ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    ctx.lineTo(cx, cy - outerR);
    ctx.closePath();
  }

  // src/scenes/CheckpointScene.ts
  var import_phaser = __toESM(require_phaser_global_shim());
  var VEHICLE_METRICS = {
    kamaz: {
      textureKey: "veh_kamaz",
      heightRatio: 0.37,
      originY: 0.97,
      frontRatio: 0.48,
      headlightYRatio: 0.27,
      exhaustXRatio: 0.42
    },
    btr: {
      textureKey: "veh_btr",
      heightRatio: 0.33,
      originY: 0.96,
      frontRatio: 0.48,
      headlightYRatio: 0.36,
      exhaustXRatio: 0.44
    },
    armored_car: {
      textureKey: "veh_armored",
      heightRatio: 0.34,
      originY: 0.97,
      frontRatio: 0.44,
      headlightYRatio: 0.34,
      exhaustXRatio: 0.39
    },
    uaz: {
      textureKey: "veh_uaz",
      heightRatio: 0.33,
      originY: 0.97,
      frontRatio: 0.4,
      headlightYRatio: 0.37,
      exhaustXRatio: 0.36
    },
    fuel_tanker: {
      textureKey: "veh_tanker",
      heightRatio: 0.37,
      originY: 0.97,
      frontRatio: 0.48,
      headlightYRatio: 0.27,
      exhaustXRatio: 0.44
    },
    command_van: {
      textureKey: "veh_command_van",
      heightRatio: 0.38,
      originY: 0.97,
      frontRatio: 0.41,
      headlightYRatio: 0.25,
      exhaustXRatio: 0.37
    },
    truck: {
      textureKey: "veh_truck",
      heightRatio: 0.42,
      originY: 0.92,
      frontRatio: 0.44,
      headlightYRatio: 0.32,
      exhaustXRatio: 0.38
    },
    van: {
      textureKey: "veh_van",
      heightRatio: 0.37,
      originY: 0.92,
      frontRatio: 0.44,
      headlightYRatio: 0.3,
      exhaustXRatio: 0.38
    },
    jeep: {
      textureKey: "veh_jeep",
      heightRatio: 0.33,
      originY: 0.92,
      frontRatio: 0.44,
      headlightYRatio: 0.34,
      exhaustXRatio: 0.38
    },
    sedan: {
      textureKey: "veh_sedan",
      heightRatio: 0.25,
      originY: 0.92,
      frontRatio: 0.44,
      headlightYRatio: 0.34,
      exhaustXRatio: 0.38
    }
  };
  var CheckpointScene = class extends import_phaser.default.Scene {
    bg;
    searchlightGfx;
    lampGlowGfx;
    rainGfx;
    headlightGfx;
    exhaustGfx;
    // Barrier gate objects
    barrierPostGfx;
    barrierArmContainer;
    barrierArmGfx;
    beaconGlowGfx;
    // Active vehicle sprite
    vehicleSprite;
    vehicleKind = "kamaz";
    vehiclePhase = "none";
    vehicleX = -200;
    vehicleTargetX = 320;
    vehicleY = 240;
    vehicleScale = 0.5;
    // Barrier animation state
    barrierAngle = 0;
    // 0 = closed (horizontal), -74 deg = open
    barrierTargetAngle = 0;
    beaconColor = 15771696;
    // amber default
    beaconFlashTimer = 0;
    // Atmosphere state
    rainDrops = [];
    exhaustPuffs = [];
    elapsed = 0;
    deskVisible = false;
    onVehicleArrived;
    onVehicleCleared;
    // Layout geometry
    viewW = 1280;
    viewH = 720;
    skyViewH = 380;
    roadY = 300;
    barrierX = 760;
    constructor() {
      super({ key: "CheckpointScene" });
    }
    preload() {
      this.load.image("checkpoint_bg", "assets/backgrounds/checkpoint_bg.png");
      this.load.image("veh_kamaz", "assets/sprites/vehicle_kamaz.png");
      this.load.image("veh_btr", "assets/sprites/vehicle_btr.png");
      this.load.image("veh_armored", "assets/sprites/vehicle_armored.png");
      this.load.image("veh_uaz", "assets/sprites/vehicle_uaz.png");
      this.load.image("veh_tanker", "assets/sprites/vehicle_tanker.png");
      this.load.image("veh_command_van", "assets/sprites/vehicle_command_van.png");
      this.load.image("veh_truck", "assets/sprites/vehicle_truck.png");
      this.load.image("veh_jeep", "assets/sprites/vehicle_jeep.png");
      this.load.image("veh_van", "assets/sprites/vehicle_van.png");
      this.load.image("veh_sedan", "assets/sprites/vehicle_sedan.png");
      this.load.image("portraits_atlas", "assets/sprites/portraits_4x4.png");
    }
    getPortraitsImage() {
      if (!this.textures.exists("portraits_atlas")) return null;
      const src = this.textures.get("portraits_atlas").getSourceImage();
      if (src instanceof HTMLImageElement || src instanceof HTMLCanvasElement) {
        return src;
      }
      return null;
    }
    create() {
      this.vehiclePhase = "none";
      this.vehicleSprite = void 0;
      this.barrierAngle = 0;
      this.barrierTargetAngle = 0;
      this.beaconColor = 15771696;
      this.beaconFlashTimer = 0;
      this.exhaustPuffs = [];
      this.elapsed = 0;
      this.bg = this.add.image(0, 0, "checkpoint_bg").setOrigin(0.5, 0.5).setDepth(0);
      this.searchlightGfx = this.add.graphics().setDepth(1);
      this.lampGlowGfx = this.add.graphics().setDepth(2);
      this.exhaustGfx = this.add.graphics().setDepth(4);
      this.headlightGfx = this.add.graphics().setDepth(6);
      this.barrierPostGfx = this.add.graphics().setDepth(7);
      this.barrierArmContainer = this.add.container(0, 0).setDepth(8);
      this.barrierArmGfx = this.add.graphics();
      this.barrierArmContainer.add(this.barrierArmGfx);
      this.beaconGlowGfx = this.add.graphics().setDepth(9);
      this.rainGfx = this.add.graphics().setDepth(12);
      this.initRain(90);
      this.layoutScene(this.scale.width, this.scale.height);
      const onResize = (gameSize) => {
        this.layoutScene(gameSize.width, gameSize.height);
      };
      this.scale.on("resize", onResize);
      this.events.once("shutdown", () => {
        this.scale.off("resize", onResize);
      });
      this.game.events.emit("scene-ready", this);
    }
    setDeskVisible(visible) {
      this.deskVisible = visible;
      this.layoutScene(this.scale.width, this.scale.height);
    }
    setCallbacks(onArrived, onCleared) {
      this.onVehicleArrived = onArrived;
      this.onVehicleCleared = onCleared;
    }
    isBarrierOpen() {
      return this.barrierTargetAngle > 30;
    }
    spawnVehicle(kind) {
      this.vehicleKind = kind;
      this.barrierTargetAngle = 0;
      this.beaconColor = 15771696;
      this.beaconFlashTimer = 0;
      if (this.vehicleSprite) {
        this.vehicleSprite.destroy();
      }
      const metrics = VEHICLE_METRICS[kind];
      this.vehicleSprite = this.add.image(-240, this.roadY, metrics.textureKey).setOrigin(0.5, metrics.originY).setDepth(5);
      this.computeVehicleMetrics();
      this.vehicleX = -Math.max(220, this.viewW * 0.22);
      this.vehicleSprite.setPosition(this.vehicleX, this.vehicleY);
      this.vehiclePhase = "entering";
    }
    approveVehicle() {
      this.barrierTargetAngle = 74;
      this.beaconColor = 3719528;
      this.beaconFlashTimer = 0.6;
      if (this.vehiclePhase === "waiting" || this.vehiclePhase === "entering") {
        this.vehiclePhase = "passing";
      }
    }
    denyVehicle(wasError) {
      this.barrierTargetAngle = 0;
      this.beaconColor = 14698562;
      this.beaconFlashTimer = wasError ? 1.1 : 0.7;
      if (this.vehiclePhase === "waiting" || this.vehiclePhase === "entering") {
        this.vehiclePhase = "reversing";
      }
    }
    triggerErrorFlash() {
      this.beaconColor = 14698562;
      this.beaconFlashTimer = 1;
      this.cameras.main.shake(180, 45e-4);
    }
    resetToIdle() {
      this.barrierTargetAngle = 0;
      this.beaconColor = 15771696;
      this.beaconFlashTimer = 0;
      if (this.vehicleSprite) {
        this.vehicleSprite.destroy();
        this.vehicleSprite = void 0;
      }
      this.vehiclePhase = "none";
    }
    initRain(count) {
      this.rainDrops = [];
      for (let i = 0; i < count; i++) {
        this.rainDrops.push({
          x: Math.random() * 1400,
          y: Math.random() * 800,
          len: 10 + Math.random() * 14,
          speed: 380 + Math.random() * 240,
          alpha: 0.14 + Math.random() * 0.22
        });
      }
    }
    computeVehicleMetrics() {
      if (!this.vehicleSprite) return;
      const metrics = VEHICLE_METRICS[this.vehicleKind];
      const desiredH = Math.max(72, Math.min(185, this.skyViewH * metrics.heightRatio));
      const texH = this.vehicleSprite.height || 256;
      this.vehicleScale = desiredH / texH;
      this.vehicleSprite.setScale(this.vehicleScale);
      const spriteDisplayW = (this.vehicleSprite.width || 512) * this.vehicleScale;
      this.vehicleTargetX = this.barrierX - spriteDisplayW * metrics.frontRatio - 16;
      this.vehicleY = this.roadY;
    }
    layoutScene(w, h) {
      this.viewW = Math.max(320, w);
      this.viewH = Math.max(300, h);
      const isPortrait = this.viewH > this.viewW && this.viewW < 680;
      const isCompactLandscape = this.viewH < 460;
      if (this.deskVisible) {
        if (isPortrait) {
          this.skyViewH = Math.round(this.viewH * 0.42);
        } else if (isCompactLandscape) {
          this.skyViewH = Math.round(this.viewH * 0.52);
        } else {
          this.skyViewH = Math.round(this.viewH * 0.65);
        }
      } else {
        this.skyViewH = this.viewH;
      }
      const bgW = 2048;
      const bgH = 1024;
      const scaleX = this.viewW / bgW;
      const scaleY = this.skyViewH / bgH;
      const bgScale = Math.max(scaleX, scaleY);
      this.bg.setScale(bgScale);
      const renderedH = bgH * bgScale;
      this.bg.setPosition(this.viewW * 0.5, this.skyViewH - renderedH * 0.5);
      this.roadY = Math.round(this.skyViewH * 0.8);
      this.barrierX = Math.round(this.viewW * (isPortrait ? 0.68 : 0.63));
      this.redrawBarrierGeometry();
      if (this.vehicleSprite) {
        const prevPhase = this.vehiclePhase;
        this.computeVehicleMetrics();
        if (prevPhase === "waiting") {
          this.vehicleX = this.vehicleTargetX;
        }
        this.vehicleSprite.setPosition(this.vehicleX, this.vehicleY);
      }
    }
    redrawBarrierGeometry() {
      const postX = this.barrierX;
      const baseY = this.roadY + 4;
      const postH = Math.max(54, Math.min(92, Math.round(this.skyViewH * 0.22)));
      const pivotY = baseY - postH + 14;
      const armLen = Math.max(120, Math.min(240, Math.round(this.viewW * 0.21)));
      this.barrierPostGfx.clear();
      this.barrierPostGfx.fillStyle(5002329, 1);
      this.barrierPostGfx.fillRect(postX - 18, baseY - 10, 36, 12);
      this.barrierPostGfx.lineStyle(2, 1185305, 1);
      this.barrierPostGfx.strokeRect(postX - 18, baseY - 10, 36, 12);
      this.barrierPostGfx.fillStyle(2962747, 1);
      this.barrierPostGfx.fillRect(postX - 13, baseY - postH, 26, postH - 10);
      this.barrierPostGfx.lineStyle(2, 1119512, 1);
      this.barrierPostGfx.strokeRect(postX - 13, baseY - postH, 26, postH - 10);
      this.barrierPostGfx.fillStyle(13208098, 1);
      this.barrierPostGfx.fillRect(postX - 10, baseY - postH + 24, 20, 8);
      this.barrierPostGfx.fillStyle(1580063, 1);
      this.barrierPostGfx.fillRect(postX - 4, baseY - postH + 24, 6, 8);
      this.barrierPostGfx.fillStyle(9148835, 1);
      this.barrierPostGfx.fillCircle(postX, pivotY, 6);
      this.barrierPostGfx.lineStyle(2, 1119512, 1);
      this.barrierPostGfx.strokeCircle(postX, pivotY, 6);
      this.barrierArmContainer.setPosition(postX, pivotY);
      this.barrierArmGfx.clear();
      this.barrierArmGfx.fillStyle(3818314, 1);
      this.barrierArmGfx.fillRect(4, -7, 22, 14);
      this.barrierArmGfx.lineStyle(2, 1119512, 1);
      this.barrierArmGfx.strokeRect(4, -7, 22, 14);
      const segW = 16;
      const armH = 10;
      for (let x = -armLen; x < 0; x += segW) {
        const idx = Math.floor((x + armLen) / segW);
        const w = Math.min(segW, -x);
        this.barrierArmGfx.fillStyle(idx % 2 === 0 ? 14235698 : 15394005, 1);
        this.barrierArmGfx.fillRect(x, -armH / 2, w, armH);
      }
      this.barrierArmGfx.lineStyle(2, 1119512, 1);
      this.barrierArmGfx.strokeRect(-armLen, -armH / 2, armLen, armH);
      this.barrierArmContainer.setAngle(this.barrierAngle);
    }
    update(_time, delta) {
      const dt = Math.min(0.05, delta / 1e3);
      this.stepSim(dt);
    }
    stepSim(dt) {
      this.elapsed += dt;
      const angleDiff = this.barrierTargetAngle - this.barrierAngle;
      if (Math.abs(angleDiff) > 0.2) {
        this.barrierAngle += angleDiff * Math.min(1, dt * 8.5);
      } else {
        this.barrierAngle = this.barrierTargetAngle;
      }
      if (this.barrierArmContainer) {
        this.barrierArmContainer.setAngle(this.barrierAngle);
      }
      if (this.beaconFlashTimer > 0) {
        this.beaconFlashTimer = Math.max(0, this.beaconFlashTimer - dt);
      }
      this.drawBeaconAndAtmosphere();
      if (this.vehicleSprite && this.vehiclePhase !== "none") {
        const driveSpeed = Math.max(420, this.viewW * 0.58);
        if (this.vehiclePhase === "entering") {
          const dist = this.vehicleTargetX - this.vehicleX;
          const step = Math.max(120, Math.min(driveSpeed, dist * 4.5)) * dt;
          this.vehicleX += step;
          if (this.vehicleX >= this.vehicleTargetX - 2) {
            this.vehicleX = this.vehicleTargetX;
            this.vehiclePhase = "waiting";
            this.onVehicleArrived?.();
          }
        } else if (this.vehiclePhase === "passing") {
          this.vehicleX += driveSpeed * 1.15 * dt;
          if (this.vehicleX > this.viewW + 240) {
            this.vehiclePhase = "none";
            this.barrierTargetAngle = 0;
            this.onVehicleCleared?.();
          }
        } else if (this.vehiclePhase === "reversing") {
          this.vehicleX -= driveSpeed * 0.9 * dt;
          if (this.vehicleX < -240) {
            this.vehiclePhase = "none";
            this.onVehicleCleared?.();
          }
        }
        const rumble = Math.sin(this.elapsed * 32) * (this.vehiclePhase === "waiting" ? 0.9 : 1.4);
        this.vehicleSprite.setPosition(this.vehicleX, this.vehicleY + rumble);
        this.drawHeadlights();
        if (Math.random() < dt * 7) {
          const metrics = VEHICLE_METRICS[this.vehicleKind];
          const spriteW = (this.vehicleSprite.width || 512) * this.vehicleScale;
          this.exhaustPuffs.push({
            x: this.vehicleX - spriteW * metrics.exhaustXRatio,
            y: this.vehicleY - 12,
            vx: -24 - Math.random() * 18,
            vy: -14 - Math.random() * 14,
            r: 4 + Math.random() * 4,
            alpha: 0.34
          });
        }
      } else {
        this.headlightGfx?.clear();
      }
      this.updateExhaust(dt);
      this.updateRain(dt);
    }
    drawBeaconAndAtmosphere() {
      this.searchlightGfx.clear();
      const towerX = this.viewW * 0.25;
      const towerY = this.skyViewH * 0.22;
      const sweep = Math.sin(this.elapsed * 0.55) * 0.28 + 0.32;
      const len = this.viewW * 0.42;
      const spread = 0.12;
      this.searchlightGfx.fillStyle(14543052, 0.06);
      this.searchlightGfx.beginPath();
      this.searchlightGfx.moveTo(towerX, towerY);
      this.searchlightGfx.lineTo(
        towerX + Math.cos(sweep - spread) * len,
        towerY + Math.sin(sweep - spread) * len
      );
      this.searchlightGfx.lineTo(
        towerX + Math.cos(sweep + spread) * len,
        towerY + Math.sin(sweep + spread) * len
      );
      this.searchlightGfx.closePath();
      this.searchlightGfx.fillPath();
      this.lampGlowGfx.clear();
      const flicker = 0.88 + Math.sin(this.elapsed * 19) * 0.04 + (Math.sin(this.elapsed * 7.3) > 0.92 ? -0.14 : 0);
      const lampX = this.viewW * 0.58;
      const lampY = this.skyViewH * 0.25;
      this.lampGlowGfx.fillStyle(15902008, 0.07 * flicker);
      this.lampGlowGfx.fillCircle(lampX, lampY, this.skyViewH * 0.36);
      this.beaconGlowGfx.clear();
      const postH = Math.max(54, Math.min(92, Math.round(this.skyViewH * 0.22)));
      const bx = this.barrierX;
      const by = this.roadY + 4 - postH - 6;
      const pulse = this.beaconFlashTimer > 0 ? 0.55 + Math.abs(Math.sin(this.elapsed * 18)) * 0.45 : 0.72 + Math.sin(this.elapsed * 4) * 0.16;
      this.beaconGlowGfx.fillStyle(this.beaconColor, 0.22 * pulse);
      this.beaconGlowGfx.fillCircle(bx, by, 22);
      this.beaconGlowGfx.fillStyle(this.beaconColor, 0.95);
      this.beaconGlowGfx.fillCircle(bx, by, 5);
      this.beaconGlowGfx.lineStyle(1.5, 1119512, 1);
      this.beaconGlowGfx.strokeCircle(bx, by, 5);
    }
    drawHeadlights() {
      this.headlightGfx.clear();
      if (!this.vehicleSprite) return;
      const metrics = VEHICLE_METRICS[this.vehicleKind];
      const spriteW = (this.vehicleSprite.width || 512) * this.vehicleScale;
      const spriteH = (this.vehicleSprite.height || 256) * this.vehicleScale;
      const frontX = this.vehicleX + spriteW * (metrics.frontRatio - 0.05);
      const lampY = this.vehicleY - spriteH * metrics.headlightYRatio;
      this.headlightGfx.fillStyle(16765562, 0.14);
      this.headlightGfx.beginPath();
      this.headlightGfx.moveTo(frontX, lampY - 5);
      this.headlightGfx.lineTo(frontX + 165, lampY - 34);
      this.headlightGfx.lineTo(frontX + 165, lampY + 38);
      this.headlightGfx.lineTo(frontX, lampY + 6);
      this.headlightGfx.closePath();
      this.headlightGfx.fillPath();
    }
    updateExhaust(dt) {
      this.exhaustGfx.clear();
      for (let i = this.exhaustPuffs.length - 1; i >= 0; i--) {
        const p = this.exhaustPuffs[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.r += 10 * dt;
        p.alpha -= 0.42 * dt;
        if (p.alpha <= 0) {
          this.exhaustPuffs.splice(i, 1);
          continue;
        }
        this.exhaustGfx.fillStyle(8950940, p.alpha);
        this.exhaustGfx.fillCircle(p.x, p.y, p.r);
      }
    }
    updateRain(dt) {
      this.rainGfx.clear();
      const maxY = this.skyViewH + 10;
      for (const d of this.rainDrops) {
        d.x -= d.speed * 0.22 * dt;
        d.y += d.speed * dt;
        if (d.y > maxY) {
          d.y = -20;
          d.x = Math.random() * (this.viewW + 140);
        }
        if (d.x < -30) {
          d.x = this.viewW + 20;
        }
        this.rainGfx.lineStyle(1, 11058376, d.alpha);
        this.rainGfx.lineBetween(d.x, d.y, d.x - d.len * 0.22, d.y + d.len);
      }
    }
  };

  // src/portraits.ts
  var PORTRAIT_COLS = 4;
  var PORTRAIT_ROWS = 4;
  var PORTRAIT_COUNT = PORTRAIT_COLS * PORTRAIT_ROWS;
  function drawPortraitCanvas(canvas, sourceImg, portraitIndex, mode, tick = 0) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const idx = (portraitIndex % PORTRAIT_COUNT + PORTRAIT_COUNT) % PORTRAIT_COUNT;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;
    if (mode === "doc") {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "#c6bba0");
      grad.addColorStop(1, "#9f9377");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(60, 52, 38, 0.05)";
      for (let y = 0; y < h; y += 4) {
        ctx.fillRect(0, y, w, 1);
      }
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "#182620");
      grad.addColorStop(1, "#0c1512");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(42, 72, 58, 0.28)";
      ctx.fillRect(Math.round(w * 0.14), 0, 3, h);
      ctx.fillRect(Math.round(w * 0.84), 0, 3, h);
      ctx.fillRect(0, Math.round(h * 0.22), w, 2);
    }
    const imgW = sourceImg instanceof HTMLImageElement ? sourceImg.naturalWidth || sourceImg.width : sourceImg ? sourceImg.width : 0;
    const imgH = sourceImg instanceof HTMLImageElement ? sourceImg.naturalHeight || sourceImg.height : sourceImg ? sourceImg.height : 0;
    if (sourceImg && imgW > 0 && imgH > 0) {
      const col = idx % PORTRAIT_COLS;
      const row = Math.floor(idx / PORTRAIT_COLS);
      const cellW = imgW / PORTRAIT_COLS;
      const cellH = imgH / PORTRAIT_ROWS;
      const sx = Math.round(col * cellW);
      const sy = Math.round(row * cellH);
      const sw = Math.round(cellW);
      const sh = Math.round(cellH);
      const drawScale = Math.min(w * 0.98 / sw, h * 0.96 / sh);
      const dw = Math.round(sw * drawScale);
      const dh = Math.round(sh * drawScale);
      const dx = Math.round((w - dw) / 2);
      const dy = h - dh;
      ctx.drawImage(sourceImg, sx, sy, sw, sh, dx, dy, dw, dh);
    } else {
      drawProceduralFallbackPortrait(ctx, w, h, idx);
    }
    if (mode === "doc") {
      ctx.fillStyle = "rgba(176, 152, 108, 0.11)";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(26, 60, 92, 0.32)";
      ctx.lineWidth = Math.max(1.5, w * 0.018);
      ctx.beginPath();
      ctx.arc(w + w * 0.04, h + h * 0.02, w * 0.34, Math.PI, Math.PI * 1.55);
      ctx.stroke();
      const vig = ctx.createRadialGradient(w / 2, h * 0.48, w * 0.28, w / 2, h * 0.5, w * 0.72);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(38, 32, 20, 0.24)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = "rgba(54, 196, 114, 0.13)";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(4, 14, 9, 0.20)";
      for (let y = 0; y < h; y += 3) {
        ctx.fillRect(0, y, w, 1);
      }
      const seed = idx * 73 + tick * 31 | 0;
      for (let i = 0; i < 18; i++) {
        const gx = (seed + i * 97) * 29 % w;
        const gy = (seed + i * 53) * 43 % h;
        ctx.fillStyle = i % 2 === 0 ? "rgba(140, 255, 185, 0.16)" : "rgba(0, 0, 0, 0.22)";
        ctx.fillRect(Math.abs(gx), Math.abs(gy), 2, 2);
      }
      const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.75);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(2, 10, 6, 0.42)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
      const b = Math.max(7, Math.round(w * 0.1));
      const m = 4;
      ctx.strokeStyle = "rgba(92, 224, 145, 0.65)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(m, m + b);
      ctx.lineTo(m, m);
      ctx.lineTo(m + b, m);
      ctx.moveTo(w - m - b, m);
      ctx.lineTo(w - m, m);
      ctx.lineTo(w - m, m + b);
      ctx.moveTo(m, h - m - b);
      ctx.lineTo(m, h - m);
      ctx.lineTo(m + b, h - m);
      ctx.moveTo(w - m - b, h - m);
      ctx.lineTo(w - m, h - m);
      ctx.lineTo(w - m, h - m - b);
      ctx.stroke();
      if (tick % 2 === 0) {
        ctx.fillStyle = "#ff4d47";
        ctx.beginPath();
        ctx.arc(m + 6, m + 6, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  function drawProceduralFallbackPortrait(ctx, w, h, idx) {
    const skinTones = ["#d8b496", "#cfa484", "#e0bfa2", "#c49878"];
    const coatColors = ["#3b4438", "#2c3642", "#4a3d31", "#383c40", "#4f3a32", "#2f3d36"];
    const hairColors = ["#26211e", "#4d3928", "#7d7870", "#a68b5b", "#1c1d21"];
    const skin = skinTones[idx % skinTones.length];
    const coat = coatColors[idx % coatColors.length];
    const hair = hairColors[idx % hairColors.length];
    const hasHat = idx % 3 === 0;
    const hasGlasses = idx % 4 === 2;
    const hasBeard = idx % 5 === 0 || idx % 5 === 3;
    const px = (x, y, rw, rh, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(
        Math.round(x * w),
        Math.round(y * h),
        Math.max(1, Math.round(rw * w)),
        Math.max(1, Math.round(rh * h))
      );
    };
    px(0.14, 0.72, 0.72, 0.28, coat);
    px(0.36, 0.72, 0.28, 0.14, "#1b1f22");
    px(0.41, 0.62, 0.18, 0.13, skin);
    px(0.3, 0.25, 0.4, 0.4, skin);
    if (hasHat) {
      px(0.24, 0.14, 0.52, 0.16, coat);
      px(0.22, 0.24, 0.56, 0.05, "#1a1e21");
    } else {
      px(0.28, 0.18, 0.44, 0.12, hair);
      px(0.27, 0.24, 0.06, 0.16, hair);
      px(0.67, 0.24, 0.06, 0.16, hair);
    }
    px(0.37, 0.4, 0.06, 0.05, "#191b1d");
    px(0.57, 0.4, 0.06, 0.05, "#191b1d");
    if (hasGlasses) {
      ctx.strokeStyle = "#1b1d20";
      ctx.lineWidth = Math.max(1.5, w * 0.02);
      ctx.strokeRect(w * 0.34, h * 0.38, w * 0.13, h * 0.09);
      ctx.strokeRect(w * 0.53, h * 0.38, w * 0.13, h * 0.09);
    }
    if (hasBeard) {
      px(0.32, 0.53, 0.36, 0.14, hair);
    } else {
      px(0.43, 0.55, 0.14, 0.03, "#6e4c42");
    }
  }

  // src/ui/DeskController.ts
  var STORAGE_KEY = "kpp07_progress_v1";
  var MAGNIFY_ZOOM = 1.38;
  var DeskController = class {
    scene;
    audio;
    screen = "title";
    paused = false;
    rules = generateShiftRules();
    currentCase = null;
    caseCounter = 0;
    lastPortraitIndex = -1;
    lastVehicleKind = null;
    cctvTickAccum = 0;
    cctvTick = 0;
    timeRemaining = SHIFT_DURATION_SECONDS;
    lastWholeSecond = SHIFT_DURATION_SECONDS;
    awaitingDecision = false;
    nextVehicleTimer = 0;
    stats = this.freshStats();
    saved = { bestScore: 0, shiftsCompleted: 0, bestProcessed: 0 };
    // Magnifier coordinates relative to pass-viewport
    lensX = 0.65;
    lensY = 0.55;
    feedbackTimeout = 0;
    // DOM Elements
    titleOverlay = document.getElementById("title-overlay");
    titleBestEl = document.getElementById("title-best-score");
    btnStartShift = document.getElementById("btn-start-shift");
    topHud = document.getElementById("top-hud");
    hudTimerBox = document.getElementById("hud-timer-box");
    hudTimerVal = document.getElementById("hud-timer-val");
    hudScoreVal = document.getElementById("hud-score-val");
    hudCountVal = document.getElementById("hud-count-val");
    btnMute = document.getElementById("btn-mute");
    feedbackBanner = document.getElementById("feedback-banner");
    deskWrapper = document.getElementById("desk-wrapper");
    ruleDateEl = document.getElementById("rule-date");
    ruleCodeEl = document.getElementById("rule-code");
    sealRefCanvas = document.getElementById("seal-ref-canvas");
    cctvPortraitEl = document.getElementById("cctv-portrait");
    cctvPlateEl = document.getElementById("cctv-plate");
    cctvVehTypeEl = document.getElementById("cctv-veh-type");
    passViewport = document.getElementById("pass-viewport");
    passDocBase = document.getElementById("pass-doc-base");
    magnifierLens = document.getElementById("magnifier-lens");
    magnifierZoomContent = document.getElementById("magnifier-zoom-content");
    passDecisionStamp = document.getElementById("pass-decision-stamp");
    lensInstruction = document.getElementById("lens-instruction");
    controlsKeyHint = document.getElementById("controls-key-hint");
    btnApprove = document.getElementById("btn-approve");
    btnDeny = document.getElementById("btn-deny");
    reportOverlay = document.getElementById("report-overlay");
    reportDateLine = document.getElementById("report-date-line");
    repTotal = document.getElementById("rep-total");
    repCorrect = document.getElementById("rep-correct");
    repErrors = document.getElementById("rep-errors");
    repAccuracy = document.getElementById("rep-accuracy");
    repScore = document.getElementById("rep-score");
    repErrorsLog = document.getElementById("rep-errors-log");
    shiftFinalStamp = document.getElementById("shift-final-stamp");
    btnNewShift = document.getElementById("btn-new-shift");
    // Gamepad edge-trigger state
    gpPrevApprove = false;
    gpPrevDeny = false;
    constructor(scene, audio) {
      this.scene = scene;
      this.audio = audio;
      this.scene.setCallbacks(
        () => this.onVehicleArrivedAtBarrier(),
        () => this.onVehicleClearedBarrier()
      );
      this.bindEvents();
      this.adaptTouchCopy();
      drawSealCanvas(this.sealRefCanvas, "valid");
      this.hydrateSavedProgress();
      this.syncMuteButton();
    }
    freshStats() {
      return {
        processed: 0,
        correct: 0,
        mistakes: 0,
        streak: 0,
        bestStreak: 0,
        score: 0,
        mistakeLog: []
      };
    }
    async hydrateSavedProgress() {
      this.saved = await loadState(STORAGE_KEY, {
        bestScore: 0,
        shiftsCompleted: 0,
        bestProcessed: 0
      });
      this.updateTitleBest();
    }
    updateTitleBest() {
      if (this.saved.bestScore > 0) {
        this.titleBestEl.textContent = `\u0420\u0415\u041A\u041E\u0420\u0414 \u0421\u041C\u0415\u041D\u042B: ${this.saved.bestScore} \u041E\u0427\u041A. (\u0410\u0412\u0422\u041E: ${this.saved.bestProcessed})`;
      } else {
        this.titleBestEl.textContent = "\u0421\u041C\u0415\u041D\u0410: 3 \u041C\u0418\u041D\u0423\u0422\u042B \u2022 \u0411\u0415\u0417 \u041E\u0428\u0418\u0411\u041E\u041A";
      }
    }
    adaptTouchCopy() {
      const isCoarse = window.matchMedia?.("(pointer: coarse)").matches;
      if (isCoarse) {
        this.lensInstruction.innerHTML = '\u0412\u043E\u0434\u0438\u0442\u0435 \u043F\u0430\u043B\u044C\u0446\u0435\u043C \u0441 <strong class="pass-hint-accent">\u043B\u0443\u043F\u043E\u0439</strong> \u043F\u043E \u043F\u0440\u043E\u043F\u0443\u0441\u043A\u0443';
        this.controlsKeyHint.style.display = "none";
      }
    }
    bindEvents() {
      this.btnStartShift.addEventListener("click", () => {
        this.audio.unlockAndStartBgm();
        this.startShift();
      });
      this.btnNewShift.addEventListener("click", () => {
        this.audio.unlockAndStartBgm();
        this.startShift();
      });
      this.btnApprove.addEventListener("click", () => {
        this.audio.unlockAndStartBgm();
        this.decide(true);
      });
      this.btnDeny.addEventListener("click", () => {
        this.audio.unlockAndStartBgm();
        this.decide(false);
      });
      this.btnMute.addEventListener("click", () => {
        this.audio.toggleMute();
        this.syncMuteButton();
      });
      const moveLensFromPointer = (clientX, clientY, isTouch) => {
        const rect = this.passViewport.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const offsetY = isTouch ? -24 : 0;
        const nx = Math.max(0.06, Math.min(0.94, (clientX - rect.left) / rect.width));
        const ny = Math.max(0.08, Math.min(0.92, (clientY + offsetY - rect.top) / rect.height));
        this.lensX = nx;
        this.lensY = ny;
        this.updateMagnifierVisual();
      };
      this.passViewport.addEventListener("pointermove", (ev) => {
        if (this.screen !== "playing") return;
        moveLensFromPointer(ev.clientX, ev.clientY, ev.pointerType === "touch");
      });
      this.passViewport.addEventListener("pointerdown", (ev) => {
        if (this.screen !== "playing") return;
        this.audio.unlockAndStartBgm();
        moveLensFromPointer(ev.clientX, ev.clientY, ev.pointerType === "touch");
        this.audio.playLens();
      });
      window.addEventListener("keydown", (ev) => {
        if (this.screen === "title" && (ev.code === "Space" || ev.code === "Enter")) {
          ev.preventDefault();
          this.audio.unlockAndStartBgm();
          this.startShift();
          return;
        }
        if (this.screen === "gameover" && (ev.code === "KeyR" || ev.code === "Enter" || ev.code === "Space")) {
          ev.preventDefault();
          this.audio.unlockAndStartBgm();
          this.startShift();
          return;
        }
        if (this.screen !== "playing" || this.paused) return;
        if (ev.code === "KeyA" || ev.code === "ArrowLeft" || ev.code === "Space" || ev.code === "Enter") {
          ev.preventDefault();
          this.decide(true);
        } else if (ev.code === "KeyD" || ev.code === "ArrowRight" || ev.code === "Backspace") {
          ev.preventDefault();
          this.decide(false);
        } else if (ev.code === "KeyM") {
          this.audio.toggleMute();
          this.syncMuteButton();
        }
      });
      window.addEventListener("resize", () => {
        if (this.screen === "playing") {
          this.updateMagnifierVisual();
        }
      });
    }
    syncMuteButton() {
      this.btnMute.textContent = this.audio.isMuted() ? "\u0422\u0418\u0425\u041E" : "\u0417\u0412\u0423\u041A";
    }
    startShift() {
      this.screen = "playing";
      this.paused = false;
      this.rules = generateShiftRules();
      this.stats = this.freshStats();
      this.caseCounter = 0;
      this.lastVehicleKind = null;
      this.timeRemaining = SHIFT_DURATION_SECONDS;
      this.lastWholeSecond = SHIFT_DURATION_SECONDS;
      this.awaitingDecision = false;
      this.nextVehicleTimer = 0;
      this.currentCase = null;
      this.titleOverlay.classList.add("hidden");
      this.reportOverlay.classList.add("hidden");
      this.topHud.classList.remove("hidden");
      this.deskWrapper.classList.remove("hidden");
      this.feedbackBanner.classList.remove("show", "ok", "err");
      this.ruleDateEl.textContent = this.rules.dateStr;
      this.ruleCodeEl.textContent = this.rules.entryCode;
      drawSealCanvas(this.sealRefCanvas, "valid");
      this.scene.setDeskVisible(true);
      this.updateHud();
      this.spawnNextTraveler();
    }
    spawnNextTraveler() {
      if (this.screen !== "playing") return;
      this.caseCounter += 1;
      this.currentCase = generateTravelerCase(
        this.caseCounter,
        this.rules,
        this.lastPortraitIndex,
        this.lastVehicleKind
      );
      this.lastPortraitIndex = this.currentCase.actualPortraitIndex;
      this.lastVehicleKind = this.currentCase.vehicleKind;
      this.awaitingDecision = true;
      this.btnApprove.disabled = false;
      this.btnDeny.disabled = false;
      this.passViewport.classList.remove("slide-out-left", "slide-out-right", "slide-in");
      void this.passViewport.offsetWidth;
      this.passViewport.classList.add("slide-in");
      this.passDecisionStamp.classList.remove("stamped", "approve", "deny");
      this.renderCurrentCase(this.currentCase);
      this.scene.spawnVehicle(this.currentCase.vehicleKind);
      this.audio.playPaper();
      this.lensX = 0.68;
      this.lensY = 0.56;
      this.updateMagnifierVisual();
    }
    onVehicleArrivedAtBarrier() {
    }
    onVehicleClearedBarrier() {
      if (this.screen === "playing" && !this.awaitingDecision && this.nextVehicleTimer <= 0) {
        this.spawnNextTraveler();
      }
    }
    renderCurrentCase(c) {
      const portraitsImg = this.scene.getPortraitsImage();
      drawPortraitCanvas(this.cctvPortraitEl, portraitsImg, c.actualPortraitIndex, "cctv", this.cctvTick);
      this.cctvPlateEl.textContent = c.actualPlate;
      this.cctvVehTypeEl.textContent = c.vehicleLabel;
      const docHtml = `
      <div class="doc-header">
        <span class="doc-org">\u041F\u0420\u041E\u041F\u0423\u0421\u041A \u2022 \u041F\u0420\u0410\u0412\u0410 \u0412\u041E\u0414\u0418\u0422\u0415\u041B\u042F</span>
        <span class="doc-serial">${c.serialNumber}</span>
      </div>
      <div class="doc-body">
        <canvas class="doc-photo-frame" data-photo="1" width="128" height="148"></canvas>
        <div class="doc-fields">
          <div class="doc-field">
            <div class="doc-field-lbl">\u0412\u043E\u0434\u0438\u0442\u0435\u043B\u044C</div>
            <div class="doc-field-val">${c.driverName}</div>
          </div>
          <div class="doc-field">
            <div class="doc-field-lbl">\u0413\u043E\u0441. \u043D\u043E\u043C\u0435\u0440</div>
            <div class="doc-field-val mono">${c.docPlate}</div>
          </div>
          <div class="doc-field" style="display:flex; justify-content:space-between; gap:6px;">
            <div>
              <div class="doc-field-lbl">\u041A\u043E\u0434</div>
              <div class="doc-field-val mono micro-detail">${c.entryCode}</div>
            </div>
            <div style="text-align:right;">
              <div class="doc-field-lbl">\u0413\u043E\u0434\u0435\u043D \u0434\u043E</div>
              <div class="doc-field-val mono micro-detail">${c.expiryDateStr}</div>
            </div>
          </div>
        </div>
        <div class="doc-seal-col">
          <canvas class="doc-seal-canvas micro-detail" width="96" height="96"></canvas>
          <span class="doc-seal-caption">\u041F\u0415\u0427\u0410\u0422\u042C</span>
        </div>
      </div>
      <div class="doc-footer">
        <span>\u0422\u0438\u043F \u0422\u0421: <strong>${c.vehicleLabel}</strong></span>
        <span class="micro-detail">\u0421\u041B\u0423\u0416\u0411\u0410 \u041A\u041E\u041D\u0422\u0420\u041E\u041B\u042F</span>
      </div>
    `;
      this.passDocBase.innerHTML = docHtml;
      this.magnifierZoomContent.innerHTML = docHtml;
      const layers = [this.passDocBase, this.magnifierZoomContent];
      for (const layer of layers) {
        const photoCanvas = layer.querySelector('canvas[data-photo="1"]');
        if (photoCanvas) {
          drawPortraitCanvas(photoCanvas, portraitsImg, c.docPortraitIndex, "doc");
        }
        const sealCanvas = layer.querySelector("canvas.doc-seal-canvas");
        if (sealCanvas) {
          drawSealCanvas(sealCanvas, c.sealVariant);
        }
      }
    }
    updateMagnifierVisual() {
      const rect = this.passViewport.getBoundingClientRect();
      const w = rect.width || 460;
      const h = rect.height || 210;
      const px = this.lensX * w;
      const py = this.lensY * h;
      const lensSize = this.magnifierLens.offsetWidth || 124;
      const halfLens = lensSize / 2;
      this.magnifierLens.style.left = `${px}px`;
      this.magnifierLens.style.top = `${py}px`;
      this.magnifierZoomContent.style.width = `${w}px`;
      this.magnifierZoomContent.style.height = `${h}px`;
      const tx = halfLens - px * MAGNIFY_ZOOM;
      const ty = halfLens - py * MAGNIFY_ZOOM;
      this.magnifierZoomContent.style.transform = `translate(${tx}px, ${ty}px) scale(${MAGNIFY_ZOOM})`;
    }
    decide(approve) {
      if (this.screen !== "playing" || !this.awaitingDecision || !this.currentCase) return;
      this.awaitingDecision = false;
      this.btnApprove.disabled = true;
      this.btnDeny.disabled = true;
      const c = this.currentCase;
      const shouldApprove = c.violation === "none";
      const isCorrect = approve === shouldApprove;
      this.stats.processed += 1;
      this.passDecisionStamp.textContent = approve ? "\u041F\u0420\u041E\u041F\u0423\u0421\u041A" : "\u041E\u0422\u041A\u0410\u0417";
      this.passDecisionStamp.classList.remove("approve", "deny");
      this.passDecisionStamp.classList.add(approve ? "approve" : "deny", "stamped");
      this.audio.playStamp();
      if (approve) {
        this.scene.approveVehicle();
        this.audio.playBarrier();
      } else {
        this.scene.denyVehicle(!isCorrect);
        this.audio.playDeny();
      }
      if (isCorrect) {
        this.stats.correct += 1;
        this.stats.streak += 1;
        if (this.stats.streak > this.stats.bestStreak) {
          this.stats.bestStreak = this.stats.streak;
        }
        const bonus = Math.min(50, (this.stats.streak - 1) * 10);
        this.stats.score += 100 + bonus;
        this.audio.playApprove();
        const msg = approve ? `\u0412\u0415\u0420\u041D\u041E: \u041F\u0420\u041E\u041F\u0423\u0429\u0415\u041D (+${100 + bonus})` : `\u0412\u0415\u0420\u041D\u041E: ${c.violationReasonRu.toUpperCase()} (+${100 + bonus})`;
        this.showFeedback(msg, true);
        navigator.vibrate?.(12);
      } else {
        this.stats.mistakes += 1;
        this.stats.streak = 0;
        this.stats.score = Math.max(0, this.stats.score - 50);
        this.audio.playError();
        this.scene.triggerErrorFlash();
        const errText = approve ? `\u041E\u0428\u0418\u0411\u041A\u0410: \u041F\u0420\u041E\u041F\u0423\u0429\u0415\u041D \u041D\u0410\u0420\u0423\u0428\u0418\u0422\u0415\u041B\u042C (${c.violationReasonRu})` : "\u041E\u0428\u0418\u0411\u041A\u0410: \u041E\u0422\u041A\u0410\u0417\u0410\u041D\u041E \u0427\u0418\u0421\u0422\u041E\u041C\u0423 \u041F\u0420\u041E\u041F\u0423\u0421\u041A\u0423";
        this.stats.mistakeLog.push({
          caseNumber: c.id,
          plate: c.actualPlate,
          detail: approve ? c.violationReasonRu : "\u0427\u0438\u0441\u0442\u044B\u0439 \u043F\u0440\u043E\u043F\u0443\u0441\u043A \u043E\u0442\u043A\u043B\u043E\u043D\u0451\u043D"
        });
        this.showFeedback(errText, false);
        navigator.vibrate?.([35, 30, 35]);
      }
      this.updateHud();
      this.passViewport.classList.add(approve ? "slide-out-right" : "slide-out-left");
      this.nextVehicleTimer = 0.48;
    }
    showFeedback(text, ok) {
      this.feedbackBanner.textContent = text;
      this.feedbackBanner.classList.remove("ok", "err", "show");
      void this.feedbackBanner.offsetWidth;
      this.feedbackBanner.classList.add(ok ? "ok" : "err", "show");
      this.feedbackTimeout = 1.45;
    }
    formatTimer(totalSeconds) {
      const mins = Math.floor(totalSeconds / 60);
      const rem = totalSeconds % 60;
      return `${mins}:${rem < 10 ? "0" : ""}${rem}`;
    }
    updateHud() {
      const secs = Math.max(0, Math.ceil(this.timeRemaining));
      this.hudTimerVal.textContent = this.formatTimer(secs);
      if (secs <= 15 && secs > 0) {
        this.hudTimerBox.classList.add("urgent");
      } else {
        this.hudTimerBox.classList.remove("urgent");
      }
      this.hudScoreVal.textContent = `${this.stats.score}`;
      this.hudCountVal.textContent = `${this.stats.processed}`;
    }
    step(dt) {
      if (this.paused) return;
      this.pollGamepad(dt);
      if (this.feedbackTimeout > 0) {
        this.feedbackTimeout -= dt;
        if (this.feedbackTimeout <= 0) {
          this.feedbackBanner.classList.remove("show");
        }
      }
      if (this.screen !== "playing") return;
      if (this.currentCase) {
        this.cctvTickAccum += dt;
        if (this.cctvTickAccum >= 0.38) {
          this.cctvTickAccum -= 0.38;
          this.cctvTick += 1;
          drawPortraitCanvas(
            this.cctvPortraitEl,
            this.scene.getPortraitsImage(),
            this.currentCase.actualPortraitIndex,
            "cctv",
            this.cctvTick
          );
        }
      }
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      const wholeSec = Math.ceil(this.timeRemaining);
      if (wholeSec !== this.lastWholeSecond) {
        this.lastWholeSecond = wholeSec;
        this.updateHud();
        if (wholeSec <= 10 && wholeSec > 0) {
          this.audio.playTick();
        }
      }
      if (this.timeRemaining <= 0) {
        this.finishShift();
        return;
      }
      if (this.nextVehicleTimer > 0) {
        this.nextVehicleTimer -= dt;
        if (this.nextVehicleTimer <= 0 && !this.awaitingDecision) {
          this.spawnNextTraveler();
        }
      }
    }
    pollGamepad(dt) {
      const pads = navigator.getGamepads?.();
      if (!pads) return;
      const gp = pads[0];
      if (!gp) return;
      if (this.screen === "playing") {
        const ax = Math.abs(gp.axes[0] || 0) > 0.2 ? gp.axes[0] : 0;
        const ay = Math.abs(gp.axes[1] || 0) > 0.2 ? gp.axes[1] : 0;
        if (ax !== 0 || ay !== 0) {
          this.lensX = Math.max(0.06, Math.min(0.94, this.lensX + ax * dt * 0.9));
          this.lensY = Math.max(0.08, Math.min(0.92, this.lensY + ay * dt * 0.9));
          this.updateMagnifierVisual();
        }
      }
      const approvePressed = Boolean(gp.buttons[0]?.pressed || gp.buttons[7]?.pressed);
      const denyPressed = Boolean(gp.buttons[1]?.pressed || gp.buttons[6]?.pressed);
      if (approvePressed && !this.gpPrevApprove) {
        if (this.screen === "title" || this.screen === "gameover") {
          this.audio.unlockAndStartBgm();
          this.startShift();
        } else if (this.screen === "playing") {
          this.decide(true);
        }
      }
      if (denyPressed && !this.gpPrevDeny && this.screen === "playing") {
        this.decide(false);
      }
      this.gpPrevApprove = approvePressed;
      this.gpPrevDeny = denyPressed;
    }
    finishShift() {
      this.screen = "gameover";
      this.awaitingDecision = false;
      this.btnApprove.disabled = true;
      this.btnDeny.disabled = true;
      this.hudTimerBox.classList.remove("urgent");
      this.feedbackBanner.classList.remove("show");
      this.audio.playShiftEnd();
      const isNewBest = this.stats.score > this.saved.bestScore;
      if (isNewBest) {
        this.saved.bestScore = this.stats.score;
      }
      if (this.stats.processed > this.saved.bestProcessed) {
        this.saved.bestProcessed = this.stats.processed;
      }
      this.saved.shiftsCompleted += 1;
      void saveState(STORAGE_KEY, this.saved);
      this.updateTitleBest();
      const accuracy = this.stats.processed > 0 ? Math.round(this.stats.correct / this.stats.processed * 100) : 0;
      this.reportDateLine.textContent = `\u041F\u043E\u0441\u0442 ${this.rules.postName} \u2022 \u0421\u043C\u0435\u043D\u0430 ${this.rules.dateStr}`;
      this.repTotal.textContent = `${this.stats.processed}`;
      this.repCorrect.textContent = `${this.stats.correct}`;
      this.repErrors.textContent = `${this.stats.mistakes}`;
      this.repAccuracy.textContent = `${accuracy}%`;
      this.repScore.textContent = `${this.stats.score} / ${this.saved.bestScore}`;
      if (this.stats.mistakeLog.length === 0) {
        this.repErrorsLog.textContent = this.stats.processed > 0 ? "\u041D\u0430\u0440\u0443\u0448\u0435\u043D\u0438\u0439 \u0437\u0430 \u0441\u043C\u0435\u043D\u0443 \u043D\u0435 \u0437\u0430\u0444\u0438\u043A\u0441\u0438\u0440\u043E\u0432\u0430\u043D\u043E. \u041E\u0442\u043B\u0438\u0447\u043D\u0430\u044F \u0431\u0434\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u044C!" : "\u041D\u0438 \u043E\u0434\u043D\u043E\u0439 \u043C\u0430\u0448\u0438\u043D\u044B \u043D\u0435 \u043F\u0440\u043E\u0432\u0435\u0440\u0435\u043D\u043E \u0437\u0430 \u0441\u043C\u0435\u043D\u0443.";
      } else {
        this.repErrorsLog.innerHTML = this.stats.mistakeLog.map((m) => `<div>\u2022 \u0410\u0432\u0442\u043E #${m.caseNumber} (${m.plate}): ${m.detail}</div>`).join("");
      }
      const { rank, cssClass } = evaluateShiftRank(this.stats);
      this.shiftFinalStamp.textContent = rank;
      this.shiftFinalStamp.className = `shift-final-stamp ${cssClass}`;
      this.reportOverlay.classList.remove("hidden");
      window.setTimeout(() => {
        if (this.screen === "gameover") {
          this.shiftFinalStamp.classList.add("slammed");
          this.audio.playStamp();
        }
      }, 220);
    }
    setPaused(p) {
      this.paused = p;
    }
    getStateSnapshot() {
      return {
        screen: this.screen,
        score: this.stats.score,
        lives: Math.max(0, 3 - this.stats.mistakes),
        timeRemaining: Number(this.timeRemaining.toFixed(2)),
        processed: this.stats.processed,
        correct: this.stats.correct,
        mistakes: this.stats.mistakes,
        streak: this.stats.streak,
        currentCaseViolation: this.currentCase ? this.currentCase.violation : null,
        vehicleKind: this.currentCase ? this.currentCase.vehicleKind : null,
        barrierOpen: this.scene.isBarrierOpen(),
        player: { x: Math.round(this.lensX * 100), y: Math.round(this.lensY * 100) }
      };
    }
  };

  // src/main.ts
  async function bootstrap() {
    if (document.fonts && document.fonts.ready) {
      try {
        await document.fonts.ready;
      } catch {
      }
    }
    const audio = new AudioController();
    void audio.preload();
    const checkpointScene = new CheckpointScene();
    let desk = null;
    let isPaused = false;
    const game = new import_phaser2.default.Game({
      type: import_phaser2.default.AUTO,
      parent: "game-canvas-container",
      backgroundColor: "#0e1214",
      scale: {
        mode: import_phaser2.default.Scale.RESIZE,
        width: window.innerWidth,
        height: window.innerHeight
      },
      render: {
        antialias: true,
        mipmapFilter: "LINEAR_MIPMAP_LINEAR",
        powerPreference: "default"
      },
      scene: [checkpointScene]
    });
    game.events.once("ready", () => {
      const canvas = game.canvas;
      if (canvas) {
        canvas.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          isPaused = true;
          desk?.setPaused(true);
        });
        canvas.addEventListener("webglcontextrestored", () => {
          isPaused = false;
          desk?.setPaused(false);
        });
      }
    });
    game.events.on("scene-ready", (scene) => {
      if (!desk) {
        desk = new DeskController(scene, audio);
      }
    });
    game.events.on("step", (_time, delta) => {
      if (desk && !isPaused) {
        const dt = Math.min(0.05, delta / 1e3);
        desk.step(dt);
      }
    });
    window.game = {
      get state() {
        if (!desk) {
          return {
            screen: "title",
            score: 0,
            lives: 3,
            timeRemaining: SHIFT_DURATION_SECONDS,
            processed: 0,
            correct: 0,
            mistakes: 0,
            streak: 0,
            currentCaseViolation: null,
            vehicleKind: null,
            barrierOpen: false,
            player: { x: 50, y: 50 }
          };
        }
        return desk.getStateSnapshot();
      },
      sim(seconds) {
        const steps = Math.max(1, Math.round(seconds * 60));
        const dt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          checkpointScene.stepSim(dt);
          desk?.step(dt);
        }
      },
      pause() {
        isPaused = true;
        desk?.setPaused(true);
        game.scene.pause("CheckpointScene");
      },
      resume() {
        isPaused = false;
        desk?.setPaused(false);
        game.scene.resume("CheckpointScene");
      },
      startShift() {
        desk?.startShift();
      },
      decide(approve) {
        desk?.decide(approve);
      }
    };
  }
  void bootstrap();
})();
