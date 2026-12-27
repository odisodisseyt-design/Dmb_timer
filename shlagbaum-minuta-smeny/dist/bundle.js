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
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vLi4vdG1wL3BmLWJ1aWxkLXBoYXNlci1zaGltLU9pSUpYNy9waGFzZXItZ2xvYmFsLXNoaW0uY2pzIiwgIi4uL3NyYy9tYWluLnRzIiwgIi4uLy4uL29wdC9waWxsb3dmb3J0L3dlYi1raXQvcGxhdGZvcm0udHMiLCAiLi4vLi4vb3B0L3BpbGxvd2ZvcnQvd2ViLWtpdC9hdWRpby50cyIsICIuLi9zcmMvYXVkaW8udHMiLCAiLi4vc3JjL2RhdGEudHMiLCAiLi4vc3JjL3NjZW5lcy9DaGVja3BvaW50U2NlbmUudHMiLCAiLi4vc3JjL3BvcnRyYWl0cy50cyIsICIuLi9zcmMvdWkvRGVza0NvbnRyb2xsZXIudHMiXSwKICAic291cmNlc0NvbnRlbnQiOiBbIm1vZHVsZS5leHBvcnRzID0gZ2xvYmFsVGhpcy5QaGFzZXI7XG4iLCAiaW1wb3J0IFBoYXNlciBmcm9tICdwaGFzZXInO1xuaW1wb3J0IHsgQXVkaW9Db250cm9sbGVyIH0gZnJvbSAnLi9hdWRpbyc7XG5pbXBvcnQgeyBTSElGVF9EVVJBVElPTl9TRUNPTkRTIH0gZnJvbSAnLi9kYXRhJztcbmltcG9ydCB7IENoZWNrcG9pbnRTY2VuZSB9IGZyb20gJy4vc2NlbmVzL0NoZWNrcG9pbnRTY2VuZSc7XG5pbXBvcnQgeyBEZXNrQ29udHJvbGxlciB9IGZyb20gJy4vdWkvRGVza0NvbnRyb2xsZXInO1xuXG5hc3luYyBmdW5jdGlvbiBib290c3RyYXAoKTogUHJvbWlzZTx2b2lkPiB7XG4gIC8vIEVuc3VyZSBvZmZsaW5lIEN5cmlsbGljIE9GTCBmb250cyBhcmUgbG9hZGVkIGJlZm9yZSBkcmF3aW5nIHNlYWxzIG9yIFVJXG4gIGlmIChkb2N1bWVudC5mb250cyAmJiBkb2N1bWVudC5mb250cy5yZWFkeSkge1xuICAgIHRyeSB7XG4gICAgICBhd2FpdCBkb2N1bWVudC5mb250cy5yZWFkeTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIENvbnRpbnVlIHNhZmVseSBpZiBmb250cyBBUEkgZmFpbHNcbiAgICB9XG4gIH1cblxuICBjb25zdCBhdWRpbyA9IG5ldyBBdWRpb0NvbnRyb2xsZXIoKTtcbiAgdm9pZCBhdWRpby5wcmVsb2FkKCk7XG5cbiAgY29uc3QgY2hlY2twb2ludFNjZW5lID0gbmV3IENoZWNrcG9pbnRTY2VuZSgpO1xuICBsZXQgZGVzazogRGVza0NvbnRyb2xsZXIgfCBudWxsID0gbnVsbDtcbiAgbGV0IGlzUGF1c2VkID0gZmFsc2U7XG5cbiAgY29uc3QgZ2FtZSA9IG5ldyBQaGFzZXIuR2FtZSh7XG4gICAgdHlwZTogUGhhc2VyLkFVVE8sXG4gICAgcGFyZW50OiAnZ2FtZS1jYW52YXMtY29udGFpbmVyJyxcbiAgICBiYWNrZ3JvdW5kQ29sb3I6ICcjMGUxMjE0JyxcbiAgICBzY2FsZToge1xuICAgICAgbW9kZTogUGhhc2VyLlNjYWxlLlJFU0laRSxcbiAgICAgIHdpZHRoOiB3aW5kb3cuaW5uZXJXaWR0aCxcbiAgICAgIGhlaWdodDogd2luZG93LmlubmVySGVpZ2h0LFxuICAgIH0sXG4gICAgcmVuZGVyOiB7XG4gICAgICBhbnRpYWxpYXM6IHRydWUsXG4gICAgICBtaXBtYXBGaWx0ZXI6ICdMSU5FQVJfTUlQTUFQX0xJTkVBUicsXG4gICAgICBwb3dlclByZWZlcmVuY2U6ICdkZWZhdWx0JyxcbiAgICB9LFxuICAgIHNjZW5lOiBbY2hlY2twb2ludFNjZW5lXSxcbiAgfSk7XG5cbiAgLy8gSGFuZGxlIFdlYkdMIGNvbnRleHQgbG9zcyBncmFjZWZ1bGx5XG4gIGdhbWUuZXZlbnRzLm9uY2UoJ3JlYWR5JywgKCkgPT4ge1xuICAgIGNvbnN0IGNhbnZhcyA9IGdhbWUuY2FudmFzO1xuICAgIGlmIChjYW52YXMpIHtcbiAgICAgIGNhbnZhcy5hZGRFdmVudExpc3RlbmVyKCd3ZWJnbGNvbnRleHRsb3N0JywgKGUpID0+IHtcbiAgICAgICAgZS5wcmV2ZW50RGVmYXVsdCgpO1xuICAgICAgICBpc1BhdXNlZCA9IHRydWU7XG4gICAgICAgIGRlc2s/LnNldFBhdXNlZCh0cnVlKTtcbiAgICAgIH0pO1xuICAgICAgY2FudmFzLmFkZEV2ZW50TGlzdGVuZXIoJ3dlYmdsY29udGV4dHJlc3RvcmVkJywgKCkgPT4ge1xuICAgICAgICBpc1BhdXNlZCA9IGZhbHNlO1xuICAgICAgICBkZXNrPy5zZXRQYXVzZWQoZmFsc2UpO1xuICAgICAgfSk7XG4gICAgfVxuICB9KTtcblxuICBnYW1lLmV2ZW50cy5vbignc2NlbmUtcmVhZHknLCAoc2NlbmU6IENoZWNrcG9pbnRTY2VuZSkgPT4ge1xuICAgIGlmICghZGVzaykge1xuICAgICAgZGVzayA9IG5ldyBEZXNrQ29udHJvbGxlcihzY2VuZSwgYXVkaW8pO1xuICAgIH1cbiAgfSk7XG5cbiAgLy8gRHJpdmUgRGVza0NvbnRyb2xsZXIgYXQgdGhlIFBoYXNlciBmcmFtZSBjYWRlbmNlXG4gIGdhbWUuZXZlbnRzLm9uKCdzdGVwJywgKF90aW1lOiBudW1iZXIsIGRlbHRhOiBudW1iZXIpID0+IHtcbiAgICBpZiAoZGVzayAmJiAhaXNQYXVzZWQpIHtcbiAgICAgIGNvbnN0IGR0ID0gTWF0aC5taW4oMC4wNSwgZGVsdGEgLyAxMDAwKTtcbiAgICAgIGRlc2suc3RlcChkdCk7XG4gICAgfVxuICB9KTtcblxuICAvLyBFeHBvc2UgdHlwZWQgd2luZG93LmdhbWUgaGFuZGxlIGZvciBkZXRlcm1pbmlzdGljIHBsYXl0ZXN0aW5nICYgaW5zcGVjdGlvblxuICB3aW5kb3cuZ2FtZSA9IHtcbiAgICBnZXQgc3RhdGUoKSB7XG4gICAgICBpZiAoIWRlc2spIHtcbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICBzY3JlZW46ICd0aXRsZScgYXMgY29uc3QsXG4gICAgICAgICAgc2NvcmU6IDAsXG4gICAgICAgICAgbGl2ZXM6IDMsXG4gICAgICAgICAgdGltZVJlbWFpbmluZzogU0hJRlRfRFVSQVRJT05fU0VDT05EUyxcbiAgICAgICAgICBwcm9jZXNzZWQ6IDAsXG4gICAgICAgICAgY29ycmVjdDogMCxcbiAgICAgICAgICBtaXN0YWtlczogMCxcbiAgICAgICAgICBzdHJlYWs6IDAsXG4gICAgICAgICAgY3VycmVudENhc2VWaW9sYXRpb246IG51bGwsXG4gICAgICAgICAgdmVoaWNsZUtpbmQ6IG51bGwsXG4gICAgICAgICAgYmFycmllck9wZW46IGZhbHNlLFxuICAgICAgICAgIHBsYXllcjogeyB4OiA1MCwgeTogNTAgfSxcbiAgICAgICAgfTtcbiAgICAgIH1cbiAgICAgIHJldHVybiBkZXNrLmdldFN0YXRlU25hcHNob3QoKTtcbiAgICB9LFxuICAgIHNpbShzZWNvbmRzOiBudW1iZXIpIHtcbiAgICAgIGNvbnN0IHN0ZXBzID0gTWF0aC5tYXgoMSwgTWF0aC5yb3VuZChzZWNvbmRzICogNjApKTtcbiAgICAgIGNvbnN0IGR0ID0gc2Vjb25kcyAvIHN0ZXBzO1xuICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCBzdGVwczsgaSsrKSB7XG4gICAgICAgIGNoZWNrcG9pbnRTY2VuZS5zdGVwU2ltKGR0KTtcbiAgICAgICAgZGVzaz8uc3RlcChkdCk7XG4gICAgICB9XG4gICAgfSxcbiAgICBwYXVzZSgpIHtcbiAgICAgIGlzUGF1c2VkID0gdHJ1ZTtcbiAgICAgIGRlc2s/LnNldFBhdXNlZCh0cnVlKTtcbiAgICAgIGdhbWUuc2NlbmUucGF1c2UoJ0NoZWNrcG9pbnRTY2VuZScpO1xuICAgIH0sXG4gICAgcmVzdW1lKCkge1xuICAgICAgaXNQYXVzZWQgPSBmYWxzZTtcbiAgICAgIGRlc2s/LnNldFBhdXNlZChmYWxzZSk7XG4gICAgICBnYW1lLnNjZW5lLnJlc3VtZSgnQ2hlY2twb2ludFNjZW5lJyk7XG4gICAgfSxcbiAgICBzdGFydFNoaWZ0KCkge1xuICAgICAgZGVzaz8uc3RhcnRTaGlmdCgpO1xuICAgIH0sXG4gICAgZGVjaWRlKGFwcHJvdmU6IGJvb2xlYW4pIHtcbiAgICAgIGRlc2s/LmRlY2lkZShhcHByb3ZlKTtcbiAgICB9LFxuICB9O1xufVxuXG52b2lkIGJvb3RzdHJhcCgpO1xuIiwgIi8qKlxuICogQGZpbGVvdmVydmlldyBQbGF0Zm9ybSBzdG9yYWdlLCBhdXRvLXNhdmUsIGFuZCB0b3VjaC1nYW1lcGFkIGhlbHBlcnMgZm9yXG4gKiBQaWxsb3dmb3J0IFdlYiBnYW1lcy5cbiAqXG4gKiBXcmFwcyBgd2luZG93LnBpbGxvd2ZvcnQ/LnN0b3JhZ2VgICh3aXRoIGEgc2FmZSBgbG9jYWxTdG9yYWdlYCBmYWxsYmFjayBmb3JcbiAqIGxvY2FsIHBsYXl0ZXN0cyBhbmQgc3RhbmRhbG9uZSBwcmV2aWV3cykgYW5kIGB3aW5kb3cucGlsbG93Zm9ydD8uZ2FtZXBhZGBcbiAqIHNvIGdhbWVzIGRvIG5vdCBuZWVkIHRvIHJlLWltcGxlbWVudCBwZXJzaXN0ZW5jZSBwbHVtYmluZyBvciByZWFkIFNESyBgLmQudHNgXG4gKiBmaWxlcyBvbiBldmVyeSBidWlsZC5cbiAqL1xuXG4vKiogQSB0b3VjaC1nYW1lcGFkIGJ1dHRvbiBzcGVjIG1hdGNoaW5nIGBwaWxsb3dmb3J0L2dhbWVwYWQuZC50c2AuICovXG5leHBvcnQgdHlwZSBHYW1lcGFkQnV0dG9uID0gdHJ1ZSB8IHN0cmluZyB8IHtsYWJlbDogc3RyaW5nOyBrZXk6IHN0cmluZ307XG5cbi8qKiBUb3VjaC1nYW1lcGFkIGNvbnRyb2wgbGF5b3V0IG1hdGNoaW5nIGBwaWxsb3dmb3J0L2dhbWVwYWQuZC50c2AuICovXG5leHBvcnQgaW50ZXJmYWNlIEdhbWVwYWRDb250cm9scyB7XG4gIGRwYWQ/OiB0cnVlIHwgJ2Fycm93cycgfCAnd2FzZCc7XG4gIGE/OiBHYW1lcGFkQnV0dG9uO1xuICBiPzogR2FtZXBhZEJ1dHRvbjtcbiAgeD86IEdhbWVwYWRCdXR0b247XG4gIHk/OiBHYW1lcGFkQnV0dG9uO1xuICBsb29rPzogKGR4OiBudW1iZXIsIGR5OiBudW1iZXIpID0+IHZvaWQ7XG4gIHpvb20/OiB0cnVlO1xufVxuXG4vKiogT3B0aW9ucyBmb3IgcmVnaXN0ZXJBdXRvU2F2ZSgpLCBtYXRjaGluZyBgcGlsbG93Zm9ydC9zdG9yYWdlLmQudHNgLiAqL1xuZXhwb3J0IGludGVyZmFjZSBBdXRvU2F2ZU9wdGlvbnMge1xuICAvKiogUGVyaW9kaWMgc2F2ZSBpbnRlcnZhbCBpbiBtcyAoZGVmYXVsdCAxMDAwMCwgbWluIDEwMDA7IDAgZGlzYWJsZXMpLiAqL1xuICBpbnRlcnZhbE1zPzogbnVtYmVyO1xuICAvKiogV2hlbiBzZXQsIHBlcnNpc3RzIHRoZSBjYWxsYmFjaydzIHJldHVybiB2YWx1ZSB1bmRlciB0aGlzIHNpbmdsZSBrZXkuICovXG4gIGtleT86IHN0cmluZztcbn1cblxuLyoqIENhbGxiYWNrIHBhc3NlZCB0byByZWdpc3RlckF1dG9TYXZlKCkuICovXG5leHBvcnQgdHlwZSBBdXRvU2F2ZUNhbGxiYWNrID0gKFxuICByZWFzb246IHN0cmluZyxcbikgPT5cbiAgfCBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPlxuICB8IHVua25vd25cbiAgfCB2b2lkXG4gIHwgUHJvbWlzZTxSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB8IHVua25vd24gfCB2b2lkPjtcblxuaW50ZXJmYWNlIFBpbGxvd2ZvcnRTdG9yYWdlIHtcbiAgZ2V0PFQgPSB1bmtub3duPihrZXk6IHN0cmluZywgZGVmYXVsdFZhbHVlPzogVCk6IFByb21pc2U8VCB8IG51bGw+O1xuICBzZXQ8VD4oa2V5OiBzdHJpbmcsIHZhbHVlOiBUKTogUHJvbWlzZTxUPjtcbiAgZGVsZXRlKGtleTogc3RyaW5nKTogUHJvbWlzZTx2b2lkPjtcbiAgb25BdXRvU2F2ZShjYWxsYmFjazogQXV0b1NhdmVDYWxsYmFjaywgb3B0aW9ucz86IEF1dG9TYXZlT3B0aW9ucyk6ICgpID0+IHZvaWQ7XG59XG5cbmludGVyZmFjZSBQaWxsb3dmb3J0R2xvYmFsIHtcbiAgc3RvcmFnZT86IFBpbGxvd2ZvcnRTdG9yYWdlO1xuICBnYW1lcGFkPzoge1xuICAgIHNldENvbnRyb2xzKGNvbnRyb2xzOiBHYW1lcGFkQ29udHJvbHMgfCBudWxsKTogdm9pZDtcbiAgfTtcbn1cblxuLyoqXG4gKiBNYXggdGltZSAobXMpIHRvIHdhaXQgZm9yIHRoZSBwYXJlbnQtZnJhbWUgc3RvcmFnZSBicmlkZ2UgYmVmb3JlIGZhbGxpbmcgYmFja1xuICogdG8gYGxvY2FsU3RvcmFnZWAuIFByZXZlbnRzIDE1cyBmcmVlemVzIHdoZW4gYSBnYW1lIGlzIGVtYmVkZGVkIGluIGFuIGlmcmFtZVxuICogd2l0aG91dCBQaWxsb3dmb3J0J3Mgc3RvcmFnZSBob3N0IChlLmcuIFppcGxpbmUgU3hTIG9yIENyb3dkUGl4KS5cbiAqL1xuY29uc3QgSE9TVF9TVE9SQUdFX1RJTUVPVVRfTVMgPSAyMDAwO1xuXG4vKiogU3RvcmFnZSBpbnN0YW5jZXMgdGhhdCB0aW1lZCBvdXQgd2l0aCBubyBob3N0IHJlc3BvbmRlciAoY2lyY3VpdCBicmVha2VyKS4gKi9cbmNvbnN0IHRpbWVkT3V0U3RvcmFnZXMgPSBuZXcgV2Vha1NldDxQaWxsb3dmb3J0U3RvcmFnZT4oKTtcblxuZnVuY3Rpb24gZ2V0UGlsbG93Zm9ydCgpOiBQaWxsb3dmb3J0R2xvYmFsIHwgdW5kZWZpbmVkIHtcbiAgcmV0dXJuIChnbG9iYWxUaGlzIGFzIHtwaWxsb3dmb3J0PzogUGlsbG93Zm9ydEdsb2JhbH0pLnBpbGxvd2ZvcnQ7XG59XG5cbmZ1bmN0aW9uIGNhbGxIb3N0U3RvcmFnZTxUPihcbiAgc3RvcmFnZTogUGlsbG93Zm9ydFN0b3JhZ2UsXG4gIGZuOiAoKSA9PiBQcm9taXNlPFQ+LFxuKTogUHJvbWlzZTxUPiB7XG4gIGlmICh0aW1lZE91dFN0b3JhZ2VzLmhhcyhzdG9yYWdlKSkge1xuICAgIHJldHVybiBQcm9taXNlLnJlamVjdChuZXcgRXJyb3IoJ0hvc3Qgc3RvcmFnZSB0aW1lZCBvdXQnKSk7XG4gIH1cbiAgcmV0dXJuIG5ldyBQcm9taXNlPFQ+KChyZXNvbHZlLCByZWplY3QpID0+IHtcbiAgICBsZXQgc2V0dGxlZCA9IGZhbHNlO1xuICAgIGNvbnN0IHRpbWVyID0gc2V0VGltZW91dCgoKSA9PiB7XG4gICAgICBpZiAoc2V0dGxlZCkgcmV0dXJuO1xuICAgICAgc2V0dGxlZCA9IHRydWU7XG4gICAgICB0aW1lZE91dFN0b3JhZ2VzLmFkZChzdG9yYWdlKTtcbiAgICAgIGNvbnNvbGUud2FybihcbiAgICAgICAgJ1t3ZWIta2l0XSBob3N0IHN0b3JhZ2UgdGltZWQgb3V0OyBmYWxsaW5nIGJhY2sgdG8gbG9jYWxTdG9yYWdlIGZvciB0aGlzIHNlc3Npb24uJyxcbiAgICAgICk7XG4gICAgICByZWplY3QobmV3IEVycm9yKCdIb3N0IHN0b3JhZ2UgdGltZWQgb3V0JykpO1xuICAgIH0sIEhPU1RfU1RPUkFHRV9USU1FT1VUX01TKTtcblxuICAgIFByb21pc2UucmVzb2x2ZSgpXG4gICAgICAudGhlbihmbilcbiAgICAgIC50aGVuKFxuICAgICAgICAodmFsdWUpID0+IHtcbiAgICAgICAgICBjbGVhclRpbWVvdXQodGltZXIpO1xuICAgICAgICAgIGlmICghc2V0dGxlZCkge1xuICAgICAgICAgICAgc2V0dGxlZCA9IHRydWU7XG4gICAgICAgICAgICByZXNvbHZlKHZhbHVlKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICAgIChlcnIpID0+IHtcbiAgICAgICAgICBjbGVhclRpbWVvdXQodGltZXIpO1xuICAgICAgICAgIGlmICghc2V0dGxlZCkge1xuICAgICAgICAgICAgc2V0dGxlZCA9IHRydWU7XG4gICAgICAgICAgICByZWplY3QoZXJyKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICApO1xuICB9KTtcbn1cblxuZnVuY3Rpb24gcmVhZExvY2FsU3RvcmFnZTxUPihrZXk6IHN0cmluZywgZGVmYXVsdFZhbHVlOiBUKTogVCB7XG4gIHRyeSB7XG4gICAgY29uc3QgcmF3ID0gZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LmdldEl0ZW0oa2V5KTtcbiAgICBpZiAocmF3ID09PSBudWxsIHx8IHJhdyA9PT0gdW5kZWZpbmVkKSByZXR1cm4gZGVmYXVsdFZhbHVlO1xuICAgIHJldHVybiBKU09OLnBhcnNlKHJhdykgYXMgVDtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIGRlZmF1bHRWYWx1ZTtcbiAgfVxufVxuXG5mdW5jdGlvbiB3cml0ZUxvY2FsU3RvcmFnZShrZXk6IHN0cmluZywgdmFsdWU6IHVua25vd24pOiB2b2lkIHtcbiAgdHJ5IHtcbiAgICBpZiAodmFsdWUgPT09IHVuZGVmaW5lZCkge1xuICAgICAgZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LnJlbW92ZUl0ZW0oa2V5KTtcbiAgICAgIHJldHVybjtcbiAgICB9XG4gICAgY29uc3Qgc2VyaWFsaXplZCA9IEpTT04uc3RyaW5naWZ5KHZhbHVlKTtcbiAgICBpZiAoc2VyaWFsaXplZCAhPT0gdW5kZWZpbmVkKSB7XG4gICAgICBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8uc2V0SXRlbShrZXksIHNlcmlhbGl6ZWQpO1xuICAgIH1cbiAgfSBjYXRjaCB7XG4gICAgLy8gT3BhcXVlIGJsb2I6IGlmcmFtZXMgYW5kIHF1b3RhIGVycm9ycyB0aHJvdzsgaWdub3JlIHNhZmVseS5cbiAgfVxufVxuXG4vKipcbiAqIFJlYWRzIHBlcnNpc3RlZCBKU09OIGZvciBga2V5YCwgZmFsbGluZyBiYWNrIHRvIGBsb2NhbFN0b3JhZ2VgIGFuZCB0aGVuXG4gKiBgZGVmYXVsdFZhbHVlYCB3aGVuIG1pc3Npbmcgb3IgdW5yZWFkYWJsZS5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGxvYWRTdGF0ZTxUPihrZXk6IHN0cmluZywgZGVmYXVsdFZhbHVlOiBUKTogUHJvbWlzZTxUPiB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5nZXQpIHtcbiAgICB0cnkge1xuICAgICAgY29uc3QgdmFsdWUgPSBhd2FpdCBjYWxsSG9zdFN0b3JhZ2Uoc3RvcmFnZSwgKCkgPT5cbiAgICAgICAgc3RvcmFnZS5nZXQ8VD4oa2V5LCBkZWZhdWx0VmFsdWUpLFxuICAgICAgKTtcbiAgICAgIHJldHVybiB2YWx1ZSA9PT0gbnVsbCB8fCB2YWx1ZSA9PT0gdW5kZWZpbmVkID8gZGVmYXVsdFZhbHVlIDogdmFsdWU7XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBGYWxsIHRocm91Z2ggdG8gbG9jYWxTdG9yYWdlIGZhbGxiYWNrLlxuICAgIH1cbiAgfVxuICByZXR1cm4gcmVhZExvY2FsU3RvcmFnZShrZXksIGRlZmF1bHRWYWx1ZSk7XG59XG5cbi8qKlxuICogUGVyc2lzdHMgSlNPTi1zZXJpYWxpemFibGUgYHZhbHVlYCB1bmRlciBga2V5YCB2aWEgcGxhdGZvcm0gc3RvcmFnZSwgZmFsbGluZ1xuICogYmFjayB0byBgbG9jYWxTdG9yYWdlYC4gTmV2ZXIgdGhyb3dzIG9uIHN0b3JhZ2UgdW5hdmFpbGFiaWxpdHkuXG4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBzYXZlU3RhdGU8VD4oa2V5OiBzdHJpbmcsIHZhbHVlOiBUKTogUHJvbWlzZTxUPiB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5zZXQpIHtcbiAgICB0cnkge1xuICAgICAgcmV0dXJuIGF3YWl0IGNhbGxIb3N0U3RvcmFnZShzdG9yYWdlLCAoKSA9PiBzdG9yYWdlLnNldChrZXksIHZhbHVlKSk7XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBGYWxsIHRocm91Z2ggdG8gbG9jYWxTdG9yYWdlIGZhbGxiYWNrLlxuICAgIH1cbiAgfVxuICB3cml0ZUxvY2FsU3RvcmFnZShrZXksIHZhbHVlKTtcbiAgcmV0dXJuIHZhbHVlO1xufVxuXG4vKiogRGVsZXRlcyBga2V5YCBmcm9tIHBsYXRmb3JtIHN0b3JhZ2UgKG9yIGBsb2NhbFN0b3JhZ2VgIGZhbGxiYWNrKS4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBkZWxldGVTdGF0ZShrZXk6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xuICBjb25zdCBzdG9yYWdlID0gZ2V0UGlsbG93Zm9ydCgpPy5zdG9yYWdlO1xuICBpZiAoc3RvcmFnZT8uZGVsZXRlKSB7XG4gICAgdHJ5IHtcbiAgICAgIGF3YWl0IGNhbGxIb3N0U3RvcmFnZShzdG9yYWdlLCAoKSA9PiBzdG9yYWdlLmRlbGV0ZShrZXkpKTtcbiAgICAgIHJldHVybjtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIEZhbGwgdGhyb3VnaCB0byBsb2NhbFN0b3JhZ2UgZmFsbGJhY2suXG4gICAgfVxuICB9XG4gIHRyeSB7XG4gICAgZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LnJlbW92ZUl0ZW0oa2V5KTtcbiAgfSBjYXRjaCB7XG4gICAgLy8gSWdub3JlIGluIG9wYXF1ZSBpZnJhbWVzLlxuICB9XG59XG5cbmZ1bmN0aW9uIG1pcnJvckF1dG9TYXZlVG9Mb2NhbFN0b3JhZ2UoXG4gIGRhdGE6IHVua25vd24sXG4gIG9wdGlvbnM6IEF1dG9TYXZlT3B0aW9ucyxcbik6IHZvaWQge1xuICBpZiAoZGF0YSA9PT0gdW5kZWZpbmVkIHx8IGRhdGEgPT09IG51bGwpIHJldHVybjtcbiAgaWYgKG9wdGlvbnMua2V5KSB7XG4gICAgd3JpdGVMb2NhbFN0b3JhZ2Uob3B0aW9ucy5rZXksIGRhdGEpO1xuICB9IGVsc2UgaWYgKHR5cGVvZiBkYXRhID09PSAnb2JqZWN0JyAmJiAhQXJyYXkuaXNBcnJheShkYXRhKSkge1xuICAgIGZvciAoY29uc3QgW2ssIHZdIG9mIE9iamVjdC5lbnRyaWVzKGRhdGEgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4pKSB7XG4gICAgICBpZiAodiAhPT0gdW5kZWZpbmVkKSB3cml0ZUxvY2FsU3RvcmFnZShrLCB2KTtcbiAgICB9XG4gIH1cbn1cblxuYXN5bmMgZnVuY3Rpb24gcGVyc2lzdEF1dG9TYXZlUmVzdWx0KFxuICBkYXRhOiB1bmtub3duLFxuICBvcHRpb25zOiBBdXRvU2F2ZU9wdGlvbnMsXG4pOiBQcm9taXNlPHZvaWQ+IHtcbiAgaWYgKGRhdGEgPT09IHVuZGVmaW5lZCB8fCBkYXRhID09PSBudWxsKSByZXR1cm47XG4gIGlmIChvcHRpb25zLmtleSkge1xuICAgIGF3YWl0IHNhdmVTdGF0ZShvcHRpb25zLmtleSwgZGF0YSk7XG4gIH0gZWxzZSBpZiAodHlwZW9mIGRhdGEgPT09ICdvYmplY3QnICYmICFBcnJheS5pc0FycmF5KGRhdGEpKSB7XG4gICAgYXdhaXQgUHJvbWlzZS5hbGwoXG4gICAgICBPYmplY3QuZW50cmllcyhkYXRhIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+KVxuICAgICAgICAuZmlsdGVyKChbLCB2XSkgPT4gdiAhPT0gdW5kZWZpbmVkKVxuICAgICAgICAubWFwKChbaywgdl0pID0+IHNhdmVTdGF0ZShrLCB2KSksXG4gICAgKTtcbiAgfVxufVxuXG4vKipcbiAqIFJlZ2lzdGVycyBhbiBhdXRvLXNhdmUgY2FsbGJhY2sgdXNpbmcgYHBpbGxvd2ZvcnQuc3RvcmFnZS5vbkF1dG9TYXZlYCB3aGVuXG4gKiBhdmFpbGFibGUsIG9yIGZhbGxzIGJhY2sgdG8gYHZpc2liaWxpdHljaGFuZ2VgLCBgcGFnZWhpZGVgLCBhbmQgYSBwZXJpb2RpY1xuICogdGltZXIgd3JpdGluZyB0aHJvdWdoIGBzYXZlU3RhdGVgLiBSZXR1cm5zIGB1bnN1YnNjcmliZSgpYC5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHJlZ2lzdGVyQXV0b1NhdmUoXG4gIGNhbGxiYWNrOiBBdXRvU2F2ZUNhbGxiYWNrLFxuICBvcHRpb25zOiBBdXRvU2F2ZU9wdGlvbnMgPSB7fSxcbik6ICgpID0+IHZvaWQge1xuICBjb25zdCBzdG9yYWdlID0gZ2V0UGlsbG93Zm9ydCgpPy5zdG9yYWdlO1xuICBpZiAoc3RvcmFnZT8ub25BdXRvU2F2ZSAmJiAhdGltZWRPdXRTdG9yYWdlcy5oYXMoc3RvcmFnZSkpIHtcbiAgICByZXR1cm4gc3RvcmFnZS5vbkF1dG9TYXZlKGFzeW5jIChyZWFzb24pID0+IHtcbiAgICAgIGNvbnN0IGRhdGEgPSBhd2FpdCBjYWxsYmFjayhyZWFzb24pO1xuICAgICAgaWYgKHRpbWVkT3V0U3RvcmFnZXMuaGFzKHN0b3JhZ2UpKSB7XG4gICAgICAgIGF3YWl0IHBlcnNpc3RBdXRvU2F2ZVJlc3VsdChkYXRhLCBvcHRpb25zKTtcbiAgICAgICAgcmV0dXJuIHVuZGVmaW5lZDtcbiAgICAgIH1cbiAgICAgIC8vIE1pcnJvciB0byBsb2NhbFN0b3JhZ2UgKGNhdWdodCBuby1vcCBpbiByZWFsIFBpbGxvd2ZvcnQgZ2FtZSBpZnJhbWVzKVxuICAgICAgLy8gc28gaG9zdGxlc3MgaWZyYW1lcyBzdGlsbCBwZXJzaXN0IGlmIG5vIGVhcmxpZXIgcmVhZCB0aW1lZCBvdXQsIHdoaWxlXG4gICAgICAvLyByZXR1cm5pbmcgYGRhdGFgIHByZXNlcnZlcyBzdG9yYWdlLmpzJ3Mgc2V0QmF0Y2ggKyBmbHVzaEltbWVkaWF0ZS5cbiAgICAgIG1pcnJvckF1dG9TYXZlVG9Mb2NhbFN0b3JhZ2UoZGF0YSwgb3B0aW9ucyk7XG4gICAgICByZXR1cm4gZGF0YTtcbiAgICB9LCBvcHRpb25zKTtcbiAgfVxuXG4gIGxldCBkaXNwb3NlZCA9IGZhbHNlO1xuICBjb25zdCBydW4gPSBhc3luYyAocmVhc29uOiBzdHJpbmcpID0+IHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybjtcbiAgICB0cnkge1xuICAgICAgY29uc3QgZGF0YSA9IGF3YWl0IGNhbGxiYWNrKHJlYXNvbik7XG4gICAgICBhd2FpdCBwZXJzaXN0QXV0b1NhdmVSZXN1bHQoZGF0YSwgb3B0aW9ucyk7XG4gICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgIGNvbnNvbGUuZXJyb3IoJ1t3ZWIta2l0XSBhdXRvLXNhdmU6JywgZXJyb3IpO1xuICAgIH1cbiAgfTtcblxuICBjb25zdCBhYm9ydCA9IG5ldyBBYm9ydENvbnRyb2xsZXIoKTtcbiAgY29uc3QgbGlzdGVuZXJPcHRzID0ge3NpZ25hbDogYWJvcnQuc2lnbmFsfTtcbiAgY29uc3QgZG9jID0gKGdsb2JhbFRoaXMgYXMge2RvY3VtZW50PzogRG9jdW1lbnR9KS5kb2N1bWVudDtcbiAgY29uc3Qgd2luID0gKGdsb2JhbFRoaXMgYXMge3dpbmRvdz86IFdpbmRvd30pLndpbmRvdztcbiAgZG9jPy5hZGRFdmVudExpc3RlbmVyKFxuICAgICd2aXNpYmlsaXR5Y2hhbmdlJyxcbiAgICAoKSA9PiB7XG4gICAgICBpZiAoZG9jPy52aXNpYmlsaXR5U3RhdGUgPT09ICdoaWRkZW4nKSB2b2lkIHJ1bigndmlzaWJpbGl0eWNoYW5nZScpO1xuICAgIH0sXG4gICAgbGlzdGVuZXJPcHRzLFxuICApO1xuICB3aW4/LmFkZEV2ZW50TGlzdGVuZXIoJ3BhZ2VoaWRlJywgKCkgPT4gdm9pZCBydW4oJ3BhZ2VoaWRlJyksIGxpc3RlbmVyT3B0cyk7XG5cbiAgY29uc3QgcmF3SW50ZXJ2YWwgPSBvcHRpb25zLmludGVydmFsTXMgPz8gMTAwMDA7XG4gIGxldCB0aW1lcjogUmV0dXJuVHlwZTx0eXBlb2Ygc2V0SW50ZXJ2YWw+IHwgbnVsbCA9IG51bGw7XG4gIGlmIChOdW1iZXIuaXNGaW5pdGUocmF3SW50ZXJ2YWwpICYmIHJhd0ludGVydmFsID4gMCkge1xuICAgIGNvbnN0IGNsYW1wZWRNcyA9IE1hdGgubWF4KDEwMDAsIHJhd0ludGVydmFsKTtcbiAgICB0aW1lciA9IHNldEludGVydmFsKCgpID0+IHZvaWQgcnVuKCdpbnRlcnZhbCcpLCBjbGFtcGVkTXMpO1xuICB9XG5cbiAgcmV0dXJuICgpID0+IHtcbiAgICBkaXNwb3NlZCA9IHRydWU7XG4gICAgYWJvcnQuYWJvcnQoKTtcbiAgICBpZiAodGltZXIgIT09IG51bGwpIGNsZWFySW50ZXJ2YWwodGltZXIpO1xuICB9O1xufVxuXG4vKipcbiAqIFNob3dzIG9yIHVwZGF0ZXMgdG91Y2ggY29udHJvbHMgb24gcGhvbmVzLCBvciBoaWRlcyB0aGVtIHdoZW4gYG51bGxgLlxuICogU2FmZSBuby1vcCB3aGVuIHRoZSB0b3VjaC1nYW1lcGFkIHNjcmlwdCBpcyBub3QgbG9hZGVkLlxuICovXG5leHBvcnQgZnVuY3Rpb24gc2V0VG91Y2hDb250cm9scyhjb250cm9sczogR2FtZXBhZENvbnRyb2xzIHwgbnVsbCk6IHZvaWQge1xuICB0cnkge1xuICAgIChcbiAgICAgIGdsb2JhbFRoaXMgYXMge3BpbGxvd2ZvcnQ/OiBQaWxsb3dmb3J0R2xvYmFsfVxuICAgICkucGlsbG93Zm9ydD8uZ2FtZXBhZD8uc2V0Q29udHJvbHMoY29udHJvbHMpO1xuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgaWYgdG91Y2gtZ2FtZXBhZCBob3N0IHNjcmlwdCBpcyB1bmF2YWlsYWJsZS5cbiAgfVxufVxuIiwgIi8qKlxuICogQGZpbGVvdmVydmlldyBFbmdpbmUtYWdub3N0aWMgV2ViIEF1ZGlvIHBsdW1iaW5nIGZvciBQaWxsb3dmb3J0IFdlYiBnYW1lcy5cbiAqXG4gKiBIYW5kbGVzIGZpcnN0LWdlc3R1cmUgQXVkaW9Db250ZXh0IHVubG9jaywgaWZyYW1lLXNhZmUgYGZldGNoKHN0cmluZylgIGF1ZGlvXG4gKiBsb2FkaW5nLCBsb29waW5nIEJHTSB3aXRoIGNyb3NzZmFkZS9zdG9wLCByYXRlLWxpbWl0ZWQgb25lLXNob3QgU0ZYLCB2b2x1bWVcbiAqIGJ1c2VzLCBhbmQgb3B0aW9uYWwgbXV0ZSBwZXJzaXN0ZW5jZS4gQ29udGFpbnMgbm8gcHJlc2V0IHNvdW5kczsgZXhwb3Nlc1xuICogYGNvbnRleHRgIGFuZCBgc2Z4R2FpbmAvYGJnbUdhaW5gIHNvIGdhbWVzIHdpdGggY3VzdG9tIFdlYiBBdWRpbyBzeW50aHMgY2FuXG4gKiBjb25uZWN0IGludG8gdGhlIHNhbWUgdW5sb2NrZWQsIG11dGUtYXdhcmUgYnVzLlxuICovXG5cbmltcG9ydCB7bG9hZFN0YXRlLCBzYXZlU3RhdGV9IGZyb20gJ0BwaWxsb3dmb3J0L3dlYi1raXQvcGxhdGZvcm0nO1xuXG4vKiogT3B0aW9ucyBmb3IgY3JlYXRlQXVkaW8oKS4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgQXVkaW9PcHRpb25zIHtcbiAgLyoqIEluaXRpYWwgQkdNIGJ1cyBnYWluIGluIFswLCAxXS4gRGVmYXVsdCAwLjUuICovXG4gIGJnbVZvbHVtZT86IG51bWJlcjtcbiAgLyoqIEluaXRpYWwgU0ZYIGJ1cyBnYWluIGluIFswLCAxXS4gRGVmYXVsdCAwLjguICovXG4gIHNmeFZvbHVtZT86IG51bWJlcjtcbiAgLyoqIEluaXRpYWwgbXV0ZSBzdGF0ZSAob3ZlcnJpZGRlbiBpZiBgbXV0ZVN0b3JhZ2VLZXlgIGhhcyBhIHNhdmVkIHZhbHVlKS4gKi9cbiAgbXV0ZWQ/OiBib29sZWFuO1xuICAvKiogV2hlbiBzZXQsIGxvYWRzIGFuZCBwZXJzaXN0cyB0aGUgbXV0ZSBib29sZWFuIHVuZGVyIHRoaXMgc3RvcmFnZSBrZXkuICovXG4gIG11dGVTdG9yYWdlS2V5Pzogc3RyaW5nO1xuICAvKiogRGVmYXVsdCBtaW5pbXVtIG1zIGJldHdlZW4gaWRlbnRpY2FsIFNGWCBwbGF5cy4gRGVmYXVsdCA0MC4gKi9cbiAgZGVmYXVsdFNmeE1pbkdhcE1zPzogbnVtYmVyO1xuICAvKiogVGVzdCBob29rIGZvciBzdXBwbHlpbmcgYSBmYWtlIEF1ZGlvQ29udGV4dC4gKi9cbiAgY3JlYXRlQ29udGV4dD86ICgpID0+IEF1ZGlvQ29udGV4dDtcbiAgLyoqIFRlc3QgaG9vayBmb3IgdGhlIG1vbm90b25pYyBjbG9jayAobXMpLiBEZWZhdWx0cyB0byBgcGVyZm9ybWFuY2Uubm93YC4gKi9cbiAgbm93PzogKCkgPT4gbnVtYmVyO1xufVxuXG4vKiogT3B0aW9ucyBmb3IgcGxheUJnbSgpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBCZ21QbGF5T3B0aW9ucyB7XG4gIGxvb3A/OiBib29sZWFuO1xuICAvKiogUGVyLXRyYWNrIGdhaW4gbXVsdGlwbGllciBpbiBbMCwgMV0uIERlZmF1bHQgMS4gKi9cbiAgdm9sdW1lPzogbnVtYmVyO1xuICAvKiogT3B0aW9uYWwgZmFkZS1pbi9vdXQgZHVyYXRpb24gaW4gbXMuIERlZmF1bHQgMC4gKi9cbiAgZmFkZU1zPzogbnVtYmVyO1xufVxuXG4vKiogT3B0aW9ucyBmb3IgcGxheVNmeCgpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBTZnhQbGF5T3B0aW9ucyB7XG4gIC8qKiBQZXItcGxheSBnYWluIG11bHRpcGxpZXIgaW4gWzAsIDFdLiBEZWZhdWx0IDEuICovXG4gIHZvbHVtZT86IG51bWJlcjtcbiAgLyoqIEJhc2UgcGxheWJhY2sgcmF0ZS4gRGVmYXVsdCAxLiAqL1xuICByYXRlPzogbnVtYmVyO1xuICAvKiogUmFuZG9tIFx1MDBCMSBwbGF5YmFjayByYXRlIHNwcmVhZCAoZS5nLiAwLjA4IFx1MjE5MiBbcmF0ZS0wLjA4LCByYXRlKzAuMDhdKS4gKi9cbiAgaml0dGVyPzogbnVtYmVyO1xuICAvKiogTWluaW11bSBtcyBiZXR3ZWVuIHBsYXlzIG9mIHRoZSBzYW1lIGtleS4gRGVmYXVsdHMgdG8gYGRlZmF1bHRTZnhNaW5HYXBNc2AuICovXG4gIG1pbkdhcE1zPzogbnVtYmVyO1xufVxuXG4vKiogSGFuZGxlIHJldHVybmVkIGJ5IGNyZWF0ZUF1ZGlvKCkuICovXG5leHBvcnQgaW50ZXJmYWNlIEF1ZGlvTWFuYWdlciB7XG4gIC8qKiBVbmxvY2tlZCBBdWRpb0NvbnRleHQgKG51bGwgYmVmb3JlIGZpcnN0IHVubG9jayBvciB3aGVuIHVuc3VwcG9ydGVkKS4gKi9cbiAgcmVhZG9ubHkgY29udGV4dDogQXVkaW9Db250ZXh0IHwgbnVsbDtcbiAgLyoqIEJHTSBnYWluIGJ1cyBmb3IgY3VzdG9tIHJvdXRpbmcuICovXG4gIHJlYWRvbmx5IGJnbUdhaW46IEdhaW5Ob2RlIHwgbnVsbDtcbiAgLyoqIFNGWCBnYWluIGJ1cyBmb3IgY3VzdG9tIFdlYiBBdWRpbyBzeW50aHMuICovXG4gIHJlYWRvbmx5IHNmeEdhaW46IEdhaW5Ob2RlIHwgbnVsbDtcbiAgLyoqIExhemlseSBjcmVhdGVzIGFuZCByZXN1bWVzIHRoZSBBdWRpb0NvbnRleHQ7IHNhZmUgdG8gY2FsbCByZXBlYXRlZGx5LiAqL1xuICB1bmxvY2soKTogUHJvbWlzZTx2b2lkPjtcbiAgLyoqIFByZWxvYWRzIG5hbWVkIGF1ZGlvIFVSTHMgaW4gcGFyYWxsZWw7IG5ldmVyIHJlamVjdHMgb24gbWlzc2luZyBmaWxlcy4gKi9cbiAgbG9hZChcbiAgICB0cmFja3M6IFJlY29yZDxzdHJpbmcsIHN0cmluZyB8IFVSTD4sXG4gICk6IFByb21pc2U8e2xvYWRlZDogc3RyaW5nW107IGZhaWxlZDogc3RyaW5nW119PjtcbiAgLyoqIFBsYXlzIGEgcHJlbG9hZGVkIGtleSBvciBVUkwgYXMgbG9vcGluZyBCR00uICovXG4gIHBsYXlCZ20oa2V5T3JVcmw6IHN0cmluZywgb3B0aW9ucz86IEJnbVBsYXlPcHRpb25zKTogdm9pZDtcbiAgLyoqIFN0b3BzIGFjdGl2ZSBCR00gKHdpdGggb3B0aW9uYWwgZmFkZS1vdXQgaW4gbXMpLiAqL1xuICBzdG9wQmdtKGZhZGVNcz86IG51bWJlcik6IHZvaWQ7XG4gIC8qKiBQbGF5cyBhIHByZWxvYWRlZCBrZXkgb3IgVVJMIGFzIGEgb25lLXNob3QgU0ZYLiAqL1xuICBwbGF5U2Z4KGtleU9yVXJsOiBzdHJpbmcsIG9wdGlvbnM/OiBTZnhQbGF5T3B0aW9ucyk6IHZvaWQ7XG4gIHNldE11dGVkKG11dGVkOiBib29sZWFuKTogdm9pZDtcbiAgdG9nZ2xlTXV0ZSgpOiBib29sZWFuO1xuICBpc011dGVkKCk6IGJvb2xlYW47XG4gIHNldEJnbVZvbHVtZSh2b2x1bWU6IG51bWJlcik6IHZvaWQ7XG4gIHNldFNmeFZvbHVtZSh2b2x1bWU6IG51bWJlcik6IHZvaWQ7XG4gIC8qKiBTdG9wcyBhdWRpbywgcmVtb3ZlcyBnZXN0dXJlIGxpc3RlbmVycywgYW5kIGNsb3NlcyB0aGUgQXVkaW9Db250ZXh0LiAqL1xuICBkaXNwb3NlKCk6IHZvaWQ7XG59XG5cbmZ1bmN0aW9uIGNsYW1wMDEodjogbnVtYmVyKTogbnVtYmVyIHtcbiAgcmV0dXJuIE51bWJlci5pc0Zpbml0ZSh2KSA/IE1hdGgubWluKDEsIE1hdGgubWF4KDAsIHYpKSA6IDA7XG59XG5cbmFzeW5jIGZ1bmN0aW9uIHJlYWRTYXZlZE11dGUoa2V5OiBzdHJpbmcpOiBQcm9taXNlPGJvb2xlYW4gfCBudWxsPiB7XG4gIGNvbnN0IHZhbCA9IGF3YWl0IGxvYWRTdGF0ZTxib29sZWFuIHwgbnVsbD4oa2V5LCBudWxsKTtcbiAgcmV0dXJuIHR5cGVvZiB2YWwgPT09ICdib29sZWFuJyA/IHZhbCA6IG51bGw7XG59XG5cbmZ1bmN0aW9uIHdyaXRlU2F2ZWRNdXRlKGtleTogc3RyaW5nLCBtdXRlZDogYm9vbGVhbik6IHZvaWQge1xuICB2b2lkIHNhdmVTdGF0ZShrZXksIG11dGVkKTtcbn1cblxuLyoqIENyZWF0ZXMgYW4gZW5naW5lLWFnbm9zdGljIFdlYiBBdWRpbyBtYW5hZ2VyIHdpdGggYXV0b21hdGljIGdlc3R1cmUgdW5sb2NrLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGNyZWF0ZUF1ZGlvKG9wdGlvbnM6IEF1ZGlvT3B0aW9ucyA9IHt9KTogQXVkaW9NYW5hZ2VyIHtcbiAgbGV0IGJnbVZvbHVtZSA9IGNsYW1wMDEob3B0aW9ucy5iZ21Wb2x1bWUgPz8gMC41KTtcbiAgbGV0IHNmeFZvbHVtZSA9IGNsYW1wMDEob3B0aW9ucy5zZnhWb2x1bWUgPz8gMC44KTtcbiAgbGV0IG11dGVkID0gQm9vbGVhbihvcHRpb25zLm11dGVkID8/IGZhbHNlKTtcbiAgY29uc3QgbXV0ZVN0b3JhZ2VLZXkgPSBvcHRpb25zLm11dGVTdG9yYWdlS2V5O1xuICBjb25zdCBkZWZhdWx0U2Z4TWluR2FwTXMgPSBNYXRoLm1heCgwLCBvcHRpb25zLmRlZmF1bHRTZnhNaW5HYXBNcyA/PyA0MCk7XG4gIGNvbnN0IG5vdyA9IG9wdGlvbnMubm93ID8/ICgoKSA9PiBwZXJmb3JtYW5jZS5ub3coKSk7XG5cbiAgbGV0IGN0eDogQXVkaW9Db250ZXh0IHwgbnVsbCA9IG51bGw7XG4gIGxldCBtYXN0ZXJHYWluOiBHYWluTm9kZSB8IG51bGwgPSBudWxsO1xuICBsZXQgYmdtR2FpbjogR2Fpbk5vZGUgfCBudWxsID0gbnVsbDtcbiAgbGV0IHNmeEdhaW46IEdhaW5Ob2RlIHwgbnVsbCA9IG51bGw7XG4gIGxldCBkaXNwb3NlZCA9IGZhbHNlO1xuICBsZXQgbXV0ZUV4cGxpY2l0bHlTZXQgPSBmYWxzZTtcblxuICBjb25zdCByYXdCeXRlcyA9IG5ldyBNYXA8c3RyaW5nLCBBcnJheUJ1ZmZlcj4oKTtcbiAgY29uc3QgZGVjb2RlZCA9IG5ldyBNYXA8c3RyaW5nLCBBdWRpb0J1ZmZlcj4oKTtcbiAgY29uc3QgcGVuZGluZ0xvYWRzID0gbmV3IE1hcDxzdHJpbmcsIFByb21pc2U8dm9pZD4+KCk7XG4gIGNvbnN0IHJlZ2lzdGVyZWRLZXlzID0gbmV3IFNldDxzdHJpbmc+KCk7XG4gIGNvbnN0IHBlbmRpbmdEZWNvZGVzID0gbmV3IE1hcDxzdHJpbmcsIFByb21pc2U8QXVkaW9CdWZmZXIgfCBudWxsPj4oKTtcbiAgY29uc3QgbGFzdFNmeEF0ID0gbmV3IE1hcDxzdHJpbmcsIG51bWJlcj4oKTtcblxuICBsZXQgY3VycmVudEJnbToge1xuICAgIGtleTogc3RyaW5nO1xuICAgIHNvdXJjZTogQXVkaW9CdWZmZXJTb3VyY2VOb2RlO1xuICAgIGdhaW46IEdhaW5Ob2RlO1xuICB9IHwgbnVsbCA9IG51bGw7XG4gIGxldCBwZW5kaW5nQmdtOiB7a2V5OiBzdHJpbmc7IG9wdHM6IEJnbVBsYXlPcHRpb25zfSB8IG51bGwgPSBudWxsO1xuICBsZXQgbG9hZGluZ0JnbUtleTogc3RyaW5nIHwgbnVsbCA9IG51bGw7XG4gIGxldCBiZ21HZW5lcmF0aW9uID0gMDtcblxuICBpZiAobXV0ZVN0b3JhZ2VLZXkpIHtcbiAgICB2b2lkIHJlYWRTYXZlZE11dGUobXV0ZVN0b3JhZ2VLZXkpLnRoZW4oKHNhdmVkKSA9PiB7XG4gICAgICBpZiAoIWRpc3Bvc2VkICYmICFtdXRlRXhwbGljaXRseVNldCAmJiBzYXZlZCAhPT0gbnVsbCkge1xuICAgICAgICBtdXRlZCA9IHNhdmVkO1xuICAgICAgICBzeW5jR2FpbnMoKTtcbiAgICAgIH1cbiAgICB9KTtcbiAgfVxuXG4gIGZ1bmN0aW9uIHN5bmNHYWlucygpOiB2b2lkIHtcbiAgICBpZiAobWFzdGVyR2FpbikgbWFzdGVyR2Fpbi5nYWluLnZhbHVlID0gbXV0ZWQgPyAwIDogMTtcbiAgICBpZiAoYmdtR2FpbikgYmdtR2Fpbi5nYWluLnZhbHVlID0gYmdtVm9sdW1lO1xuICAgIGlmIChzZnhHYWluKSBzZnhHYWluLmdhaW4udmFsdWUgPSBzZnhWb2x1bWU7XG4gIH1cblxuICBmdW5jdGlvbiBlbnN1cmVDb250ZXh0KCk6IEF1ZGlvQ29udGV4dCB8IG51bGwge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgaWYgKGN0eCkgcmV0dXJuIGN0eDtcbiAgICBjb25zdCBjdG9yID1cbiAgICAgIG9wdGlvbnMuY3JlYXRlQ29udGV4dCA/P1xuICAgICAgKCgpID0+IHtcbiAgICAgICAgY29uc3QgQXVkaW9DdHggPVxuICAgICAgICAgIGdsb2JhbFRoaXMuQXVkaW9Db250ZXh0ID8/XG4gICAgICAgICAgKGdsb2JhbFRoaXMgYXMge3dlYmtpdEF1ZGlvQ29udGV4dD86IHR5cGVvZiBBdWRpb0NvbnRleHR9KVxuICAgICAgICAgICAgLndlYmtpdEF1ZGlvQ29udGV4dDtcbiAgICAgICAgaWYgKCFBdWRpb0N0eCkgdGhyb3cgbmV3IEVycm9yKCdBdWRpb0NvbnRleHQgdW5hdmFpbGFibGUnKTtcbiAgICAgICAgcmV0dXJuIG5ldyBBdWRpb0N0eCgpO1xuICAgICAgfSk7XG4gICAgdHJ5IHtcbiAgICAgIGN0eCA9IGN0b3IoKTtcbiAgICAgIG1hc3RlckdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgYmdtR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBzZnhHYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIGJnbUdhaW4uY29ubmVjdChtYXN0ZXJHYWluKTtcbiAgICAgIHNmeEdhaW4uY29ubmVjdChtYXN0ZXJHYWluKTtcbiAgICAgIG1hc3RlckdhaW4uY29ubmVjdChjdHguZGVzdGluYXRpb24pO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgICByZXR1cm4gY3R4O1xuICAgIH0gY2F0Y2gge1xuICAgICAgY3R4ID0gbnVsbDtcbiAgICAgIHJldHVybiBudWxsO1xuICAgIH1cbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIGZldGNoQnl0ZXModXJsOiBzdHJpbmcgfCBVUkwpOiBQcm9taXNlPEFycmF5QnVmZmVyIHwgbnVsbD4ge1xuICAgIHRyeSB7XG4gICAgICAvLyBQbGFpbiBzdHJpbmcgZmV0Y2goKSB3b3JrcyBpbnNpZGUgdGhlIGJsb2I6IHByZXZpZXcgaWZyYW1lIGJyaWRnZS5cbiAgICAgIGNvbnN0IHJlcyA9IGF3YWl0IGZldGNoKFN0cmluZyh1cmwpKTtcbiAgICAgIGlmICghcmVzLm9rKSByZXR1cm4gbnVsbDtcbiAgICAgIHJldHVybiBhd2FpdCByZXMuYXJyYXlCdWZmZXIoKTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIHJldHVybiBudWxsO1xuICAgIH1cbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIHJlc29sdmVCdWZmZXIoa2V5T3JVcmw6IHN0cmluZyk6IFByb21pc2U8QXVkaW9CdWZmZXIgfCBudWxsPiB7XG4gICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICBjb25zdCBjYWNoZWQgPSBkZWNvZGVkLmdldChrZXlPclVybCk7XG4gICAgaWYgKGNhY2hlZCkgcmV0dXJuIGNhY2hlZDtcbiAgICBjb25zdCBpbmZsaWdodCA9IHBlbmRpbmdEZWNvZGVzLmdldChrZXlPclVybCk7XG4gICAgaWYgKGluZmxpZ2h0KSByZXR1cm4gaW5mbGlnaHQ7XG5cbiAgICBjb25zdCB0YXNrID0gKGFzeW5jICgpID0+IHtcbiAgICAgIHRyeSB7XG4gICAgICAgIGNvbnN0IHBlbmRpbmdMb2FkID0gcGVuZGluZ0xvYWRzLmdldChrZXlPclVybCk7XG4gICAgICAgIGlmIChwZW5kaW5nTG9hZCkge1xuICAgICAgICAgIGF3YWl0IHBlbmRpbmdMb2FkO1xuICAgICAgICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgICAgICAgY29uc3QgYWZ0ZXJMb2FkID0gZGVjb2RlZC5nZXQoa2V5T3JVcmwpO1xuICAgICAgICAgIGlmIChhZnRlckxvYWQpIHJldHVybiBhZnRlckxvYWQ7XG4gICAgICAgIH1cbiAgICAgICAgY29uc3QgYXVkaW9DdHggPSBlbnN1cmVDb250ZXh0KCk7XG4gICAgICAgIGlmICghYXVkaW9DdHgpIHJldHVybiBudWxsO1xuICAgICAgICBsZXQgYnl0ZXMgPSByYXdCeXRlcy5nZXQoa2V5T3JVcmwpO1xuICAgICAgICBpZiAoIWJ5dGVzKSB7XG4gICAgICAgICAgaWYgKHJlZ2lzdGVyZWRLZXlzLmhhcyhrZXlPclVybCkpIHJldHVybiBudWxsO1xuICAgICAgICAgIGNvbnN0IGZldGNoZWQgPSBhd2FpdCBmZXRjaEJ5dGVzKGtleU9yVXJsKTtcbiAgICAgICAgICBpZiAoIWZldGNoZWQgfHwgZGlzcG9zZWQpIHJldHVybiBudWxsO1xuICAgICAgICAgIGJ5dGVzID0gZmV0Y2hlZDtcbiAgICAgICAgfVxuICAgICAgICAvLyBTbGljZSBzbyBkZWNvZGVBdWRpb0RhdGEgZGV0YWNoaW5nIHRoZSBidWZmZXIgZG9lcyBub3QgY29ycnVwdCBjYWNoZS5cbiAgICAgICAgY29uc3QgYnVmID0gYXdhaXQgYXVkaW9DdHguZGVjb2RlQXVkaW9EYXRhKGJ5dGVzLnNsaWNlKDApKTtcbiAgICAgICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICAgICAgcmF3Qnl0ZXMuZGVsZXRlKGtleU9yVXJsKTtcbiAgICAgICAgZGVjb2RlZC5zZXQoa2V5T3JVcmwsIGJ1Zik7XG4gICAgICAgIHJldHVybiBidWY7XG4gICAgICB9IGNhdGNoIHtcbiAgICAgICAgcmF3Qnl0ZXMuZGVsZXRlKGtleU9yVXJsKTtcbiAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICB9IGZpbmFsbHkge1xuICAgICAgICBwZW5kaW5nRGVjb2Rlcy5kZWxldGUoa2V5T3JVcmwpO1xuICAgICAgfVxuICAgIH0pKCk7XG4gICAgcGVuZGluZ0RlY29kZXMuc2V0KGtleU9yVXJsLCB0YXNrKTtcbiAgICByZXR1cm4gdGFzaztcbiAgfVxuXG4gIGZ1bmN0aW9uIHN0b3BCZ20oZmFkZU1zID0gMCk6IHZvaWQge1xuICAgIGJnbUdlbmVyYXRpb24rKztcbiAgICBwZW5kaW5nQmdtID0gbnVsbDtcbiAgICBsb2FkaW5nQmdtS2V5ID0gbnVsbDtcbiAgICBpZiAoIWN1cnJlbnRCZ20pIHJldHVybjtcbiAgICBjb25zdCBhY3RpdmUgPSBjdXJyZW50QmdtO1xuICAgIGN1cnJlbnRCZ20gPSBudWxsO1xuICAgIHRyeSB7XG4gICAgICBpZiAoZmFkZU1zID4gMCAmJiBjdHggJiYgYWN0aXZlLmdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSkge1xuICAgICAgICBjb25zdCB0ID0gY3R4LmN1cnJlbnRUaW1lO1xuICAgICAgICBhY3RpdmUuZ2Fpbi5nYWluLmNhbmNlbFNjaGVkdWxlZFZhbHVlcz8uKHQpO1xuICAgICAgICBhY3RpdmUuZ2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lPy4oYWN0aXZlLmdhaW4uZ2Fpbi52YWx1ZSwgdCk7XG4gICAgICAgIGFjdGl2ZS5nYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUoMCwgdCArIGZhZGVNcyAvIDEwMDApO1xuICAgICAgICBhY3RpdmUuc291cmNlLnN0b3AodCArIGZhZGVNcyAvIDEwMDApO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgYWN0aXZlLnNvdXJjZS5zdG9wKCk7XG4gICAgICB9XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBTb3VyY2UgbWF5IGFscmVhZHkgaGF2ZSBlbmRlZC5cbiAgICB9XG4gIH1cblxuICBmdW5jdGlvbiBzdGFydEJnbU5vdyhrZXk6IHN0cmluZywgb3B0czogQmdtUGxheU9wdGlvbnMsIGdlbjogbnVtYmVyKTogdm9pZCB7XG4gICAgbG9hZGluZ0JnbUtleSA9IGtleTtcbiAgICB2b2lkIHJlc29sdmVCdWZmZXIoa2V5KS50aGVuKChidWZmZXIpID0+IHtcbiAgICAgIGlmIChnZW4gPT09IGJnbUdlbmVyYXRpb24gJiYgbG9hZGluZ0JnbUtleSA9PT0ga2V5KSB7XG4gICAgICAgIGxvYWRpbmdCZ21LZXkgPSBudWxsO1xuICAgICAgfVxuICAgICAgaWYgKGRpc3Bvc2VkIHx8IGdlbiAhPT0gYmdtR2VuZXJhdGlvbiB8fCAhYnVmZmVyIHx8ICFjdHggfHwgIWJnbUdhaW4pIHtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuICAgICAgaWYgKGN0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcpIHtcbiAgICAgICAgcGVuZGluZ0JnbSA9IHtrZXksIG9wdHN9O1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgICBjb25zdCBzb3VyY2UgPSBjdHguY3JlYXRlQnVmZmVyU291cmNlKCk7XG4gICAgICBjb25zdCBnYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIGNvbnN0IHRhcmdldFZvbCA9IGNsYW1wMDEob3B0cy52b2x1bWUgPz8gMSk7XG4gICAgICBzb3VyY2UuYnVmZmVyID0gYnVmZmVyO1xuICAgICAgc291cmNlLmxvb3AgPSBvcHRzLmxvb3AgPz8gdHJ1ZTtcbiAgICAgIHNvdXJjZS5jb25uZWN0KGdhaW4pO1xuICAgICAgZ2Fpbi5jb25uZWN0KGJnbUdhaW4pO1xuICAgICAgY29uc3QgZmFkZU1zID0gTWF0aC5tYXgoMCwgb3B0cy5mYWRlTXMgPz8gMCk7XG4gICAgICBpZiAoZmFkZU1zID4gMCAmJiBnYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUpIHtcbiAgICAgICAgY29uc3QgdCA9IGN0eC5jdXJyZW50VGltZTtcbiAgICAgICAgZ2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lPy4oMCwgdCk7XG4gICAgICAgIGdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSh0YXJnZXRWb2wsIHQgKyBmYWRlTXMgLyAxMDAwKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGdhaW4uZ2Fpbi52YWx1ZSA9IHRhcmdldFZvbDtcbiAgICAgIH1cbiAgICAgIHNvdXJjZS5vbmVuZGVkID0gKCkgPT4ge1xuICAgICAgICBpZiAoY3VycmVudEJnbT8uc291cmNlID09PSBzb3VyY2UpIHtcbiAgICAgICAgICBjdXJyZW50QmdtID0gbnVsbDtcbiAgICAgICAgfVxuICAgICAgfTtcbiAgICAgIHNvdXJjZS5zdGFydCgpO1xuICAgICAgY3VycmVudEJnbSA9IHtrZXksIHNvdXJjZSwgZ2Fpbn07XG4gICAgfSk7XG4gIH1cblxuICBmdW5jdGlvbiBwbGF5QmdtKGtleU9yVXJsOiBzdHJpbmcsIG9wdHM6IEJnbVBsYXlPcHRpb25zID0ge30pOiB2b2lkIHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybjtcbiAgICBpZiAoY3VycmVudEJnbT8ua2V5ID09PSBrZXlPclVybCB8fCBsb2FkaW5nQmdtS2V5ID09PSBrZXlPclVybCkgcmV0dXJuO1xuICAgIHN0b3BCZ20ob3B0cy5mYWRlTXMgPz8gMCk7XG4gICAgY29uc3QgZ2VuID0gKytiZ21HZW5lcmF0aW9uO1xuICAgIGNvbnN0IGF1ZGlvQ3R4ID0gZW5zdXJlQ29udGV4dCgpO1xuICAgIGlmICghYXVkaW9DdHggfHwgYXVkaW9DdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnKSB7XG4gICAgICBwZW5kaW5nQmdtID0ge2tleToga2V5T3JVcmwsIG9wdHN9O1xuICAgICAgcmV0dXJuO1xuICAgIH1cbiAgICBzdGFydEJnbU5vdyhrZXlPclVybCwgb3B0cywgZ2VuKTtcbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIHVubG9jaygpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybjtcbiAgICBjb25zdCBhdWRpb0N0eCA9IGVuc3VyZUNvbnRleHQoKTtcbiAgICBpZiAoIWF1ZGlvQ3R4KSByZXR1cm47XG4gICAgaWYgKGF1ZGlvQ3R4LnN0YXRlID09PSAnc3VzcGVuZGVkJykge1xuICAgICAgdHJ5IHtcbiAgICAgICAgYXdhaXQgYXVkaW9DdHgucmVzdW1lKCk7XG4gICAgICB9IGNhdGNoIHtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAoYXVkaW9DdHguc3RhdGUgPT09ICdydW5uaW5nJykge1xuICAgICAgYWJvcnQuYWJvcnQoKTtcbiAgICAgIGlmIChwZW5kaW5nQmdtICYmICFkaXNwb3NlZCkge1xuICAgICAgICBjb25zdCB7a2V5LCBvcHRzfSA9IHBlbmRpbmdCZ207XG4gICAgICAgIHBlbmRpbmdCZ20gPSBudWxsO1xuICAgICAgICBzdGFydEJnbU5vdyhrZXksIG9wdHMsIGJnbUdlbmVyYXRpb24pO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIGNvbnN0IGFib3J0ID0gbmV3IEFib3J0Q29udHJvbGxlcigpO1xuICBjb25zdCB3aW4gPSAoZ2xvYmFsVGhpcyBhcyB7d2luZG93PzogV2luZG93fSkud2luZG93O1xuICBpZiAod2luPy5hZGRFdmVudExpc3RlbmVyKSB7XG4gICAgY29uc3Qgb25HZXN0dXJlID0gKCkgPT4ge1xuICAgICAgdm9pZCB1bmxvY2soKTtcbiAgICB9O1xuICAgIHdpbi5hZGRFdmVudExpc3RlbmVyKCdwb2ludGVyZG93bicsIG9uR2VzdHVyZSwge3NpZ25hbDogYWJvcnQuc2lnbmFsfSk7XG4gICAgd2luLmFkZEV2ZW50TGlzdGVuZXIoJ2tleWRvd24nLCBvbkdlc3R1cmUsIHtzaWduYWw6IGFib3J0LnNpZ25hbH0pO1xuICB9XG5cbiAgcmV0dXJuIHtcbiAgICBnZXQgY29udGV4dCgpIHtcbiAgICAgIHJldHVybiBjdHg7XG4gICAgfSxcbiAgICBnZXQgYmdtR2FpbigpIHtcbiAgICAgIHJldHVybiBiZ21HYWluO1xuICAgIH0sXG4gICAgZ2V0IHNmeEdhaW4oKSB7XG4gICAgICByZXR1cm4gc2Z4R2FpbjtcbiAgICB9LFxuICAgIHVubG9jayxcbiAgICBhc3luYyBsb2FkKHRyYWNrcykge1xuICAgICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4ge2xvYWRlZDogW10sIGZhaWxlZDogT2JqZWN0LmtleXModHJhY2tzKX07XG4gICAgICBjb25zdCBsb2FkZWQ6IHN0cmluZ1tdID0gW107XG4gICAgICBjb25zdCBmYWlsZWQ6IHN0cmluZ1tdID0gW107XG4gICAgICBhd2FpdCBQcm9taXNlLmFsbChcbiAgICAgICAgT2JqZWN0LmVudHJpZXModHJhY2tzKS5tYXAoKFtrZXksIHVybF0pID0+IHtcbiAgICAgICAgICByZWdpc3RlcmVkS2V5cy5hZGQoa2V5KTtcbiAgICAgICAgICBjb25zdCB0YXNrID0gKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgIGNvbnN0IGJ5dGVzID0gYXdhaXQgZmV0Y2hCeXRlcyh1cmwpO1xuICAgICAgICAgICAgaWYgKCFieXRlcyB8fCBkaXNwb3NlZCkge1xuICAgICAgICAgICAgICBmYWlsZWQucHVzaChrZXkpO1xuICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBpZiAoY3R4KSB7XG4gICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgY29uc3QgYnVmID0gYXdhaXQgY3R4LmRlY29kZUF1ZGlvRGF0YShieXRlcy5zbGljZSgwKSk7XG4gICAgICAgICAgICAgICAgaWYgKGRpc3Bvc2VkKSB7XG4gICAgICAgICAgICAgICAgICBmYWlsZWQucHVzaChrZXkpO1xuICAgICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBkZWNvZGVkLnNldChrZXksIGJ1Zik7XG4gICAgICAgICAgICAgICAgbG9hZGVkLnB1c2goa2V5KTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgICAgICAgIGZhaWxlZC5wdXNoKGtleSk7XG4gICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByYXdCeXRlcy5zZXQoa2V5LCBieXRlcyk7XG4gICAgICAgICAgICBsb2FkZWQucHVzaChrZXkpO1xuICAgICAgICAgIH0pKCk7XG4gICAgICAgICAgY29uc3QgdHJhY2tlZCA9IHRhc2suZmluYWxseSgoKSA9PiB7XG4gICAgICAgICAgICBpZiAocGVuZGluZ0xvYWRzLmdldChrZXkpID09PSB0cmFja2VkKSB7XG4gICAgICAgICAgICAgIHBlbmRpbmdMb2Fkcy5kZWxldGUoa2V5KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICB9KTtcbiAgICAgICAgICBwZW5kaW5nTG9hZHMuc2V0KGtleSwgdHJhY2tlZCk7XG4gICAgICAgICAgcmV0dXJuIHRyYWNrZWQ7XG4gICAgICAgIH0pLFxuICAgICAgKTtcbiAgICAgIHJldHVybiB7bG9hZGVkLCBmYWlsZWR9O1xuICAgIH0sXG4gICAgcGxheUJnbSxcbiAgICBzdG9wQmdtLFxuICAgIHBsYXlTZngoa2V5T3JVcmwsIG9wdHMgPSB7fSkge1xuICAgICAgaWYgKGRpc3Bvc2VkIHx8IG11dGVkKSByZXR1cm47XG4gICAgICBjb25zdCBhdWRpb0N0eCA9IGVuc3VyZUNvbnRleHQoKTtcbiAgICAgIGlmICghYXVkaW9DdHggfHwgYXVkaW9DdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnIHx8ICFzZnhHYWluKSByZXR1cm47XG4gICAgICBjb25zdCBtaW5HYXAgPSBvcHRzLm1pbkdhcE1zID8/IGRlZmF1bHRTZnhNaW5HYXBNcztcbiAgICAgIGNvbnN0IHQgPSBub3coKTtcbiAgICAgIGNvbnN0IHByZXYgPSBsYXN0U2Z4QXQuZ2V0KGtleU9yVXJsKTtcbiAgICAgIGlmIChtaW5HYXAgPiAwICYmIHByZXYgIT09IHVuZGVmaW5lZCAmJiB0IC0gcHJldiA8IG1pbkdhcCkgcmV0dXJuO1xuICAgICAgbGFzdFNmeEF0LnNldChrZXlPclVybCwgdCk7XG5cbiAgICAgIHZvaWQgcmVzb2x2ZUJ1ZmZlcihrZXlPclVybCkudGhlbigoYnVmZmVyKSA9PiB7XG4gICAgICAgIGlmIChkaXNwb3NlZCB8fCBtdXRlZCB8fCAhYnVmZmVyIHx8ICFjdHggfHwgIXNmeEdhaW4pIHJldHVybjtcbiAgICAgICAgY29uc3Qgc291cmNlID0gY3R4LmNyZWF0ZUJ1ZmZlclNvdXJjZSgpO1xuICAgICAgICBjb25zdCBnYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgICAgc291cmNlLmJ1ZmZlciA9IGJ1ZmZlcjtcbiAgICAgICAgY29uc3QgYmFzZVJhdGUgPSBvcHRzLnJhdGUgPz8gMTtcbiAgICAgICAgY29uc3Qgaml0dGVyID0gb3B0cy5qaXR0ZXIgPz8gMDtcbiAgICAgICAgaWYgKHNvdXJjZS5wbGF5YmFja1JhdGUpIHtcbiAgICAgICAgICBzb3VyY2UucGxheWJhY2tSYXRlLnZhbHVlID1cbiAgICAgICAgICAgIGppdHRlciA+IDBcbiAgICAgICAgICAgICAgPyBNYXRoLm1heCgwLjI1LCBiYXNlUmF0ZSArIChNYXRoLnJhbmRvbSgpICogMiAtIDEpICogaml0dGVyKVxuICAgICAgICAgICAgICA6IGJhc2VSYXRlO1xuICAgICAgICB9XG4gICAgICAgIGdhaW4uZ2Fpbi52YWx1ZSA9IGNsYW1wMDEob3B0cy52b2x1bWUgPz8gMSk7XG4gICAgICAgIHNvdXJjZS5jb25uZWN0KGdhaW4pO1xuICAgICAgICBnYWluLmNvbm5lY3Qoc2Z4R2Fpbik7XG4gICAgICAgIHNvdXJjZS5zdGFydCgpO1xuICAgICAgfSk7XG4gICAgfSxcbiAgICBzZXRNdXRlZChuZXh0KSB7XG4gICAgICBtdXRlRXhwbGljaXRseVNldCA9IHRydWU7XG4gICAgICBtdXRlZCA9IEJvb2xlYW4obmV4dCk7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICAgIGlmIChtdXRlU3RvcmFnZUtleSkgd3JpdGVTYXZlZE11dGUobXV0ZVN0b3JhZ2VLZXksIG11dGVkKTtcbiAgICB9LFxuICAgIHRvZ2dsZU11dGUoKSB7XG4gICAgICBtdXRlRXhwbGljaXRseVNldCA9IHRydWU7XG4gICAgICBtdXRlZCA9ICFtdXRlZDtcbiAgICAgIHN5bmNHYWlucygpO1xuICAgICAgaWYgKG11dGVTdG9yYWdlS2V5KSB3cml0ZVNhdmVkTXV0ZShtdXRlU3RvcmFnZUtleSwgbXV0ZWQpO1xuICAgICAgcmV0dXJuIG11dGVkO1xuICAgIH0sXG4gICAgaXNNdXRlZDogKCkgPT4gbXV0ZWQsXG4gICAgc2V0QmdtVm9sdW1lKHZvbHVtZSkge1xuICAgICAgYmdtVm9sdW1lID0gY2xhbXAwMSh2b2x1bWUpO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgfSxcbiAgICBzZXRTZnhWb2x1bWUodm9sdW1lKSB7XG4gICAgICBzZnhWb2x1bWUgPSBjbGFtcDAxKHZvbHVtZSk7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICB9LFxuICAgIGRpc3Bvc2UoKSB7XG4gICAgICBkaXNwb3NlZCA9IHRydWU7XG4gICAgICBzdG9wQmdtKCk7XG4gICAgICBhYm9ydC5hYm9ydCgpO1xuICAgICAgY29uc3QgdG9DbG9zZSA9IGN0eDtcbiAgICAgIGN0eCA9IG51bGw7XG4gICAgICBtYXN0ZXJHYWluID0gbnVsbDtcbiAgICAgIGJnbUdhaW4gPSBudWxsO1xuICAgICAgc2Z4R2FpbiA9IG51bGw7XG4gICAgICB2b2lkIHRvQ2xvc2U/LmNsb3NlPy4oKS5jYXRjaCgoKSA9PiB7fSk7XG4gICAgfSxcbiAgfTtcbn1cbiIsICJpbXBvcnQgeyBjcmVhdGVBdWRpbywgQXVkaW9NYW5hZ2VyIH0gZnJvbSAnQHBpbGxvd2ZvcnQvd2ViLWtpdC9hdWRpbyc7XG5cbmNvbnN0IFRSQUNLUzogUmVjb3JkPHN0cmluZywgc3RyaW5nPiA9IHtcbiAgYmdtOiAnYXNzZXRzL2F1ZGlvL2JnbV9jaGVja3BvaW50Lm1wMycsXG4gIHBhcGVyOiAnYXNzZXRzL2F1ZGlvL3NmeF9wYXBlci53YXYnLFxuICBzdGFtcDogJ2Fzc2V0cy9hdWRpby9zZnhfc3RhbXAud2F2JyxcbiAgYmFycmllcjogJ2Fzc2V0cy9hdWRpby9zZnhfYmFycmllci53YXYnLFxuICBhcHByb3ZlOiAnYXNzZXRzL2F1ZGlvL3NmeF9hcHByb3ZlLndhdicsXG4gIGRlbnk6ICdhc3NldHMvYXVkaW8vc2Z4X2Rlbnkud2F2JyxcbiAgZXJyb3I6ICdhc3NldHMvYXVkaW8vc2Z4X2Vycm9yLndhdicsXG4gIHRpY2s6ICdhc3NldHMvYXVkaW8vc2Z4X3RpY2sud2F2JyxcbiAgbGVuczogJ2Fzc2V0cy9hdWRpby9zZnhfbGVucy53YXYnLFxuICBzaGlmdF9lbmQ6ICdhc3NldHMvYXVkaW8vc2Z4X3NoaWZ0X2VuZC53YXYnLFxufTtcblxuZXhwb3J0IGNsYXNzIEF1ZGlvQ29udHJvbGxlciB7XG4gIHByaXZhdGUgbWdyOiBBdWRpb01hbmFnZXI7XG4gIHByaXZhdGUgbG9hZGVkID0gZmFsc2U7XG4gIHByaXZhdGUgYmdtUGxheWluZyA9IGZhbHNlO1xuXG4gIGNvbnN0cnVjdG9yKCkge1xuICAgIHRoaXMubWdyID0gY3JlYXRlQXVkaW8oe1xuICAgICAgYmdtVm9sdW1lOiAwLjM4LFxuICAgICAgc2Z4Vm9sdW1lOiAwLjc4LFxuICAgICAgbXV0ZVN0b3JhZ2VLZXk6ICdrcHAwN19tdXRlZCcsXG4gICAgICBkZWZhdWx0U2Z4TWluR2FwTXM6IDQ1LFxuICAgIH0pO1xuICB9XG5cbiAgcHVibGljIGFzeW5jIHByZWxvYWQoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgaWYgKHRoaXMubG9hZGVkKSByZXR1cm47XG4gICAgYXdhaXQgdGhpcy5tZ3IubG9hZChUUkFDS1MpO1xuICAgIHRoaXMubG9hZGVkID0gdHJ1ZTtcbiAgfVxuXG4gIHB1YmxpYyB1bmxvY2tBbmRTdGFydEJnbSgpOiB2b2lkIHtcbiAgICB0aGlzLm1nci51bmxvY2soKTtcbiAgICBpZiAoIXRoaXMuYmdtUGxheWluZykge1xuICAgICAgdGhpcy5iZ21QbGF5aW5nID0gdHJ1ZTtcbiAgICAgIHRoaXMubWdyLnBsYXlCZ20oJ2JnbScsIHsgbG9vcDogdHJ1ZSwgdm9sdW1lOiAwLjQyLCBmYWRlTXM6IDYwMCB9KTtcbiAgICB9XG4gIH1cblxuICBwdWJsaWMgdG9nZ2xlTXV0ZSgpOiBib29sZWFuIHtcbiAgICB0aGlzLm1nci51bmxvY2soKTtcbiAgICBjb25zdCBtdXRlZCA9IHRoaXMubWdyLnRvZ2dsZU11dGUoKTtcbiAgICByZXR1cm4gbXV0ZWQ7XG4gIH1cblxuICBwdWJsaWMgaXNNdXRlZCgpOiBib29sZWFuIHtcbiAgICByZXR1cm4gdGhpcy5tZ3IuaXNNdXRlZCgpO1xuICB9XG5cbiAgcHVibGljIHBsYXlQYXBlcigpOiB2b2lkIHtcbiAgICB0aGlzLm1nci5wbGF5U2Z4KCdwYXBlcicsIHsgdm9sdW1lOiAwLjY1LCBqaXR0ZXI6IDAuMDggfSk7XG4gIH1cblxuICBwdWJsaWMgcGxheVN0YW1wKCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ3N0YW1wJywgeyB2b2x1bWU6IDAuOSwgaml0dGVyOiAwLjA1IH0pO1xuICB9XG5cbiAgcHVibGljIHBsYXlCYXJyaWVyKCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ2JhcnJpZXInLCB7IHZvbHVtZTogMC43Miwgaml0dGVyOiAwLjA0IH0pO1xuICB9XG5cbiAgcHVibGljIHBsYXlBcHByb3ZlKCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ2FwcHJvdmUnLCB7IHZvbHVtZTogMC41NSB9KTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5RGVueSgpOiB2b2lkIHtcbiAgICB0aGlzLm1nci5wbGF5U2Z4KCdkZW55JywgeyB2b2x1bWU6IDAuNjUgfSk7XG4gIH1cblxuICBwdWJsaWMgcGxheUVycm9yKCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ2Vycm9yJywgeyB2b2x1bWU6IDAuOCB9KTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5VGljaygpOiB2b2lkIHtcbiAgICB0aGlzLm1nci5wbGF5U2Z4KCd0aWNrJywgeyB2b2x1bWU6IDAuNjIsIG1pbkdhcE1zOiAxMjAgfSk7XG4gIH1cblxuICBwdWJsaWMgcGxheUxlbnMoKTogdm9pZCB7XG4gICAgdGhpcy5tZ3IucGxheVNmeCgnbGVucycsIHsgdm9sdW1lOiAwLjM1LCBqaXR0ZXI6IDAuMTIsIG1pbkdhcE1zOiA5MCB9KTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5U2hpZnRFbmQoKTogdm9pZCB7XG4gICAgdGhpcy5tZ3IucGxheVNmeCgnc2hpZnRfZW5kJywgeyB2b2x1bWU6IDAuODUgfSk7XG4gIH1cbn1cbiIsICJpbXBvcnQge1xuICBTZWFsVmFyaWFudCxcbiAgU2hpZnREYXRlLFxuICBTaGlmdFJhbmssXG4gIFNoaWZ0UnVsZXMsXG4gIFNoaWZ0U3RhdHMsXG4gIFRyYXZlbGVyQ2FzZSxcbiAgVmVoaWNsZUtpbmQsXG4gIFZpb2xhdGlvblR5cGUsXG59IGZyb20gJy4vdHlwZXMnO1xuXG5leHBvcnQgY29uc3QgU0hJRlRfRFVSQVRJT05fU0VDT05EUyA9IDE4MDtcblxuY29uc3QgRU5UUllfQ09ERVMgPSBbJ1x1MDQxM1x1MDQyMC0wNycsICdcdTA0MjFcdTA0MTItMTQnLCAnXHUwNDFBXHUwNDFDLTA5JywgJ1x1MDQyMlx1MDQyMC0yMScsICdcdTA0MTFcdTA0MjAtMDUnLCAnXHUwNDIxXHUwNDFBLTEyJ107XG5cbmNvbnN0IFNISUZUX0RBVEVTOiBTaGlmdERhdGVbXSA9IFtcbiAgeyBkYXk6IDI3LCBtb250aDogMTIsIHllYXI6IDE5ODQgfSxcbiAgeyBkYXk6IDE0LCBtb250aDogMTEsIHllYXI6IDE5ODUgfSxcbiAgeyBkYXk6IDgsIG1vbnRoOiAyLCB5ZWFyOiAxOTg2IH0sXG4gIHsgZGF5OiAxOSwgbW9udGg6IDEwLCB5ZWFyOiAxOTg0IH0sXG4gIHsgZGF5OiAyMywgbW9udGg6IDEsIHllYXI6IDE5ODUgfSxcbl07XG5cbmNvbnN0IFZFSElDTEVfS0lORFM6IHsga2luZDogVmVoaWNsZUtpbmQ7IGxhYmVsOiBzdHJpbmcgfVtdID0gW1xuICB7IGtpbmQ6ICdrYW1heicsIGxhYmVsOiAnXHUwNDEyXHUwNDNFXHUwNDM1XHUwNDNEXHUwNDNEXHUwNDRCXHUwNDM5IFx1MDQxQVx1MDQzMFx1MDQzQ1x1MDQxMFx1MDQxNycgfSxcbiAgeyBraW5kOiAnYnRyJywgbGFiZWw6ICdcdTA0MTFcdTA0NDBcdTA0M0VcdTA0M0RcdTA0MzVcdTA0NDJcdTA0NDBcdTA0MzBcdTA0M0RcdTA0NDFcdTA0M0ZcdTA0M0VcdTA0NDBcdTA0NDJcdTA0NTFcdTA0NDAnIH0sXG4gIHsga2luZDogJ2FybW9yZWRfY2FyJywgbGFiZWw6ICdcdTA0MTFcdTA0NDBcdTA0M0VcdTA0M0RcdTA0MzVcdTA0MzJcdTA0MzhcdTA0M0EnIH0sXG4gIHsga2luZDogJ3VheicsIGxhYmVsOiAnXHUwNDEwXHUwNDQwXHUwNDNDXHUwNDM1XHUwNDM5XHUwNDQxXHUwNDNBXHUwNDM4XHUwNDM5IFx1MDQyM1x1MDQxMFx1MDQxNycgfSxcbiAgeyBraW5kOiAnZnVlbF90YW5rZXInLCBsYWJlbDogJ1x1MDQxMVx1MDQzNVx1MDQzRFx1MDQzN1x1MDQzRVx1MDQzMlx1MDQzRVx1MDQzNycgfSxcbiAgeyBraW5kOiAnY29tbWFuZF92YW4nLCBsYWJlbDogJ1x1MDQyOFx1MDQ0Mlx1MDQzMFx1MDQzMVx1MDQzRFx1MDQzRVx1MDQzOSBcdTA0NDRcdTA0NDNcdTA0NDBcdTA0MzNcdTA0M0VcdTA0M0QnIH0sXG4gIHsga2luZDogJ3RydWNrJywgbGFiZWw6ICdcdTA0MTNcdTA0NDBcdTA0NDNcdTA0MzdcdTA0M0VcdTA0MzJcdTA0MzhcdTA0M0EnIH0sXG4gIHsga2luZDogJ2plZXAnLCBsYWJlbDogJ1x1MDQxMlx1MDQzRFx1MDQzNVx1MDQzNFx1MDQzRVx1MDQ0MFx1MDQzRVx1MDQzNlx1MDQzRFx1MDQzOFx1MDQzQScgfSxcbiAgeyBraW5kOiAndmFuJywgbGFiZWw6ICdcdTA0MjRcdTA0NDNcdTA0NDBcdTA0MzNcdTA0M0VcdTA0M0QnIH0sXG4gIHsga2luZDogJ3NlZGFuJywgbGFiZWw6ICdcdTA0MjFcdTA0MzVcdTA0MzRcdTA0MzBcdTA0M0QnIH0sXG5dO1xuXG4vLyBNYXRjaGVzIHRoZSAxNiBwb3J0cmFpdHMgaW4gYXNzZXRzL3Nwcml0ZXMvcG9ydHJhaXRzXzR4NC5wbmcgKDQgY29scyB4IDQgcm93cyk6XG4vLyBSb3cgMDogMD1iZWFyZGVkIG1hbiB1c2hhbmthLCAxPXdvbWFuIGJlYW5pZSwgMj1vbGRlciBtYW4gZ2xhc3NlcywgMz15b3VuZyBtYW5cbi8vIFJvdyAxOiA0PXdvbWFuIGhlYWRzY2FyZiwgNT1tdXN0YWNoaW9lZCB0cnVja2VyLCA2PXBhbGUgbWFuIHRyZW5jaGNvYXQsIDc9b2xkZXIgd29tYW4gZ2xhc3Nlc1xuLy8gUm93IDI6IDg9YmVhcmRlZCBtYW4gZnVyIGNvbGxhciAmIHNjYXIsIDk9d29tYW4gYm9iICYgZ2xhc3NlcywgMTA9bWVjaGFuaWMgd2l0aCBnb2dnbGVzLCAxMT13b21hbiByZWQgYmVyZXQgJiBicmFpZFxuLy8gUm93IDM6IDEyPWdhdW50IG1hbiBhdmlhdG9yIGNhcCwgMTM9bXVzdGFjaGlvZWQgbWFuIGtuaXQgY2FwLCAxND1zaWx2ZXItaGFpcmVkIHdvbWFuIHBhcmthLCAxNT1ibG9uZGUgbWFuIG5vc2UgYmFuZC1haWRcbmNvbnN0IFBPUlRSQUlUX05BTUVTOiBzdHJpbmdbXVtdID0gW1xuICBbJ1x1MDQxMi4gXHUwNDE4LiBcdTA0MUFcdTA0MUVcdTA0MjBcdTA0MURcdTA0MTVcdTA0MTVcdTA0MTInLCAnXHUwNDE4LiBcdTA0MUYuIFx1MDQxN1x1MDQxMFx1MDQyNVx1MDQxMFx1MDQyMFx1MDQxRVx1MDQxMicsICdcdTA0MUMuIFx1MDQxMC4gXHUwNDExXHUwNDJCXHUwNDFBXHUwNDFFXHUwNDEyJ10sXG4gIFsnXHUwNDFELiBcdTA0MUYuIFx1MDQxMlx1MDQxRVx1MDQxQlx1MDQxQVx1MDQxRVx1MDQxMlx1MDQxMCcsICdcdTA0MTUuIFx1MDQyMS4gXHUwNDFDXHUwNDFFXHUwNDIwXHUwNDFFXHUwNDE3XHUwNDFFXHUwNDEyXHUwNDEwJywgJ1x1MDQyMi4gXHUwNDEyLiBcdTA0MUVcdTA0MjBcdTA0MUJcdTA0MUVcdTA0MTJcdTA0MTAnXSxcbiAgWydcdTA0MTAuIFx1MDQyMS4gXHUwNDEzXHUwNDIwXHUwNDFFXHUwNDFDXHUwNDFFXHUwNDEyJywgJ1x1MDQxMS4gXHUwNDFELiBcdTA0MUFcdTA0MjNcdTA0MTdcdTA0MURcdTA0MTVcdTA0MjZcdTA0MUVcdTA0MTInLCAnXHUwNDEzLiBcdTA0MUIuIFx1MDQyMVx1MDQxRVx1MDQyMFx1MDQxRVx1MDQxQVx1MDQxOFx1MDQxRCddLFxuICBbJ1x1MDQxNC4gXHUwNDFFLiBcdTA0MUFcdTA0MjBcdTA0MkJcdTA0MUJcdTA0MUVcdTA0MTInLCAnXHUwNDFBLiBcdTA0MjAuIFx1MDQyMVx1MDQxNVx1MDQxQ1x1MDQwMVx1MDQxRFx1MDQxRVx1MDQxMicsICdcdTA0MTAuIFx1MDQxMi4gXHUwNDIyXHUwNDE4XHUwNDIyXHUwNDFFXHUwNDEyJ10sXG4gIFsnXHUwNDE1LiBcdTA0MUMuIFx1MDQyMVx1MDQxRVx1MDQxQVx1MDQxRVx1MDQxQlx1MDQxRVx1MDQxMlx1MDQxMCcsICdcdTA0MUUuIFx1MDQxNC4gXHUwNDFGXHUwNDEwXHUwNDEyXHUwNDFCXHUwNDFFXHUwNDEyXHUwNDEwJywgJ1x1MDQxMi4gXHUwNDFBLiBcdTA0MThcdTA0MUJcdTA0MkNcdTA0MThcdTA0MURcdTA0MTAnXSxcbiAgWydcdTA0MUYuIFx1MDQyMi4gXHUwNDE2XHUwNDIzXHUwNDFBXHUwNDFFXHUwNDEyJywgJ1x1MDQxRC4gXHUwNDI0LiBcdTA0MUNcdTA0MTVcdTA0MTRcdTA0MTJcdTA0MTVcdTA0MTRcdTA0MTVcdTA0MTInLCAnXHUwNDIxLiBcdTA0MTUuIFx1MDQyMlx1MDQxMFx1MDQyMFx1MDQxMFx1MDQyMVx1MDQxRVx1MDQxMiddLFxuICBbJ1x1MDQyMS4gXHUwNDEyLiBcdTA0MUNcdTA0MUVcdTA0MjBcdTA0MUVcdTA0MTdcdTA0MUVcdTA0MTInLCAnXHUwNDFCLiBcdTA0MTguIFx1MDQyNFx1MDQyMFx1MDQxRVx1MDQxQlx1MDQxRVx1MDQxMicsICdcdTA0MjAuIFx1MDQxMy4gXHUwNDEyXHUwNDFCXHUwNDEwXHUwNDIxXHUwNDFFXHUwNDEyJ10sXG4gIFsnXHUwNDFFLiBcdTA0MUIuIFx1MDQxMVx1MDQxNVx1MDQxQlx1MDQxRVx1MDQxMlx1MDQxMCcsICdcdTA0MTMuIFx1MDQxMC4gXHUwNDIxXHUwNDIyXHUwNDE1XHUwNDFGXHUwNDEwXHUwNDFEXHUwNDFFXHUwNDEyXHUwNDEwJywgJ1x1MDQxNy4gXHUwNDFDLiBcdTA0MUFcdTA0MUVcdTA0MTdcdTA0MUJcdTA0MUVcdTA0MTJcdTA0MTAnXSxcbiAgWydcdTA0MjQuIFx1MDQxRC4gXHUwNDE1XHUwNDEzXHUwNDFFXHUwNDIwXHUwNDFFXHUwNDEyJywgJ1x1MDQxNS4gXHUwNDEzLiBcdTA0MTRcdTA0MTBcdTA0MTJcdTA0MkJcdTA0MTRcdTA0MUVcdTA0MTInLCAnXHUwNDEyLiBcdTA0MjEuIFx1MDQxQ1x1MDQxMFx1MDQxQVx1MDQxMFx1MDQyMFx1MDQxRVx1MDQxMiddLFxuICBbJ1x1MDQxOC4gXHUwNDEwLiBcdTA0MURcdTA0MThcdTA0MUFcdTA0MThcdTA0MjJcdTA0MThcdTA0MURcdTA0MTAnLCAnXHUwNDFCLiBcdTA0MTIuIFx1MDQxM1x1MDQxRVx1MDQxQlx1MDQyM1x1MDQxMVx1MDQxNVx1MDQxMlx1MDQxMCcsICdcdTA0MUMuIFx1MDQxOC4gXHUwNDFBXHUwNDFFXHUwNDEyXHUwNDEwXHUwNDFCXHUwNDAxXHUwNDEyXHUwNDEwJ10sXG4gIFsnXHUwNDJFLiBcdTA0MUYuIFx1MDQyMVx1MDQxMFx1MDQxMlx1MDQxNVx1MDQxQlx1MDQyQ1x1MDQxNVx1MDQxMicsICdcdTA0MUUuIFx1MDQxRC4gXHUwNDExXHUwNDFFXHUwNDIwXHUwNDE4XHUwNDIxXHUwNDFFXHUwNDEyJywgJ1x1MDQxMC4gXHUwNDFDLiBcdTA0MUFcdTA0MTBcdTA0MjBcdTA0MUZcdTA0MUVcdTA0MTInXSxcbiAgWydcdTA0MTAuIFx1MDQxQS4gXHUwNDFEXHUwNDFFXHUwNDEyXHUwNDE4XHUwNDFBXHUwNDFFXHUwNDEyXHUwNDEwJywgJ1x1MDQxNC4gXHUwNDIxLiBcdTA0MjRcdTA0MTVcdTA0MTRcdTA0MUVcdTA0MjBcdTA0MUVcdTA0MTJcdTA0MTAnLCAnXHUwNDFBLiBcdTA0MTAuIFx1MDQxMlx1MDQxOFx1MDQxRFx1MDQxRVx1MDQxM1x1MDQyMFx1MDQxMFx1MDQxNFx1MDQxRVx1MDQxMlx1MDQxMCddLFxuICBbJ1x1MDQxMy4gXHUwNDEyLiBcdTA0MUZcdTA0MUVcdTA0MUJcdTA0MkZcdTA0MUFcdTA0MUVcdTA0MTInLCAnXHUwNDEyLiBcdTA0MTQuIFx1MDQxQVx1MDQxRVx1MDQxQ1x1MDQxMFx1MDQyMFx1MDQxRVx1MDQxMicsICdcdTA0MUQuIFx1MDQxNS4gXHUwNDFCXHUwNDE1XHUwNDExXHUwNDE1XHUwNDE0XHUwNDE1XHUwNDEyJ10sXG4gIFsnXHUwNDIxLiBcdTA0MUYuIFx1MDQxMFx1MDQxRFx1MDQyMlx1MDQxRVx1MDQxRFx1MDQxRVx1MDQxMicsICdcdTA0MjIuIFx1MDQxQy4gXHUwNDFFXHUwNDIxXHUwNDE4XHUwNDFGXHUwNDFFXHUwNDEyJywgJ1x1MDQyMC4gXHUwNDEyLiBcdTA0MUNcdTA0MTVcdTA0MUJcdTA0MkNcdTA0MURcdTA0MThcdTA0MUFcdTA0MUVcdTA0MTInXSxcbiAgWydcdTA0MjIuIFx1MDQxMy4gXHUwNDIwXHUwNDFFXHUwNDFDXHUwNDEwXHUwNDFEXHUwNDFFXHUwNDEyXHUwNDEwJywgJ1x1MDQxRC4gXHUwNDE4LiBcdTA0MTBcdTA0MUJcdTA0MTVcdTA0MUFcdTA0MjFcdTA0MTVcdTA0MTVcdTA0MTJcdTA0MTAnLCAnXHUwNDEyLiBcdTA0MjQuIFx1MDQxQVx1MDQxOFx1MDQyMVx1MDQxNVx1MDQxQlx1MDQwMVx1MDQxMlx1MDQxMCddLFxuICBbJ1x1MDQxQy4gXHUwNDE0LiBcdTA0MUFcdTA0MjNcdTA0MUJcdTA0MThcdTA0MUFcdTA0MUVcdTA0MTInLCAnXHUwNDEwLiBcdTA0MkUuIFx1MDQxMVx1MDQxMFx1MDQyMFx1MDQxMFx1MDQxRFx1MDQxRVx1MDQxMicsICdcdTA0MTguIFx1MDQxMi4gXHUwNDE0XHUwNDFDXHUwNDE4XHUwNDIyXHUwNDIwXHUwNDE4XHUwNDE1XHUwNDEyJ10sXG5dO1xuXG5jb25zdCBQTEFURV9MRVRURVJTID0gWydcdTA0MTAnLCAnXHUwNDEyJywgJ1x1MDQxNScsICdcdTA0MUEnLCAnXHUwNDFDJywgJ1x1MDQxRCcsICdcdTA0MUUnLCAnXHUwNDIwJywgJ1x1MDQyMScsICdcdTA0MjInLCAnXHUwNDIzJywgJ1x1MDQyNSddO1xuXG5mdW5jdGlvbiBwYWQyKG46IG51bWJlcik6IHN0cmluZyB7XG4gIHJldHVybiBuIDwgMTAgPyBgMCR7bn1gIDogYCR7bn1gO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gZm9ybWF0U2hpZnREYXRlKGQ6IFNoaWZ0RGF0ZSk6IHN0cmluZyB7XG4gIHJldHVybiBgJHtwYWQyKGQuZGF5KX0uJHtwYWQyKGQubW9udGgpfS4ke2QueWVhcn1gO1xufVxuXG5mdW5jdGlvbiBhZGREYXlzKGQ6IFNoaWZ0RGF0ZSwgZGVsdGFEYXlzOiBudW1iZXIpOiBTaGlmdERhdGUge1xuICBjb25zdCBkdCA9IG5ldyBEYXRlKERhdGUuVVRDKGQueWVhciwgZC5tb250aCAtIDEsIGQuZGF5KSk7XG4gIGR0LnNldFVUQ0RhdGUoZHQuZ2V0VVRDRGF0ZSgpICsgZGVsdGFEYXlzKTtcbiAgcmV0dXJuIHtcbiAgICBkYXk6IGR0LmdldFVUQ0RhdGUoKSxcbiAgICBtb250aDogZHQuZ2V0VVRDTW9udGgoKSArIDEsXG4gICAgeWVhcjogZHQuZ2V0VVRDRnVsbFllYXIoKSxcbiAgfTtcbn1cblxuZnVuY3Rpb24gcmFuZEludChtaW46IG51bWJlciwgbWF4OiBudW1iZXIpOiBudW1iZXIge1xuICByZXR1cm4gTWF0aC5mbG9vcihNYXRoLnJhbmRvbSgpICogKG1heCAtIG1pbiArIDEpKSArIG1pbjtcbn1cblxuZnVuY3Rpb24gcGljazxUPihhcnI6IHJlYWRvbmx5IFRbXSk6IFQge1xuICByZXR1cm4gYXJyW01hdGguZmxvb3IoTWF0aC5yYW5kb20oKSAqIGFyci5sZW5ndGgpXTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGdlbmVyYXRlU2hpZnRSdWxlcygpOiBTaGlmdFJ1bGVzIHtcbiAgY29uc3QgZGF0ZSA9IHBpY2soU0hJRlRfREFURVMpO1xuICBjb25zdCBlbnRyeUNvZGUgPSBwaWNrKEVOVFJZX0NPREVTKTtcbiAgcmV0dXJuIHtcbiAgICBkYXRlLFxuICAgIGRhdGVTdHI6IGZvcm1hdFNoaWZ0RGF0ZShkYXRlKSxcbiAgICBlbnRyeUNvZGUsXG4gICAgcG9zdE5hbWU6ICdcdTA0MUFcdTA0MUZcdTA0MUYtMDcgXHUwMEFCXHUwNDEzXHUwNDIwXHUwNDEwXHUwNDFEXHUwNDE4XHUwNDIyXHUwMEJCJyxcbiAgfTtcbn1cblxuZnVuY3Rpb24gZ2VuZXJhdGVQbGF0ZSgpOiBzdHJpbmcge1xuICBjb25zdCBsMSA9IHBpY2soUExBVEVfTEVUVEVSUyk7XG4gIGNvbnN0IGRpZ2l0cyA9IGAke3JhbmRJbnQoMSwgOSl9JHtyYW5kSW50KDAsIDkpfSR7cmFuZEludCgwLCA5KX1gO1xuICBjb25zdCBsMiA9IHBpY2soUExBVEVfTEVUVEVSUyk7XG4gIGNvbnN0IGwzID0gcGljayhQTEFURV9MRVRURVJTKTtcbiAgcmV0dXJuIGAke2wxfSAke2RpZ2l0c30gJHtsMn0ke2wzfWA7XG59XG5cbmZ1bmN0aW9uIG11dGF0ZVBsYXRlKHBsYXRlOiBzdHJpbmcpOiBzdHJpbmcge1xuICBjb25zdCBwYXJ0cyA9IHBsYXRlLnNwbGl0KCcgJyk7XG4gIGNvbnN0IGRpZ2l0cyA9IHBhcnRzWzFdO1xuICBjb25zdCBsZXR0ZXJzID0gcGFydHNbMl07XG4gIGNvbnN0IG1vZGUgPSByYW5kSW50KDAsIDIpO1xuICBpZiAobW9kZSA9PT0gMCkge1xuICAgIC8vIFN3YXAgdHdvIGRpZ2l0cyBvciBjaGFuZ2UgbGFzdCBkaWdpdFxuICAgIGNvbnN0IGQwID0gZGlnaXRzWzBdO1xuICAgIGNvbnN0IGQxID0gZGlnaXRzWzFdO1xuICAgIGNvbnN0IGQyID0gZGlnaXRzWzJdO1xuICAgIGNvbnN0IGFsdCA9IGQxICE9PSBkMiA/IGAke2QwfSR7ZDJ9JHtkMX1gIDogYCR7ZDB9JHtkMX0keyhOdW1iZXIoZDIpICsgMykgJSAxMH1gO1xuICAgIHJldHVybiBgJHtwYXJ0c1swXX0gJHthbHR9ICR7bGV0dGVyc31gO1xuICB9XG4gIGlmIChtb2RlID09PSAxKSB7XG4gICAgY29uc3Qgb3RoZXIgPSBQTEFURV9MRVRURVJTLmZpbHRlcigobCkgPT4gbCAhPT0gbGV0dGVyc1sxXSk7XG4gICAgcmV0dXJuIGAke3BhcnRzWzBdfSAke2RpZ2l0c30gJHtsZXR0ZXJzWzBdfSR7cGljayhvdGhlcil9YDtcbiAgfVxuICBjb25zdCBvdGhlckZpcnN0ID0gUExBVEVfTEVUVEVSUy5maWx0ZXIoKGwpID0+IGwgIT09IHBhcnRzWzBdKTtcbiAgcmV0dXJuIGAke3BpY2sob3RoZXJGaXJzdCl9ICR7ZGlnaXRzfSAke2xldHRlcnN9YDtcbn1cblxuZnVuY3Rpb24gbXV0YXRlRW50cnlDb2RlKHZhbGlkQ29kZTogc3RyaW5nKTogc3RyaW5nIHtcbiAgY29uc3QgW3ByZWZpeCwgbnVtU3RyXSA9IHZhbGlkQ29kZS5zcGxpdCgnLScpO1xuICBjb25zdCBudW0gPSBwYXJzZUludChudW1TdHIsIDEwKTtcbiAgY29uc3QgbW9kZSA9IHJhbmRJbnQoMCwgMSk7XG4gIGlmIChtb2RlID09PSAwKSB7XG4gICAgY29uc3Qgb2Zmc2V0cyA9IFstMywgLTIsIC0xLCAxLCAyLCAzXTtcbiAgICBjb25zdCBuZXdOdW0gPSBNYXRoLm1heCgxLCBNYXRoLm1pbig5OSwgbnVtICsgcGljayhvZmZzZXRzKSkpO1xuICAgIHJldHVybiBgJHtwcmVmaXh9LSR7cGFkMihuZXdOdW0pfWA7XG4gIH1cbiAgY29uc3Qgb3RoZXJDb2RlcyA9IEVOVFJZX0NPREVTLmZpbHRlcigoYykgPT4gYyAhPT0gdmFsaWRDb2RlKTtcbiAgcmV0dXJuIHBpY2sob3RoZXJDb2Rlcyk7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBnZW5lcmF0ZVRyYXZlbGVyQ2FzZShcbiAgY2FzZUluZGV4OiBudW1iZXIsXG4gIHJ1bGVzOiBTaGlmdFJ1bGVzLFxuICBleGNsdWRlUG9ydHJhaXRJbmRleCA9IC0xLFxuICBleGNsdWRlVmVoaWNsZUtpbmQ6IFZlaGljbGVLaW5kIHwgbnVsbCA9IG51bGxcbik6IFRyYXZlbGVyQ2FzZSB7XG4gIGNvbnN0IHZlaGljbGVQb29sID0gZXhjbHVkZVZlaGljbGVLaW5kXG4gICAgPyBWRUhJQ0xFX0tJTkRTLmZpbHRlcigodikgPT4gdi5raW5kICE9PSBleGNsdWRlVmVoaWNsZUtpbmQpXG4gICAgOiBWRUhJQ0xFX0tJTkRTO1xuICBjb25zdCB2ZWggPSBwaWNrKHZlaGljbGVQb29sKTtcbiAgY29uc3QgYWxsSW5kaWNlcyA9IFBPUlRSQUlUX05BTUVTLm1hcCgoXywgaSkgPT4gaSk7XG4gIGNvbnN0IGNhbmRpZGF0ZUluZGljZXMgPVxuICAgIGV4Y2x1ZGVQb3J0cmFpdEluZGV4ID49IDBcbiAgICAgID8gYWxsSW5kaWNlcy5maWx0ZXIoKGkpID0+IGkgIT09IGV4Y2x1ZGVQb3J0cmFpdEluZGV4KVxuICAgICAgOiBhbGxJbmRpY2VzO1xuICBjb25zdCBhY3R1YWxQb3J0cmFpdEluZGV4ID0gcGljayhjYW5kaWRhdGVJbmRpY2VzKTtcbiAgY29uc3QgZHJpdmVyTmFtZSA9IHBpY2soUE9SVFJBSVRfTkFNRVNbYWN0dWFsUG9ydHJhaXRJbmRleF0pO1xuICBjb25zdCBhY3R1YWxQbGF0ZSA9IGdlbmVyYXRlUGxhdGUoKTtcbiAgY29uc3Qgc2VyaWFsTnVtYmVyID0gYFx1MjExNiAke3JhbmRJbnQoMTAsIDk5KX0tJHtyYW5kSW50KDEwMDAsIDk5OTkpfWA7XG5cbiAgLy8gfjQ4JSB2YWxpZCwgfjUyJSB2aW9sYXRpb25cbiAgY29uc3QgaXNWaW9sYXRpb24gPSBNYXRoLnJhbmRvbSgpIDwgMC41MjtcbiAgbGV0IHZpb2xhdGlvbjogVmlvbGF0aW9uVHlwZSA9ICdub25lJztcbiAgbGV0IHZpb2xhdGlvblJlYXNvblJ1ID0gJyc7XG5cbiAgbGV0IGRvY1BsYXRlID0gYWN0dWFsUGxhdGU7XG4gIGxldCBkb2NQb3J0cmFpdEluZGV4ID0gYWN0dWFsUG9ydHJhaXRJbmRleDtcbiAgbGV0IGVudHJ5Q29kZSA9IHJ1bGVzLmVudHJ5Q29kZTtcbiAgbGV0IGV4cGlyeURhdGUgPSBhZGREYXlzKHJ1bGVzLmRhdGUsIHJhbmRJbnQoMTIsIDE4MCkpO1xuICBsZXQgc2VhbFZhcmlhbnQ6IFNlYWxWYXJpYW50ID0gJ3ZhbGlkJztcblxuICBpZiAoaXNWaW9sYXRpb24pIHtcbiAgICBjb25zdCBwb29sOiBWaW9sYXRpb25UeXBlW10gPSBbXG4gICAgICAnZXhwaXJlZCcsXG4gICAgICAnZm9yZ2VkX3NlYWwnLFxuICAgICAgJ3dyb25nX2NvZGUnLFxuICAgICAgJ3BsYXRlX21pc21hdGNoJyxcbiAgICAgICdwaG90b19taXNtYXRjaCcsXG4gICAgXTtcbiAgICB2aW9sYXRpb24gPSBwaWNrKHBvb2wpO1xuXG4gICAgLy8gU3VidGxldHkgcmFtcHMgdXAgc2xpZ2h0bHkgYWZ0ZXIgdGhlIGZpcnN0IDIgY2Fyc1xuICAgIGNvbnN0IGhhcmRlciA9IGNhc2VJbmRleCA+PSAzO1xuXG4gICAgc3dpdGNoICh2aW9sYXRpb24pIHtcbiAgICAgIGNhc2UgJ2V4cGlyZWQnOiB7XG4gICAgICAgIGNvbnN0IGRheXNBZ28gPSBoYXJkZXIgPyByYW5kSW50KDIsIDE4KSA6IHJhbmRJbnQoMjUsIDE2MCk7XG4gICAgICAgIGV4cGlyeURhdGUgPSBhZGREYXlzKHJ1bGVzLmRhdGUsIC1kYXlzQWdvKTtcbiAgICAgICAgdmlvbGF0aW9uUmVhc29uUnUgPSBgXHUwNDFGXHUwNDQwXHUwNDNFXHUwNDQxXHUwNDQwXHUwNDNFXHUwNDQ3XHUwNDM1XHUwNDNEIChcdTA0MzRcdTA0M0UgJHtmb3JtYXRTaGlmdERhdGUoZXhwaXJ5RGF0ZSl9KWA7XG4gICAgICAgIGJyZWFrO1xuICAgICAgfVxuICAgICAgY2FzZSAnZm9yZ2VkX3NlYWwnOiB7XG4gICAgICAgIGNvbnN0IGZha2VTZWFsczogU2VhbFZhcmlhbnRbXSA9IFsnd3JvbmdfcG9zdCcsICdjcmFja2VkX3RyaWFuZ2xlJywgJ2Zha2VfdHJhbnNpdCddO1xuICAgICAgICBzZWFsVmFyaWFudCA9IHBpY2soZmFrZVNlYWxzKTtcbiAgICAgICAgdmlvbGF0aW9uUmVhc29uUnUgPSAnXHUwNDFGXHUwNDNFXHUwNDM0XHUwNDM0XHUwNDM1XHUwNDNCXHUwNDRDXHUwNDNEXHUwNDMwXHUwNDRGIFx1MDQzRlx1MDQzNVx1MDQ0N1x1MDQzMFx1MDQ0Mlx1MDQ0Qyc7XG4gICAgICAgIGJyZWFrO1xuICAgICAgfVxuICAgICAgY2FzZSAnd3JvbmdfY29kZSc6IHtcbiAgICAgICAgZW50cnlDb2RlID0gbXV0YXRlRW50cnlDb2RlKHJ1bGVzLmVudHJ5Q29kZSk7XG4gICAgICAgIHZpb2xhdGlvblJlYXNvblJ1ID0gYFx1MDQxRFx1MDQzNVx1MDQzMlx1MDQzNVx1MDQ0MFx1MDQzRFx1MDQ0Qlx1MDQzOSBcdTA0M0FcdTA0M0VcdTA0MzQgKCR7ZW50cnlDb2RlfSlgO1xuICAgICAgICBicmVhaztcbiAgICAgIH1cbiAgICAgIGNhc2UgJ3BsYXRlX21pc21hdGNoJzoge1xuICAgICAgICBkb2NQbGF0ZSA9IG11dGF0ZVBsYXRlKGFjdHVhbFBsYXRlKTtcbiAgICAgICAgdmlvbGF0aW9uUmVhc29uUnUgPSBgXHUwNDFEXHUwNDNFXHUwNDNDXHUwNDM1XHUwNDQwIFx1MDQzRFx1MDQzNSBcdTA0NDFcdTA0M0VcdTA0MzJcdTA0M0ZcdTA0MzBcdTA0M0IgKCR7ZG9jUGxhdGV9KWA7XG4gICAgICAgIGJyZWFrO1xuICAgICAgfVxuICAgICAgY2FzZSAncGhvdG9fbWlzbWF0Y2gnOiB7XG4gICAgICAgIGNvbnN0IG90aGVycyA9IGFsbEluZGljZXMuZmlsdGVyKChpKSA9PiBpICE9PSBhY3R1YWxQb3J0cmFpdEluZGV4KTtcbiAgICAgICAgZG9jUG9ydHJhaXRJbmRleCA9IHBpY2sob3RoZXJzKTtcbiAgICAgICAgdmlvbGF0aW9uUmVhc29uUnUgPSAnXHUwNDI3XHUwNDQzXHUwNDM2XHUwNDNFXHUwNDM1IFx1MDQ0NFx1MDQzRVx1MDQ0Mlx1MDQzRSBcdTA0MzIgXHUwNDNGXHUwNDQwXHUwNDMwXHUwNDMyXHUwNDMwXHUwNDQ1JztcbiAgICAgICAgYnJlYWs7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgcmV0dXJuIHtcbiAgICBpZDogY2FzZUluZGV4LFxuICAgIHNlcmlhbE51bWJlcixcbiAgICB2ZWhpY2xlS2luZDogdmVoLmtpbmQsXG4gICAgdmVoaWNsZUxhYmVsOiB2ZWgubGFiZWwsXG4gICAgYWN0dWFsUGxhdGUsXG4gICAgZG9jUGxhdGUsXG4gICAgYWN0dWFsUG9ydHJhaXRJbmRleCxcbiAgICBkb2NQb3J0cmFpdEluZGV4LFxuICAgIGRyaXZlck5hbWUsXG4gICAgZW50cnlDb2RlLFxuICAgIGV4cGlyeURhdGVTdHI6IGZvcm1hdFNoaWZ0RGF0ZShleHBpcnlEYXRlKSxcbiAgICBzZWFsVmFyaWFudCxcbiAgICB2aW9sYXRpb24sXG4gICAgdmlvbGF0aW9uUmVhc29uUnUsXG4gIH07XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBldmFsdWF0ZVNoaWZ0UmFuayhzdGF0czogU2hpZnRTdGF0cyk6IHsgcmFuazogU2hpZnRSYW5rOyBjc3NDbGFzczogc3RyaW5nIH0ge1xuICBpZiAoc3RhdHMucHJvY2Vzc2VkID09PSAwKSB7XG4gICAgcmV0dXJuIHsgcmFuazogJ1x1MDQyM1x1MDQxMlx1MDQxRVx1MDQxQlx1MDQxNVx1MDQxRCcsIGNzc0NsYXNzOiAncmFuay1maXJlZCcgfTtcbiAgfVxuICBjb25zdCBhY2N1cmFjeSA9IHN0YXRzLmNvcnJlY3QgLyBzdGF0cy5wcm9jZXNzZWQ7XG4gIGlmIChzdGF0cy5jb3JyZWN0ID49IDE2ICYmIGFjY3VyYWN5ID49IDAuOSAmJiBzdGF0cy5taXN0YWtlcyA8PSAyKSB7XG4gICAgcmV0dXJuIHsgcmFuazogJ1x1MDQxRVx1MDQyMlx1MDQxQlx1MDQxOFx1MDQyN1x1MDQxRFx1MDQxRScsIGNzc0NsYXNzOiAncmFuay1leGNlbGxlbnQnIH07XG4gIH1cbiAgaWYgKHN0YXRzLmNvcnJlY3QgPj0gOSAmJiBhY2N1cmFjeSA+PSAwLjcyKSB7XG4gICAgcmV0dXJuIHsgcmFuazogJ1x1MDQxN1x1MDQxMFx1MDQyN1x1MDQwMVx1MDQyMicsIGNzc0NsYXNzOiAncmFuay1wYXNzJyB9O1xuICB9XG4gIGlmIChzdGF0cy5jb3JyZWN0ID49IDQgJiYgYWNjdXJhY3kgPj0gMC41KSB7XG4gICAgcmV0dXJuIHsgcmFuazogJ1x1MDQxMlx1MDQyQlx1MDQxM1x1MDQxRVx1MDQxMlx1MDQxRVx1MDQyMCcsIGNzc0NsYXNzOiAncmFuay1yZXByaW1hbmQnIH07XG4gIH1cbiAgcmV0dXJuIHsgcmFuazogJ1x1MDQyM1x1MDQxMlx1MDQxRVx1MDQxQlx1MDQxNVx1MDQxRCcsIGNzc0NsYXNzOiAncmFuay1maXJlZCcgfTtcbn1cblxuLyoqXG4gKiBEcmF3cyBhIGNyaXNwIGJ1cmVhdWNyYXRpYyBpbmsgc2VhbCBvbnRvIGEgMkQgY2FudmFzLlxuICogVmFsaWQgc2VhbDogZGFyayBuYXZ5L3RlYWwgZG91YmxlIHJpbmcsIDgtdG9vdGggZ2VhciArIDUtcG9pbnQgc3RhciwgXCJcdTA0MUFcdTA0MUZcdTA0MUYtMDcgXHUyMDIyIFx1MDQxM1x1MDQyMFx1MDQxMFx1MDQxRFx1MDQxOFx1MDQyMlwiLlxuICogRm9yZ2VkIHNlYWxzOiBzdWJ0bHkgd3JvbmcgZW1ibGVtLCByaW5nLCBpbmsgdGludCwgb3IgcG9zdCBudW1iZXIgKFwiXHUwNDFBXHUwNDFGXHUwNDFGLTA0XCIgLyBcIlx1MDQyMlx1MDQyMFx1MDQxMFx1MDQxRFx1MDQxN1x1MDQxOFx1MDQyMlwiIC8gY3JhY2tlZCB0cmlhbmdsZSkuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBkcmF3U2VhbENhbnZhcyhjYW52YXM6IEhUTUxDYW52YXNFbGVtZW50LCB2YXJpYW50OiBTZWFsVmFyaWFudCk6IHZvaWQge1xuICBjb25zdCBjdHggPSBjYW52YXMuZ2V0Q29udGV4dCgnMmQnKTtcbiAgaWYgKCFjdHgpIHJldHVybjtcbiAgY29uc3QgdyA9IGNhbnZhcy53aWR0aDtcbiAgY29uc3QgaCA9IGNhbnZhcy5oZWlnaHQ7XG4gIGNvbnN0IGN4ID0gdyAvIDI7XG4gIGNvbnN0IGN5ID0gaCAvIDI7XG4gIGNvbnN0IHIgPSBNYXRoLm1pbih3LCBoKSAqIDAuNDM7XG5cbiAgY3R4LmNsZWFyUmVjdCgwLCAwLCB3LCBoKTtcbiAgY3R4LnNhdmUoKTtcbiAgY3R4LnRyYW5zbGF0ZShjeCwgY3kpO1xuXG4gIGNvbnN0IGlzVmFsaWQgPSB2YXJpYW50ID09PSAndmFsaWQnO1xuICBjb25zdCBpbmtDb2xvciA9XG4gICAgdmFyaWFudCA9PT0gJ3ZhbGlkJ1xuICAgICAgPyAnIzFhM2M1YydcbiAgICAgIDogdmFyaWFudCA9PT0gJ3dyb25nX3Bvc3QnXG4gICAgICA/ICcjMjE0MDU5J1xuICAgICAgOiB2YXJpYW50ID09PSAnY3JhY2tlZF90cmlhbmdsZSdcbiAgICAgID8gJyM0YTJiM2QnXG4gICAgICA6ICcjMmU0YTM3JztcblxuICBjdHguc3Ryb2tlU3R5bGUgPSBpbmtDb2xvcjtcbiAgY3R4LmZpbGxTdHlsZSA9IGlua0NvbG9yO1xuICBjdHgubGluZVdpZHRoID0gTWF0aC5tYXgoMS44LCB3ICogMC4wMzIpO1xuXG4gIC8vIE91dGVyIGNpcmNsZVxuICBjdHguYmVnaW5QYXRoKCk7XG4gIGlmICh2YXJpYW50ID09PSAnY3JhY2tlZF90cmlhbmdsZScpIHtcbiAgICBjdHguc2V0TGluZURhc2goWzYsIDNdKTtcbiAgfVxuICBjdHguYXJjKDAsIDAsIHIsIDAsIE1hdGguUEkgKiAyKTtcbiAgY3R4LnN0cm9rZSgpO1xuICBjdHguc2V0TGluZURhc2goW10pO1xuXG4gIC8vIElubmVyIGNpcmNsZVxuICBjdHgubGluZVdpZHRoID0gTWF0aC5tYXgoMS4xLCB3ICogMC4wMTgpO1xuICBjdHguYmVnaW5QYXRoKCk7XG4gIGN0eC5hcmMoMCwgMCwgciAqIDAuNjIsIDAsIE1hdGguUEkgKiAyKTtcbiAgY3R4LnN0cm9rZSgpO1xuXG4gIC8vIENlbnRlciBlbWJsZW1cbiAgaWYgKGlzVmFsaWQgfHwgdmFyaWFudCA9PT0gJ3dyb25nX3Bvc3QnKSB7XG4gICAgLy8gNS1wb2ludGVkIHN0YXIgaW5zaWRlIGlubmVyIHJpbmdcbiAgICBkcmF3U3RhcihjdHgsIDAsIDAsIDUsIHIgKiAwLjMxLCByICogMC4xMyk7XG4gICAgY3R4LmZpbGwoKTtcbiAgfSBlbHNlIGlmICh2YXJpYW50ID09PSAnY3JhY2tlZF90cmlhbmdsZScpIHtcbiAgICAvLyBXcm9uZyBlbWJsZW06IGludmVydGVkIHRyaWFuZ2xlXG4gICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgIGN0eC5tb3ZlVG8oLXIgKiAwLjMsIC1yICogMC4xOCk7XG4gICAgY3R4LmxpbmVUbyhyICogMC4zLCAtciAqIDAuMTgpO1xuICAgIGN0eC5saW5lVG8oMCwgciAqIDAuMzIpO1xuICAgIGN0eC5jbG9zZVBhdGgoKTtcbiAgICBjdHgubGluZVdpZHRoID0gMjtcbiAgICBjdHguc3Ryb2tlKCk7XG4gIH0gZWxzZSB7XG4gICAgLy8gRmFrZSB0cmFuc2l0OiBkaWFtb25kIGNyb3NzXG4gICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgIGN0eC5tb3ZlVG8oMCwgLXIgKiAwLjMyKTtcbiAgICBjdHgubGluZVRvKHIgKiAwLjMsIDApO1xuICAgIGN0eC5saW5lVG8oMCwgciAqIDAuMzIpO1xuICAgIGN0eC5saW5lVG8oLXIgKiAwLjMsIDApO1xuICAgIGN0eC5jbG9zZVBhdGgoKTtcbiAgICBjdHguc3Ryb2tlKCk7XG4gIH1cblxuICAvLyBUb3AgJiBib3R0b20gbWljcm8tdGV4dCAoY2xlYXJseSBjcmlzcCB1bmRlciB0aGUgbWFnbmlmeWluZyBnbGFzcyEpXG4gIGN0eC5mb250ID0gYDcwMCAke01hdGgubWF4KDYsIE1hdGgucm91bmQodyAqIDAuMTA1KSl9cHggXCJQaXhlbEN5clwiLCBtb25vc3BhY2VgO1xuICBjdHgudGV4dEFsaWduID0gJ2NlbnRlcic7XG4gIGN0eC50ZXh0QmFzZWxpbmUgPSAnbWlkZGxlJztcblxuICBjb25zdCB0b3BMYWJlbCA9XG4gICAgdmFyaWFudCA9PT0gJ3ZhbGlkJ1xuICAgICAgPyAnXHUwNDFBXHUwNDFGXHUwNDFGLTA3J1xuICAgICAgOiB2YXJpYW50ID09PSAnd3JvbmdfcG9zdCdcbiAgICAgID8gJ1x1MDQxQVx1MDQxRlx1MDQxRi0wNCdcbiAgICAgIDogdmFyaWFudCA9PT0gJ2NyYWNrZWRfdHJpYW5nbGUnXG4gICAgICA/ICdcdTA0MTdcdTA0MUVcdTA0MUQtOTknXG4gICAgICA6ICdcdTA0MjJcdTA0MjAtMDEnO1xuXG4gIGNvbnN0IGJvdExhYmVsID1cbiAgICB2YXJpYW50ID09PSAndmFsaWQnXG4gICAgICA/ICdcdTA0MTNcdTA0MjBcdTA0MTBcdTA0MURcdTA0MThcdTA0MjInXG4gICAgICA6IHZhcmlhbnQgPT09ICd3cm9uZ19wb3N0J1xuICAgICAgPyAnXHUwNDEzXHUwNDIwXHUwNDEwXHUwNDFEXHUwNDE4XHUwNDIyJ1xuICAgICAgOiB2YXJpYW50ID09PSAnY3JhY2tlZF90cmlhbmdsZSdcbiAgICAgID8gJ1x1MDQyN1x1MDQxMFx1MDQyMVx1MDQyMlx1MDQxRCdcbiAgICAgIDogJ1x1MDQyMlx1MDQyMFx1MDQxMFx1MDQxRFx1MDQxNyc7XG5cbiAgY3R4LmZpbGxUZXh0KHRvcExhYmVsLCAwLCAtciAqIDAuNzgpO1xuICBjdHguZmlsbFRleHQoYm90TGFiZWwsIDAsIHIgKiAwLjc5KTtcblxuICAvLyBTdWJ0bGUgaW5rIGRpc3RyZXNzIHNwZWNrbGVzXG4gIGN0eC5maWxsU3R5bGUgPSAncmdiYSgyMjAsIDIxMSwgMTg4LCAwLjMyKSc7XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgMTA7IGkrKykge1xuICAgIGNvbnN0IGFuZyA9IChpICogMi4zOTk5NikgJSAoTWF0aC5QSSAqIDIpO1xuICAgIGNvbnN0IGRpc3QgPSAoKGkgKiAxOSkgJSAxMDApIC8gMTAwICogcjtcbiAgICBjdHguZmlsbFJlY3QoTWF0aC5jb3MoYW5nKSAqIGRpc3QsIE1hdGguc2luKGFuZykgKiBkaXN0LCAxLjUsIDEuNSk7XG4gIH1cblxuICBjdHgucmVzdG9yZSgpO1xufVxuXG5mdW5jdGlvbiBkcmF3U3RhcihcbiAgY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsXG4gIGN4OiBudW1iZXIsXG4gIGN5OiBudW1iZXIsXG4gIHNwaWtlczogbnVtYmVyLFxuICBvdXRlclI6IG51bWJlcixcbiAgaW5uZXJSOiBudW1iZXJcbik6IHZvaWQge1xuICBsZXQgcm90ID0gKE1hdGguUEkgLyAyKSAqIDM7XG4gIGNvbnN0IHN0ZXAgPSBNYXRoLlBJIC8gc3Bpa2VzO1xuICBjdHguYmVnaW5QYXRoKCk7XG4gIGN0eC5tb3ZlVG8oY3gsIGN5IC0gb3V0ZXJSKTtcbiAgZm9yIChsZXQgaSA9IDA7IGkgPCBzcGlrZXM7IGkrKykge1xuICAgIGN0eC5saW5lVG8oY3ggKyBNYXRoLmNvcyhyb3QpICogb3V0ZXJSLCBjeSArIE1hdGguc2luKHJvdCkgKiBvdXRlclIpO1xuICAgIHJvdCArPSBzdGVwO1xuICAgIGN0eC5saW5lVG8oY3ggKyBNYXRoLmNvcyhyb3QpICogaW5uZXJSLCBjeSArIE1hdGguc2luKHJvdCkgKiBpbm5lclIpO1xuICAgIHJvdCArPSBzdGVwO1xuICB9XG4gIGN0eC5saW5lVG8oY3gsIGN5IC0gb3V0ZXJSKTtcbiAgY3R4LmNsb3NlUGF0aCgpO1xufVxuIiwgImltcG9ydCBQaGFzZXIgZnJvbSAncGhhc2VyJztcbmltcG9ydCB7IFZlaGljbGVLaW5kIH0gZnJvbSAnLi4vdHlwZXMnO1xuXG5pbnRlcmZhY2UgUmFpbkRyb3Age1xuICB4OiBudW1iZXI7XG4gIHk6IG51bWJlcjtcbiAgbGVuOiBudW1iZXI7XG4gIHNwZWVkOiBudW1iZXI7XG4gIGFscGhhOiBudW1iZXI7XG59XG5cbmludGVyZmFjZSBFeGhhdXN0UHVmZiB7XG4gIHg6IG51bWJlcjtcbiAgeTogbnVtYmVyO1xuICB2eDogbnVtYmVyO1xuICB2eTogbnVtYmVyO1xuICByOiBudW1iZXI7XG4gIGFscGhhOiBudW1iZXI7XG59XG5cbnR5cGUgVmVoaWNsZVBoYXNlID0gJ25vbmUnIHwgJ2VudGVyaW5nJyB8ICd3YWl0aW5nJyB8ICdwYXNzaW5nJyB8ICdyZXZlcnNpbmcnO1xuXG5pbnRlcmZhY2UgVmVoaWNsZU1ldHJpY3Mge1xuICB0ZXh0dXJlS2V5OiBzdHJpbmc7XG4gIGhlaWdodFJhdGlvOiBudW1iZXI7XG4gIG9yaWdpblk6IG51bWJlcjtcbiAgZnJvbnRSYXRpbzogbnVtYmVyO1xuICBoZWFkbGlnaHRZUmF0aW86IG51bWJlcjtcbiAgZXhoYXVzdFhSYXRpbzogbnVtYmVyO1xufVxuXG4vLyBQZXItdmVoaWNsZSBkaXNwbGF5IG1ldHJpY3MgdHVuZWQgdG8gZWFjaCBzcHJpdGUncyB0aWdodCBvcGFxdWUgYm91bmRzICYgd2hlZWwgbGluZVxuY29uc3QgVkVISUNMRV9NRVRSSUNTOiBSZWNvcmQ8VmVoaWNsZUtpbmQsIFZlaGljbGVNZXRyaWNzPiA9IHtcbiAga2FtYXo6IHtcbiAgICB0ZXh0dXJlS2V5OiAndmVoX2thbWF6JyxcbiAgICBoZWlnaHRSYXRpbzogMC4zNyxcbiAgICBvcmlnaW5ZOiAwLjk3LFxuICAgIGZyb250UmF0aW86IDAuNDgsXG4gICAgaGVhZGxpZ2h0WVJhdGlvOiAwLjI3LFxuICAgIGV4aGF1c3RYUmF0aW86IDAuNDIsXG4gIH0sXG4gIGJ0cjoge1xuICAgIHRleHR1cmVLZXk6ICd2ZWhfYnRyJyxcbiAgICBoZWlnaHRSYXRpbzogMC4zMyxcbiAgICBvcmlnaW5ZOiAwLjk2LFxuICAgIGZyb250UmF0aW86IDAuNDgsXG4gICAgaGVhZGxpZ2h0WVJhdGlvOiAwLjM2LFxuICAgIGV4aGF1c3RYUmF0aW86IDAuNDQsXG4gIH0sXG4gIGFybW9yZWRfY2FyOiB7XG4gICAgdGV4dHVyZUtleTogJ3ZlaF9hcm1vcmVkJyxcbiAgICBoZWlnaHRSYXRpbzogMC4zNCxcbiAgICBvcmlnaW5ZOiAwLjk3LFxuICAgIGZyb250UmF0aW86IDAuNDQsXG4gICAgaGVhZGxpZ2h0WVJhdGlvOiAwLjM0LFxuICAgIGV4aGF1c3RYUmF0aW86IDAuMzksXG4gIH0sXG4gIHVhejoge1xuICAgIHRleHR1cmVLZXk6ICd2ZWhfdWF6JyxcbiAgICBoZWlnaHRSYXRpbzogMC4zMyxcbiAgICBvcmlnaW5ZOiAwLjk3LFxuICAgIGZyb250UmF0aW86IDAuNDAsXG4gICAgaGVhZGxpZ2h0WVJhdGlvOiAwLjM3LFxuICAgIGV4aGF1c3RYUmF0aW86IDAuMzYsXG4gIH0sXG4gIGZ1ZWxfdGFua2VyOiB7XG4gICAgdGV4dHVyZUtleTogJ3ZlaF90YW5rZXInLFxuICAgIGhlaWdodFJhdGlvOiAwLjM3LFxuICAgIG9yaWdpblk6IDAuOTcsXG4gICAgZnJvbnRSYXRpbzogMC40OCxcbiAgICBoZWFkbGlnaHRZUmF0aW86IDAuMjcsXG4gICAgZXhoYXVzdFhSYXRpbzogMC40NCxcbiAgfSxcbiAgY29tbWFuZF92YW46IHtcbiAgICB0ZXh0dXJlS2V5OiAndmVoX2NvbW1hbmRfdmFuJyxcbiAgICBoZWlnaHRSYXRpbzogMC4zOCxcbiAgICBvcmlnaW5ZOiAwLjk3LFxuICAgIGZyb250UmF0aW86IDAuNDEsXG4gICAgaGVhZGxpZ2h0WVJhdGlvOiAwLjI1LFxuICAgIGV4aGF1c3RYUmF0aW86IDAuMzcsXG4gIH0sXG4gIHRydWNrOiB7XG4gICAgdGV4dHVyZUtleTogJ3ZlaF90cnVjaycsXG4gICAgaGVpZ2h0UmF0aW86IDAuNDIsXG4gICAgb3JpZ2luWTogMC45MixcbiAgICBmcm9udFJhdGlvOiAwLjQ0LFxuICAgIGhlYWRsaWdodFlSYXRpbzogMC4zMixcbiAgICBleGhhdXN0WFJhdGlvOiAwLjM4LFxuICB9LFxuICB2YW46IHtcbiAgICB0ZXh0dXJlS2V5OiAndmVoX3ZhbicsXG4gICAgaGVpZ2h0UmF0aW86IDAuMzcsXG4gICAgb3JpZ2luWTogMC45MixcbiAgICBmcm9udFJhdGlvOiAwLjQ0LFxuICAgIGhlYWRsaWdodFlSYXRpbzogMC4zMCxcbiAgICBleGhhdXN0WFJhdGlvOiAwLjM4LFxuICB9LFxuICBqZWVwOiB7XG4gICAgdGV4dHVyZUtleTogJ3ZlaF9qZWVwJyxcbiAgICBoZWlnaHRSYXRpbzogMC4zMyxcbiAgICBvcmlnaW5ZOiAwLjkyLFxuICAgIGZyb250UmF0aW86IDAuNDQsXG4gICAgaGVhZGxpZ2h0WVJhdGlvOiAwLjM0LFxuICAgIGV4aGF1c3RYUmF0aW86IDAuMzgsXG4gIH0sXG4gIHNlZGFuOiB7XG4gICAgdGV4dHVyZUtleTogJ3ZlaF9zZWRhbicsXG4gICAgaGVpZ2h0UmF0aW86IDAuMjUsXG4gICAgb3JpZ2luWTogMC45MixcbiAgICBmcm9udFJhdGlvOiAwLjQ0LFxuICAgIGhlYWRsaWdodFlSYXRpbzogMC4zNCxcbiAgICBleGhhdXN0WFJhdGlvOiAwLjM4LFxuICB9LFxufTtcblxuZXhwb3J0IGNsYXNzIENoZWNrcG9pbnRTY2VuZSBleHRlbmRzIFBoYXNlci5TY2VuZSB7XG4gIHByaXZhdGUgYmchOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgc2VhcmNobGlnaHRHZnghOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgbGFtcEdsb3dHZnghOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgcmFpbkdmeCE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBoZWFkbGlnaHRHZnghOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgZXhoYXVzdEdmeCE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcblxuICAvLyBCYXJyaWVyIGdhdGUgb2JqZWN0c1xuICBwcml2YXRlIGJhcnJpZXJQb3N0R2Z4ITogUGhhc2VyLkdhbWVPYmplY3RzLkdyYXBoaWNzO1xuICBwcml2YXRlIGJhcnJpZXJBcm1Db250YWluZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIGJhcnJpZXJBcm1HZnghOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgYmVhY29uR2xvd0dmeCE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcblxuICAvLyBBY3RpdmUgdmVoaWNsZSBzcHJpdGVcbiAgcHJpdmF0ZSB2ZWhpY2xlU3ByaXRlPzogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIHZlaGljbGVLaW5kOiBWZWhpY2xlS2luZCA9ICdrYW1heic7XG4gIHByaXZhdGUgdmVoaWNsZVBoYXNlOiBWZWhpY2xlUGhhc2UgPSAnbm9uZSc7XG4gIHByaXZhdGUgdmVoaWNsZVggPSAtMjAwO1xuICBwcml2YXRlIHZlaGljbGVUYXJnZXRYID0gMzIwO1xuICBwcml2YXRlIHZlaGljbGVZID0gMjQwO1xuICBwcml2YXRlIHZlaGljbGVTY2FsZSA9IDAuNTtcblxuICAvLyBCYXJyaWVyIGFuaW1hdGlvbiBzdGF0ZVxuICBwcml2YXRlIGJhcnJpZXJBbmdsZSA9IDA7IC8vIDAgPSBjbG9zZWQgKGhvcml6b250YWwpLCAtNzQgZGVnID0gb3BlblxuICBwcml2YXRlIGJhcnJpZXJUYXJnZXRBbmdsZSA9IDA7XG4gIHByaXZhdGUgYmVhY29uQ29sb3IgPSAweGYwYTgzMDsgLy8gYW1iZXIgZGVmYXVsdFxuICBwcml2YXRlIGJlYWNvbkZsYXNoVGltZXIgPSAwO1xuXG4gIC8vIEF0bW9zcGhlcmUgc3RhdGVcbiAgcHJpdmF0ZSByYWluRHJvcHM6IFJhaW5Ecm9wW10gPSBbXTtcbiAgcHJpdmF0ZSBleGhhdXN0UHVmZnM6IEV4aGF1c3RQdWZmW10gPSBbXTtcbiAgcHJpdmF0ZSBlbGFwc2VkID0gMDtcbiAgcHJpdmF0ZSBkZXNrVmlzaWJsZSA9IGZhbHNlO1xuICBwcml2YXRlIG9uVmVoaWNsZUFycml2ZWQ/OiAoKSA9PiB2b2lkO1xuICBwcml2YXRlIG9uVmVoaWNsZUNsZWFyZWQ/OiAoKSA9PiB2b2lkO1xuXG4gIC8vIExheW91dCBnZW9tZXRyeVxuICBwcml2YXRlIHZpZXdXID0gMTI4MDtcbiAgcHJpdmF0ZSB2aWV3SCA9IDcyMDtcbiAgcHJpdmF0ZSBza3lWaWV3SCA9IDM4MDtcbiAgcHJpdmF0ZSByb2FkWSA9IDMwMDtcbiAgcHJpdmF0ZSBiYXJyaWVyWCA9IDc2MDtcblxuICBjb25zdHJ1Y3RvcigpIHtcbiAgICBzdXBlcih7IGtleTogJ0NoZWNrcG9pbnRTY2VuZScgfSk7XG4gIH1cblxuICBwdWJsaWMgcHJlbG9hZCgpOiB2b2lkIHtcbiAgICB0aGlzLmxvYWQuaW1hZ2UoJ2NoZWNrcG9pbnRfYmcnLCAnYXNzZXRzL2JhY2tncm91bmRzL2NoZWNrcG9pbnRfYmcucG5nJyk7XG4gICAgdGhpcy5sb2FkLmltYWdlKCd2ZWhfa2FtYXonLCAnYXNzZXRzL3Nwcml0ZXMvdmVoaWNsZV9rYW1hei5wbmcnKTtcbiAgICB0aGlzLmxvYWQuaW1hZ2UoJ3ZlaF9idHInLCAnYXNzZXRzL3Nwcml0ZXMvdmVoaWNsZV9idHIucG5nJyk7XG4gICAgdGhpcy5sb2FkLmltYWdlKCd2ZWhfYXJtb3JlZCcsICdhc3NldHMvc3ByaXRlcy92ZWhpY2xlX2FybW9yZWQucG5nJyk7XG4gICAgdGhpcy5sb2FkLmltYWdlKCd2ZWhfdWF6JywgJ2Fzc2V0cy9zcHJpdGVzL3ZlaGljbGVfdWF6LnBuZycpO1xuICAgIHRoaXMubG9hZC5pbWFnZSgndmVoX3RhbmtlcicsICdhc3NldHMvc3ByaXRlcy92ZWhpY2xlX3Rhbmtlci5wbmcnKTtcbiAgICB0aGlzLmxvYWQuaW1hZ2UoJ3ZlaF9jb21tYW5kX3ZhbicsICdhc3NldHMvc3ByaXRlcy92ZWhpY2xlX2NvbW1hbmRfdmFuLnBuZycpO1xuICAgIHRoaXMubG9hZC5pbWFnZSgndmVoX3RydWNrJywgJ2Fzc2V0cy9zcHJpdGVzL3ZlaGljbGVfdHJ1Y2sucG5nJyk7XG4gICAgdGhpcy5sb2FkLmltYWdlKCd2ZWhfamVlcCcsICdhc3NldHMvc3ByaXRlcy92ZWhpY2xlX2plZXAucG5nJyk7XG4gICAgdGhpcy5sb2FkLmltYWdlKCd2ZWhfdmFuJywgJ2Fzc2V0cy9zcHJpdGVzL3ZlaGljbGVfdmFuLnBuZycpO1xuICAgIHRoaXMubG9hZC5pbWFnZSgndmVoX3NlZGFuJywgJ2Fzc2V0cy9zcHJpdGVzL3ZlaGljbGVfc2VkYW4ucG5nJyk7XG4gICAgdGhpcy5sb2FkLmltYWdlKCdwb3J0cmFpdHNfYXRsYXMnLCAnYXNzZXRzL3Nwcml0ZXMvcG9ydHJhaXRzXzR4NC5wbmcnKTtcbiAgfVxuXG4gIHB1YmxpYyBnZXRQb3J0cmFpdHNJbWFnZSgpOiBIVE1MSW1hZ2VFbGVtZW50IHwgSFRNTENhbnZhc0VsZW1lbnQgfCBudWxsIHtcbiAgICBpZiAoIXRoaXMudGV4dHVyZXMuZXhpc3RzKCdwb3J0cmFpdHNfYXRsYXMnKSkgcmV0dXJuIG51bGw7XG4gICAgY29uc3Qgc3JjID0gdGhpcy50ZXh0dXJlcy5nZXQoJ3BvcnRyYWl0c19hdGxhcycpLmdldFNvdXJjZUltYWdlKCk7XG4gICAgaWYgKHNyYyBpbnN0YW5jZW9mIEhUTUxJbWFnZUVsZW1lbnQgfHwgc3JjIGluc3RhbmNlb2YgSFRNTENhbnZhc0VsZW1lbnQpIHtcbiAgICAgIHJldHVybiBzcmM7XG4gICAgfVxuICAgIHJldHVybiBudWxsO1xuICB9XG5cbiAgcHVibGljIGNyZWF0ZSgpOiB2b2lkIHtcbiAgICAvLyBSZXNldCBwZXItcnVuIHN0YXRlIHNhZmVseVxuICAgIHRoaXMudmVoaWNsZVBoYXNlID0gJ25vbmUnO1xuICAgIHRoaXMudmVoaWNsZVNwcml0ZSA9IHVuZGVmaW5lZDtcbiAgICB0aGlzLmJhcnJpZXJBbmdsZSA9IDA7XG4gICAgdGhpcy5iYXJyaWVyVGFyZ2V0QW5nbGUgPSAwO1xuICAgIHRoaXMuYmVhY29uQ29sb3IgPSAweGYwYTgzMDtcbiAgICB0aGlzLmJlYWNvbkZsYXNoVGltZXIgPSAwO1xuICAgIHRoaXMuZXhoYXVzdFB1ZmZzID0gW107XG4gICAgdGhpcy5lbGFwc2VkID0gMDtcblxuICAgIHRoaXMuYmcgPSB0aGlzLmFkZC5pbWFnZSgwLCAwLCAnY2hlY2twb2ludF9iZycpLnNldE9yaWdpbigwLjUsIDAuNSkuc2V0RGVwdGgoMCk7XG4gICAgdGhpcy5zZWFyY2hsaWdodEdmeCA9IHRoaXMuYWRkLmdyYXBoaWNzKCkuc2V0RGVwdGgoMSk7XG4gICAgdGhpcy5sYW1wR2xvd0dmeCA9IHRoaXMuYWRkLmdyYXBoaWNzKCkuc2V0RGVwdGgoMik7XG4gICAgdGhpcy5leGhhdXN0R2Z4ID0gdGhpcy5hZGQuZ3JhcGhpY3MoKS5zZXREZXB0aCg0KTtcbiAgICB0aGlzLmhlYWRsaWdodEdmeCA9IHRoaXMuYWRkLmdyYXBoaWNzKCkuc2V0RGVwdGgoNik7XG5cbiAgICAvLyBCYXJyaWVyIGdhdGUgKGRyYXduIGNyaXNwIGluIGluZHVzdHJpYWwgcGl4ZWwtaW5zcGlyZWQgZ2VvbWV0cnkpXG4gICAgdGhpcy5iYXJyaWVyUG9zdEdmeCA9IHRoaXMuYWRkLmdyYXBoaWNzKCkuc2V0RGVwdGgoNyk7XG4gICAgdGhpcy5iYXJyaWVyQXJtQ29udGFpbmVyID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApLnNldERlcHRoKDgpO1xuICAgIHRoaXMuYmFycmllckFybUdmeCA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgdGhpcy5iYXJyaWVyQXJtQ29udGFpbmVyLmFkZCh0aGlzLmJhcnJpZXJBcm1HZngpO1xuICAgIHRoaXMuYmVhY29uR2xvd0dmeCA9IHRoaXMuYWRkLmdyYXBoaWNzKCkuc2V0RGVwdGgoOSk7XG5cbiAgICB0aGlzLnJhaW5HZnggPSB0aGlzLmFkZC5ncmFwaGljcygpLnNldERlcHRoKDEyKTtcblxuICAgIHRoaXMuaW5pdFJhaW4oOTApO1xuICAgIHRoaXMubGF5b3V0U2NlbmUodGhpcy5zY2FsZS53aWR0aCwgdGhpcy5zY2FsZS5oZWlnaHQpO1xuXG4gICAgY29uc3Qgb25SZXNpemUgPSAoZ2FtZVNpemU6IFBoYXNlci5TdHJ1Y3RzLlNpemUpID0+IHtcbiAgICAgIHRoaXMubGF5b3V0U2NlbmUoZ2FtZVNpemUud2lkdGgsIGdhbWVTaXplLmhlaWdodCk7XG4gICAgfTtcbiAgICB0aGlzLnNjYWxlLm9uKCdyZXNpemUnLCBvblJlc2l6ZSk7XG4gICAgdGhpcy5ldmVudHMub25jZSgnc2h1dGRvd24nLCAoKSA9PiB7XG4gICAgICB0aGlzLnNjYWxlLm9mZigncmVzaXplJywgb25SZXNpemUpO1xuICAgIH0pO1xuXG4gICAgdGhpcy5nYW1lLmV2ZW50cy5lbWl0KCdzY2VuZS1yZWFkeScsIHRoaXMpO1xuICB9XG5cbiAgcHVibGljIHNldERlc2tWaXNpYmxlKHZpc2libGU6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICB0aGlzLmRlc2tWaXNpYmxlID0gdmlzaWJsZTtcbiAgICB0aGlzLmxheW91dFNjZW5lKHRoaXMuc2NhbGUud2lkdGgsIHRoaXMuc2NhbGUuaGVpZ2h0KTtcbiAgfVxuXG4gIHB1YmxpYyBzZXRDYWxsYmFja3Mob25BcnJpdmVkOiAoKSA9PiB2b2lkLCBvbkNsZWFyZWQ6ICgpID0+IHZvaWQpOiB2b2lkIHtcbiAgICB0aGlzLm9uVmVoaWNsZUFycml2ZWQgPSBvbkFycml2ZWQ7XG4gICAgdGhpcy5vblZlaGljbGVDbGVhcmVkID0gb25DbGVhcmVkO1xuICB9XG5cbiAgcHVibGljIGlzQmFycmllck9wZW4oKTogYm9vbGVhbiB7XG4gICAgcmV0dXJuIHRoaXMuYmFycmllclRhcmdldEFuZ2xlID4gMzA7XG4gIH1cblxuICBwdWJsaWMgc3Bhd25WZWhpY2xlKGtpbmQ6IFZlaGljbGVLaW5kKTogdm9pZCB7XG4gICAgdGhpcy52ZWhpY2xlS2luZCA9IGtpbmQ7XG4gICAgdGhpcy5iYXJyaWVyVGFyZ2V0QW5nbGUgPSAwO1xuICAgIHRoaXMuYmVhY29uQ29sb3IgPSAweGYwYTgzMDsgLy8gYW1iZXIgaW5zcGVjdGluZ1xuICAgIHRoaXMuYmVhY29uRmxhc2hUaW1lciA9IDA7XG5cbiAgICBpZiAodGhpcy52ZWhpY2xlU3ByaXRlKSB7XG4gICAgICB0aGlzLnZlaGljbGVTcHJpdGUuZGVzdHJveSgpO1xuICAgIH1cblxuICAgIGNvbnN0IG1ldHJpY3MgPSBWRUhJQ0xFX01FVFJJQ1Nba2luZF07XG4gICAgdGhpcy52ZWhpY2xlU3ByaXRlID0gdGhpcy5hZGRcbiAgICAgIC5pbWFnZSgtMjQwLCB0aGlzLnJvYWRZLCBtZXRyaWNzLnRleHR1cmVLZXkpXG4gICAgICAuc2V0T3JpZ2luKDAuNSwgbWV0cmljcy5vcmlnaW5ZKVxuICAgICAgLnNldERlcHRoKDUpO1xuICAgIHRoaXMuY29tcHV0ZVZlaGljbGVNZXRyaWNzKCk7XG4gICAgdGhpcy52ZWhpY2xlWCA9IC1NYXRoLm1heCgyMjAsIHRoaXMudmlld1cgKiAwLjIyKTtcbiAgICB0aGlzLnZlaGljbGVTcHJpdGUuc2V0UG9zaXRpb24odGhpcy52ZWhpY2xlWCwgdGhpcy52ZWhpY2xlWSk7XG4gICAgdGhpcy52ZWhpY2xlUGhhc2UgPSAnZW50ZXJpbmcnO1xuICB9XG5cbiAgcHVibGljIGFwcHJvdmVWZWhpY2xlKCk6IHZvaWQge1xuICAgIHRoaXMuYmFycmllclRhcmdldEFuZ2xlID0gNzQ7XG4gICAgdGhpcy5iZWFjb25Db2xvciA9IDB4MzhjMTY4OyAvLyBncmVlblxuICAgIHRoaXMuYmVhY29uRmxhc2hUaW1lciA9IDAuNjtcbiAgICBpZiAodGhpcy52ZWhpY2xlUGhhc2UgPT09ICd3YWl0aW5nJyB8fCB0aGlzLnZlaGljbGVQaGFzZSA9PT0gJ2VudGVyaW5nJykge1xuICAgICAgdGhpcy52ZWhpY2xlUGhhc2UgPSAncGFzc2luZyc7XG4gICAgfVxuICB9XG5cbiAgcHVibGljIGRlbnlWZWhpY2xlKHdhc0Vycm9yOiBib29sZWFuKTogdm9pZCB7XG4gICAgdGhpcy5iYXJyaWVyVGFyZ2V0QW5nbGUgPSAwO1xuICAgIHRoaXMuYmVhY29uQ29sb3IgPSAweGUwNDg0MjsgLy8gcmVkXG4gICAgdGhpcy5iZWFjb25GbGFzaFRpbWVyID0gd2FzRXJyb3IgPyAxLjEgOiAwLjc7XG4gICAgaWYgKHRoaXMudmVoaWNsZVBoYXNlID09PSAnd2FpdGluZycgfHwgdGhpcy52ZWhpY2xlUGhhc2UgPT09ICdlbnRlcmluZycpIHtcbiAgICAgIHRoaXMudmVoaWNsZVBoYXNlID0gJ3JldmVyc2luZyc7XG4gICAgfVxuICB9XG5cbiAgcHVibGljIHRyaWdnZXJFcnJvckZsYXNoKCk6IHZvaWQge1xuICAgIHRoaXMuYmVhY29uQ29sb3IgPSAweGUwNDg0MjtcbiAgICB0aGlzLmJlYWNvbkZsYXNoVGltZXIgPSAxLjA7XG4gICAgdGhpcy5jYW1lcmFzLm1haW4uc2hha2UoMTgwLCAwLjAwNDUpO1xuICB9XG5cbiAgcHVibGljIHJlc2V0VG9JZGxlKCk6IHZvaWQge1xuICAgIHRoaXMuYmFycmllclRhcmdldEFuZ2xlID0gMDtcbiAgICB0aGlzLmJlYWNvbkNvbG9yID0gMHhmMGE4MzA7XG4gICAgdGhpcy5iZWFjb25GbGFzaFRpbWVyID0gMDtcbiAgICBpZiAodGhpcy52ZWhpY2xlU3ByaXRlKSB7XG4gICAgICB0aGlzLnZlaGljbGVTcHJpdGUuZGVzdHJveSgpO1xuICAgICAgdGhpcy52ZWhpY2xlU3ByaXRlID0gdW5kZWZpbmVkO1xuICAgIH1cbiAgICB0aGlzLnZlaGljbGVQaGFzZSA9ICdub25lJztcbiAgfVxuXG4gIHByaXZhdGUgaW5pdFJhaW4oY291bnQ6IG51bWJlcik6IHZvaWQge1xuICAgIHRoaXMucmFpbkRyb3BzID0gW107XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBjb3VudDsgaSsrKSB7XG4gICAgICB0aGlzLnJhaW5Ecm9wcy5wdXNoKHtcbiAgICAgICAgeDogTWF0aC5yYW5kb20oKSAqIDE0MDAsXG4gICAgICAgIHk6IE1hdGgucmFuZG9tKCkgKiA4MDAsXG4gICAgICAgIGxlbjogMTAgKyBNYXRoLnJhbmRvbSgpICogMTQsXG4gICAgICAgIHNwZWVkOiAzODAgKyBNYXRoLnJhbmRvbSgpICogMjQwLFxuICAgICAgICBhbHBoYTogMC4xNCArIE1hdGgucmFuZG9tKCkgKiAwLjIyLFxuICAgICAgfSk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBjb21wdXRlVmVoaWNsZU1ldHJpY3MoKTogdm9pZCB7XG4gICAgaWYgKCF0aGlzLnZlaGljbGVTcHJpdGUpIHJldHVybjtcbiAgICBjb25zdCBtZXRyaWNzID0gVkVISUNMRV9NRVRSSUNTW3RoaXMudmVoaWNsZUtpbmRdO1xuICAgIGNvbnN0IGRlc2lyZWRIID0gTWF0aC5tYXgoNzIsIE1hdGgubWluKDE4NSwgdGhpcy5za3lWaWV3SCAqIG1ldHJpY3MuaGVpZ2h0UmF0aW8pKTtcbiAgICBjb25zdCB0ZXhIID0gdGhpcy52ZWhpY2xlU3ByaXRlLmhlaWdodCB8fCAyNTY7XG4gICAgdGhpcy52ZWhpY2xlU2NhbGUgPSBkZXNpcmVkSCAvIHRleEg7XG4gICAgdGhpcy52ZWhpY2xlU3ByaXRlLnNldFNjYWxlKHRoaXMudmVoaWNsZVNjYWxlKTtcblxuICAgIC8vIFN0b3AgYnVtcGVyIG5lYXRseSBqdXN0IGxlZnQgb2YgdGhlIGJhcnJpZXIgcG9zdFxuICAgIGNvbnN0IHNwcml0ZURpc3BsYXlXID0gKHRoaXMudmVoaWNsZVNwcml0ZS53aWR0aCB8fCA1MTIpICogdGhpcy52ZWhpY2xlU2NhbGU7XG4gICAgdGhpcy52ZWhpY2xlVGFyZ2V0WCA9IHRoaXMuYmFycmllclggLSBzcHJpdGVEaXNwbGF5VyAqIG1ldHJpY3MuZnJvbnRSYXRpbyAtIDE2O1xuICAgIHRoaXMudmVoaWNsZVkgPSB0aGlzLnJvYWRZO1xuICB9XG5cbiAgcHJpdmF0ZSBsYXlvdXRTY2VuZSh3OiBudW1iZXIsIGg6IG51bWJlcik6IHZvaWQge1xuICAgIHRoaXMudmlld1cgPSBNYXRoLm1heCgzMjAsIHcpO1xuICAgIHRoaXMudmlld0ggPSBNYXRoLm1heCgzMDAsIGgpO1xuXG4gICAgLy8gUmVzZXJ2ZSBsb3dlciBwb3J0aW9uIGZvciB0aGUgc3RlZWwgaW5zcGVjdGlvbiBkZXNrIGR1cmluZyBhY3RpdmUgcGxheVxuICAgIGNvbnN0IGlzUG9ydHJhaXQgPSB0aGlzLnZpZXdIID4gdGhpcy52aWV3VyAmJiB0aGlzLnZpZXdXIDwgNjgwO1xuICAgIGNvbnN0IGlzQ29tcGFjdExhbmRzY2FwZSA9IHRoaXMudmlld0ggPCA0NjA7XG4gICAgaWYgKHRoaXMuZGVza1Zpc2libGUpIHtcbiAgICAgIGlmIChpc1BvcnRyYWl0KSB7XG4gICAgICAgIHRoaXMuc2t5Vmlld0ggPSBNYXRoLnJvdW5kKHRoaXMudmlld0ggKiAwLjQyKTtcbiAgICAgIH0gZWxzZSBpZiAoaXNDb21wYWN0TGFuZHNjYXBlKSB7XG4gICAgICAgIHRoaXMuc2t5Vmlld0ggPSBNYXRoLnJvdW5kKHRoaXMudmlld0ggKiAwLjUyKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRoaXMuc2t5Vmlld0ggPSBNYXRoLnJvdW5kKHRoaXMudmlld0ggKiAwLjY1KTtcbiAgICAgIH1cbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5za3lWaWV3SCA9IHRoaXMudmlld0g7XG4gICAgfVxuXG4gICAgLy8gQ292ZXItZml0IGJhY2tncm91bmQgaW50byB0aGUgdXBwZXIgY2hlY2twb2ludCB3aW5kb3dcbiAgICBjb25zdCBiZ1cgPSAyMDQ4O1xuICAgIGNvbnN0IGJnSCA9IDEwMjQ7XG4gICAgY29uc3Qgc2NhbGVYID0gdGhpcy52aWV3VyAvIGJnVztcbiAgICBjb25zdCBzY2FsZVkgPSB0aGlzLnNreVZpZXdIIC8gYmdIO1xuICAgIGNvbnN0IGJnU2NhbGUgPSBNYXRoLm1heChzY2FsZVgsIHNjYWxlWSk7XG4gICAgdGhpcy5iZy5zZXRTY2FsZShiZ1NjYWxlKTtcbiAgICAvLyBBbmNob3IgYm90dG9tIG9mIGJhY2tncm91bmQgY2xlYW5seSBhdCBza3lWaWV3SCBzbyB0aGUgd2V0IGFzcGhhbHQgcm9hZCBtZWV0cyB0aGUgZGVza1xuICAgIGNvbnN0IHJlbmRlcmVkSCA9IGJnSCAqIGJnU2NhbGU7XG4gICAgdGhpcy5iZy5zZXRQb3NpdGlvbih0aGlzLnZpZXdXICogMC41LCB0aGlzLnNreVZpZXdIIC0gcmVuZGVyZWRIICogMC41KTtcblxuICAgIC8vIFJvYWQgZ3JvdW5kIGxpbmUgc2l0cyBuZWFyIDgwJSBvZiBza3lWaWV3SCAoY29tZm9ydGFibHkgYWJvdmUgdGhlIGRlc2sgYm9yZGVyKVxuICAgIHRoaXMucm9hZFkgPSBNYXRoLnJvdW5kKHRoaXMuc2t5Vmlld0ggKiAwLjgwKTtcbiAgICB0aGlzLmJhcnJpZXJYID0gTWF0aC5yb3VuZCh0aGlzLnZpZXdXICogKGlzUG9ydHJhaXQgPyAwLjY4IDogMC42MykpO1xuXG4gICAgdGhpcy5yZWRyYXdCYXJyaWVyR2VvbWV0cnkoKTtcblxuICAgIGlmICh0aGlzLnZlaGljbGVTcHJpdGUpIHtcbiAgICAgIGNvbnN0IHByZXZQaGFzZSA9IHRoaXMudmVoaWNsZVBoYXNlO1xuICAgICAgdGhpcy5jb21wdXRlVmVoaWNsZU1ldHJpY3MoKTtcbiAgICAgIGlmIChwcmV2UGhhc2UgPT09ICd3YWl0aW5nJykge1xuICAgICAgICB0aGlzLnZlaGljbGVYID0gdGhpcy52ZWhpY2xlVGFyZ2V0WDtcbiAgICAgIH1cbiAgICAgIHRoaXMudmVoaWNsZVNwcml0ZS5zZXRQb3NpdGlvbih0aGlzLnZlaGljbGVYLCB0aGlzLnZlaGljbGVZKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHJlZHJhd0JhcnJpZXJHZW9tZXRyeSgpOiB2b2lkIHtcbiAgICBjb25zdCBwb3N0WCA9IHRoaXMuYmFycmllclg7XG4gICAgY29uc3QgYmFzZVkgPSB0aGlzLnJvYWRZICsgNDtcbiAgICBjb25zdCBwb3N0SCA9IE1hdGgubWF4KDU0LCBNYXRoLm1pbig5MiwgTWF0aC5yb3VuZCh0aGlzLnNreVZpZXdIICogMC4yMikpKTtcbiAgICBjb25zdCBwaXZvdFkgPSBiYXNlWSAtIHBvc3RIICsgMTQ7XG4gICAgY29uc3QgYXJtTGVuID0gTWF0aC5tYXgoMTIwLCBNYXRoLm1pbigyNDAsIE1hdGgucm91bmQodGhpcy52aWV3VyAqIDAuMjEpKSk7XG5cbiAgICAvLyBQZWRlc3RhbCAmIHN0ZWVsIGhvdXNpbmdcbiAgICB0aGlzLmJhcnJpZXJQb3N0R2Z4LmNsZWFyKCk7XG4gICAgLy8gQ29uY3JldGUgZm9vdGluZ1xuICAgIHRoaXMuYmFycmllclBvc3RHZnguZmlsbFN0eWxlKDB4NGM1NDU5LCAxKTtcbiAgICB0aGlzLmJhcnJpZXJQb3N0R2Z4LmZpbGxSZWN0KHBvc3RYIC0gMTgsIGJhc2VZIC0gMTAsIDM2LCAxMik7XG4gICAgdGhpcy5iYXJyaWVyUG9zdEdmeC5saW5lU3R5bGUoMiwgMHgxMjE2MTksIDEpO1xuICAgIHRoaXMuYmFycmllclBvc3RHZnguc3Ryb2tlUmVjdChwb3N0WCAtIDE4LCBiYXNlWSAtIDEwLCAzNiwgMTIpO1xuXG4gICAgLy8gWWVsbG93LWJsYWNrIGhhemFyZCBwZWRlc3RhbCBib3hcbiAgICB0aGlzLmJhcnJpZXJQb3N0R2Z4LmZpbGxTdHlsZSgweDJkMzUzYiwgMSk7XG4gICAgdGhpcy5iYXJyaWVyUG9zdEdmeC5maWxsUmVjdChwb3N0WCAtIDEzLCBiYXNlWSAtIHBvc3RILCAyNiwgcG9zdEggLSAxMCk7XG4gICAgdGhpcy5iYXJyaWVyUG9zdEdmeC5saW5lU3R5bGUoMiwgMHgxMTE1MTgsIDEpO1xuICAgIHRoaXMuYmFycmllclBvc3RHZnguc3Ryb2tlUmVjdChwb3N0WCAtIDEzLCBiYXNlWSAtIHBvc3RILCAyNiwgcG9zdEggLSAxMCk7XG5cbiAgICAvLyBIYXphcmQgc3RyaXBlIG9uIHBvc3RcbiAgICB0aGlzLmJhcnJpZXJQb3N0R2Z4LmZpbGxTdHlsZSgweGM5OGEyMiwgMSk7XG4gICAgdGhpcy5iYXJyaWVyUG9zdEdmeC5maWxsUmVjdChwb3N0WCAtIDEwLCBiYXNlWSAtIHBvc3RIICsgMjQsIDIwLCA4KTtcbiAgICB0aGlzLmJhcnJpZXJQb3N0R2Z4LmZpbGxTdHlsZSgweDE4MWMxZiwgMSk7XG4gICAgdGhpcy5iYXJyaWVyUG9zdEdmeC5maWxsUmVjdChwb3N0WCAtIDQsIGJhc2VZIC0gcG9zdEggKyAyNCwgNiwgOCk7XG5cbiAgICAvLyBQaXZvdCBib2x0XG4gICAgdGhpcy5iYXJyaWVyUG9zdEdmeC5maWxsU3R5bGUoMHg4Yjk5YTMsIDEpO1xuICAgIHRoaXMuYmFycmllclBvc3RHZnguZmlsbENpcmNsZShwb3N0WCwgcGl2b3RZLCA2KTtcbiAgICB0aGlzLmJhcnJpZXJQb3N0R2Z4LmxpbmVTdHlsZSgyLCAweDExMTUxOCwgMSk7XG4gICAgdGhpcy5iYXJyaWVyUG9zdEdmeC5zdHJva2VDaXJjbGUocG9zdFgsIHBpdm90WSwgNik7XG5cbiAgICAvLyBSZWQtYW5kLXdoaXRlIHN0cmlwZWQgYmFycmllciBhcm0gZXh0ZW5kaW5nIExFRlQgYWNyb3NzIHRoZSBsYW5lIChmcm9tIHBpdm90WCB0b3dhcmQgdmVoaWNsZSlcbiAgICB0aGlzLmJhcnJpZXJBcm1Db250YWluZXIuc2V0UG9zaXRpb24ocG9zdFgsIHBpdm90WSk7XG4gICAgdGhpcy5iYXJyaWVyQXJtR2Z4LmNsZWFyKCk7XG5cbiAgICAvLyBDb3VudGVyd2VpZ2h0IG9uIHJpZ2h0IHNpZGUgb2YgcGl2b3RcbiAgICB0aGlzLmJhcnJpZXJBcm1HZnguZmlsbFN0eWxlKDB4M2E0MzRhLCAxKTtcbiAgICB0aGlzLmJhcnJpZXJBcm1HZnguZmlsbFJlY3QoNCwgLTcsIDIyLCAxNCk7XG4gICAgdGhpcy5iYXJyaWVyQXJtR2Z4LmxpbmVTdHlsZSgyLCAweDExMTUxOCwgMSk7XG4gICAgdGhpcy5iYXJyaWVyQXJtR2Z4LnN0cm9rZVJlY3QoNCwgLTcsIDIyLCAxNCk7XG5cbiAgICAvLyBTdHJpcGVkIGFybSBleHRlbmRpbmcgdG8gdGhlIGxlZnQgKC1hcm1MZW4uLjApXG4gICAgY29uc3Qgc2VnVyA9IDE2O1xuICAgIGNvbnN0IGFybUggPSAxMDtcbiAgICBmb3IgKGxldCB4ID0gLWFybUxlbjsgeCA8IDA7IHggKz0gc2VnVykge1xuICAgICAgY29uc3QgaWR4ID0gTWF0aC5mbG9vcigoeCArIGFybUxlbikgLyBzZWdXKTtcbiAgICAgIGNvbnN0IHcgPSBNYXRoLm1pbihzZWdXLCAteCk7XG4gICAgICB0aGlzLmJhcnJpZXJBcm1HZnguZmlsbFN0eWxlKGlkeCAlIDIgPT09IDAgPyAweGQ5MzgzMiA6IDB4ZWFlNGQ1LCAxKTtcbiAgICAgIHRoaXMuYmFycmllckFybUdmeC5maWxsUmVjdCh4LCAtYXJtSCAvIDIsIHcsIGFybUgpO1xuICAgIH1cbiAgICB0aGlzLmJhcnJpZXJBcm1HZngubGluZVN0eWxlKDIsIDB4MTExNTE4LCAxKTtcbiAgICB0aGlzLmJhcnJpZXJBcm1HZnguc3Ryb2tlUmVjdCgtYXJtTGVuLCAtYXJtSCAvIDIsIGFybUxlbiwgYXJtSCk7XG5cbiAgICB0aGlzLmJhcnJpZXJBcm1Db250YWluZXIuc2V0QW5nbGUodGhpcy5iYXJyaWVyQW5nbGUpO1xuICB9XG5cbiAgcHVibGljIHVwZGF0ZShfdGltZTogbnVtYmVyLCBkZWx0YTogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgZHQgPSBNYXRoLm1pbigwLjA1LCBkZWx0YSAvIDEwMDApO1xuICAgIHRoaXMuc3RlcFNpbShkdCk7XG4gIH1cblxuICBwdWJsaWMgc3RlcFNpbShkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgdGhpcy5lbGFwc2VkICs9IGR0O1xuXG4gICAgLy8gMS4gQmFycmllciBzbW9vdGggaHlkcmF1bGljIHJvdGF0aW9uXG4gICAgY29uc3QgYW5nbGVEaWZmID0gdGhpcy5iYXJyaWVyVGFyZ2V0QW5nbGUgLSB0aGlzLmJhcnJpZXJBbmdsZTtcbiAgICBpZiAoTWF0aC5hYnMoYW5nbGVEaWZmKSA+IDAuMikge1xuICAgICAgdGhpcy5iYXJyaWVyQW5nbGUgKz0gYW5nbGVEaWZmICogTWF0aC5taW4oMSwgZHQgKiA4LjUpO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLmJhcnJpZXJBbmdsZSA9IHRoaXMuYmFycmllclRhcmdldEFuZ2xlO1xuICAgIH1cbiAgICBpZiAodGhpcy5iYXJyaWVyQXJtQ29udGFpbmVyKSB7XG4gICAgICB0aGlzLmJhcnJpZXJBcm1Db250YWluZXIuc2V0QW5nbGUodGhpcy5iYXJyaWVyQW5nbGUpO1xuICAgIH1cblxuICAgIC8vIDIuIEJlYWNvbiBsYW1wIGdsb3dcbiAgICBpZiAodGhpcy5iZWFjb25GbGFzaFRpbWVyID4gMCkge1xuICAgICAgdGhpcy5iZWFjb25GbGFzaFRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5iZWFjb25GbGFzaFRpbWVyIC0gZHQpO1xuICAgIH1cbiAgICB0aGlzLmRyYXdCZWFjb25BbmRBdG1vc3BoZXJlKCk7XG5cbiAgICAvLyAzLiBWZWhpY2xlIG1vdmVtZW50IHN0YXRlIG1hY2hpbmVcbiAgICBpZiAodGhpcy52ZWhpY2xlU3ByaXRlICYmIHRoaXMudmVoaWNsZVBoYXNlICE9PSAnbm9uZScpIHtcbiAgICAgIGNvbnN0IGRyaXZlU3BlZWQgPSBNYXRoLm1heCg0MjAsIHRoaXMudmlld1cgKiAwLjU4KTtcbiAgICAgIGlmICh0aGlzLnZlaGljbGVQaGFzZSA9PT0gJ2VudGVyaW5nJykge1xuICAgICAgICBjb25zdCBkaXN0ID0gdGhpcy52ZWhpY2xlVGFyZ2V0WCAtIHRoaXMudmVoaWNsZVg7XG4gICAgICAgIGNvbnN0IHN0ZXAgPSBNYXRoLm1heCgxMjAsIE1hdGgubWluKGRyaXZlU3BlZWQsIGRpc3QgKiA0LjUpKSAqIGR0O1xuICAgICAgICB0aGlzLnZlaGljbGVYICs9IHN0ZXA7XG4gICAgICAgIGlmICh0aGlzLnZlaGljbGVYID49IHRoaXMudmVoaWNsZVRhcmdldFggLSAyKSB7XG4gICAgICAgICAgdGhpcy52ZWhpY2xlWCA9IHRoaXMudmVoaWNsZVRhcmdldFg7XG4gICAgICAgICAgdGhpcy52ZWhpY2xlUGhhc2UgPSAnd2FpdGluZyc7XG4gICAgICAgICAgdGhpcy5vblZlaGljbGVBcnJpdmVkPy4oKTtcbiAgICAgICAgfVxuICAgICAgfSBlbHNlIGlmICh0aGlzLnZlaGljbGVQaGFzZSA9PT0gJ3Bhc3NpbmcnKSB7XG4gICAgICAgIHRoaXMudmVoaWNsZVggKz0gZHJpdmVTcGVlZCAqIDEuMTUgKiBkdDtcbiAgICAgICAgaWYgKHRoaXMudmVoaWNsZVggPiB0aGlzLnZpZXdXICsgMjQwKSB7XG4gICAgICAgICAgdGhpcy52ZWhpY2xlUGhhc2UgPSAnbm9uZSc7XG4gICAgICAgICAgdGhpcy5iYXJyaWVyVGFyZ2V0QW5nbGUgPSAwO1xuICAgICAgICAgIHRoaXMub25WZWhpY2xlQ2xlYXJlZD8uKCk7XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSBpZiAodGhpcy52ZWhpY2xlUGhhc2UgPT09ICdyZXZlcnNpbmcnKSB7XG4gICAgICAgIHRoaXMudmVoaWNsZVggLT0gZHJpdmVTcGVlZCAqIDAuOSAqIGR0O1xuICAgICAgICBpZiAodGhpcy52ZWhpY2xlWCA8IC0yNDApIHtcbiAgICAgICAgICB0aGlzLnZlaGljbGVQaGFzZSA9ICdub25lJztcbiAgICAgICAgICB0aGlzLm9uVmVoaWNsZUNsZWFyZWQ/LigpO1xuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIC8vIFN1YnRsZSBlbmdpbmUgaWRsZSBydW1ibGVcbiAgICAgIGNvbnN0IHJ1bWJsZSA9IE1hdGguc2luKHRoaXMuZWxhcHNlZCAqIDMyKSAqICh0aGlzLnZlaGljbGVQaGFzZSA9PT0gJ3dhaXRpbmcnID8gMC45IDogMS40KTtcbiAgICAgIHRoaXMudmVoaWNsZVNwcml0ZS5zZXRQb3NpdGlvbih0aGlzLnZlaGljbGVYLCB0aGlzLnZlaGljbGVZICsgcnVtYmxlKTtcblxuICAgICAgLy8gRHJhdyB3YXJtIGhlYWRsaWdodCBjb25lXG4gICAgICB0aGlzLmRyYXdIZWFkbGlnaHRzKCk7XG5cbiAgICAgIC8vIFNwYXduIHN1YnRsZSBleGhhdXN0IHB1ZmZzXG4gICAgICBpZiAoTWF0aC5yYW5kb20oKSA8IGR0ICogNykge1xuICAgICAgICBjb25zdCBtZXRyaWNzID0gVkVISUNMRV9NRVRSSUNTW3RoaXMudmVoaWNsZUtpbmRdO1xuICAgICAgICBjb25zdCBzcHJpdGVXID0gKHRoaXMudmVoaWNsZVNwcml0ZS53aWR0aCB8fCA1MTIpICogdGhpcy52ZWhpY2xlU2NhbGU7XG4gICAgICAgIHRoaXMuZXhoYXVzdFB1ZmZzLnB1c2goe1xuICAgICAgICAgIHg6IHRoaXMudmVoaWNsZVggLSBzcHJpdGVXICogbWV0cmljcy5leGhhdXN0WFJhdGlvLFxuICAgICAgICAgIHk6IHRoaXMudmVoaWNsZVkgLSAxMixcbiAgICAgICAgICB2eDogLTI0IC0gTWF0aC5yYW5kb20oKSAqIDE4LFxuICAgICAgICAgIHZ5OiAtMTQgLSBNYXRoLnJhbmRvbSgpICogMTQsXG4gICAgICAgICAgcjogNCArIE1hdGgucmFuZG9tKCkgKiA0LFxuICAgICAgICAgIGFscGhhOiAwLjM0LFxuICAgICAgICB9KTtcbiAgICAgIH1cbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5oZWFkbGlnaHRHZng/LmNsZWFyKCk7XG4gICAgfVxuXG4gICAgLy8gNC4gRXhoYXVzdCBwYXJ0aWNsZXNcbiAgICB0aGlzLnVwZGF0ZUV4aGF1c3QoZHQpO1xuXG4gICAgLy8gNS4gRGlhZ29uYWwgY29sZCByYWluXG4gICAgdGhpcy51cGRhdGVSYWluKGR0KTtcbiAgfVxuXG4gIHByaXZhdGUgZHJhd0JlYWNvbkFuZEF0bW9zcGhlcmUoKTogdm9pZCB7XG4gICAgLy8gU3dlZXBpbmcgd2F0Y2h0b3dlciBzZWFyY2hsaWdodFxuICAgIHRoaXMuc2VhcmNobGlnaHRHZnguY2xlYXIoKTtcbiAgICBjb25zdCB0b3dlclggPSB0aGlzLnZpZXdXICogMC4yNTtcbiAgICBjb25zdCB0b3dlclkgPSB0aGlzLnNreVZpZXdIICogMC4yMjtcbiAgICBjb25zdCBzd2VlcCA9IE1hdGguc2luKHRoaXMuZWxhcHNlZCAqIDAuNTUpICogMC4yOCArIDAuMzI7XG4gICAgY29uc3QgbGVuID0gdGhpcy52aWV3VyAqIDAuNDI7XG4gICAgY29uc3Qgc3ByZWFkID0gMC4xMjtcbiAgICB0aGlzLnNlYXJjaGxpZ2h0R2Z4LmZpbGxTdHlsZSgweGRkZThjYywgMC4wNik7XG4gICAgdGhpcy5zZWFyY2hsaWdodEdmeC5iZWdpblBhdGgoKTtcbiAgICB0aGlzLnNlYXJjaGxpZ2h0R2Z4Lm1vdmVUbyh0b3dlclgsIHRvd2VyWSk7XG4gICAgdGhpcy5zZWFyY2hsaWdodEdmeC5saW5lVG8oXG4gICAgICB0b3dlclggKyBNYXRoLmNvcyhzd2VlcCAtIHNwcmVhZCkgKiBsZW4sXG4gICAgICB0b3dlclkgKyBNYXRoLnNpbihzd2VlcCAtIHNwcmVhZCkgKiBsZW5cbiAgICApO1xuICAgIHRoaXMuc2VhcmNobGlnaHRHZngubGluZVRvKFxuICAgICAgdG93ZXJYICsgTWF0aC5jb3Moc3dlZXAgKyBzcHJlYWQpICogbGVuLFxuICAgICAgdG93ZXJZICsgTWF0aC5zaW4oc3dlZXAgKyBzcHJlYWQpICogbGVuXG4gICAgKTtcbiAgICB0aGlzLnNlYXJjaGxpZ2h0R2Z4LmNsb3NlUGF0aCgpO1xuICAgIHRoaXMuc2VhcmNobGlnaHRHZnguZmlsbFBhdGgoKTtcblxuICAgIC8vIEZsaWNrZXJpbmcgc29kaXVtIHN0cmVldGxhbXAgaGFsb1xuICAgIHRoaXMubGFtcEdsb3dHZnguY2xlYXIoKTtcbiAgICBjb25zdCBmbGlja2VyID0gMC44OCArIE1hdGguc2luKHRoaXMuZWxhcHNlZCAqIDE5KSAqIDAuMDQgKyAoTWF0aC5zaW4odGhpcy5lbGFwc2VkICogNy4zKSA+IDAuOTIgPyAtMC4xNCA6IDApO1xuICAgIGNvbnN0IGxhbXBYID0gdGhpcy52aWV3VyAqIDAuNTg7XG4gICAgY29uc3QgbGFtcFkgPSB0aGlzLnNreVZpZXdIICogMC4yNTtcbiAgICB0aGlzLmxhbXBHbG93R2Z4LmZpbGxTdHlsZSgweGYyYTUzOCwgMC4wNyAqIGZsaWNrZXIpO1xuICAgIHRoaXMubGFtcEdsb3dHZnguZmlsbENpcmNsZShsYW1wWCwgbGFtcFksIHRoaXMuc2t5Vmlld0ggKiAwLjM2KTtcblxuICAgIC8vIEJhcnJpZXIgc2lnbmFsIGJlYWNvbiBsaWdodCBvbiB0b3Agb2YgdGhlIHBvc3RcbiAgICB0aGlzLmJlYWNvbkdsb3dHZnguY2xlYXIoKTtcbiAgICBjb25zdCBwb3N0SCA9IE1hdGgubWF4KDU0LCBNYXRoLm1pbig5MiwgTWF0aC5yb3VuZCh0aGlzLnNreVZpZXdIICogMC4yMikpKTtcbiAgICBjb25zdCBieCA9IHRoaXMuYmFycmllclg7XG4gICAgY29uc3QgYnkgPSB0aGlzLnJvYWRZICsgNCAtIHBvc3RIIC0gNjtcbiAgICBjb25zdCBwdWxzZSA9XG4gICAgICB0aGlzLmJlYWNvbkZsYXNoVGltZXIgPiAwXG4gICAgICAgID8gMC41NSArIE1hdGguYWJzKE1hdGguc2luKHRoaXMuZWxhcHNlZCAqIDE4KSkgKiAwLjQ1XG4gICAgICAgIDogMC43MiArIE1hdGguc2luKHRoaXMuZWxhcHNlZCAqIDQpICogMC4xNjtcblxuICAgIHRoaXMuYmVhY29uR2xvd0dmeC5maWxsU3R5bGUodGhpcy5iZWFjb25Db2xvciwgMC4yMiAqIHB1bHNlKTtcbiAgICB0aGlzLmJlYWNvbkdsb3dHZnguZmlsbENpcmNsZShieCwgYnksIDIyKTtcbiAgICB0aGlzLmJlYWNvbkdsb3dHZnguZmlsbFN0eWxlKHRoaXMuYmVhY29uQ29sb3IsIDAuOTUpO1xuICAgIHRoaXMuYmVhY29uR2xvd0dmeC5maWxsQ2lyY2xlKGJ4LCBieSwgNSk7XG4gICAgdGhpcy5iZWFjb25HbG93R2Z4LmxpbmVTdHlsZSgxLjUsIDB4MTExNTE4LCAxKTtcbiAgICB0aGlzLmJlYWNvbkdsb3dHZnguc3Ryb2tlQ2lyY2xlKGJ4LCBieSwgNSk7XG4gIH1cblxuICBwcml2YXRlIGRyYXdIZWFkbGlnaHRzKCk6IHZvaWQge1xuICAgIHRoaXMuaGVhZGxpZ2h0R2Z4LmNsZWFyKCk7XG4gICAgaWYgKCF0aGlzLnZlaGljbGVTcHJpdGUpIHJldHVybjtcbiAgICBjb25zdCBtZXRyaWNzID0gVkVISUNMRV9NRVRSSUNTW3RoaXMudmVoaWNsZUtpbmRdO1xuICAgIGNvbnN0IHNwcml0ZVcgPSAodGhpcy52ZWhpY2xlU3ByaXRlLndpZHRoIHx8IDUxMikgKiB0aGlzLnZlaGljbGVTY2FsZTtcbiAgICBjb25zdCBzcHJpdGVIID0gKHRoaXMudmVoaWNsZVNwcml0ZS5oZWlnaHQgfHwgMjU2KSAqIHRoaXMudmVoaWNsZVNjYWxlO1xuICAgIGNvbnN0IGZyb250WCA9IHRoaXMudmVoaWNsZVggKyBzcHJpdGVXICogKG1ldHJpY3MuZnJvbnRSYXRpbyAtIDAuMDUpO1xuICAgIGNvbnN0IGxhbXBZID0gdGhpcy52ZWhpY2xlWSAtIHNwcml0ZUggKiBtZXRyaWNzLmhlYWRsaWdodFlSYXRpbztcblxuICAgIHRoaXMuaGVhZGxpZ2h0R2Z4LmZpbGxTdHlsZSgweGZmZDI3YSwgMC4xNCk7XG4gICAgdGhpcy5oZWFkbGlnaHRHZnguYmVnaW5QYXRoKCk7XG4gICAgdGhpcy5oZWFkbGlnaHRHZngubW92ZVRvKGZyb250WCwgbGFtcFkgLSA1KTtcbiAgICB0aGlzLmhlYWRsaWdodEdmeC5saW5lVG8oZnJvbnRYICsgMTY1LCBsYW1wWSAtIDM0KTtcbiAgICB0aGlzLmhlYWRsaWdodEdmeC5saW5lVG8oZnJvbnRYICsgMTY1LCBsYW1wWSArIDM4KTtcbiAgICB0aGlzLmhlYWRsaWdodEdmeC5saW5lVG8oZnJvbnRYLCBsYW1wWSArIDYpO1xuICAgIHRoaXMuaGVhZGxpZ2h0R2Z4LmNsb3NlUGF0aCgpO1xuICAgIHRoaXMuaGVhZGxpZ2h0R2Z4LmZpbGxQYXRoKCk7XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZUV4aGF1c3QoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIHRoaXMuZXhoYXVzdEdmeC5jbGVhcigpO1xuICAgIGZvciAobGV0IGkgPSB0aGlzLmV4aGF1c3RQdWZmcy5sZW5ndGggLSAxOyBpID49IDA7IGktLSkge1xuICAgICAgY29uc3QgcCA9IHRoaXMuZXhoYXVzdFB1ZmZzW2ldO1xuICAgICAgcC54ICs9IHAudnggKiBkdDtcbiAgICAgIHAueSArPSBwLnZ5ICogZHQ7XG4gICAgICBwLnIgKz0gMTAgKiBkdDtcbiAgICAgIHAuYWxwaGEgLT0gMC40MiAqIGR0O1xuICAgICAgaWYgKHAuYWxwaGEgPD0gMCkge1xuICAgICAgICB0aGlzLmV4aGF1c3RQdWZmcy5zcGxpY2UoaSwgMSk7XG4gICAgICAgIGNvbnRpbnVlO1xuICAgICAgfVxuICAgICAgdGhpcy5leGhhdXN0R2Z4LmZpbGxTdHlsZSgweDg4OTQ5YywgcC5hbHBoYSk7XG4gICAgICB0aGlzLmV4aGF1c3RHZnguZmlsbENpcmNsZShwLngsIHAueSwgcC5yKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZVJhaW4oZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIHRoaXMucmFpbkdmeC5jbGVhcigpO1xuICAgIGNvbnN0IG1heFkgPSB0aGlzLnNreVZpZXdIICsgMTA7XG4gICAgZm9yIChjb25zdCBkIG9mIHRoaXMucmFpbkRyb3BzKSB7XG4gICAgICBkLnggLT0gZC5zcGVlZCAqIDAuMjIgKiBkdDtcbiAgICAgIGQueSArPSBkLnNwZWVkICogZHQ7XG4gICAgICBpZiAoZC55ID4gbWF4WSkge1xuICAgICAgICBkLnkgPSAtMjA7XG4gICAgICAgIGQueCA9IE1hdGgucmFuZG9tKCkgKiAodGhpcy52aWV3VyArIDE0MCk7XG4gICAgICB9XG4gICAgICBpZiAoZC54IDwgLTMwKSB7XG4gICAgICAgIGQueCA9IHRoaXMudmlld1cgKyAyMDtcbiAgICAgIH1cbiAgICAgIHRoaXMucmFpbkdmeC5saW5lU3R5bGUoMSwgMHhhOGJjYzgsIGQuYWxwaGEpO1xuICAgICAgdGhpcy5yYWluR2Z4LmxpbmVCZXR3ZWVuKGQueCwgZC55LCBkLnggLSBkLmxlbiAqIDAuMjIsIGQueSArIGQubGVuKTtcbiAgICB9XG4gIH1cbn1cbiIsICJleHBvcnQgY29uc3QgUE9SVFJBSVRfQ09MUyA9IDQ7XG5leHBvcnQgY29uc3QgUE9SVFJBSVRfUk9XUyA9IDQ7XG5leHBvcnQgY29uc3QgUE9SVFJBSVRfQ09VTlQgPSBQT1JUUkFJVF9DT0xTICogUE9SVFJBSVRfUk9XUztcblxuZXhwb3J0IHR5cGUgUG9ydHJhaXRSZW5kZXJNb2RlID0gJ2RvYycgfCAnY2N0dic7XG5cbi8qKlxuICogRHJhd3MgYSBkcml2ZXIgcG9ydHJhaXQgZnJvbSB0aGUgcHJlbG9hZGVkIDR4NCBQaGFzZXIgdGV4dHVyZSBhdGxhcyBvbnRvIGEgMkQgY2FudmFzLlxuICogU3VwcG9ydHMgdHdvIGRpc3RpbmN0IHZpc3VhbCBwcmVzZW50YXRpb25zIG9mIHRoZSBleGFjdCBzYW1lIGNoYXJhY3RlcjpcbiAqIC0gJ2RvYyc6IEFnZWQgMTk4MHMgbGFtaW5hdGVkIGNoZWNrcG9pbnQgcGFzcyAvIGRyaXZlcidzIGxpY2Vuc2UgSUQgcGhvdG9cbiAqIC0gJ2NjdHYnOiBMaXZlIGNoZWNrcG9pbnQgc2VjdXJpdHkgY2FtZXJhIGZlZWQgd2l0aCBzdWJ0bGUgZ3JlZW4gcGhvc3Bob3IgZ3JhZGluZyxcbiAqICAgICAgICAgICBDUlQgc2NhbmxpbmVzLCB2aWV3ZmluZGVyIGNvcm5lcnMsIGdyYWluLCBhbmQgYmxpbmtpbmcgUkVDIGluZGljYXRvci5cbiAqIEluY2x1ZGVzIGEgZGV0ZXJtaW5pc3RpYyBwaXhlbC1hcnQgZmFsbGJhY2sgaWYgdGhlIGF0bGFzIGlzIGV2ZXIgdW5hdmFpbGFibGUuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBkcmF3UG9ydHJhaXRDYW52YXMoXG4gIGNhbnZhczogSFRNTENhbnZhc0VsZW1lbnQsXG4gIHNvdXJjZUltZzogSFRNTEltYWdlRWxlbWVudCB8IEhUTUxDYW52YXNFbGVtZW50IHwgbnVsbCxcbiAgcG9ydHJhaXRJbmRleDogbnVtYmVyLFxuICBtb2RlOiBQb3J0cmFpdFJlbmRlck1vZGUsXG4gIHRpY2sgPSAwXG4pOiB2b2lkIHtcbiAgY29uc3QgY3R4ID0gY2FudmFzLmdldENvbnRleHQoJzJkJyk7XG4gIGlmICghY3R4KSByZXR1cm47XG5cbiAgY29uc3QgdyA9IGNhbnZhcy53aWR0aDtcbiAgY29uc3QgaCA9IGNhbnZhcy5oZWlnaHQ7XG4gIGNvbnN0IGlkeCA9ICgocG9ydHJhaXRJbmRleCAlIFBPUlRSQUlUX0NPVU5UKSArIFBPUlRSQUlUX0NPVU5UKSAlIFBPUlRSQUlUX0NPVU5UO1xuXG4gIGN0eC5zYXZlKCk7XG4gIGN0eC5jbGVhclJlY3QoMCwgMCwgdywgaCk7XG4gIGN0eC5pbWFnZVNtb290aGluZ0VuYWJsZWQgPSBmYWxzZTtcblxuICAvLyAxLiBCYWNrZHJvcFxuICBpZiAobW9kZSA9PT0gJ2RvYycpIHtcbiAgICBjb25zdCBncmFkID0gY3R4LmNyZWF0ZUxpbmVhckdyYWRpZW50KDAsIDAsIDAsIGgpO1xuICAgIGdyYWQuYWRkQ29sb3JTdG9wKDAsICcjYzZiYmEwJyk7XG4gICAgZ3JhZC5hZGRDb2xvclN0b3AoMSwgJyM5ZjkzNzcnKTtcbiAgICBjdHguZmlsbFN0eWxlID0gZ3JhZDtcbiAgICBjdHguZmlsbFJlY3QoMCwgMCwgdywgaCk7XG5cbiAgICAvLyBTdWJ0bGUgbWF0dGUgc3R1ZGlvIHBhcGVyIHRleHR1cmUgbGluZXNcbiAgICBjdHguZmlsbFN0eWxlID0gJ3JnYmEoNjAsIDUyLCAzOCwgMC4wNSknO1xuICAgIGZvciAobGV0IHkgPSAwOyB5IDwgaDsgeSArPSA0KSB7XG4gICAgICBjdHguZmlsbFJlY3QoMCwgeSwgdywgMSk7XG4gICAgfVxuICB9IGVsc2Uge1xuICAgIC8vIERhcmsgY29uY3JldGUvc3RlZWwgY2hlY2twb2ludCBib290aCBiYWNrZHJvcFxuICAgIGNvbnN0IGdyYWQgPSBjdHguY3JlYXRlTGluZWFyR3JhZGllbnQoMCwgMCwgMCwgaCk7XG4gICAgZ3JhZC5hZGRDb2xvclN0b3AoMCwgJyMxODI2MjAnKTtcbiAgICBncmFkLmFkZENvbG9yU3RvcCgxLCAnIzBjMTUxMicpO1xuICAgIGN0eC5maWxsU3R5bGUgPSBncmFkO1xuICAgIGN0eC5maWxsUmVjdCgwLCAwLCB3LCBoKTtcblxuICAgIC8vIFN1YnRsZSBib290aCB3aW5kb3cgdmVydGljYWwgbXVsbGlvbiBzaWxob3VldHRlIGJlaGluZCBkcml2ZXJcbiAgICBjdHguZmlsbFN0eWxlID0gJ3JnYmEoNDIsIDcyLCA1OCwgMC4yOCknO1xuICAgIGN0eC5maWxsUmVjdChNYXRoLnJvdW5kKHcgKiAwLjE0KSwgMCwgMywgaCk7XG4gICAgY3R4LmZpbGxSZWN0KE1hdGgucm91bmQodyAqIDAuODQpLCAwLCAzLCBoKTtcbiAgICBjdHguZmlsbFJlY3QoMCwgTWF0aC5yb3VuZChoICogMC4yMiksIHcsIDIpO1xuICB9XG5cbiAgLy8gMi4gUG9ydHJhaXQgc3ByaXRlIChmcm9tIFBoYXNlciB0ZXh0dXJlKSBvciBwcm9jZWR1cmFsIHBpeGVsLWFydCBmYWxsYmFja1xuICBjb25zdCBpbWdXID1cbiAgICBzb3VyY2VJbWcgaW5zdGFuY2VvZiBIVE1MSW1hZ2VFbGVtZW50XG4gICAgICA/IHNvdXJjZUltZy5uYXR1cmFsV2lkdGggfHwgc291cmNlSW1nLndpZHRoXG4gICAgICA6IHNvdXJjZUltZ1xuICAgICAgPyBzb3VyY2VJbWcud2lkdGhcbiAgICAgIDogMDtcbiAgY29uc3QgaW1nSCA9XG4gICAgc291cmNlSW1nIGluc3RhbmNlb2YgSFRNTEltYWdlRWxlbWVudFxuICAgICAgPyBzb3VyY2VJbWcubmF0dXJhbEhlaWdodCB8fCBzb3VyY2VJbWcuaGVpZ2h0XG4gICAgICA6IHNvdXJjZUltZ1xuICAgICAgPyBzb3VyY2VJbWcuaGVpZ2h0XG4gICAgICA6IDA7XG5cbiAgaWYgKHNvdXJjZUltZyAmJiBpbWdXID4gMCAmJiBpbWdIID4gMCkge1xuICAgIGNvbnN0IGNvbCA9IGlkeCAlIFBPUlRSQUlUX0NPTFM7XG4gICAgY29uc3Qgcm93ID0gTWF0aC5mbG9vcihpZHggLyBQT1JUUkFJVF9DT0xTKTtcbiAgICBjb25zdCBjZWxsVyA9IGltZ1cgLyBQT1JUUkFJVF9DT0xTO1xuICAgIGNvbnN0IGNlbGxIID0gaW1nSCAvIFBPUlRSQUlUX1JPV1M7XG4gICAgY29uc3Qgc3ggPSBNYXRoLnJvdW5kKGNvbCAqIGNlbGxXKTtcbiAgICBjb25zdCBzeSA9IE1hdGgucm91bmQocm93ICogY2VsbEgpO1xuICAgIGNvbnN0IHN3ID0gTWF0aC5yb3VuZChjZWxsVyk7XG4gICAgY29uc3Qgc2ggPSBNYXRoLnJvdW5kKGNlbGxIKTtcblxuICAgIC8vIEZpdCBwb3J0cmFpdCBjbGVhbmx5IHRvIGNhbnZhcyB3aWR0aC9oZWlnaHQsIGJvdHRvbS1hbmNob3JlZCBzbyBzaG91bGRlcnMgbWVldCBmcmFtZSBlZGdlXG4gICAgY29uc3QgZHJhd1NjYWxlID0gTWF0aC5taW4oKHcgKiAwLjk4KSAvIHN3LCAoaCAqIDAuOTYpIC8gc2gpO1xuICAgIGNvbnN0IGR3ID0gTWF0aC5yb3VuZChzdyAqIGRyYXdTY2FsZSk7XG4gICAgY29uc3QgZGggPSBNYXRoLnJvdW5kKHNoICogZHJhd1NjYWxlKTtcbiAgICBjb25zdCBkeCA9IE1hdGgucm91bmQoKHcgLSBkdykgLyAyKTtcbiAgICBjb25zdCBkeSA9IGggLSBkaDtcblxuICAgIGN0eC5kcmF3SW1hZ2Uoc291cmNlSW1nLCBzeCwgc3ksIHN3LCBzaCwgZHgsIGR5LCBkdywgZGgpO1xuICB9IGVsc2Uge1xuICAgIGRyYXdQcm9jZWR1cmFsRmFsbGJhY2tQb3J0cmFpdChjdHgsIHcsIGgsIGlkeCk7XG4gIH1cblxuICAvLyAzLiBNb2RlLXNwZWNpZmljIGF0bW9zcGhlcmljIGZpbmlzaGluZyBwYXNzXG4gIGlmIChtb2RlID09PSAnZG9jJykge1xuICAgIC8vIFN1YnRsZSB3YXJtIDE5ODBzIHBob3RvIHBhdGluYVxuICAgIGN0eC5maWxsU3R5bGUgPSAncmdiYSgxNzYsIDE1MiwgMTA4LCAwLjExKSc7XG4gICAgY3R4LmZpbGxSZWN0KDAsIDAsIHcsIGgpO1xuXG4gICAgLy8gU3VidGxlIGNvcm5lciBwaG90by1zZWFsIGFyYyAobG93ZXIgcmlnaHQpIHRvIGxvb2sgYXV0aGVudGljYWxseSBzdGFtcGVkIGludG8gdGhlIHBhc3NcbiAgICBjdHguc3Ryb2tlU3R5bGUgPSAncmdiYSgyNiwgNjAsIDkyLCAwLjMyKSc7XG4gICAgY3R4LmxpbmVXaWR0aCA9IE1hdGgubWF4KDEuNSwgdyAqIDAuMDE4KTtcbiAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgY3R4LmFyYyh3ICsgdyAqIDAuMDQsIGggKyBoICogMC4wMiwgdyAqIDAuMzQsIE1hdGguUEksIE1hdGguUEkgKiAxLjU1KTtcbiAgICBjdHguc3Ryb2tlKCk7XG5cbiAgICAvLyBJbm5lciBwaG90byBib3JkZXIgdmlnbmV0dGVcbiAgICBjb25zdCB2aWcgPSBjdHguY3JlYXRlUmFkaWFsR3JhZGllbnQodyAvIDIsIGggKiAwLjQ4LCB3ICogMC4yOCwgdyAvIDIsIGggKiAwLjUsIHcgKiAwLjcyKTtcbiAgICB2aWcuYWRkQ29sb3JTdG9wKDAsICdyZ2JhKDAsMCwwLDApJyk7XG4gICAgdmlnLmFkZENvbG9yU3RvcCgxLCAncmdiYSgzOCwgMzIsIDIwLCAwLjI0KScpO1xuICAgIGN0eC5maWxsU3R5bGUgPSB2aWc7XG4gICAgY3R4LmZpbGxSZWN0KDAsIDAsIHcsIGgpO1xuICB9IGVsc2Uge1xuICAgIC8vIENDVFYgcGhvc3Bob3IgZ3JlZW4gZ3JhZGluZyAoa2VwdCBsaWdodCBzbyBmYWNpYWwgZGV0YWlscyByZW1haW4gMTAwJSBsZWdpYmxlKVxuICAgIGN0eC5maWxsU3R5bGUgPSAncmdiYSg1NCwgMTk2LCAxMTQsIDAuMTMpJztcbiAgICBjdHguZmlsbFJlY3QoMCwgMCwgdywgaCk7XG5cbiAgICAvLyBTdWJ0bGUgQ1JUIGhvcml6b250YWwgc2NhbmxpbmVzXG4gICAgY3R4LmZpbGxTdHlsZSA9ICdyZ2JhKDQsIDE0LCA5LCAwLjIwKSc7XG4gICAgZm9yIChsZXQgeSA9IDA7IHkgPCBoOyB5ICs9IDMpIHtcbiAgICAgIGN0eC5maWxsUmVjdCgwLCB5LCB3LCAxKTtcbiAgICB9XG5cbiAgICAvLyBTdWJ0bGUgYW5pbWF0ZWQgY2FtZXJhIGdyYWluIHNwZWNrbGVzIChkZXRlcm1pbmlzdGljIHBlciB0aWNrKVxuICAgIGNvbnN0IHNlZWQgPSAoaWR4ICogNzMgKyB0aWNrICogMzEpIHwgMDtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IDE4OyBpKyspIHtcbiAgICAgIGNvbnN0IGd4ID0gKChzZWVkICsgaSAqIDk3KSAqIDI5KSAlIHc7XG4gICAgICBjb25zdCBneSA9ICgoc2VlZCArIGkgKiA1MykgKiA0MykgJSBoO1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IGkgJSAyID09PSAwID8gJ3JnYmEoMTQwLCAyNTUsIDE4NSwgMC4xNiknIDogJ3JnYmEoMCwgMCwgMCwgMC4yMiknO1xuICAgICAgY3R4LmZpbGxSZWN0KE1hdGguYWJzKGd4KSwgTWF0aC5hYnMoZ3kpLCAyLCAyKTtcbiAgICB9XG5cbiAgICAvLyBDYW1lcmEgbGVucyBjb3JuZXIgdmlnbmV0dGVcbiAgICBjb25zdCB2aWcgPSBjdHguY3JlYXRlUmFkaWFsR3JhZGllbnQodyAvIDIsIGggLyAyLCB3ICogMC4zLCB3IC8gMiwgaCAvIDIsIHcgKiAwLjc1KTtcbiAgICB2aWcuYWRkQ29sb3JTdG9wKDAsICdyZ2JhKDAsMCwwLDApJyk7XG4gICAgdmlnLmFkZENvbG9yU3RvcCgxLCAncmdiYSgyLCAxMCwgNiwgMC40MiknKTtcbiAgICBjdHguZmlsbFN0eWxlID0gdmlnO1xuICAgIGN0eC5maWxsUmVjdCgwLCAwLCB3LCBoKTtcblxuICAgIC8vIFZpZXdmaW5kZXIgY29ybmVyIGJyYWNrZXRzXG4gICAgY29uc3QgYiA9IE1hdGgubWF4KDcsIE1hdGgucm91bmQodyAqIDAuMSkpO1xuICAgIGNvbnN0IG0gPSA0O1xuICAgIGN0eC5zdHJva2VTdHlsZSA9ICdyZ2JhKDkyLCAyMjQsIDE0NSwgMC42NSknO1xuICAgIGN0eC5saW5lV2lkdGggPSAxLjU7XG4gICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgIC8vIFRvcC1sZWZ0XG4gICAgY3R4Lm1vdmVUbyhtLCBtICsgYik7XG4gICAgY3R4LmxpbmVUbyhtLCBtKTtcbiAgICBjdHgubGluZVRvKG0gKyBiLCBtKTtcbiAgICAvLyBUb3AtcmlnaHRcbiAgICBjdHgubW92ZVRvKHcgLSBtIC0gYiwgbSk7XG4gICAgY3R4LmxpbmVUbyh3IC0gbSwgbSk7XG4gICAgY3R4LmxpbmVUbyh3IC0gbSwgbSArIGIpO1xuICAgIC8vIEJvdHRvbS1sZWZ0XG4gICAgY3R4Lm1vdmVUbyhtLCBoIC0gbSAtIGIpO1xuICAgIGN0eC5saW5lVG8obSwgaCAtIG0pO1xuICAgIGN0eC5saW5lVG8obSArIGIsIGggLSBtKTtcbiAgICAvLyBCb3R0b20tcmlnaHRcbiAgICBjdHgubW92ZVRvKHcgLSBtIC0gYiwgaCAtIG0pO1xuICAgIGN0eC5saW5lVG8odyAtIG0sIGggLSBtKTtcbiAgICBjdHgubGluZVRvKHcgLSBtLCBoIC0gbSAtIGIpO1xuICAgIGN0eC5zdHJva2UoKTtcblxuICAgIC8vIEJsaW5raW5nIHJlZCBSRUMgZG90IGluIHRvcC1sZWZ0XG4gICAgaWYgKHRpY2sgJSAyID09PSAwKSB7XG4gICAgICBjdHguZmlsbFN0eWxlID0gJyNmZjRkNDcnO1xuICAgICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgICAgY3R4LmFyYyhtICsgNiwgbSArIDYsIDMsIDAsIE1hdGguUEkgKiAyKTtcbiAgICAgIGN0eC5maWxsKCk7XG4gICAgfVxuICB9XG5cbiAgY3R4LnJlc3RvcmUoKTtcbn1cblxuLyoqXG4gKiBEZXRlcm1pbmlzdGljIHBpeGVsLWFydCBmYWNlIGZhbGxiYWNrIHNvIHBvcnRyYWl0cyBhcmUgbmV2ZXIgYmxhbmsgZXZlbiBpZiBhbiBhc3NldCBmYWlscyB0byBkZWNvZGUuXG4gKi9cbmZ1bmN0aW9uIGRyYXdQcm9jZWR1cmFsRmFsbGJhY2tQb3J0cmFpdChcbiAgY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsXG4gIHc6IG51bWJlcixcbiAgaDogbnVtYmVyLFxuICBpZHg6IG51bWJlclxuKTogdm9pZCB7XG4gIGNvbnN0IHNraW5Ub25lcyA9IFsnI2Q4YjQ5NicsICcjY2ZhNDg0JywgJyNlMGJmYTInLCAnI2M0OTg3OCddO1xuICBjb25zdCBjb2F0Q29sb3JzID0gWycjM2I0NDM4JywgJyMyYzM2NDInLCAnIzRhM2QzMScsICcjMzgzYzQwJywgJyM0ZjNhMzInLCAnIzJmM2QzNiddO1xuICBjb25zdCBoYWlyQ29sb3JzID0gWycjMjYyMTFlJywgJyM0ZDM5MjgnLCAnIzdkNzg3MCcsICcjYTY4YjViJywgJyMxYzFkMjEnXTtcblxuICBjb25zdCBza2luID0gc2tpblRvbmVzW2lkeCAlIHNraW5Ub25lcy5sZW5ndGhdO1xuICBjb25zdCBjb2F0ID0gY29hdENvbG9yc1tpZHggJSBjb2F0Q29sb3JzLmxlbmd0aF07XG4gIGNvbnN0IGhhaXIgPSBoYWlyQ29sb3JzW2lkeCAlIGhhaXJDb2xvcnMubGVuZ3RoXTtcbiAgY29uc3QgaGFzSGF0ID0gaWR4ICUgMyA9PT0gMDtcbiAgY29uc3QgaGFzR2xhc3NlcyA9IGlkeCAlIDQgPT09IDI7XG4gIGNvbnN0IGhhc0JlYXJkID0gaWR4ICUgNSA9PT0gMCB8fCBpZHggJSA1ID09PSAzO1xuXG4gIGNvbnN0IHB4ID0gKHg6IG51bWJlciwgeTogbnVtYmVyLCBydzogbnVtYmVyLCByaDogbnVtYmVyLCBjb2xvcjogc3RyaW5nKSA9PiB7XG4gICAgY3R4LmZpbGxTdHlsZSA9IGNvbG9yO1xuICAgIGN0eC5maWxsUmVjdChcbiAgICAgIE1hdGgucm91bmQoeCAqIHcpLFxuICAgICAgTWF0aC5yb3VuZCh5ICogaCksXG4gICAgICBNYXRoLm1heCgxLCBNYXRoLnJvdW5kKHJ3ICogdykpLFxuICAgICAgTWF0aC5tYXgoMSwgTWF0aC5yb3VuZChyaCAqIGgpKVxuICAgICk7XG4gIH07XG5cbiAgLy8gU2hvdWxkZXJzIC8gY29hdFxuICBweCgwLjE0LCAwLjcyLCAwLjcyLCAwLjI4LCBjb2F0KTtcbiAgcHgoMC4zNiwgMC43MiwgMC4yOCwgMC4xNCwgJyMxYjFmMjInKTtcbiAgLy8gTmVja1xuICBweCgwLjQxLCAwLjYyLCAwLjE4LCAwLjEzLCBza2luKTtcbiAgLy8gSGVhZFxuICBweCgwLjMsIDAuMjUsIDAuNCwgMC40LCBza2luKTtcbiAgLy8gSGFpciBvciBoYXRcbiAgaWYgKGhhc0hhdCkge1xuICAgIHB4KDAuMjQsIDAuMTQsIDAuNTIsIDAuMTYsIGNvYXQpO1xuICAgIHB4KDAuMjIsIDAuMjQsIDAuNTYsIDAuMDUsICcjMWExZTIxJyk7XG4gIH0gZWxzZSB7XG4gICAgcHgoMC4yOCwgMC4xOCwgMC40NCwgMC4xMiwgaGFpcik7XG4gICAgcHgoMC4yNywgMC4yNCwgMC4wNiwgMC4xNiwgaGFpcik7XG4gICAgcHgoMC42NywgMC4yNCwgMC4wNiwgMC4xNiwgaGFpcik7XG4gIH1cbiAgLy8gRXllc1xuICBweCgwLjM3LCAwLjQsIDAuMDYsIDAuMDUsICcjMTkxYjFkJyk7XG4gIHB4KDAuNTcsIDAuNCwgMC4wNiwgMC4wNSwgJyMxOTFiMWQnKTtcbiAgLy8gR2xhc3Nlc1xuICBpZiAoaGFzR2xhc3Nlcykge1xuICAgIGN0eC5zdHJva2VTdHlsZSA9ICcjMWIxZDIwJztcbiAgICBjdHgubGluZVdpZHRoID0gTWF0aC5tYXgoMS41LCB3ICogMC4wMik7XG4gICAgY3R4LnN0cm9rZVJlY3QodyAqIDAuMzQsIGggKiAwLjM4LCB3ICogMC4xMywgaCAqIDAuMDkpO1xuICAgIGN0eC5zdHJva2VSZWN0KHcgKiAwLjUzLCBoICogMC4zOCwgdyAqIDAuMTMsIGggKiAwLjA5KTtcbiAgfVxuICAvLyBCZWFyZCBvciBtb3V0aFxuICBpZiAoaGFzQmVhcmQpIHtcbiAgICBweCgwLjMyLCAwLjUzLCAwLjM2LCAwLjE0LCBoYWlyKTtcbiAgfSBlbHNlIHtcbiAgICBweCgwLjQzLCAwLjU1LCAwLjE0LCAwLjAzLCAnIzZlNGM0MicpO1xuICB9XG59XG4iLCAiaW1wb3J0IHsgbG9hZFN0YXRlLCBzYXZlU3RhdGUgfSBmcm9tICdAcGlsbG93Zm9ydC93ZWIta2l0L3BsYXRmb3JtJztcbmltcG9ydCB7IEF1ZGlvQ29udHJvbGxlciB9IGZyb20gJy4uL2F1ZGlvJztcbmltcG9ydCB7XG4gIGRyYXdTZWFsQ2FudmFzLFxuICBldmFsdWF0ZVNoaWZ0UmFuayxcbiAgZ2VuZXJhdGVTaGlmdFJ1bGVzLFxuICBnZW5lcmF0ZVRyYXZlbGVyQ2FzZSxcbiAgU0hJRlRfRFVSQVRJT05fU0VDT05EUyxcbn0gZnJvbSAnLi4vZGF0YSc7XG5pbXBvcnQgeyBkcmF3UG9ydHJhaXRDYW52YXMgfSBmcm9tICcuLi9wb3J0cmFpdHMnO1xuaW1wb3J0IHsgQ2hlY2twb2ludFNjZW5lIH0gZnJvbSAnLi4vc2NlbmVzL0NoZWNrcG9pbnRTY2VuZSc7XG5pbXBvcnQge1xuICBHYW1lU3RhdGVTbmFwc2hvdCxcbiAgU2F2ZWRQcm9ncmVzcyxcbiAgU2NyZWVuTW9kZSxcbiAgU2hpZnRSdWxlcyxcbiAgU2hpZnRTdGF0cyxcbiAgVHJhdmVsZXJDYXNlLFxuICBWZWhpY2xlS2luZCxcbn0gZnJvbSAnLi4vdHlwZXMnO1xuXG5jb25zdCBTVE9SQUdFX0tFWSA9ICdrcHAwN19wcm9ncmVzc192MSc7XG5jb25zdCBNQUdOSUZZX1pPT00gPSAxLjM4O1xuXG5leHBvcnQgY2xhc3MgRGVza0NvbnRyb2xsZXIge1xuICBwcml2YXRlIHNjZW5lOiBDaGVja3BvaW50U2NlbmU7XG4gIHByaXZhdGUgYXVkaW86IEF1ZGlvQ29udHJvbGxlcjtcblxuICBwcml2YXRlIHNjcmVlbjogU2NyZWVuTW9kZSA9ICd0aXRsZSc7XG4gIHByaXZhdGUgcGF1c2VkID0gZmFsc2U7XG4gIHByaXZhdGUgcnVsZXM6IFNoaWZ0UnVsZXMgPSBnZW5lcmF0ZVNoaWZ0UnVsZXMoKTtcbiAgcHJpdmF0ZSBjdXJyZW50Q2FzZTogVHJhdmVsZXJDYXNlIHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgY2FzZUNvdW50ZXIgPSAwO1xuICBwcml2YXRlIGxhc3RQb3J0cmFpdEluZGV4ID0gLTE7XG4gIHByaXZhdGUgbGFzdFZlaGljbGVLaW5kOiBWZWhpY2xlS2luZCB8IG51bGwgPSBudWxsO1xuICBwcml2YXRlIGNjdHZUaWNrQWNjdW0gPSAwO1xuICBwcml2YXRlIGNjdHZUaWNrID0gMDtcbiAgcHJpdmF0ZSB0aW1lUmVtYWluaW5nID0gU0hJRlRfRFVSQVRJT05fU0VDT05EUztcbiAgcHJpdmF0ZSBsYXN0V2hvbGVTZWNvbmQgPSBTSElGVF9EVVJBVElPTl9TRUNPTkRTO1xuICBwcml2YXRlIGF3YWl0aW5nRGVjaXNpb24gPSBmYWxzZTtcbiAgcHJpdmF0ZSBuZXh0VmVoaWNsZVRpbWVyID0gMDtcblxuICBwcml2YXRlIHN0YXRzOiBTaGlmdFN0YXRzID0gdGhpcy5mcmVzaFN0YXRzKCk7XG4gIHByaXZhdGUgc2F2ZWQ6IFNhdmVkUHJvZ3Jlc3MgPSB7IGJlc3RTY29yZTogMCwgc2hpZnRzQ29tcGxldGVkOiAwLCBiZXN0UHJvY2Vzc2VkOiAwIH07XG5cbiAgLy8gTWFnbmlmaWVyIGNvb3JkaW5hdGVzIHJlbGF0aXZlIHRvIHBhc3Mtdmlld3BvcnRcbiAgcHJpdmF0ZSBsZW5zWCA9IDAuNjU7XG4gIHByaXZhdGUgbGVuc1kgPSAwLjU1O1xuICBwcml2YXRlIGZlZWRiYWNrVGltZW91dCA9IDA7XG5cbiAgLy8gRE9NIEVsZW1lbnRzXG4gIHByaXZhdGUgdGl0bGVPdmVybGF5ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3RpdGxlLW92ZXJsYXknKSE7XG4gIHByaXZhdGUgdGl0bGVCZXN0RWwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndGl0bGUtYmVzdC1zY29yZScpITtcbiAgcHJpdmF0ZSBidG5TdGFydFNoaWZ0ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1zdGFydC1zaGlmdCcpIGFzIEhUTUxCdXR0b25FbGVtZW50O1xuXG4gIHByaXZhdGUgdG9wSHVkID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3RvcC1odWQnKSE7XG4gIHByaXZhdGUgaHVkVGltZXJCb3ggPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnaHVkLXRpbWVyLWJveCcpITtcbiAgcHJpdmF0ZSBodWRUaW1lclZhbCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdodWQtdGltZXItdmFsJykhO1xuICBwcml2YXRlIGh1ZFNjb3JlVmFsID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2h1ZC1zY29yZS12YWwnKSE7XG4gIHByaXZhdGUgaHVkQ291bnRWYWwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnaHVkLWNvdW50LXZhbCcpITtcbiAgcHJpdmF0ZSBidG5NdXRlID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1tdXRlJykgYXMgSFRNTEJ1dHRvbkVsZW1lbnQ7XG4gIHByaXZhdGUgZmVlZGJhY2tCYW5uZXIgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZmVlZGJhY2stYmFubmVyJykhO1xuXG4gIHByaXZhdGUgZGVza1dyYXBwZXIgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZGVzay13cmFwcGVyJykhO1xuICBwcml2YXRlIHJ1bGVEYXRlRWwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncnVsZS1kYXRlJykhO1xuICBwcml2YXRlIHJ1bGVDb2RlRWwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncnVsZS1jb2RlJykhO1xuICBwcml2YXRlIHNlYWxSZWZDYW52YXMgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnc2VhbC1yZWYtY2FudmFzJykgYXMgSFRNTENhbnZhc0VsZW1lbnQ7XG5cbiAgcHJpdmF0ZSBjY3R2UG9ydHJhaXRFbCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjY3R2LXBvcnRyYWl0JykgYXMgSFRNTENhbnZhc0VsZW1lbnQ7XG4gIHByaXZhdGUgY2N0dlBsYXRlRWwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnY2N0di1wbGF0ZScpITtcbiAgcHJpdmF0ZSBjY3R2VmVoVHlwZUVsID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2NjdHYtdmVoLXR5cGUnKSE7XG5cbiAgcHJpdmF0ZSBwYXNzVmlld3BvcnQgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncGFzcy12aWV3cG9ydCcpITtcbiAgcHJpdmF0ZSBwYXNzRG9jQmFzZSA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdwYXNzLWRvYy1iYXNlJykhO1xuICBwcml2YXRlIG1hZ25pZmllckxlbnMgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnbWFnbmlmaWVyLWxlbnMnKSE7XG4gIHByaXZhdGUgbWFnbmlmaWVyWm9vbUNvbnRlbnQgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnbWFnbmlmaWVyLXpvb20tY29udGVudCcpITtcbiAgcHJpdmF0ZSBwYXNzRGVjaXNpb25TdGFtcCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdwYXNzLWRlY2lzaW9uLXN0YW1wJykhO1xuICBwcml2YXRlIGxlbnNJbnN0cnVjdGlvbiA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdsZW5zLWluc3RydWN0aW9uJykhO1xuICBwcml2YXRlIGNvbnRyb2xzS2V5SGludCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjb250cm9scy1rZXktaGludCcpITtcblxuICBwcml2YXRlIGJ0bkFwcHJvdmUgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnYnRuLWFwcHJvdmUnKSBhcyBIVE1MQnV0dG9uRWxlbWVudDtcbiAgcHJpdmF0ZSBidG5EZW55ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1kZW55JykgYXMgSFRNTEJ1dHRvbkVsZW1lbnQ7XG5cbiAgcHJpdmF0ZSByZXBvcnRPdmVybGF5ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlcG9ydC1vdmVybGF5JykhO1xuICBwcml2YXRlIHJlcG9ydERhdGVMaW5lID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlcG9ydC1kYXRlLWxpbmUnKSE7XG4gIHByaXZhdGUgcmVwVG90YWwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmVwLXRvdGFsJykhO1xuICBwcml2YXRlIHJlcENvcnJlY3QgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmVwLWNvcnJlY3QnKSE7XG4gIHByaXZhdGUgcmVwRXJyb3JzID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlcC1lcnJvcnMnKSE7XG4gIHByaXZhdGUgcmVwQWNjdXJhY3kgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmVwLWFjY3VyYWN5JykhO1xuICBwcml2YXRlIHJlcFNjb3JlID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlcC1zY29yZScpITtcbiAgcHJpdmF0ZSByZXBFcnJvcnNMb2cgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmVwLWVycm9ycy1sb2cnKSE7XG4gIHByaXZhdGUgc2hpZnRGaW5hbFN0YW1wID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3NoaWZ0LWZpbmFsLXN0YW1wJykhO1xuICBwcml2YXRlIGJ0bk5ld1NoaWZ0ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1uZXctc2hpZnQnKSBhcyBIVE1MQnV0dG9uRWxlbWVudDtcblxuICAvLyBHYW1lcGFkIGVkZ2UtdHJpZ2dlciBzdGF0ZVxuICBwcml2YXRlIGdwUHJldkFwcHJvdmUgPSBmYWxzZTtcbiAgcHJpdmF0ZSBncFByZXZEZW55ID0gZmFsc2U7XG5cbiAgY29uc3RydWN0b3Ioc2NlbmU6IENoZWNrcG9pbnRTY2VuZSwgYXVkaW86IEF1ZGlvQ29udHJvbGxlcikge1xuICAgIHRoaXMuc2NlbmUgPSBzY2VuZTtcbiAgICB0aGlzLmF1ZGlvID0gYXVkaW87XG5cbiAgICB0aGlzLnNjZW5lLnNldENhbGxiYWNrcyhcbiAgICAgICgpID0+IHRoaXMub25WZWhpY2xlQXJyaXZlZEF0QmFycmllcigpLFxuICAgICAgKCkgPT4gdGhpcy5vblZlaGljbGVDbGVhcmVkQmFycmllcigpXG4gICAgKTtcblxuICAgIHRoaXMuYmluZEV2ZW50cygpO1xuICAgIHRoaXMuYWRhcHRUb3VjaENvcHkoKTtcbiAgICBkcmF3U2VhbENhbnZhcyh0aGlzLnNlYWxSZWZDYW52YXMsICd2YWxpZCcpO1xuICAgIHRoaXMuaHlkcmF0ZVNhdmVkUHJvZ3Jlc3MoKTtcbiAgICB0aGlzLnN5bmNNdXRlQnV0dG9uKCk7XG4gIH1cblxuICBwcml2YXRlIGZyZXNoU3RhdHMoKTogU2hpZnRTdGF0cyB7XG4gICAgcmV0dXJuIHtcbiAgICAgIHByb2Nlc3NlZDogMCxcbiAgICAgIGNvcnJlY3Q6IDAsXG4gICAgICBtaXN0YWtlczogMCxcbiAgICAgIHN0cmVhazogMCxcbiAgICAgIGJlc3RTdHJlYWs6IDAsXG4gICAgICBzY29yZTogMCxcbiAgICAgIG1pc3Rha2VMb2c6IFtdLFxuICAgIH07XG4gIH1cblxuICBwcml2YXRlIGFzeW5jIGh5ZHJhdGVTYXZlZFByb2dyZXNzKCk6IFByb21pc2U8dm9pZD4ge1xuICAgIHRoaXMuc2F2ZWQgPSBhd2FpdCBsb2FkU3RhdGU8U2F2ZWRQcm9ncmVzcz4oU1RPUkFHRV9LRVksIHtcbiAgICAgIGJlc3RTY29yZTogMCxcbiAgICAgIHNoaWZ0c0NvbXBsZXRlZDogMCxcbiAgICAgIGJlc3RQcm9jZXNzZWQ6IDAsXG4gICAgfSk7XG4gICAgdGhpcy51cGRhdGVUaXRsZUJlc3QoKTtcbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlVGl0bGVCZXN0KCk6IHZvaWQge1xuICAgIGlmICh0aGlzLnNhdmVkLmJlc3RTY29yZSA+IDApIHtcbiAgICAgIHRoaXMudGl0bGVCZXN0RWwudGV4dENvbnRlbnQgPSBgXHUwNDIwXHUwNDE1XHUwNDFBXHUwNDFFXHUwNDIwXHUwNDE0IFx1MDQyMVx1MDQxQ1x1MDQxNVx1MDQxRFx1MDQyQjogJHt0aGlzLnNhdmVkLmJlc3RTY29yZX0gXHUwNDFFXHUwNDI3XHUwNDFBLiAoXHUwNDEwXHUwNDEyXHUwNDIyXHUwNDFFOiAke3RoaXMuc2F2ZWQuYmVzdFByb2Nlc3NlZH0pYDtcbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy50aXRsZUJlc3RFbC50ZXh0Q29udGVudCA9ICdcdTA0MjFcdTA0MUNcdTA0MTVcdTA0MURcdTA0MTA6IDMgXHUwNDFDXHUwNDE4XHUwNDFEXHUwNDIzXHUwNDIyXHUwNDJCIFx1MjAyMiBcdTA0MTFcdTA0MTVcdTA0MTcgXHUwNDFFXHUwNDI4XHUwNDE4XHUwNDExXHUwNDFFXHUwNDFBJztcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGFkYXB0VG91Y2hDb3B5KCk6IHZvaWQge1xuICAgIGNvbnN0IGlzQ29hcnNlID0gd2luZG93Lm1hdGNoTWVkaWE/LignKHBvaW50ZXI6IGNvYXJzZSknKS5tYXRjaGVzO1xuICAgIGlmIChpc0NvYXJzZSkge1xuICAgICAgdGhpcy5sZW5zSW5zdHJ1Y3Rpb24uaW5uZXJIVE1MID1cbiAgICAgICAgJ1x1MDQxMlx1MDQzRVx1MDQzNFx1MDQzOFx1MDQ0Mlx1MDQzNSBcdTA0M0ZcdTA0MzBcdTA0M0JcdTA0NENcdTA0NDZcdTA0MzVcdTA0M0MgXHUwNDQxIDxzdHJvbmcgY2xhc3M9XCJwYXNzLWhpbnQtYWNjZW50XCI+XHUwNDNCXHUwNDQzXHUwNDNGXHUwNDNFXHUwNDM5PC9zdHJvbmc+IFx1MDQzRlx1MDQzRSBcdTA0M0ZcdTA0NDBcdTA0M0VcdTA0M0ZcdTA0NDNcdTA0NDFcdTA0M0FcdTA0NDMnO1xuICAgICAgdGhpcy5jb250cm9sc0tleUhpbnQuc3R5bGUuZGlzcGxheSA9ICdub25lJztcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGJpbmRFdmVudHMoKTogdm9pZCB7XG4gICAgdGhpcy5idG5TdGFydFNoaWZ0LmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4ge1xuICAgICAgdGhpcy5hdWRpby51bmxvY2tBbmRTdGFydEJnbSgpO1xuICAgICAgdGhpcy5zdGFydFNoaWZ0KCk7XG4gICAgfSk7XG5cbiAgICB0aGlzLmJ0bk5ld1NoaWZ0LmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4ge1xuICAgICAgdGhpcy5hdWRpby51bmxvY2tBbmRTdGFydEJnbSgpO1xuICAgICAgdGhpcy5zdGFydFNoaWZ0KCk7XG4gICAgfSk7XG5cbiAgICB0aGlzLmJ0bkFwcHJvdmUuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoKSA9PiB7XG4gICAgICB0aGlzLmF1ZGlvLnVubG9ja0FuZFN0YXJ0QmdtKCk7XG4gICAgICB0aGlzLmRlY2lkZSh0cnVlKTtcbiAgICB9KTtcblxuICAgIHRoaXMuYnRuRGVueS5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsICgpID0+IHtcbiAgICAgIHRoaXMuYXVkaW8udW5sb2NrQW5kU3RhcnRCZ20oKTtcbiAgICAgIHRoaXMuZGVjaWRlKGZhbHNlKTtcbiAgICB9KTtcblxuICAgIHRoaXMuYnRuTXV0ZS5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsICgpID0+IHtcbiAgICAgIHRoaXMuYXVkaW8udG9nZ2xlTXV0ZSgpO1xuICAgICAgdGhpcy5zeW5jTXV0ZUJ1dHRvbigpO1xuICAgIH0pO1xuXG4gICAgLy8gUG9pbnRlciAvIFRvdWNoIE1hZ25pZnlpbmcgR2xhc3MgKFwiXHUwNDFCXHUwNDQzXHUwNDNGXHUwNDMwXCIpIHRyYWNraW5nXG4gICAgY29uc3QgbW92ZUxlbnNGcm9tUG9pbnRlciA9IChjbGllbnRYOiBudW1iZXIsIGNsaWVudFk6IG51bWJlciwgaXNUb3VjaDogYm9vbGVhbikgPT4ge1xuICAgICAgY29uc3QgcmVjdCA9IHRoaXMucGFzc1ZpZXdwb3J0LmdldEJvdW5kaW5nQ2xpZW50UmVjdCgpO1xuICAgICAgaWYgKHJlY3Qud2lkdGggPD0gMCB8fCByZWN0LmhlaWdodCA8PSAwKSByZXR1cm47XG4gICAgICBjb25zdCBvZmZzZXRZID0gaXNUb3VjaCA/IC0yNCA6IDA7XG4gICAgICBjb25zdCBueCA9IE1hdGgubWF4KDAuMDYsIE1hdGgubWluKDAuOTQsIChjbGllbnRYIC0gcmVjdC5sZWZ0KSAvIHJlY3Qud2lkdGgpKTtcbiAgICAgIGNvbnN0IG55ID0gTWF0aC5tYXgoMC4wOCwgTWF0aC5taW4oMC45MiwgKGNsaWVudFkgKyBvZmZzZXRZIC0gcmVjdC50b3ApIC8gcmVjdC5oZWlnaHQpKTtcbiAgICAgIHRoaXMubGVuc1ggPSBueDtcbiAgICAgIHRoaXMubGVuc1kgPSBueTtcbiAgICAgIHRoaXMudXBkYXRlTWFnbmlmaWVyVmlzdWFsKCk7XG4gICAgfTtcblxuICAgIHRoaXMucGFzc1ZpZXdwb3J0LmFkZEV2ZW50TGlzdGVuZXIoJ3BvaW50ZXJtb3ZlJywgKGV2KSA9PiB7XG4gICAgICBpZiAodGhpcy5zY3JlZW4gIT09ICdwbGF5aW5nJykgcmV0dXJuO1xuICAgICAgbW92ZUxlbnNGcm9tUG9pbnRlcihldi5jbGllbnRYLCBldi5jbGllbnRZLCBldi5wb2ludGVyVHlwZSA9PT0gJ3RvdWNoJyk7XG4gICAgfSk7XG5cbiAgICB0aGlzLnBhc3NWaWV3cG9ydC5hZGRFdmVudExpc3RlbmVyKCdwb2ludGVyZG93bicsIChldikgPT4ge1xuICAgICAgaWYgKHRoaXMuc2NyZWVuICE9PSAncGxheWluZycpIHJldHVybjtcbiAgICAgIHRoaXMuYXVkaW8udW5sb2NrQW5kU3RhcnRCZ20oKTtcbiAgICAgIG1vdmVMZW5zRnJvbVBvaW50ZXIoZXYuY2xpZW50WCwgZXYuY2xpZW50WSwgZXYucG9pbnRlclR5cGUgPT09ICd0b3VjaCcpO1xuICAgICAgdGhpcy5hdWRpby5wbGF5TGVucygpO1xuICAgIH0pO1xuXG4gICAgLy8gS2V5Ym9hcmQgc2hvcnRjdXRzXG4gICAgd2luZG93LmFkZEV2ZW50TGlzdGVuZXIoJ2tleWRvd24nLCAoZXYpID0+IHtcbiAgICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3RpdGxlJyAmJiAoZXYuY29kZSA9PT0gJ1NwYWNlJyB8fCBldi5jb2RlID09PSAnRW50ZXInKSkge1xuICAgICAgICBldi5wcmV2ZW50RGVmYXVsdCgpO1xuICAgICAgICB0aGlzLmF1ZGlvLnVubG9ja0FuZFN0YXJ0QmdtKCk7XG4gICAgICAgIHRoaXMuc3RhcnRTaGlmdCgpO1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdnYW1lb3ZlcicgJiYgKGV2LmNvZGUgPT09ICdLZXlSJyB8fCBldi5jb2RlID09PSAnRW50ZXInIHx8IGV2LmNvZGUgPT09ICdTcGFjZScpKSB7XG4gICAgICAgIGV2LnByZXZlbnREZWZhdWx0KCk7XG4gICAgICAgIHRoaXMuYXVkaW8udW5sb2NrQW5kU3RhcnRCZ20oKTtcbiAgICAgICAgdGhpcy5zdGFydFNoaWZ0KCk7XG4gICAgICAgIHJldHVybjtcbiAgICAgIH1cbiAgICAgIGlmICh0aGlzLnNjcmVlbiAhPT0gJ3BsYXlpbmcnIHx8IHRoaXMucGF1c2VkKSByZXR1cm47XG5cbiAgICAgIGlmIChldi5jb2RlID09PSAnS2V5QScgfHwgZXYuY29kZSA9PT0gJ0Fycm93TGVmdCcgfHwgZXYuY29kZSA9PT0gJ1NwYWNlJyB8fCBldi5jb2RlID09PSAnRW50ZXInKSB7XG4gICAgICAgIGV2LnByZXZlbnREZWZhdWx0KCk7XG4gICAgICAgIHRoaXMuZGVjaWRlKHRydWUpO1xuICAgICAgfSBlbHNlIGlmIChldi5jb2RlID09PSAnS2V5RCcgfHwgZXYuY29kZSA9PT0gJ0Fycm93UmlnaHQnIHx8IGV2LmNvZGUgPT09ICdCYWNrc3BhY2UnKSB7XG4gICAgICAgIGV2LnByZXZlbnREZWZhdWx0KCk7XG4gICAgICAgIHRoaXMuZGVjaWRlKGZhbHNlKTtcbiAgICAgIH0gZWxzZSBpZiAoZXYuY29kZSA9PT0gJ0tleU0nKSB7XG4gICAgICAgIHRoaXMuYXVkaW8udG9nZ2xlTXV0ZSgpO1xuICAgICAgICB0aGlzLnN5bmNNdXRlQnV0dG9uKCk7XG4gICAgICB9XG4gICAgfSk7XG5cbiAgICB3aW5kb3cuYWRkRXZlbnRMaXN0ZW5lcigncmVzaXplJywgKCkgPT4ge1xuICAgICAgaWYgKHRoaXMuc2NyZWVuID09PSAncGxheWluZycpIHtcbiAgICAgICAgdGhpcy51cGRhdGVNYWduaWZpZXJWaXN1YWwoKTtcbiAgICAgIH1cbiAgICB9KTtcbiAgfVxuXG4gIHByaXZhdGUgc3luY011dGVCdXR0b24oKTogdm9pZCB7XG4gICAgdGhpcy5idG5NdXRlLnRleHRDb250ZW50ID0gdGhpcy5hdWRpby5pc011dGVkKCkgPyAnXHUwNDIyXHUwNDE4XHUwNDI1XHUwNDFFJyA6ICdcdTA0MTdcdTA0MTJcdTA0MjNcdTA0MUEnO1xuICB9XG5cbiAgcHVibGljIHN0YXJ0U2hpZnQoKTogdm9pZCB7XG4gICAgdGhpcy5zY3JlZW4gPSAncGxheWluZyc7XG4gICAgdGhpcy5wYXVzZWQgPSBmYWxzZTtcbiAgICB0aGlzLnJ1bGVzID0gZ2VuZXJhdGVTaGlmdFJ1bGVzKCk7XG4gICAgdGhpcy5zdGF0cyA9IHRoaXMuZnJlc2hTdGF0cygpO1xuICAgIHRoaXMuY2FzZUNvdW50ZXIgPSAwO1xuICAgIHRoaXMubGFzdFZlaGljbGVLaW5kID0gbnVsbDtcbiAgICB0aGlzLnRpbWVSZW1haW5pbmcgPSBTSElGVF9EVVJBVElPTl9TRUNPTkRTO1xuICAgIHRoaXMubGFzdFdob2xlU2Vjb25kID0gU0hJRlRfRFVSQVRJT05fU0VDT05EUztcbiAgICB0aGlzLmF3YWl0aW5nRGVjaXNpb24gPSBmYWxzZTtcbiAgICB0aGlzLm5leHRWZWhpY2xlVGltZXIgPSAwO1xuICAgIHRoaXMuY3VycmVudENhc2UgPSBudWxsO1xuXG4gICAgdGhpcy50aXRsZU92ZXJsYXkuY2xhc3NMaXN0LmFkZCgnaGlkZGVuJyk7XG4gICAgdGhpcy5yZXBvcnRPdmVybGF5LmNsYXNzTGlzdC5hZGQoJ2hpZGRlbicpO1xuICAgIHRoaXMudG9wSHVkLmNsYXNzTGlzdC5yZW1vdmUoJ2hpZGRlbicpO1xuICAgIHRoaXMuZGVza1dyYXBwZXIuY2xhc3NMaXN0LnJlbW92ZSgnaGlkZGVuJyk7XG4gICAgdGhpcy5mZWVkYmFja0Jhbm5lci5jbGFzc0xpc3QucmVtb3ZlKCdzaG93JywgJ29rJywgJ2VycicpO1xuXG4gICAgdGhpcy5ydWxlRGF0ZUVsLnRleHRDb250ZW50ID0gdGhpcy5ydWxlcy5kYXRlU3RyO1xuICAgIHRoaXMucnVsZUNvZGVFbC50ZXh0Q29udGVudCA9IHRoaXMucnVsZXMuZW50cnlDb2RlO1xuICAgIGRyYXdTZWFsQ2FudmFzKHRoaXMuc2VhbFJlZkNhbnZhcywgJ3ZhbGlkJyk7XG5cbiAgICB0aGlzLnNjZW5lLnNldERlc2tWaXNpYmxlKHRydWUpO1xuICAgIHRoaXMudXBkYXRlSHVkKCk7XG4gICAgdGhpcy5zcGF3bk5leHRUcmF2ZWxlcigpO1xuICB9XG5cbiAgcHJpdmF0ZSBzcGF3bk5leHRUcmF2ZWxlcigpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5zY3JlZW4gIT09ICdwbGF5aW5nJykgcmV0dXJuO1xuICAgIHRoaXMuY2FzZUNvdW50ZXIgKz0gMTtcbiAgICB0aGlzLmN1cnJlbnRDYXNlID0gZ2VuZXJhdGVUcmF2ZWxlckNhc2UoXG4gICAgICB0aGlzLmNhc2VDb3VudGVyLFxuICAgICAgdGhpcy5ydWxlcyxcbiAgICAgIHRoaXMubGFzdFBvcnRyYWl0SW5kZXgsXG4gICAgICB0aGlzLmxhc3RWZWhpY2xlS2luZFxuICAgICk7XG4gICAgdGhpcy5sYXN0UG9ydHJhaXRJbmRleCA9IHRoaXMuY3VycmVudENhc2UuYWN0dWFsUG9ydHJhaXRJbmRleDtcbiAgICB0aGlzLmxhc3RWZWhpY2xlS2luZCA9IHRoaXMuY3VycmVudENhc2UudmVoaWNsZUtpbmQ7XG4gICAgdGhpcy5hd2FpdGluZ0RlY2lzaW9uID0gdHJ1ZTtcblxuICAgIHRoaXMuYnRuQXBwcm92ZS5kaXNhYmxlZCA9IGZhbHNlO1xuICAgIHRoaXMuYnRuRGVueS5kaXNhYmxlZCA9IGZhbHNlO1xuXG4gICAgdGhpcy5wYXNzVmlld3BvcnQuY2xhc3NMaXN0LnJlbW92ZSgnc2xpZGUtb3V0LWxlZnQnLCAnc2xpZGUtb3V0LXJpZ2h0JywgJ3NsaWRlLWluJyk7XG4gICAgdm9pZCB0aGlzLnBhc3NWaWV3cG9ydC5vZmZzZXRXaWR0aDtcbiAgICB0aGlzLnBhc3NWaWV3cG9ydC5jbGFzc0xpc3QuYWRkKCdzbGlkZS1pbicpO1xuXG4gICAgdGhpcy5wYXNzRGVjaXNpb25TdGFtcC5jbGFzc0xpc3QucmVtb3ZlKCdzdGFtcGVkJywgJ2FwcHJvdmUnLCAnZGVueScpO1xuXG4gICAgdGhpcy5yZW5kZXJDdXJyZW50Q2FzZSh0aGlzLmN1cnJlbnRDYXNlKTtcbiAgICB0aGlzLnNjZW5lLnNwYXduVmVoaWNsZSh0aGlzLmN1cnJlbnRDYXNlLnZlaGljbGVLaW5kKTtcbiAgICB0aGlzLmF1ZGlvLnBsYXlQYXBlcigpO1xuXG4gICAgLy8gUmVzZXQgbGVucyB0byBjZW50ZXItcmlnaHQgc28gcGxheWVyIGltbWVkaWF0ZWx5IHNlZXMgdGhlIHNwb3RsaWdodCBlZmZlY3RcbiAgICB0aGlzLmxlbnNYID0gMC42ODtcbiAgICB0aGlzLmxlbnNZID0gMC41NjtcbiAgICB0aGlzLnVwZGF0ZU1hZ25pZmllclZpc3VhbCgpO1xuICB9XG5cbiAgcHJpdmF0ZSBvblZlaGljbGVBcnJpdmVkQXRCYXJyaWVyKCk6IHZvaWQge1xuICAgIC8vIFZlaGljbGUgaGFzIGJyYWtlZCBhdCB0aGUgYmFycmllcjsgcGxheWVyIGNhbiBhbHJlYWR5IGluc3BlY3QgJiBkZWNpZGUgaW1tZWRpYXRlbHlcbiAgfVxuXG4gIHByaXZhdGUgb25WZWhpY2xlQ2xlYXJlZEJhcnJpZXIoKTogdm9pZCB7XG4gICAgaWYgKHRoaXMuc2NyZWVuID09PSAncGxheWluZycgJiYgIXRoaXMuYXdhaXRpbmdEZWNpc2lvbiAmJiB0aGlzLm5leHRWZWhpY2xlVGltZXIgPD0gMCkge1xuICAgICAgdGhpcy5zcGF3bk5leHRUcmF2ZWxlcigpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgcmVuZGVyQ3VycmVudENhc2UoYzogVHJhdmVsZXJDYXNlKTogdm9pZCB7XG4gICAgY29uc3QgcG9ydHJhaXRzSW1nID0gdGhpcy5zY2VuZS5nZXRQb3J0cmFpdHNJbWFnZSgpO1xuXG4gICAgLy8gMS4gVXBkYXRlIENDVFYgYm9vdGggbW9uaXRvciB3aXRoIEFDVFVBTCBkcml2ZXIgcG9ydHJhaXQgJiBBQ1RVQUwgdmVoaWNsZSBwbGF0ZVxuICAgIGRyYXdQb3J0cmFpdENhbnZhcyh0aGlzLmNjdHZQb3J0cmFpdEVsLCBwb3J0cmFpdHNJbWcsIGMuYWN0dWFsUG9ydHJhaXRJbmRleCwgJ2NjdHYnLCB0aGlzLmNjdHZUaWNrKTtcbiAgICB0aGlzLmNjdHZQbGF0ZUVsLnRleHRDb250ZW50ID0gYy5hY3R1YWxQbGF0ZTtcbiAgICB0aGlzLmNjdHZWZWhUeXBlRWwudGV4dENvbnRlbnQgPSBjLnZlaGljbGVMYWJlbDtcblxuICAgIC8vIDIuIFJlbmRlciBwYXNzIC8gZHJpdmVyJ3MgbGljZW5zZSBkb2N1bWVudCBpbnRvIEJPVEggYmFzZSBsYXllciBhbmQgMS4zOHggbWFnbmlmaWVkIGxheWVyXG4gICAgY29uc3QgZG9jSHRtbCA9IGBcbiAgICAgIDxkaXYgY2xhc3M9XCJkb2MtaGVhZGVyXCI+XG4gICAgICAgIDxzcGFuIGNsYXNzPVwiZG9jLW9yZ1wiPlx1MDQxRlx1MDQyMFx1MDQxRVx1MDQxRlx1MDQyM1x1MDQyMVx1MDQxQSBcdTIwMjIgXHUwNDFGXHUwNDIwXHUwNDEwXHUwNDEyXHUwNDEwIFx1MDQxMlx1MDQxRVx1MDQxNFx1MDQxOFx1MDQyMlx1MDQxNVx1MDQxQlx1MDQyRjwvc3Bhbj5cbiAgICAgICAgPHNwYW4gY2xhc3M9XCJkb2Mtc2VyaWFsXCI+JHtjLnNlcmlhbE51bWJlcn08L3NwYW4+XG4gICAgICA8L2Rpdj5cbiAgICAgIDxkaXYgY2xhc3M9XCJkb2MtYm9keVwiPlxuICAgICAgICA8Y2FudmFzIGNsYXNzPVwiZG9jLXBob3RvLWZyYW1lXCIgZGF0YS1waG90bz1cIjFcIiB3aWR0aD1cIjEyOFwiIGhlaWdodD1cIjE0OFwiPjwvY2FudmFzPlxuICAgICAgICA8ZGl2IGNsYXNzPVwiZG9jLWZpZWxkc1wiPlxuICAgICAgICAgIDxkaXYgY2xhc3M9XCJkb2MtZmllbGRcIj5cbiAgICAgICAgICAgIDxkaXYgY2xhc3M9XCJkb2MtZmllbGQtbGJsXCI+XHUwNDEyXHUwNDNFXHUwNDM0XHUwNDM4XHUwNDQyXHUwNDM1XHUwNDNCXHUwNDRDPC9kaXY+XG4gICAgICAgICAgICA8ZGl2IGNsYXNzPVwiZG9jLWZpZWxkLXZhbFwiPiR7Yy5kcml2ZXJOYW1lfTwvZGl2PlxuICAgICAgICAgIDwvZGl2PlxuICAgICAgICAgIDxkaXYgY2xhc3M9XCJkb2MtZmllbGRcIj5cbiAgICAgICAgICAgIDxkaXYgY2xhc3M9XCJkb2MtZmllbGQtbGJsXCI+XHUwNDEzXHUwNDNFXHUwNDQxLiBcdTA0M0RcdTA0M0VcdTA0M0NcdTA0MzVcdTA0NDA8L2Rpdj5cbiAgICAgICAgICAgIDxkaXYgY2xhc3M9XCJkb2MtZmllbGQtdmFsIG1vbm9cIj4ke2MuZG9jUGxhdGV9PC9kaXY+XG4gICAgICAgICAgPC9kaXY+XG4gICAgICAgICAgPGRpdiBjbGFzcz1cImRvYy1maWVsZFwiIHN0eWxlPVwiZGlzcGxheTpmbGV4OyBqdXN0aWZ5LWNvbnRlbnQ6c3BhY2UtYmV0d2VlbjsgZ2FwOjZweDtcIj5cbiAgICAgICAgICAgIDxkaXY+XG4gICAgICAgICAgICAgIDxkaXYgY2xhc3M9XCJkb2MtZmllbGQtbGJsXCI+XHUwNDFBXHUwNDNFXHUwNDM0PC9kaXY+XG4gICAgICAgICAgICAgIDxkaXYgY2xhc3M9XCJkb2MtZmllbGQtdmFsIG1vbm8gbWljcm8tZGV0YWlsXCI+JHtjLmVudHJ5Q29kZX08L2Rpdj5cbiAgICAgICAgICAgIDwvZGl2PlxuICAgICAgICAgICAgPGRpdiBzdHlsZT1cInRleHQtYWxpZ246cmlnaHQ7XCI+XG4gICAgICAgICAgICAgIDxkaXYgY2xhc3M9XCJkb2MtZmllbGQtbGJsXCI+XHUwNDEzXHUwNDNFXHUwNDM0XHUwNDM1XHUwNDNEIFx1MDQzNFx1MDQzRTwvZGl2PlxuICAgICAgICAgICAgICA8ZGl2IGNsYXNzPVwiZG9jLWZpZWxkLXZhbCBtb25vIG1pY3JvLWRldGFpbFwiPiR7Yy5leHBpcnlEYXRlU3RyfTwvZGl2PlxuICAgICAgICAgICAgPC9kaXY+XG4gICAgICAgICAgPC9kaXY+XG4gICAgICAgIDwvZGl2PlxuICAgICAgICA8ZGl2IGNsYXNzPVwiZG9jLXNlYWwtY29sXCI+XG4gICAgICAgICAgPGNhbnZhcyBjbGFzcz1cImRvYy1zZWFsLWNhbnZhcyBtaWNyby1kZXRhaWxcIiB3aWR0aD1cIjk2XCIgaGVpZ2h0PVwiOTZcIj48L2NhbnZhcz5cbiAgICAgICAgICA8c3BhbiBjbGFzcz1cImRvYy1zZWFsLWNhcHRpb25cIj5cdTA0MUZcdTA0MTVcdTA0MjdcdTA0MTBcdTA0MjJcdTA0MkM8L3NwYW4+XG4gICAgICAgIDwvZGl2PlxuICAgICAgPC9kaXY+XG4gICAgICA8ZGl2IGNsYXNzPVwiZG9jLWZvb3RlclwiPlxuICAgICAgICA8c3Bhbj5cdTA0MjJcdTA0MzhcdTA0M0YgXHUwNDIyXHUwNDIxOiA8c3Ryb25nPiR7Yy52ZWhpY2xlTGFiZWx9PC9zdHJvbmc+PC9zcGFuPlxuICAgICAgICA8c3BhbiBjbGFzcz1cIm1pY3JvLWRldGFpbFwiPlx1MDQyMVx1MDQxQlx1MDQyM1x1MDQxNlx1MDQxMVx1MDQxMCBcdTA0MUFcdTA0MUVcdTA0MURcdTA0MjJcdTA0MjBcdTA0MUVcdTA0MUJcdTA0MkY8L3NwYW4+XG4gICAgICA8L2Rpdj5cbiAgICBgO1xuXG4gICAgdGhpcy5wYXNzRG9jQmFzZS5pbm5lckhUTUwgPSBkb2NIdG1sO1xuICAgIHRoaXMubWFnbmlmaWVyWm9vbUNvbnRlbnQuaW5uZXJIVE1MID0gZG9jSHRtbDtcblxuICAgIGNvbnN0IGxheWVycyA9IFt0aGlzLnBhc3NEb2NCYXNlLCB0aGlzLm1hZ25pZmllclpvb21Db250ZW50XTtcbiAgICBmb3IgKGNvbnN0IGxheWVyIG9mIGxheWVycykge1xuICAgICAgY29uc3QgcGhvdG9DYW52YXMgPSBsYXllci5xdWVyeVNlbGVjdG9yKCdjYW52YXNbZGF0YS1waG90bz1cIjFcIl0nKSBhcyBIVE1MQ2FudmFzRWxlbWVudCB8IG51bGw7XG4gICAgICBpZiAocGhvdG9DYW52YXMpIHtcbiAgICAgICAgZHJhd1BvcnRyYWl0Q2FudmFzKHBob3RvQ2FudmFzLCBwb3J0cmFpdHNJbWcsIGMuZG9jUG9ydHJhaXRJbmRleCwgJ2RvYycpO1xuICAgICAgfVxuICAgICAgY29uc3Qgc2VhbENhbnZhcyA9IGxheWVyLnF1ZXJ5U2VsZWN0b3IoJ2NhbnZhcy5kb2Mtc2VhbC1jYW52YXMnKSBhcyBIVE1MQ2FudmFzRWxlbWVudCB8IG51bGw7XG4gICAgICBpZiAoc2VhbENhbnZhcykge1xuICAgICAgICBkcmF3U2VhbENhbnZhcyhzZWFsQ2FudmFzLCBjLnNlYWxWYXJpYW50KTtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZU1hZ25pZmllclZpc3VhbCgpOiB2b2lkIHtcbiAgICBjb25zdCByZWN0ID0gdGhpcy5wYXNzVmlld3BvcnQuZ2V0Qm91bmRpbmdDbGllbnRSZWN0KCk7XG4gICAgY29uc3QgdyA9IHJlY3Qud2lkdGggfHwgNDYwO1xuICAgIGNvbnN0IGggPSByZWN0LmhlaWdodCB8fCAyMTA7XG4gICAgY29uc3QgcHggPSB0aGlzLmxlbnNYICogdztcbiAgICBjb25zdCBweSA9IHRoaXMubGVuc1kgKiBoO1xuXG4gICAgY29uc3QgbGVuc1NpemUgPSB0aGlzLm1hZ25pZmllckxlbnMub2Zmc2V0V2lkdGggfHwgMTI0O1xuICAgIGNvbnN0IGhhbGZMZW5zID0gbGVuc1NpemUgLyAyO1xuXG4gICAgdGhpcy5tYWduaWZpZXJMZW5zLnN0eWxlLmxlZnQgPSBgJHtweH1weGA7XG4gICAgdGhpcy5tYWduaWZpZXJMZW5zLnN0eWxlLnRvcCA9IGAke3B5fXB4YDtcblxuICAgIC8vIE1hdGNoIHpvb21lZCBkb2N1bWVudCBkaW1lbnNpb25zIHRvIGJhc2UgZG9jdW1lbnQgYW5kIGFsaWduIHBvaW50IChweCwgcHkpIHRvIGxlbnMgY2VudGVyXG4gICAgdGhpcy5tYWduaWZpZXJab29tQ29udGVudC5zdHlsZS53aWR0aCA9IGAke3d9cHhgO1xuICAgIHRoaXMubWFnbmlmaWVyWm9vbUNvbnRlbnQuc3R5bGUuaGVpZ2h0ID0gYCR7aH1weGA7XG4gICAgY29uc3QgdHggPSBoYWxmTGVucyAtIHB4ICogTUFHTklGWV9aT09NO1xuICAgIGNvbnN0IHR5ID0gaGFsZkxlbnMgLSBweSAqIE1BR05JRllfWk9PTTtcbiAgICB0aGlzLm1hZ25pZmllclpvb21Db250ZW50LnN0eWxlLnRyYW5zZm9ybSA9IGB0cmFuc2xhdGUoJHt0eH1weCwgJHt0eX1weCkgc2NhbGUoJHtNQUdOSUZZX1pPT019KWA7XG4gIH1cblxuICBwdWJsaWMgZGVjaWRlKGFwcHJvdmU6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICBpZiAodGhpcy5zY3JlZW4gIT09ICdwbGF5aW5nJyB8fCAhdGhpcy5hd2FpdGluZ0RlY2lzaW9uIHx8ICF0aGlzLmN1cnJlbnRDYXNlKSByZXR1cm47XG5cbiAgICB0aGlzLmF3YWl0aW5nRGVjaXNpb24gPSBmYWxzZTtcbiAgICB0aGlzLmJ0bkFwcHJvdmUuZGlzYWJsZWQgPSB0cnVlO1xuICAgIHRoaXMuYnRuRGVueS5kaXNhYmxlZCA9IHRydWU7XG5cbiAgICBjb25zdCBjID0gdGhpcy5jdXJyZW50Q2FzZTtcbiAgICBjb25zdCBzaG91bGRBcHByb3ZlID0gYy52aW9sYXRpb24gPT09ICdub25lJztcbiAgICBjb25zdCBpc0NvcnJlY3QgPSBhcHByb3ZlID09PSBzaG91bGRBcHByb3ZlO1xuXG4gICAgdGhpcy5zdGF0cy5wcm9jZXNzZWQgKz0gMTtcblxuICAgIC8vIFN0YW1wIGFuaW1hdGlvbiBvbiBwYXNzXG4gICAgdGhpcy5wYXNzRGVjaXNpb25TdGFtcC50ZXh0Q29udGVudCA9IGFwcHJvdmUgPyAnXHUwNDFGXHUwNDIwXHUwNDFFXHUwNDFGXHUwNDIzXHUwNDIxXHUwNDFBJyA6ICdcdTA0MUVcdTA0MjJcdTA0MUFcdTA0MTBcdTA0MTcnO1xuICAgIHRoaXMucGFzc0RlY2lzaW9uU3RhbXAuY2xhc3NMaXN0LnJlbW92ZSgnYXBwcm92ZScsICdkZW55Jyk7XG4gICAgdGhpcy5wYXNzRGVjaXNpb25TdGFtcC5jbGFzc0xpc3QuYWRkKGFwcHJvdmUgPyAnYXBwcm92ZScgOiAnZGVueScsICdzdGFtcGVkJyk7XG4gICAgdGhpcy5hdWRpby5wbGF5U3RhbXAoKTtcblxuICAgIGlmIChhcHByb3ZlKSB7XG4gICAgICB0aGlzLnNjZW5lLmFwcHJvdmVWZWhpY2xlKCk7XG4gICAgICB0aGlzLmF1ZGlvLnBsYXlCYXJyaWVyKCk7XG4gICAgfSBlbHNlIHtcbiAgICAgIHRoaXMuc2NlbmUuZGVueVZlaGljbGUoIWlzQ29ycmVjdCk7XG4gICAgICB0aGlzLmF1ZGlvLnBsYXlEZW55KCk7XG4gICAgfVxuXG4gICAgaWYgKGlzQ29ycmVjdCkge1xuICAgICAgdGhpcy5zdGF0cy5jb3JyZWN0ICs9IDE7XG4gICAgICB0aGlzLnN0YXRzLnN0cmVhayArPSAxO1xuICAgICAgaWYgKHRoaXMuc3RhdHMuc3RyZWFrID4gdGhpcy5zdGF0cy5iZXN0U3RyZWFrKSB7XG4gICAgICAgIHRoaXMuc3RhdHMuYmVzdFN0cmVhayA9IHRoaXMuc3RhdHMuc3RyZWFrO1xuICAgICAgfVxuICAgICAgY29uc3QgYm9udXMgPSBNYXRoLm1pbig1MCwgKHRoaXMuc3RhdHMuc3RyZWFrIC0gMSkgKiAxMCk7XG4gICAgICB0aGlzLnN0YXRzLnNjb3JlICs9IDEwMCArIGJvbnVzO1xuICAgICAgdGhpcy5hdWRpby5wbGF5QXBwcm92ZSgpO1xuICAgICAgY29uc3QgbXNnID0gYXBwcm92ZVxuICAgICAgICA/IGBcdTA0MTJcdTA0MTVcdTA0MjBcdTA0MURcdTA0MUU6IFx1MDQxRlx1MDQyMFx1MDQxRVx1MDQxRlx1MDQyM1x1MDQyOVx1MDQxNVx1MDQxRCAoKyR7MTAwICsgYm9udXN9KWBcbiAgICAgICAgOiBgXHUwNDEyXHUwNDE1XHUwNDIwXHUwNDFEXHUwNDFFOiAke2MudmlvbGF0aW9uUmVhc29uUnUudG9VcHBlckNhc2UoKX0gKCskezEwMCArIGJvbnVzfSlgO1xuICAgICAgdGhpcy5zaG93RmVlZGJhY2sobXNnLCB0cnVlKTtcbiAgICAgIG5hdmlnYXRvci52aWJyYXRlPy4oMTIpO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLnN0YXRzLm1pc3Rha2VzICs9IDE7XG4gICAgICB0aGlzLnN0YXRzLnN0cmVhayA9IDA7XG4gICAgICB0aGlzLnN0YXRzLnNjb3JlID0gTWF0aC5tYXgoMCwgdGhpcy5zdGF0cy5zY29yZSAtIDUwKTtcbiAgICAgIHRoaXMuYXVkaW8ucGxheUVycm9yKCk7XG4gICAgICB0aGlzLnNjZW5lLnRyaWdnZXJFcnJvckZsYXNoKCk7XG4gICAgICBjb25zdCBlcnJUZXh0ID0gYXBwcm92ZVxuICAgICAgICA/IGBcdTA0MUVcdTA0MjhcdTA0MThcdTA0MTFcdTA0MUFcdTA0MTA6IFx1MDQxRlx1MDQyMFx1MDQxRVx1MDQxRlx1MDQyM1x1MDQyOVx1MDQxNVx1MDQxRCBcdTA0MURcdTA0MTBcdTA0MjBcdTA0MjNcdTA0MjhcdTA0MThcdTA0MjJcdTA0MTVcdTA0MUJcdTA0MkMgKCR7Yy52aW9sYXRpb25SZWFzb25SdX0pYFxuICAgICAgICA6ICdcdTA0MUVcdTA0MjhcdTA0MThcdTA0MTFcdTA0MUFcdTA0MTA6IFx1MDQxRVx1MDQyMlx1MDQxQVx1MDQxMFx1MDQxN1x1MDQxMFx1MDQxRFx1MDQxRSBcdTA0MjdcdTA0MThcdTA0MjFcdTA0MjJcdTA0MUVcdTA0MUNcdTA0MjMgXHUwNDFGXHUwNDIwXHUwNDFFXHUwNDFGXHUwNDIzXHUwNDIxXHUwNDFBXHUwNDIzJztcbiAgICAgIHRoaXMuc3RhdHMubWlzdGFrZUxvZy5wdXNoKHtcbiAgICAgICAgY2FzZU51bWJlcjogYy5pZCxcbiAgICAgICAgcGxhdGU6IGMuYWN0dWFsUGxhdGUsXG4gICAgICAgIGRldGFpbDogYXBwcm92ZSA/IGMudmlvbGF0aW9uUmVhc29uUnUgOiAnXHUwNDI3XHUwNDM4XHUwNDQxXHUwNDQyXHUwNDRCXHUwNDM5IFx1MDQzRlx1MDQ0MFx1MDQzRVx1MDQzRlx1MDQ0M1x1MDQ0MVx1MDQzQSBcdTA0M0VcdTA0NDJcdTA0M0FcdTA0M0JcdTA0M0VcdTA0M0RcdTA0NTFcdTA0M0QnLFxuICAgICAgfSk7XG4gICAgICB0aGlzLnNob3dGZWVkYmFjayhlcnJUZXh0LCBmYWxzZSk7XG4gICAgICBuYXZpZ2F0b3IudmlicmF0ZT8uKFszNSwgMzAsIDM1XSk7XG4gICAgfVxuXG4gICAgdGhpcy51cGRhdGVIdWQoKTtcblxuICAgIC8vIFNsaWRlIHBhc3Mgb2ZmIHRoZSBkZXNrIHF1aWNrbHkgYW5kIHF1ZXVlIG5leHQgdmVoaWNsZSAofjAuNDhzIGZvciBzbmFwcHkgMS1taW51dGUgcGFjZSlcbiAgICB0aGlzLnBhc3NWaWV3cG9ydC5jbGFzc0xpc3QuYWRkKGFwcHJvdmUgPyAnc2xpZGUtb3V0LXJpZ2h0JyA6ICdzbGlkZS1vdXQtbGVmdCcpO1xuICAgIHRoaXMubmV4dFZlaGljbGVUaW1lciA9IDAuNDg7XG4gIH1cblxuICBwcml2YXRlIHNob3dGZWVkYmFjayh0ZXh0OiBzdHJpbmcsIG9rOiBib29sZWFuKTogdm9pZCB7XG4gICAgdGhpcy5mZWVkYmFja0Jhbm5lci50ZXh0Q29udGVudCA9IHRleHQ7XG4gICAgdGhpcy5mZWVkYmFja0Jhbm5lci5jbGFzc0xpc3QucmVtb3ZlKCdvaycsICdlcnInLCAnc2hvdycpO1xuICAgIHZvaWQgdGhpcy5mZWVkYmFja0Jhbm5lci5vZmZzZXRXaWR0aDtcbiAgICB0aGlzLmZlZWRiYWNrQmFubmVyLmNsYXNzTGlzdC5hZGQob2sgPyAnb2snIDogJ2VycicsICdzaG93Jyk7XG4gICAgdGhpcy5mZWVkYmFja1RpbWVvdXQgPSAxLjQ1O1xuICB9XG5cbiAgcHJpdmF0ZSBmb3JtYXRUaW1lcih0b3RhbFNlY29uZHM6IG51bWJlcik6IHN0cmluZyB7XG4gICAgY29uc3QgbWlucyA9IE1hdGguZmxvb3IodG90YWxTZWNvbmRzIC8gNjApO1xuICAgIGNvbnN0IHJlbSA9IHRvdGFsU2Vjb25kcyAlIDYwO1xuICAgIHJldHVybiBgJHttaW5zfToke3JlbSA8IDEwID8gJzAnIDogJyd9JHtyZW19YDtcbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlSHVkKCk6IHZvaWQge1xuICAgIGNvbnN0IHNlY3MgPSBNYXRoLm1heCgwLCBNYXRoLmNlaWwodGhpcy50aW1lUmVtYWluaW5nKSk7XG4gICAgdGhpcy5odWRUaW1lclZhbC50ZXh0Q29udGVudCA9IHRoaXMuZm9ybWF0VGltZXIoc2Vjcyk7XG4gICAgaWYgKHNlY3MgPD0gMTUgJiYgc2VjcyA+IDApIHtcbiAgICAgIHRoaXMuaHVkVGltZXJCb3guY2xhc3NMaXN0LmFkZCgndXJnZW50Jyk7XG4gICAgfSBlbHNlIHtcbiAgICAgIHRoaXMuaHVkVGltZXJCb3guY2xhc3NMaXN0LnJlbW92ZSgndXJnZW50Jyk7XG4gICAgfVxuICAgIHRoaXMuaHVkU2NvcmVWYWwudGV4dENvbnRlbnQgPSBgJHt0aGlzLnN0YXRzLnNjb3JlfWA7XG4gICAgdGhpcy5odWRDb3VudFZhbC50ZXh0Q29udGVudCA9IGAke3RoaXMuc3RhdHMucHJvY2Vzc2VkfWA7XG4gIH1cblxuICBwdWJsaWMgc3RlcChkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgaWYgKHRoaXMucGF1c2VkKSByZXR1cm47XG5cbiAgICB0aGlzLnBvbGxHYW1lcGFkKGR0KTtcblxuICAgIGlmICh0aGlzLmZlZWRiYWNrVGltZW91dCA+IDApIHtcbiAgICAgIHRoaXMuZmVlZGJhY2tUaW1lb3V0IC09IGR0O1xuICAgICAgaWYgKHRoaXMuZmVlZGJhY2tUaW1lb3V0IDw9IDApIHtcbiAgICAgICAgdGhpcy5mZWVkYmFja0Jhbm5lci5jbGFzc0xpc3QucmVtb3ZlKCdzaG93Jyk7XG4gICAgICB9XG4gICAgfVxuXG4gICAgaWYgKHRoaXMuc2NyZWVuICE9PSAncGxheWluZycpIHJldHVybjtcblxuICAgIC8vIFN1YnRsZSBsaXZlIENDVFYgc3VydmVpbGxhbmNlIGdyYWluICYgYmxpbmtpbmcgUkVDIGluZGljYXRvciAofjIuNiBIeilcbiAgICBpZiAodGhpcy5jdXJyZW50Q2FzZSkge1xuICAgICAgdGhpcy5jY3R2VGlja0FjY3VtICs9IGR0O1xuICAgICAgaWYgKHRoaXMuY2N0dlRpY2tBY2N1bSA+PSAwLjM4KSB7XG4gICAgICAgIHRoaXMuY2N0dlRpY2tBY2N1bSAtPSAwLjM4O1xuICAgICAgICB0aGlzLmNjdHZUaWNrICs9IDE7XG4gICAgICAgIGRyYXdQb3J0cmFpdENhbnZhcyhcbiAgICAgICAgICB0aGlzLmNjdHZQb3J0cmFpdEVsLFxuICAgICAgICAgIHRoaXMuc2NlbmUuZ2V0UG9ydHJhaXRzSW1hZ2UoKSxcbiAgICAgICAgICB0aGlzLmN1cnJlbnRDYXNlLmFjdHVhbFBvcnRyYWl0SW5kZXgsXG4gICAgICAgICAgJ2NjdHYnLFxuICAgICAgICAgIHRoaXMuY2N0dlRpY2tcbiAgICAgICAgKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICB0aGlzLnRpbWVSZW1haW5pbmcgPSBNYXRoLm1heCgwLCB0aGlzLnRpbWVSZW1haW5pbmcgLSBkdCk7XG4gICAgY29uc3Qgd2hvbGVTZWMgPSBNYXRoLmNlaWwodGhpcy50aW1lUmVtYWluaW5nKTtcbiAgICBpZiAod2hvbGVTZWMgIT09IHRoaXMubGFzdFdob2xlU2Vjb25kKSB7XG4gICAgICB0aGlzLmxhc3RXaG9sZVNlY29uZCA9IHdob2xlU2VjO1xuICAgICAgdGhpcy51cGRhdGVIdWQoKTtcbiAgICAgIGlmICh3aG9sZVNlYyA8PSAxMCAmJiB3aG9sZVNlYyA+IDApIHtcbiAgICAgICAgdGhpcy5hdWRpby5wbGF5VGljaygpO1xuICAgICAgfVxuICAgIH1cblxuICAgIGlmICh0aGlzLnRpbWVSZW1haW5pbmcgPD0gMCkge1xuICAgICAgdGhpcy5maW5pc2hTaGlmdCgpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGlmICh0aGlzLm5leHRWZWhpY2xlVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLm5leHRWZWhpY2xlVGltZXIgLT0gZHQ7XG4gICAgICBpZiAodGhpcy5uZXh0VmVoaWNsZVRpbWVyIDw9IDAgJiYgIXRoaXMuYXdhaXRpbmdEZWNpc2lvbikge1xuICAgICAgICB0aGlzLnNwYXduTmV4dFRyYXZlbGVyKCk7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBwb2xsR2FtZXBhZChkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgcGFkcyA9IG5hdmlnYXRvci5nZXRHYW1lcGFkcz8uKCk7XG4gICAgaWYgKCFwYWRzKSByZXR1cm47XG4gICAgY29uc3QgZ3AgPSBwYWRzWzBdO1xuICAgIGlmICghZ3ApIHJldHVybjtcblxuICAgIC8vIExlZnQgc3RpY2sgbW92ZXMgbWFnbmlmeWluZyBnbGFzc1xuICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3BsYXlpbmcnKSB7XG4gICAgICBjb25zdCBheCA9IE1hdGguYWJzKGdwLmF4ZXNbMF0gfHwgMCkgPiAwLjIgPyBncC5heGVzWzBdIDogMDtcbiAgICAgIGNvbnN0IGF5ID0gTWF0aC5hYnMoZ3AuYXhlc1sxXSB8fCAwKSA+IDAuMiA/IGdwLmF4ZXNbMV0gOiAwO1xuICAgICAgaWYgKGF4ICE9PSAwIHx8IGF5ICE9PSAwKSB7XG4gICAgICAgIHRoaXMubGVuc1ggPSBNYXRoLm1heCgwLjA2LCBNYXRoLm1pbigwLjk0LCB0aGlzLmxlbnNYICsgYXggKiBkdCAqIDAuOSkpO1xuICAgICAgICB0aGlzLmxlbnNZID0gTWF0aC5tYXgoMC4wOCwgTWF0aC5taW4oMC45MiwgdGhpcy5sZW5zWSArIGF5ICogZHQgKiAwLjkpKTtcbiAgICAgICAgdGhpcy51cGRhdGVNYWduaWZpZXJWaXN1YWwoKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICBjb25zdCBhcHByb3ZlUHJlc3NlZCA9IEJvb2xlYW4oZ3AuYnV0dG9uc1swXT8ucHJlc3NlZCB8fCBncC5idXR0b25zWzddPy5wcmVzc2VkKTtcbiAgICBjb25zdCBkZW55UHJlc3NlZCA9IEJvb2xlYW4oZ3AuYnV0dG9uc1sxXT8ucHJlc3NlZCB8fCBncC5idXR0b25zWzZdPy5wcmVzc2VkKTtcblxuICAgIGlmIChhcHByb3ZlUHJlc3NlZCAmJiAhdGhpcy5ncFByZXZBcHByb3ZlKSB7XG4gICAgICBpZiAodGhpcy5zY3JlZW4gPT09ICd0aXRsZScgfHwgdGhpcy5zY3JlZW4gPT09ICdnYW1lb3ZlcicpIHtcbiAgICAgICAgdGhpcy5hdWRpby51bmxvY2tBbmRTdGFydEJnbSgpO1xuICAgICAgICB0aGlzLnN0YXJ0U2hpZnQoKTtcbiAgICAgIH0gZWxzZSBpZiAodGhpcy5zY3JlZW4gPT09ICdwbGF5aW5nJykge1xuICAgICAgICB0aGlzLmRlY2lkZSh0cnVlKTtcbiAgICAgIH1cbiAgICB9XG4gICAgaWYgKGRlbnlQcmVzc2VkICYmICF0aGlzLmdwUHJldkRlbnkgJiYgdGhpcy5zY3JlZW4gPT09ICdwbGF5aW5nJykge1xuICAgICAgdGhpcy5kZWNpZGUoZmFsc2UpO1xuICAgIH1cblxuICAgIHRoaXMuZ3BQcmV2QXBwcm92ZSA9IGFwcHJvdmVQcmVzc2VkO1xuICAgIHRoaXMuZ3BQcmV2RGVueSA9IGRlbnlQcmVzc2VkO1xuICB9XG5cbiAgcHJpdmF0ZSBmaW5pc2hTaGlmdCgpOiB2b2lkIHtcbiAgICB0aGlzLnNjcmVlbiA9ICdnYW1lb3Zlcic7XG4gICAgdGhpcy5hd2FpdGluZ0RlY2lzaW9uID0gZmFsc2U7XG4gICAgdGhpcy5idG5BcHByb3ZlLmRpc2FibGVkID0gdHJ1ZTtcbiAgICB0aGlzLmJ0bkRlbnkuZGlzYWJsZWQgPSB0cnVlO1xuICAgIHRoaXMuaHVkVGltZXJCb3guY2xhc3NMaXN0LnJlbW92ZSgndXJnZW50Jyk7XG4gICAgdGhpcy5mZWVkYmFja0Jhbm5lci5jbGFzc0xpc3QucmVtb3ZlKCdzaG93Jyk7XG4gICAgdGhpcy5hdWRpby5wbGF5U2hpZnRFbmQoKTtcblxuICAgIC8vIFVwZGF0ZSBwZXJzaXN0ZW50IGhpZ2ggc2NvcmVcbiAgICBjb25zdCBpc05ld0Jlc3QgPSB0aGlzLnN0YXRzLnNjb3JlID4gdGhpcy5zYXZlZC5iZXN0U2NvcmU7XG4gICAgaWYgKGlzTmV3QmVzdCkge1xuICAgICAgdGhpcy5zYXZlZC5iZXN0U2NvcmUgPSB0aGlzLnN0YXRzLnNjb3JlO1xuICAgIH1cbiAgICBpZiAodGhpcy5zdGF0cy5wcm9jZXNzZWQgPiB0aGlzLnNhdmVkLmJlc3RQcm9jZXNzZWQpIHtcbiAgICAgIHRoaXMuc2F2ZWQuYmVzdFByb2Nlc3NlZCA9IHRoaXMuc3RhdHMucHJvY2Vzc2VkO1xuICAgIH1cbiAgICB0aGlzLnNhdmVkLnNoaWZ0c0NvbXBsZXRlZCArPSAxO1xuICAgIHZvaWQgc2F2ZVN0YXRlKFNUT1JBR0VfS0VZLCB0aGlzLnNhdmVkKTtcbiAgICB0aGlzLnVwZGF0ZVRpdGxlQmVzdCgpO1xuXG4gICAgLy8gUG9wdWxhdGUgZW5kLW9mLXNoaWZ0IHJlcG9ydCBkb3NzaWVyXG4gICAgY29uc3QgYWNjdXJhY3kgPVxuICAgICAgdGhpcy5zdGF0cy5wcm9jZXNzZWQgPiAwXG4gICAgICAgID8gTWF0aC5yb3VuZCgodGhpcy5zdGF0cy5jb3JyZWN0IC8gdGhpcy5zdGF0cy5wcm9jZXNzZWQpICogMTAwKVxuICAgICAgICA6IDA7XG5cbiAgICB0aGlzLnJlcG9ydERhdGVMaW5lLnRleHRDb250ZW50ID0gYFx1MDQxRlx1MDQzRVx1MDQ0MVx1MDQ0MiAke3RoaXMucnVsZXMucG9zdE5hbWV9IFx1MjAyMiBcdTA0MjFcdTA0M0NcdTA0MzVcdTA0M0RcdTA0MzAgJHt0aGlzLnJ1bGVzLmRhdGVTdHJ9YDtcbiAgICB0aGlzLnJlcFRvdGFsLnRleHRDb250ZW50ID0gYCR7dGhpcy5zdGF0cy5wcm9jZXNzZWR9YDtcbiAgICB0aGlzLnJlcENvcnJlY3QudGV4dENvbnRlbnQgPSBgJHt0aGlzLnN0YXRzLmNvcnJlY3R9YDtcbiAgICB0aGlzLnJlcEVycm9ycy50ZXh0Q29udGVudCA9IGAke3RoaXMuc3RhdHMubWlzdGFrZXN9YDtcbiAgICB0aGlzLnJlcEFjY3VyYWN5LnRleHRDb250ZW50ID0gYCR7YWNjdXJhY3l9JWA7XG4gICAgdGhpcy5yZXBTY29yZS50ZXh0Q29udGVudCA9IGAke3RoaXMuc3RhdHMuc2NvcmV9IC8gJHt0aGlzLnNhdmVkLmJlc3RTY29yZX1gO1xuXG4gICAgaWYgKHRoaXMuc3RhdHMubWlzdGFrZUxvZy5sZW5ndGggPT09IDApIHtcbiAgICAgIHRoaXMucmVwRXJyb3JzTG9nLnRleHRDb250ZW50ID1cbiAgICAgICAgdGhpcy5zdGF0cy5wcm9jZXNzZWQgPiAwXG4gICAgICAgICAgPyAnXHUwNDFEXHUwNDMwXHUwNDQwXHUwNDQzXHUwNDQ4XHUwNDM1XHUwNDNEXHUwNDM4XHUwNDM5IFx1MDQzN1x1MDQzMCBcdTA0NDFcdTA0M0NcdTA0MzVcdTA0M0RcdTA0NDMgXHUwNDNEXHUwNDM1IFx1MDQzN1x1MDQzMFx1MDQ0NFx1MDQzOFx1MDQzQVx1MDQ0MVx1MDQzOFx1MDQ0MFx1MDQzRVx1MDQzMlx1MDQzMFx1MDQzRFx1MDQzRS4gXHUwNDFFXHUwNDQyXHUwNDNCXHUwNDM4XHUwNDQ3XHUwNDNEXHUwNDMwXHUwNDRGIFx1MDQzMVx1MDQzNFx1MDQzOFx1MDQ0Mlx1MDQzNVx1MDQzQlx1MDQ0Q1x1MDQzRFx1MDQzRVx1MDQ0MVx1MDQ0Mlx1MDQ0QyEnXG4gICAgICAgICAgOiAnXHUwNDFEXHUwNDM4IFx1MDQzRVx1MDQzNFx1MDQzRFx1MDQzRVx1MDQzOSBcdTA0M0NcdTA0MzBcdTA0NDhcdTA0MzhcdTA0M0RcdTA0NEIgXHUwNDNEXHUwNDM1IFx1MDQzRlx1MDQ0MFx1MDQzRVx1MDQzMlx1MDQzNVx1MDQ0MFx1MDQzNVx1MDQzRFx1MDQzRSBcdTA0MzdcdTA0MzAgXHUwNDQxXHUwNDNDXHUwNDM1XHUwNDNEXHUwNDQzLic7XG4gICAgfSBlbHNlIHtcbiAgICAgIHRoaXMucmVwRXJyb3JzTG9nLmlubmVySFRNTCA9IHRoaXMuc3RhdHMubWlzdGFrZUxvZ1xuICAgICAgICAubWFwKChtKSA9PiBgPGRpdj5cdTIwMjIgXHUwNDEwXHUwNDMyXHUwNDQyXHUwNDNFICMke20uY2FzZU51bWJlcn0gKCR7bS5wbGF0ZX0pOiAke20uZGV0YWlsfTwvZGl2PmApXG4gICAgICAgIC5qb2luKCcnKTtcbiAgICB9XG5cbiAgICBjb25zdCB7IHJhbmssIGNzc0NsYXNzIH0gPSBldmFsdWF0ZVNoaWZ0UmFuayh0aGlzLnN0YXRzKTtcbiAgICB0aGlzLnNoaWZ0RmluYWxTdGFtcC50ZXh0Q29udGVudCA9IHJhbms7XG4gICAgdGhpcy5zaGlmdEZpbmFsU3RhbXAuY2xhc3NOYW1lID0gYHNoaWZ0LWZpbmFsLXN0YW1wICR7Y3NzQ2xhc3N9YDtcblxuICAgIHRoaXMucmVwb3J0T3ZlcmxheS5jbGFzc0xpc3QucmVtb3ZlKCdoaWRkZW4nKTtcblxuICAgIC8vIFNsYW0gcGh5c2ljYWwgc2hpZnQgc3RhbXAgYWZ0ZXIgYSBzaG9ydCBkcmFtYXRpYyBiZWF0XG4gICAgd2luZG93LnNldFRpbWVvdXQoKCkgPT4ge1xuICAgICAgaWYgKHRoaXMuc2NyZWVuID09PSAnZ2FtZW92ZXInKSB7XG4gICAgICAgIHRoaXMuc2hpZnRGaW5hbFN0YW1wLmNsYXNzTGlzdC5hZGQoJ3NsYW1tZWQnKTtcbiAgICAgICAgdGhpcy5hdWRpby5wbGF5U3RhbXAoKTtcbiAgICAgIH1cbiAgICB9LCAyMjApO1xuICB9XG5cbiAgcHVibGljIHNldFBhdXNlZChwOiBib29sZWFuKTogdm9pZCB7XG4gICAgdGhpcy5wYXVzZWQgPSBwO1xuICB9XG5cbiAgcHVibGljIGdldFN0YXRlU25hcHNob3QoKTogR2FtZVN0YXRlU25hcHNob3Qge1xuICAgIHJldHVybiB7XG4gICAgICBzY3JlZW46IHRoaXMuc2NyZWVuLFxuICAgICAgc2NvcmU6IHRoaXMuc3RhdHMuc2NvcmUsXG4gICAgICBsaXZlczogTWF0aC5tYXgoMCwgMyAtIHRoaXMuc3RhdHMubWlzdGFrZXMpLFxuICAgICAgdGltZVJlbWFpbmluZzogTnVtYmVyKHRoaXMudGltZVJlbWFpbmluZy50b0ZpeGVkKDIpKSxcbiAgICAgIHByb2Nlc3NlZDogdGhpcy5zdGF0cy5wcm9jZXNzZWQsXG4gICAgICBjb3JyZWN0OiB0aGlzLnN0YXRzLmNvcnJlY3QsXG4gICAgICBtaXN0YWtlczogdGhpcy5zdGF0cy5taXN0YWtlcyxcbiAgICAgIHN0cmVhazogdGhpcy5zdGF0cy5zdHJlYWssXG4gICAgICBjdXJyZW50Q2FzZVZpb2xhdGlvbjogdGhpcy5jdXJyZW50Q2FzZSA/IHRoaXMuY3VycmVudENhc2UudmlvbGF0aW9uIDogbnVsbCxcbiAgICAgIHZlaGljbGVLaW5kOiB0aGlzLmN1cnJlbnRDYXNlID8gdGhpcy5jdXJyZW50Q2FzZS52ZWhpY2xlS2luZCA6IG51bGwsXG4gICAgICBiYXJyaWVyT3BlbjogdGhpcy5zY2VuZS5pc0JhcnJpZXJPcGVuKCksXG4gICAgICBwbGF5ZXI6IHsgeDogTWF0aC5yb3VuZCh0aGlzLmxlbnNYICogMTAwKSwgeTogTWF0aC5yb3VuZCh0aGlzLmxlbnNZICogMTAwKSB9LFxuICAgIH07XG4gIH1cbn1cbiJdLAogICJtYXBwaW5ncyI6ICI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBQUE7QUFBQTtBQUFBLGFBQU8sVUFBVSxXQUFXO0FBQUE7QUFBQTs7O0FDQTVCLE1BQUFBLGlCQUFtQjs7O0FDNERuQixNQUFNLDBCQUEwQjtBQUdoQyxNQUFNLG1CQUFtQixvQkFBSSxRQUEyQjtBQUV4RCxXQUFTLGdCQUE4QztBQUNyRCxXQUFRLFdBQStDO0FBQUEsRUFDekQ7QUFFQSxXQUFTLGdCQUNQLFNBQ0EsSUFDWTtBQUNaLFFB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QUNaLGFBQWE7QUFBQSxNQUNiLFNBQVM7QUFBQSxNQUNULFlBQVk7QUFBQSxNQUNaLGlCQUFpQjtBQUFBLE1BQ2pCLGVBQWU7QUFBQSxJQUNqQjtBQUFBLElBQ0EsYUFBYTtBQUFBLE1BQ1gsWUFBWTtBQUFBLE1BQ1osYUFBYTtBQUFBLE1BQ2IsU0FBUztBQUFBLE1BQ1QsWUFBWTtBQUFBLE1BQ1osaUJBQWlCO0FBQUEsTUFDakIsZUFBZTtBQUFBLElBQ2pCO0FBQUEsSUFDQSxLQUFLO0FBQUEsTUFDSCxZQUFZO0FBQUEsTUFDWixhQUFhO0FBQUEsTUFDYixTQUFTO0FBQUEsTUFDVCxZQUFZO0FBQUEsTUFDWixpQkFBaUI7QUFBQSxNQUNqQixlQUFlO0FBQUEsSUFDakI7QUFBQSxJQUNBLGFBQWE7QUFBQSxNQUNYLFlBQVk7QUFBQSxNQUNaLGFBQWE7QUFBQSxNQUNiLFNBQVM7QUFBQSxNQUNULFlBQVk7QUFBQSxNQUNaLGlCQUFpQjtBQUFBLE1BQ2pCLGVBQWU7QUFBQSxJQUNqQjtBQUFBLElBQ0EsYUFBYTtBQUFBLE1BQ1gsWUFBWTtBQUFBLE1BQ1osYUFBYTtBQUFBLE1BQ2IsU0FBUztBQUFBLE1BQ1QsWUFBWTtBQUFBLE1BQ1osaUJBQWlCO0FBQUEsTUFDakIsZUFBZTtBQUFBLElBQ2pCO0FBQUEsSUFDQSxPQUFPO0FBQUEsTUFDTCxZQUFZO0FBQUEsTUFDWixhQUFhO0FBQUEsTUFDYixTQUFTO0FBQUEsTUFDVCxZQUFZO0FBQUEsTUFDWixpQkFBaUI7QUFBQSxNQUNqQixlQUFlO0FBQUEsSUFDakI7QUFBQSxJQUNBLEtBQUs7QUFBQSxNQUNILFlBQVk7QUFBQSxNQUNaLGFBQWE7QUFBQSxNQUNiLFNBQVM7QUFBQSxNQUNULFlBQVk7QUFBQSxNQUNaLGlCQUFpQjtBQUFBLE1BQ2pCLGVBQWU7QUFBQSxJQUNqQjtBQUFBLElBQ0EsTUFBTTtBQUFBLE1BQ0osWUFBWTtBQUFBLE1BQ1osYUFBYTtBQUFBLE1BQ2IsU0FBUztBQUFBLE1BQ1QsWUFBWTtBQUFBLE1BQ1osaUJBQWlCO0FBQUEsTUFDakIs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
