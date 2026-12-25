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

  // ../tmp/pf-build-phaser-shim-gU7iUh/phaser-global-shim.cjs
  var require_phaser_global_shim = __commonJS({
    "../tmp/pf-build-phaser-shim-gU7iUh/phaser-global-shim.cjs"(exports, module) {
      module.exports = globalThis.Phaser;
    }
  });

  // src/main.ts
  var import_phaser2 = __toESM(require_phaser_global_shim());

  // src/scenes/WatchScene.ts
  var import_phaser = __toESM(require_phaser_global_shim());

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

  // src/scenes/WatchScene.ts
  var SAVE_KEY = "vvn_night_watch_v1";
  var WatchScene = class extends import_phaser.default.Scene {
    audio;
    screen = "title";
    score = 0;
    highScore = 0;
    lives = 3;
    wave = 1;
    reportedCount = 0;
    combo = 0;
    isPaused = false;
    nextDroneId = 1;
    // World display objects
    skyBg;
    skylineLayer;
    parapetLayer;
    observer;
    radioWaveGfx;
    reticleGfx;
    droneHudGfx;
    scanBeamGfx;
    // Entities
    drones = [];
    radioPulses = [];
    tracers = [];
    spawnTimer = 1.4;
    ambientTimer = 0;
    shakeTimer = 0;
    radioFlashTimer = 0;
    // Aim & controls
    aimX = 0;
    aimY = 0;
    pointerDown = false;
    keys;
    resizeHandler;
    domCleanup = [];
    // Cached DOM refs
    elHudTop;
    elHudBottom;
    elScore;
    elWave;
    elLives;
    elHint;
    elBtnRadio;
    elBtnMute;
    elTitleOverlay;
    elGameOverOverlay;
    elBtnStart;
    elBtnRestart;
    elGoScore;
    elGoBest;
    elGoReported;
    constructor() {
      super({ key: "WatchScene" });
    }
    preload() {
      this.load.image("twilight_sky", "assets/backgrounds/twilight_sky.png");
      this.load.image("city_skyline", "assets/backgrounds/city_skyline.png");
      this.load.image("rooftop_parapet", "assets/sprites/rooftop_parapet.png");
      this.load.image("vvn_observer_idle_1", "assets/sprites/vvn_observer_idle_1.png");
      this.load.image("vvn_observer_idle_2", "assets/sprites/vvn_observer_idle_2.png");
      this.load.image("vvn_drone_1", "assets/sprites/vvn_drone_1.png");
      this.load.image("vvn_drone_2", "assets/sprites/vvn_drone_2.png");
    }
    create() {
      this.screen = "title";
      this.score = 0;
      this.lives = 3;
      this.wave = 1;
      this.reportedCount = 0;
      this.combo = 0;
      this.isPaused = false;
      this.drones = [];
      this.radioPulses = [];
      this.tracers = [];
      this.spawnTimer = 1.4;
      this.ambientTimer = 0;
      this.shakeTimer = 0;
      this.radioFlashTimer = 0;
      if (!this.audio) {
        this.audio = createAudio({
          bgmVolume: 0.42,
          sfxVolume: 0.72,
          muteStorageKey: "vvn_watch_mute",
          defaultSfxMinGapMs: 70
        });
        void this.audio.load({
          bgm: "assets/audio/twilight_watch.mp3",
          lock: "assets/audio/sfx_scan_lock.wav",
          radio: "assets/audio/sfx_radio_tx.wav",
          alert: "assets/audio/sfx_alert.wav",
          click: "assets/audio/sfx_ui_click.wav"
        });
      }
      void loadState(SAVE_KEY, { highScore: 0 }).then((saved) => {
        if (saved && typeof saved.highScore === "number") {
          this.highScore = Math.max(this.highScore, saved.highScore);
        }
      });
      if (!this.anims.exists("observer_watch")) {
        this.anims.create({
          key: "observer_watch",
          frames: [
            { key: "vvn_observer_idle_1" },
            { key: "vvn_observer_idle_2" }
          ],
          frameRate: 1.5,
          repeat: -1
        });
      }
      if (!this.anims.exists("drone_fly")) {
        this.anims.create({
          key: "drone_fly",
          frames: [
            { key: "vvn_drone_1" },
            { key: "vvn_drone_2" }
          ],
          frameRate: 10,
          repeat: -1
        });
      }
      const w = this.scale.width;
      const h = this.scale.height;
      this.skyBg = this.add.tileSprite(0, 0, w, h, "twilight_sky").setOrigin(0, 0).setDepth(0);
      this.skylineLayer = this.add.tileSprite(0, 0, w, h, "city_skyline").setOrigin(0, 0).setDepth(1);
      this.parapetLayer = this.add.tileSprite(0, h - 96, w, 96, "rooftop_parapet").setOrigin(0, 0).setDepth(4);
      this.scanBeamGfx = this.add.graphics().setDepth(3);
      this.observer = this.add.sprite(0, 0, "vvn_observer_idle_1").setOrigin(0.5, 1).setDepth(5).play("observer_watch");
      this.radioWaveGfx = this.add.graphics().setDepth(6);
      this.droneHudGfx = this.add.graphics().setDepth(7);
      this.reticleGfx = this.add.graphics().setDepth(8);
      this.aimX = w * 0.62;
      this.aimY = h * 0.36;
      this.layoutWorld(w, h);
      this.resizeHandler = (gameSize) => {
        this.layoutWorld(gameSize.width, gameSize.height);
      };
      this.scale.on("resize", this.resizeHandler);
      if (this.input.keyboard) {
        this.keys = {
          left: this.input.keyboard.addKey(import_phaser.default.Input.Keyboard.KeyCodes.LEFT),
          right: this.input.keyboard.addKey(import_phaser.default.Input.Keyboard.KeyCodes.RIGHT),
          up: this.input.keyboard.addKey(import_phaser.default.Input.Keyboard.KeyCodes.UP),
          down: this.input.keyboard.addKey(import_phaser.default.Input.Keyboard.KeyCodes.DOWN),
          a: this.input.keyboard.addKey(import_phaser.default.Input.Keyboard.KeyCodes.A),
          d: this.input.keyboard.addKey(import_phaser.default.Input.Keyboard.KeyCodes.D),
          w: this.input.keyboard.addKey(import_phaser.default.Input.Keyboard.KeyCodes.W),
          s: this.input.keyboard.addKey(import_phaser.default.Input.Keyboard.KeyCodes.S),
          space: this.input.keyboard.addKey(import_phaser.default.Input.Keyboard.KeyCodes.SPACE),
          enter: this.input.keyboard.addKey(import_phaser.default.Input.Keyboard.KeyCodes.ENTER)
        };
      }
      this.input.on("pointermove", (p) => {
        if (this.screen !== "playing") return;
        if (p.isDown || !window.matchMedia("(pointer: coarse)").matches) {
          this.aimX = import_phaser.default.Math.Clamp(p.x, 28, this.scale.width - 28);
          this.aimY = import_phaser.default.Math.Clamp(p.y, 56, this.scale.height - 96);
        }
      });
      this.input.on("pointerdown", (p) => {
        this.unlockAndStartAudio();
        if (this.screen !== "playing") return;
        this.pointerDown = true;
        this.aimX = import_phaser.default.Math.Clamp(p.x, 28, this.scale.width - 28);
        this.aimY = import_phaser.default.Math.Clamp(p.y, 56, this.scale.height - 96);
        const locked = this.getLockedDrone();
        if (locked) {
          const dist = import_phaser.default.Math.Distance.Between(p.x, p.y, locked.sprite.x, locked.sprite.y);
          if (dist < 110 || !window.matchMedia("(pointer: coarse)").matches) {
            this.transmitRadioReport();
          }
        }
      });
      this.input.on("pointerup", () => {
        this.pointerDown = false;
      });
      this.bindDomUi();
      this.spawnDrone(true);
      this.spawnDrone(true);
      this.registerWindowHandle();
      this.events.once(import_phaser.default.Scenes.Events.SHUTDOWN, () => {
        if (this.resizeHandler) {
          this.scale.off("resize", this.resizeHandler);
        }
        for (const fn of this.domCleanup) fn();
        this.domCleanup = [];
      });
    }
    bindDomUi() {
      this.elHudTop = document.getElementById("hud-top");
      this.elHudBottom = document.getElementById("hud-bottom");
      this.elScore = document.getElementById("hud-score");
      this.elWave = document.getElementById("hud-wave");
      this.elLives = document.getElementById("hud-lives");
      this.elHint = document.getElementById("radio-hint");
      this.elBtnRadio = document.getElementById("btn-radio");
      this.elBtnMute = document.getElementById("btn-mute");
      this.elTitleOverlay = document.getElementById("title-overlay");
      this.elGameOverOverlay = document.getElementById("gameover-overlay");
      this.elBtnStart = document.getElementById("btn-start");
      this.elBtnRestart = document.getElementById("btn-restart");
      this.elGoScore = document.getElementById("go-score");
      this.elGoBest = document.getElementById("go-best");
      this.elGoReported = document.getElementById("go-reported");
      const controlsCopy = document.getElementById("controls-copy");
      if (controlsCopy && window.matchMedia("(pointer: coarse)").matches) {
        controlsCopy.textContent = "\u0412\u0435\u0434\u0438\u0442\u0435 \u043F\u0430\u043B\u044C\u0446\u0435\u043C \u043F\u043E \u043D\u0435\u0431\u0443 \u2014 \u0431\u0438\u043D\u043E\u043A\u043B\u044C \xB7 \u041A\u043D\u043E\u043F\u043A\u0430 \xAB\u0420\u0410\u0426\u0418\u042F\xBB \u2014 \u0434\u043E\u043A\u043B\u0430\u0434";
      }
      this.elBtnStart.disabled = false;
      this.elBtnStart.textContent = "\u041D\u0410\u0427\u0410\u0422\u042C \u0412\u0410\u0425\u0422\u0423";
      this.elTitleOverlay.classList.remove("hidden");
      this.elGameOverOverlay.classList.add("hidden");
      this.elHudTop.classList.remove("visible");
      this.elHudBottom.classList.remove("visible");
      const onStart = () => {
        this.unlockAndStartAudio();
        this.audio.playSfx("click");
        this.startWatch();
      };
      const onRestart = () => {
        this.unlockAndStartAudio();
        this.audio.playSfx("click");
        this.startWatch();
      };
      const onRadio = (e) => {
        e.stopPropagation();
        this.unlockAndStartAudio();
        if (this.screen === "playing") {
          this.transmitRadioReport();
        }
      };
      const onMute = (e) => {
        e.stopPropagation();
        this.unlockAndStartAudio();
        this.audio.toggleMute();
        this.syncMuteButton();
      };
      this.elBtnStart.addEventListener("click", onStart);
      this.elBtnRestart.addEventListener("click", onRestart);
      this.elBtnRadio.addEventListener("click", onRadio);
      this.elBtnMute.addEventListener("click", onMute);
      this.domCleanup.push(() => {
        this.elBtnStart.removeEventListener("click", onStart);
        this.elBtnRestart.removeEventListener("click", onRestart);
        this.elBtnRadio.removeEventListener("click", onRadio);
        this.elBtnMute.removeEventListener("click", onMute);
      });
      this.syncMuteButton();
      this.syncHud();
    }
    syncMuteButton() {
      if (!this.elBtnMute) return;
      this.elBtnMute.textContent = this.audio.isMuted() ? "\u0422\u0418\u0425\u041E" : "\u0417\u0412\u0423\u041A";
    }
    unlockAndStartAudio() {
      this.audio.unlock();
      this.audio.playBgm("bgm", { loop: true, volume: 0.42, fadeMs: 600 });
    }
    startWatch() {
      this.screen = "playing";
      this.score = 0;
      this.lives = 3;
      this.wave = 1;
      this.reportedCount = 0;
      this.combo = 0;
      this.spawnTimer = 0.7;
      this.radioPulses = [];
      this.tracers = [];
      for (const d of this.drones) {
        d.sprite.destroy();
      }
      this.drones = [];
      this.elTitleOverlay.classList.add("hidden");
      this.elGameOverOverlay.classList.add("hidden");
      this.elHudTop.classList.add("visible");
      this.elHudBottom.classList.add("visible");
      this.spawnDrone(false);
      this.syncHud();
      this.syncWindowState();
    }
    triggerGameOver() {
      this.screen = "gameover";
      if (this.score > this.highScore) {
        this.highScore = this.score;
        void saveState(SAVE_KEY, { highScore: this.highScore });
      }
      this.elHudTop.classList.remove("visible");
      this.elHudBottom.classList.remove("visible");
      this.elGoScore.textContent = String(this.score);
      this.elGoBest.textContent = String(this.highScore);
      this.elGoReported.textContent = String(this.reportedCount);
      this.elGameOverOverlay.classList.remove("hidden");
      this.syncWindowState();
    }
    layoutWorld(w, h) {
      const isNarrow = w < 520;
      const obsScale = isNarrow ? 2 : h >= 640 ? 3 : 2;
      const parapetScale = isNarrow ? 2 : 2;
      const parapetH = 48 * parapetScale;
      this.skyBg.setPosition(0, 0).setSize(w, h);
      const skyScaleY = h / 1024;
      this.skyBg.setTileScale(skyScaleY, skyScaleY);
      const skylineH = Math.max(220, Math.round(h * 0.78));
      const skylineScale = skylineH / 1024;
      this.skylineLayer.setPosition(0, h - parapetH - skylineH + Math.round(skylineH * 0.08)).setSize(w, skylineH).setTileScale(skylineScale, skylineScale);
      this.parapetLayer.setPosition(0, h - parapetH).setSize(w, parapetH).setTileScale(parapetScale, parapetScale);
      const obsX = Math.round(Math.max(54, Math.min(w * 0.16, 170)));
      const obsY = Math.round(h - parapetH + 28 * parapetScale);
      this.observer.setPosition(obsX, obsY).setScale(obsScale);
      this.aimX = import_phaser.default.Math.Clamp(this.aimX, 28, w - 28);
      this.aimY = import_phaser.default.Math.Clamp(this.aimY, 56, h - parapetH - 12);
    }
    spawnDrone(ambient) {
      const w = this.scale.width;
      const h = this.scale.height;
      const parapetH = 96;
      const skyTop = 76;
      const skyBottom = Math.max(skyTop + 80, h - parapetH - 90);
      const roll = Math.random();
      let kind = "scout";
      if (!ambient && this.wave >= 2 && roll > 0.68) kind = "fast";
      else if (!ambient && this.wave >= 3 && roll < 0.25) kind = "high";
      const scale = kind === "high" ? 2 : w < 520 ? 2 : 3;
      const y = import_phaser.default.Math.Between(skyTop, skyBottom);
      const fromRight = true;
      const startX = fromRight ? w + 48 : -48;
      const baseSpeed = kind === "fast" ? 92 + this.wave * 10 : kind === "high" ? 56 + this.wave * 7 : 64 + this.wave * 8;
      const speed = ambient ? 36 + Math.random() * 18 : baseSpeed * (0.9 + Math.random() * 0.25);
      const sprite = this.add.sprite(startX, y, "vvn_drone_1").setScale(scale).setFlipX(true).setDepth(4).play("drone_fly");
      const freq = 142 + Math.floor(Math.random() * 18) + "." + Math.floor(Math.random() * 9);
      this.drones.push({
        id: this.nextDroneId++,
        sprite,
        vx: -speed,
        vy: 0,
        baseY: y,
        bobPhase: Math.random() * Math.PI * 2,
        bobAmp: kind === "fast" ? 14 : 8,
        lockProgress: 0,
        locked: false,
        reported: false,
        reportFade: 0,
        kind,
        freqLabel: `${freq} \u041C\u0413\u0446`
      });
    }
    getLockedDrone() {
      for (const d of this.drones) {
        if (d.locked && !d.reported) return d;
      }
      return null;
    }
    transmitRadioReport() {
      const target = this.getLockedDrone();
      if (!target) {
        this.audio.playSfx("click", { rate: 0.75 });
        return;
      }
      target.reported = true;
      target.reportFade = 1;
      this.reportedCount += 1;
      this.combo += 1;
      const basePts = target.kind === "fast" ? 150 : target.kind === "high" ? 120 : 100;
      const bonus = Math.min(this.combo - 1, 5) * 20;
      this.score += basePts + bonus;
      const nextWave = 1 + Math.floor(this.reportedCount / 5);
      if (nextWave > this.wave) {
        this.wave = nextWave;
      }
      if (this.score > this.highScore) {
        this.highScore = this.score;
      }
      const antennaX = this.observer.x - 12 * this.observer.scaleX;
      const antennaY = this.observer.y - 60 * this.observer.scaleY;
      this.radioPulses.push(
        { x: antennaX, y: antennaY, r: 6, alpha: 0.95, color: 16762949 },
        { x: antennaX, y: antennaY, r: 16, alpha: 0.7, color: 3991285 }
      );
      this.tracers.push({
        x1: antennaX,
        y1: antennaY,
        x2: target.sprite.x,
        y2: target.sprite.y,
        alpha: 0.85
      });
      this.radioFlashTimer = 0.25;
      this.audio.playSfx("radio");
      navigator.vibrate?.(18);
      this.syncHud();
    }
    update(_time, delta) {
      if (this.isPaused) return;
      const dt = Math.min(delta / 1e3, 0.05);
      this.stepSimulation(dt);
    }
    stepSimulation(dt) {
      const w = this.scale.width;
      const h = this.scale.height;
      const parapetH = 96;
      if (this.keys) {
        if (this.screen === "title" && (import_phaser.default.Input.Keyboard.JustDown(this.keys.space) || import_phaser.default.Input.Keyboard.JustDown(this.keys.enter))) {
          this.unlockAndStartAudio();
          this.startWatch();
          return;
        }
        if (this.screen === "gameover" && (import_phaser.default.Input.Keyboard.JustDown(this.keys.space) || import_phaser.default.Input.Keyboard.JustDown(this.keys.enter))) {
          this.unlockAndStartAudio();
          this.startWatch();
          return;
        }
        if (this.screen === "playing") {
          const aimSpeed = 340;
          let dx = 0;
          let dy = 0;
          if (this.keys.left.isDown || this.keys.a.isDown) dx -= 1;
          if (this.keys.right.isDown || this.keys.d.isDown) dx += 1;
          if (this.keys.up.isDown || this.keys.w.isDown) dy -= 1;
          if (this.keys.down.isDown || this.keys.s.isDown) dy += 1;
          const pads = navigator.getGamepads ? navigator.getGamepads() : [];
          const pad = pads?.[0];
          if (pad) {
            if (Math.abs(pad.axes[0] || 0) > 0.18) dx += pad.axes[0];
            if (Math.abs(pad.axes[1] || 0) > 0.18) dy += pad.axes[1];
            if (pad.buttons[0]?.pressed && this.getLockedDrone()) {
              this.transmitRadioReport();
            }
          }
          if (dx !== 0 || dy !== 0) {
            const len = Math.hypot(dx, dy);
            this.aimX = import_phaser.default.Math.Clamp(this.aimX + dx / Math.max(1, len) * aimSpeed * dt, 28, w - 28);
            this.aimY = import_phaser.default.Math.Clamp(this.aimY + dy / Math.max(1, len) * aimSpeed * dt, 56, h - parapetH - 12);
          }
          if (import_phaser.default.Input.Keyboard.JustDown(this.keys.space) || import_phaser.default.Input.Keyboard.JustDown(this.keys.enter)) {
            this.transmitRadioReport();
          }
        }
      }
      this.ambientTimer += dt;
      const normAimX = w > 0 ? this.aimX / w - 0.5 : 0;
      this.skyBg.tilePositionX = this.ambientTimer * 4 + normAimX * 26;
      this.skylineLayer.tilePositionX = normAimX * 72;
      this.parapetLayer.tilePositionX = normAimX * 140;
      if (this.screen === "playing") {
        this.spawnTimer -= dt;
        const maxDrones = Math.min(6, 2 + this.wave);
        if (this.spawnTimer <= 0 && this.drones.length < maxDrones) {
          this.spawnDrone(false);
          this.spawnTimer = Math.max(1.15, 2.7 - this.wave * 0.22) + Math.random() * 0.7;
        }
      } else if (this.screen === "title") {
        if (this.drones.length < 2) {
          this.spawnDrone(true);
        }
      }
      const lockRadius = w < 520 ? 78 : 72;
      let lockedNow = null;
      for (let i = this.drones.length - 1; i >= 0; i--) {
        const d = this.drones[i];
        if (d.reported) {
          d.reportFade -= dt * 2.2;
          d.sprite.y -= 28 * dt;
          d.sprite.setAlpha(Math.max(0, d.reportFade));
          if (d.reportFade <= 0) {
            d.sprite.destroy();
            this.drones.splice(i, 1);
          }
          continue;
        }
        d.bobPhase += dt * (d.kind === "fast" ? 4.2 : 2.6);
        d.sprite.x += d.vx * dt;
        d.sprite.y = d.baseY + Math.sin(d.bobPhase) * d.bobAmp;
        if (this.screen === "playing") {
          const dist = import_phaser.default.Math.Distance.Between(this.aimX, this.aimY, d.sprite.x, d.sprite.y);
          if (dist <= lockRadius) {
            const prevLocked = d.locked;
            d.lockProgress = Math.min(1, d.lockProgress + dt * 1.45);
            if (d.lockProgress >= 1) {
              d.locked = true;
              if (!prevLocked) {
                this.audio.playSfx("lock");
                navigator.vibrate?.(10);
              }
            }
          } else {
            d.lockProgress = Math.max(0, d.lockProgress - dt * 0.55);
            if (d.lockProgress < 0.2) d.locked = false;
          }
          if (d.locked && !lockedNow) lockedNow = d;
        }
        if (d.sprite.x < -56) {
          d.sprite.destroy();
          this.drones.splice(i, 1);
          if (this.screen === "playing") {
            this.lives -= 1;
            this.combo = 0;
            this.shakeTimer = 0.25;
            this.audio.playSfx("alert");
            navigator.vibrate?.(40);
            this.syncHud();
            if (this.lives <= 0) {
              this.triggerGameOver();
            }
          }
        }
      }
      for (let i = this.radioPulses.length - 1; i >= 0; i--) {
        const p = this.radioPulses[i];
        p.r += dt * 130;
        p.alpha -= dt * 1.6;
        if (p.alpha <= 0) this.radioPulses.splice(i, 1);
      }
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        const t = this.tracers[i];
        t.alpha -= dt * 2.5;
        if (t.alpha <= 0) this.tracers.splice(i, 1);
      }
      if (this.radioFlashTimer > 0) this.radioFlashTimer = Math.max(0, this.radioFlashTimer - dt);
      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
        const mag = this.shakeTimer * 18;
        this.cameras.main.setScroll((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      } else {
        this.cameras.main.setScroll(0, 0);
      }
      this.renderDiegeticGraphics(lockedNow);
      if (this.screen === "playing") {
        if (lockedNow) {
          this.elBtnRadio.classList.add("ready");
          this.elHint.textContent = `\u0426\u0415\u041B\u042C \u0417\u0410\u0425\u0412\u0410\u0427\u0415\u041D\u0410 (${lockedNow.freqLabel}) \u2014 \u043F\u0435\u0440\u0435\u0434\u0430\u0439\u0442\u0435 \u0434\u043E\u043A\u043B\u0430\u0434!`;
        } else {
          this.elBtnRadio.classList.remove("ready");
          this.elHint.textContent = this.drones.length > 0 ? "\u0423\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0439\u0442\u0435 \u0431\u0438\u043D\u043E\u043A\u043B\u044C \u043D\u0430 \u0411\u041F\u041B\u0410 \u0434\u043B\u044F \u0437\u0430\u0445\u0432\u0430\u0442\u0430 \u0446\u0435\u043B\u0438" : "\u041D\u0435\u0431\u043E \u0447\u0438\u0441\u0442\u043E\u0435 \u2014 \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0430\u0439\u0442\u0435 \u043D\u0430\u0431\u043B\u044E\u0434\u0435\u043D\u0438\u0435 \u0437\u0430 \u0433\u043E\u0440\u0438\u0437\u043E\u043D\u0442\u043E\u043C";
        }
      }
      this.syncWindowState();
    }
    renderDiegeticGraphics(lockedDrone) {
      this.scanBeamGfx.clear();
      this.radioWaveGfx.clear();
      this.droneHudGfx.clear();
      this.reticleGfx.clear();
      for (const p of this.radioPulses) {
        this.radioWaveGfx.lineStyle(2, p.color, Math.max(0, p.alpha));
        this.radioWaveGfx.strokeCircle(p.x, p.y, p.r);
      }
      for (const tr of this.tracers) {
        this.radioWaveGfx.lineStyle(2, 5039602, Math.max(0, tr.alpha));
        this.radioWaveGfx.lineBetween(tr.x1, tr.y1, tr.x2, tr.y2);
      }
      if (this.screen !== "playing") return;
      const binoX = this.observer.x + 15 * this.observer.scaleX;
      const binoY = this.observer.y - 46 * this.observer.scaleY;
      const angle = Math.atan2(this.aimY - binoY, this.aimX - binoX);
      const spread = 0.08;
      const dist = import_phaser.default.Math.Distance.Between(binoX, binoY, this.aimX, this.aimY);
      this.scanBeamGfx.fillStyle(lockedDrone ? 16172115 : 8046568, 0.06);
      this.scanBeamGfx.fillTriangle(
        binoX,
        binoY,
        binoX + Math.cos(angle - spread) * dist,
        binoY + Math.sin(angle - spread) * dist,
        binoX + Math.cos(angle + spread) * dist,
        binoY + Math.sin(angle + spread) * dist
      );
      for (const d of this.drones) {
        if (d.reported) continue;
        const sx = d.sprite.x;
        const sy = d.sprite.y;
        if (d.lockProgress > 0.02) {
          const col = d.locked ? 16172115 : 5039602;
          const r = 30;
          this.droneHudGfx.lineStyle(2, col, 0.9);
          const b = 8;
          this.droneHudGfx.lineBetween(sx - r, sy - r, sx - r + b, sy - r);
          this.droneHudGfx.lineBetween(sx - r, sy - r, sx - r, sy - r + b);
          this.droneHudGfx.lineBetween(sx + r, sy - r, sx + r - b, sy - r);
          this.droneHudGfx.lineBetween(sx + r, sy - r, sx + r, sy - r + b);
          this.droneHudGfx.lineBetween(sx - r, sy + r, sx - r + b, sy + r);
          this.droneHudGfx.lineBetween(sx - r, sy + r, sx - r, sy + r - b);
          this.droneHudGfx.lineBetween(sx + r, sy + r, sx + r - b, sy + r);
          this.droneHudGfx.lineBetween(sx + r, sy + r, sx + r, sy + r - b);
          const barW = 48;
          this.droneHudGfx.fillStyle(856346, 0.85);
          this.droneHudGfx.fillRect(sx - barW / 2, sy + r + 5, barW, 5);
          this.droneHudGfx.fillStyle(col, 1);
          this.droneHudGfx.fillRect(sx - barW / 2, sy + r + 5, Math.round(barW * d.lockProgress), 5);
        }
      }
      const rx = this.aimX;
      const ry = this.aimY;
      const retColor = lockedDrone ? 16172115 : 9230064;
      const retRadius = 46;
      this.reticleGfx.lineStyle(2, retColor, 0.78);
      this.reticleGfx.strokeCircle(rx, ry, retRadius);
      this.reticleGfx.lineStyle(1, retColor, 0.45);
      this.reticleGfx.strokeCircle(rx, ry, retRadius - 10);
      this.reticleGfx.lineStyle(2, retColor, 0.85);
      this.reticleGfx.lineBetween(rx - retRadius - 10, ry, rx - 14, ry);
      this.reticleGfx.lineBetween(rx + 14, ry, rx + retRadius + 10, ry);
      this.reticleGfx.lineBetween(rx, ry - retRadius - 10, rx, ry - 14);
      this.reticleGfx.lineBetween(rx, ry + 14, rx, ry + retRadius + 10);
      this.reticleGfx.fillStyle(lockedDrone ? 16733798 : 5039602, 1);
      this.reticleGfx.fillRect(rx - 1, ry - 1, 3, 3);
    }
    syncHud() {
      if (!this.elScore) return;
      this.elScore.textContent = String(this.score);
      this.elWave.textContent = String(this.wave);
      this.elLives.textContent = "\u25A0".repeat(Math.max(0, this.lives)) + "\u25A1".repeat(Math.max(0, 3 - this.lives));
    }
    getWatchState() {
      const locked = this.getLockedDrone();
      return {
        screen: this.screen,
        score: this.score,
        highScore: this.highScore,
        lives: this.lives,
        wave: this.wave,
        reportedCount: this.reportedCount,
        combo: this.combo,
        dronesActive: this.drones.filter((d) => !d.reported).length,
        lockedDroneId: locked ? locked.id : null,
        player: {
          x: Math.round(this.observer?.x ?? 0),
          y: Math.round(this.observer?.y ?? 0),
          aimX: Math.round(this.aimX),
          aimY: Math.round(this.aimY)
        }
      };
    }
    syncWindowState() {
      if (window.game) {
        window.game.state = this.getWatchState();
      }
    }
    registerWindowHandle() {
      window.game = {
        state: this.getWatchState(),
        sim: (seconds) => {
          const steps = Math.max(1, Math.round(seconds * 60));
          const stepDt = seconds / steps;
          for (let i = 0; i < steps; i++) {
            this.stepSimulation(stepDt);
          }
        },
        pause: () => {
          this.isPaused = true;
        },
        resume: () => {
          this.isPaused = false;
        }
      };
    }
  };

  // src/main.ts
  async function boot() {
    if (document.fonts && document.fonts.ready) {
      try {
        await document.fonts.ready;
      } catch {
      }
    }
    const container = document.getElementById("game-root");
    if (!container) return;
    const game = new import_phaser2.default.Game({
      type: import_phaser2.default.AUTO,
      parent: container,
      width: window.innerWidth,
      height: window.innerHeight,
      backgroundColor: "#0d101b",
      pixelArt: true,
      antialias: false,
      roundPixels: true,
      scale: {
        mode: import_phaser2.default.Scale.RESIZE,
        autoCenter: import_phaser2.default.Scale.NO_CENTER
      },
      scene: [WatchScene]
    });
    game.canvas?.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
    });
  }
  void boot();
})();
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vLi4vdG1wL3BmLWJ1aWxkLXBoYXNlci1zaGltLWdVN2lVaC9waGFzZXItZ2xvYmFsLXNoaW0uY2pzIiwgIi4uL3NyYy9tYWluLnRzIiwgIi4uL3NyYy9zY2VuZXMvV2F0Y2hTY2VuZS50cyIsICIuLi8uLi9vcHQvcGlsbG93Zm9ydC93ZWIta2l0L3BsYXRmb3JtLnRzIiwgIi4uLy4uL29wdC9waWxsb3dmb3J0L3dlYi1raXQvYXVkaW8udHMiXSwKICAic291cmNlc0NvbnRlbnQiOiBbIm1vZHVsZS5leHBvcnRzID0gZ2xvYmFsVGhpcy5QaGFzZXI7XG4iLCAiaW1wb3J0IFBoYXNlciBmcm9tICdwaGFzZXInO1xuaW1wb3J0IHsgV2F0Y2hTY2VuZSB9IGZyb20gJy4vc2NlbmVzL1dhdGNoU2NlbmUnO1xuXG5hc3luYyBmdW5jdGlvbiBib290KCk6IFByb21pc2U8dm9pZD4ge1xuICBpZiAoZG9jdW1lbnQuZm9udHMgJiYgZG9jdW1lbnQuZm9udHMucmVhZHkpIHtcbiAgICB0cnkge1xuICAgICAgYXdhaXQgZG9jdW1lbnQuZm9udHMucmVhZHk7XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBDb250aW51ZSB3aXRoIGZhbGxiYWNrIGZvbnRzIGlmIGZvbnQgbG9hZGluZyBmYWlsc1xuICAgIH1cbiAgfVxuXG4gIGNvbnN0IGNvbnRhaW5lciA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdnYW1lLXJvb3QnKTtcbiAgaWYgKCFjb250YWluZXIpIHJldHVybjtcblxuICBjb25zdCBnYW1lID0gbmV3IFBoYXNlci5HYW1lKHtcbiAgICB0eXBlOiBQaGFzZXIuQVVUTyxcbiAgICBwYXJlbnQ6IGNvbnRhaW5lcixcbiAgICB3aWR0aDogd2luZG93LmlubmVyV2lkdGgsXG4gICAgaGVpZ2h0OiB3aW5kb3cuaW5uZXJIZWlnaHQsXG4gICAgYmFja2dyb3VuZENvbG9yOiAnIzBkMTAxYicsXG4gICAgcGl4ZWxBcnQ6IHRydWUsXG4gICAgYW50aWFsaWFzOiBmYWxzZSxcbiAgICByb3VuZFBpeGVsczogdHJ1ZSxcbiAgICBzY2FsZToge1xuICAgICAgbW9kZTogUGhhc2VyLlNjYWxlLlJFU0laRSxcbiAgICAgIGF1dG9DZW50ZXI6IFBoYXNlci5TY2FsZS5OT19DRU5URVIsXG4gICAgfSxcbiAgICBzY2VuZTogW1dhdGNoU2NlbmVdLFxuICB9KTtcblxuICAvLyBIYW5kbGUgV2ViR0wgY29udGV4dCBsb3NzIGdyYWNlZnVsbHlcbiAgZ2FtZS5jYW52YXM/LmFkZEV2ZW50TGlzdGVuZXIoJ3dlYmdsY29udGV4dGxvc3QnLCAoZSkgPT4ge1xuICAgIGUucHJldmVudERlZmF1bHQoKTtcbiAgfSk7XG59XG5cbnZvaWQgYm9vdCgpO1xuIiwgImltcG9ydCBQaGFzZXIgZnJvbSAncGhhc2VyJztcbmltcG9ydCB7IGNyZWF0ZUF1ZGlvLCB0eXBlIEF1ZGlvTWFuYWdlciB9IGZyb20gJ0BwaWxsb3dmb3J0L3dlYi1raXQvYXVkaW8nO1xuaW1wb3J0IHsgbG9hZFN0YXRlLCBzYXZlU3RhdGUgfSBmcm9tICdAcGlsbG93Zm9ydC93ZWIta2l0L3BsYXRmb3JtJztcbmltcG9ydCB0eXBlIHsgRHJvbmVFbnRpdHksIEdhbWVTY3JlZW4sIFdhdGNoU3RhdGUgfSBmcm9tICcuLi90eXBlcyc7XG5cbmludGVyZmFjZSBQZXJzaXN0ZWRXYXRjaFNhdmUge1xuICBoaWdoU2NvcmU6IG51bWJlcjtcbn1cblxuY29uc3QgU0FWRV9LRVkgPSAndnZuX25pZ2h0X3dhdGNoX3YxJztcblxuZXhwb3J0IGNsYXNzIFdhdGNoU2NlbmUgZXh0ZW5kcyBQaGFzZXIuU2NlbmUge1xuICBwcml2YXRlIGF1ZGlvITogQXVkaW9NYW5hZ2VyO1xuICBwcml2YXRlIHNjcmVlbjogR2FtZVNjcmVlbiA9ICd0aXRsZSc7XG4gIHByaXZhdGUgc2NvcmUgPSAwO1xuICBwcml2YXRlIGhpZ2hTY29yZSA9IDA7XG4gIHByaXZhdGUgbGl2ZXMgPSAzO1xuICBwcml2YXRlIHdhdmUgPSAxO1xuICBwcml2YXRlIHJlcG9ydGVkQ291bnQgPSAwO1xuICBwcml2YXRlIGNvbWJvID0gMDtcbiAgcHJpdmF0ZSBpc1BhdXNlZCA9IGZhbHNlO1xuICBwcml2YXRlIG5leHREcm9uZUlkID0gMTtcblxuICAvLyBXb3JsZCBkaXNwbGF5IG9iamVjdHNcbiAgcHJpdmF0ZSBza3lCZyE6IFBoYXNlci5HYW1lT2JqZWN0cy5UaWxlU3ByaXRlO1xuICBwcml2YXRlIHNreWxpbmVMYXllciE6IFBoYXNlci5HYW1lT2JqZWN0cy5UaWxlU3ByaXRlO1xuICBwcml2YXRlIHBhcmFwZXRMYXllciE6IFBoYXNlci5HYW1lT2JqZWN0cy5UaWxlU3ByaXRlO1xuICBwcml2YXRlIG9ic2VydmVyITogUGhhc2VyLkdhbWVPYmplY3RzLlNwcml0ZTtcbiAgcHJpdmF0ZSByYWRpb1dhdmVHZnghOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgcmV0aWNsZUdmeCE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBkcm9uZUh1ZEdmeCE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBzY2FuQmVhbUdmeCE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcblxuICAvLyBFbnRpdGllc1xuICBwcml2YXRlIGRyb25lczogRHJvbmVFbnRpdHlbXSA9IFtdO1xuICBwcml2YXRlIHJhZGlvUHVsc2VzOiBBcnJheTx7IHg6IG51bWJlcjsgeTogbnVtYmVyOyByOiBudW1iZXI7IGFscGhhOiBudW1iZXI7IGNvbG9yOiBudW1iZXIgfT4gPSBbXTtcbiAgcHJpdmF0ZSB0cmFjZXJzOiBBcnJheTx7IHgxOiBudW1iZXI7IHkxOiBudW1iZXI7IHgyOiBudW1iZXI7IHkyOiBudW1iZXI7IGFscGhhOiBudW1iZXIgfT4gPSBbXTtcbiAgcHJpdmF0ZSBzcGF3blRpbWVyID0gMS40O1xuICBwcml2YXRlIGFtYmllbnRUaW1lciA9IDA7XG4gIHByaXZhdGUgc2hha2VUaW1lciA9IDA7XG4gIHByaXZhdGUgcmFkaW9GbGFzaFRpbWVyID0gMDtcblxuICAvLyBBaW0gJiBjb250cm9sc1xuICBwcml2YXRlIGFpbVggPSAwO1xuICBwcml2YXRlIGFpbVkgPSAwO1xuICBwcml2YXRlIHBvaW50ZXJEb3duID0gZmFsc2U7XG4gIHByaXZhdGUga2V5cyE6IHtcbiAgICBsZWZ0OiBQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5O1xuICAgIHJpZ2h0OiBQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5O1xuICAgIHVwOiBQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5O1xuICAgIGRvd246IFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXk7XG4gICAgYTogUGhhc2VyLklucHV0LktleWJvYXJkLktleTtcbiAgICBkOiBQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5O1xuICAgIHc6IFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXk7XG4gICAgczogUGhhc2VyLklucHV0LktleWJvYXJkLktleTtcbiAgICBzcGFjZTogUGhhc2VyLklucHV0LktleWJvYXJkLktleTtcbiAgICBlbnRlcjogUGhhc2VyLklucHV0LktleWJvYXJkLktleTtcbiAgfTtcbiAgcHJpdmF0ZSByZXNpemVIYW5kbGVyPzogKGdhbWVTaXplOiBQaGFzZXIuU3RydWN0cy5TaXplKSA9PiB2b2lkO1xuICBwcml2YXRlIGRvbUNsZWFudXA6IEFycmF5PCgpID0+IHZvaWQ+ID0gW107XG5cbiAgLy8gQ2FjaGVkIERPTSByZWZzXG4gIHByaXZhdGUgZWxIdWRUb3AhOiBIVE1MRWxlbWVudDtcbiAgcHJpdmF0ZSBlbEh1ZEJvdHRvbSE6IEhUTUxFbGVtZW50O1xuICBwcml2YXRlIGVsU2NvcmUhOiBIVE1MRWxlbWVudDtcbiAgcHJpdmF0ZSBlbFdhdmUhOiBIVE1MRWxlbWVudDtcbiAgcHJpdmF0ZSBlbExpdmVzITogSFRNTEVsZW1lbnQ7XG4gIHByaXZhdGUgZWxIaW50ITogSFRNTEVsZW1lbnQ7XG4gIHByaXZhdGUgZWxCdG5SYWRpbyE6IEhUTUxCdXR0b25FbGVtZW50O1xuICBwcml2YXRlIGVsQnRuTXV0ZSE6IEhUTUxCdXR0b25FbGVtZW50O1xuICBwcml2YXRlIGVsVGl0bGVPdmVybGF5ITogSFRNTEVsZW1lbnQ7XG4gIHByaXZhdGUgZWxHYW1lT3Zlck92ZXJsYXkhOiBIVE1MRWxlbWVudDtcbiAgcHJpdmF0ZSBlbEJ0blN0YXJ0ITogSFRNTEJ1dHRvbkVsZW1lbnQ7XG4gIHByaXZhdGUgZWxCdG5SZXN0YXJ0ITogSFRNTEJ1dHRvbkVsZW1lbnQ7XG4gIHByaXZhdGUgZWxHb1Njb3JlITogSFRNTEVsZW1lbnQ7XG4gIHByaXZhdGUgZWxHb0Jlc3QhOiBIVE1MRWxlbWVudDtcbiAgcHJpdmF0ZSBlbEdvUmVwb3J0ZWQhOiBIVE1MRWxlbWVudDtcblxuICBjb25zdHJ1Y3RvcigpIHtcbiAgICBzdXBlcih7IGtleTogJ1dhdGNoU2NlbmUnIH0pO1xuICB9XG5cbiAgcHJlbG9hZCgpOiB2b2lkIHtcbiAgICB0aGlzLmxvYWQuaW1hZ2UoJ3R3aWxpZ2h0X3NreScsICdhc3NldHMvYmFja2dyb3VuZHMvdHdpbGlnaHRfc2t5LnBuZycpO1xuICAgIHRoaXMubG9hZC5pbWFnZSgnY2l0eV9za3lsaW5lJywgJ2Fzc2V0cy9iYWNrZ3JvdW5kcy9jaXR5X3NreWxpbmUucG5nJyk7XG4gICAgdGhpcy5sb2FkLmltYWdlKCdyb29mdG9wX3BhcmFwZXQnLCAnYXNzZXRzL3Nwcml0ZXMvcm9vZnRvcF9wYXJhcGV0LnBuZycpO1xuICAgIHRoaXMubG9hZC5pbWFnZSgndnZuX29ic2VydmVyX2lkbGVfMScsICdhc3NldHMvc3ByaXRlcy92dm5fb2JzZXJ2ZXJfaWRsZV8xLnBuZycpO1xuICAgIHRoaXMubG9hZC5pbWFnZSgndnZuX29ic2VydmVyX2lkbGVfMicsICdhc3NldHMvc3ByaXRlcy92dm5fb2JzZXJ2ZXJfaWRsZV8yLnBuZycpO1xuICAgIHRoaXMubG9hZC5pbWFnZSgndnZuX2Ryb25lXzEnLCAnYXNzZXRzL3Nwcml0ZXMvdnZuX2Ryb25lXzEucG5nJyk7XG4gICAgdGhpcy5sb2FkLmltYWdlKCd2dm5fZHJvbmVfMicsICdhc3NldHMvc3ByaXRlcy92dm5fZHJvbmVfMi5wbmcnKTtcbiAgfVxuXG4gIGNyZWF0ZSgpOiB2b2lkIHtcbiAgICAvLyBSZXNldCBwZXItcnVuIHN0YXRlIHNhZmVseVxuICAgIHRoaXMuc2NyZWVuID0gJ3RpdGxlJztcbiAgICB0aGlzLnNjb3JlID0gMDtcbiAgICB0aGlzLmxpdmVzID0gMztcbiAgICB0aGlzLndhdmUgPSAxO1xuICAgIHRoaXMucmVwb3J0ZWRDb3VudCA9IDA7XG4gICAgdGhpcy5jb21ibyA9IDA7XG4gICAgdGhpcy5pc1BhdXNlZCA9IGZhbHNlO1xuICAgIHRoaXMuZHJvbmVzID0gW107XG4gICAgdGhpcy5yYWRpb1B1bHNlcyA9IFtdO1xuICAgIHRoaXMudHJhY2VycyA9IFtdO1xuICAgIHRoaXMuc3Bhd25UaW1lciA9IDEuNDtcbiAgICB0aGlzLmFtYmllbnRUaW1lciA9IDA7XG4gICAgdGhpcy5zaGFrZVRpbWVyID0gMDtcbiAgICB0aGlzLnJhZGlvRmxhc2hUaW1lciA9IDA7XG5cbiAgICAvLyBJbml0aWFsaXplIGF1ZGlvIG1hbmFnZXIgb25jZVxuICAgIGlmICghdGhpcy5hdWRpbykge1xuICAgICAgdGhpcy5hdWRpbyA9IGNyZWF0ZUF1ZGlvKHtcbiAgICAgICAgYmdtVm9sdW1lOiAwLjQyLFxuICAgICAgICBzZnhWb2x1bWU6IDAuNzIsXG4gICAgICAgIG11dGVTdG9yYWdlS2V5OiAndnZuX3dhdGNoX211dGUnLFxuICAgICAgICBkZWZhdWx0U2Z4TWluR2FwTXM6IDcwLFxuICAgICAgfSk7XG4gICAgICB2b2lkIHRoaXMuYXVkaW8ubG9hZCh7XG4gICAgICAgIGJnbTogJ2Fzc2V0cy9hdWRpby90d2lsaWdodF93YXRjaC5tcDMnLFxuICAgICAgICBsb2NrOiAnYXNzZXRzL2F1ZGlvL3NmeF9zY2FuX2xvY2sud2F2JyxcbiAgICAgICAgcmFkaW86ICdhc3NldHMvYXVkaW8vc2Z4X3JhZGlvX3R4LndhdicsXG4gICAgICAgIGFsZXJ0OiAnYXNzZXRzL2F1ZGlvL3NmeF9hbGVydC53YXYnLFxuICAgICAgICBjbGljazogJ2Fzc2V0cy9hdWRpby9zZnhfdWlfY2xpY2sud2F2JyxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIEh5ZHJhdGUgaGlnaCBzY29yZSBhc3luY2hyb25vdXNseVxuICAgIHZvaWQgbG9hZFN0YXRlPFBlcnNpc3RlZFdhdGNoU2F2ZT4oU0FWRV9LRVksIHsgaGlnaFNjb3JlOiAwIH0pLnRoZW4oKHNhdmVkKSA9PiB7XG4gICAgICBpZiAoc2F2ZWQgJiYgdHlwZW9mIHNhdmVkLmhpZ2hTY29yZSA9PT0gJ251bWJlcicpIHtcbiAgICAgICAgdGhpcy5oaWdoU2NvcmUgPSBNYXRoLm1heCh0aGlzLmhpZ2hTY29yZSwgc2F2ZWQuaGlnaFNjb3JlKTtcbiAgICAgIH1cbiAgICB9KTtcblxuICAgIC8vIFJlZ2lzdGVyIGFuaW1hdGlvbnMgKGd1YXJkIGFnYWluc3Qgc2NlbmUgcmVzdGFydHMpXG4gICAgaWYgKCF0aGlzLmFuaW1zLmV4aXN0cygnb2JzZXJ2ZXJfd2F0Y2gnKSkge1xuICAgICAgdGhpcy5hbmltcy5jcmVhdGUoe1xuICAgICAgICBrZXk6ICdvYnNlcnZlcl93YXRjaCcsXG4gICAgICAgIGZyYW1lczogW1xuICAgICAgICAgIHsga2V5OiAndnZuX29ic2VydmVyX2lkbGVfMScgfSxcbiAgICAgICAgICB7IGtleTogJ3Z2bl9vYnNlcnZlcl9pZGxlXzInIH0sXG4gICAgICAgIF0sXG4gICAgICAgIGZyYW1lUmF0ZTogMS41LFxuICAgICAgICByZXBlYXQ6IC0xLFxuICAgICAgfSk7XG4gICAgfVxuICAgIGlmICghdGhpcy5hbmltcy5leGlzdHMoJ2Ryb25lX2ZseScpKSB7XG4gICAgICB0aGlzLmFuaW1zLmNyZWF0ZSh7XG4gICAgICAgIGtleTogJ2Ryb25lX2ZseScsXG4gICAgICAgIGZyYW1lczogW1xuICAgICAgICAgIHsga2V5OiAndnZuX2Ryb25lXzEnIH0sXG4gICAgICAgICAgeyBrZXk6ICd2dm5fZHJvbmVfMicgfSxcbiAgICAgICAgXSxcbiAgICAgICAgZnJhbWVSYXRlOiAxMCxcbiAgICAgICAgcmVwZWF0OiAtMSxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIGNvbnN0IHcgPSB0aGlzLnNjYWxlLndpZHRoO1xuICAgIGNvbnN0IGggPSB0aGlzLnNjYWxlLmhlaWdodDtcblxuICAgIC8vIDEuIEJhY2tncm91bmQgbGF5ZXJzXG4gICAgdGhpcy5za3lCZyA9IHRoaXMuYWRkLnRpbGVTcHJpdGUoMCwgMCwgdywgaCwgJ3R3aWxpZ2h0X3NreScpLnNldE9yaWdpbigwLCAwKS5zZXREZXB0aCgwKTtcbiAgICB0aGlzLnNreWxpbmVMYXllciA9IHRoaXMuYWRkLnRpbGVTcHJpdGUoMCwgMCwgdywgaCwgJ2NpdHlfc2t5bGluZScpLnNldE9yaWdpbigwLCAwKS5zZXREZXB0aCgxKTtcbiAgICB0aGlzLnBhcmFwZXRMYXllciA9IHRoaXMuYWRkLnRpbGVTcHJpdGUoMCwgaCAtIDk2LCB3LCA5NiwgJ3Jvb2Z0b3BfcGFyYXBldCcpLnNldE9yaWdpbigwLCAwKS5zZXREZXB0aCg0KTtcblxuICAgIC8vIDIuIFNjYW4gYmVhbSAoc3VidGxlIGJpbm9jdWxhciBmaWVsZCBjb25lIGZyb20gb2JzZXJ2ZXIgdG93YXJkIHJldGljbGUpXG4gICAgdGhpcy5zY2FuQmVhbUdmeCA9IHRoaXMuYWRkLmdyYXBoaWNzKCkuc2V0RGVwdGgoMyk7XG5cbiAgICAvLyAzLiBPYnNlcnZlciBzcHJpdGUgc3RhbmRpbmcgb24gcm9vZnRvcCB3YXRjaCBmYWNpbmcgUklHSFRcbiAgICB0aGlzLm9ic2VydmVyID0gdGhpcy5hZGRcbiAgICAgIC5zcHJpdGUoMCwgMCwgJ3Z2bl9vYnNlcnZlcl9pZGxlXzEnKVxuICAgICAgLnNldE9yaWdpbigwLjUsIDEpXG4gICAgICAuc2V0RGVwdGgoNSlcbiAgICAgIC5wbGF5KCdvYnNlcnZlcl93YXRjaCcpO1xuXG4gICAgLy8gNC4gR3JhcGhpY3Mgb3ZlcmxheXMgZm9yIHJhZGlvIHdhdmVzLCBkcm9uZSB0YXJnZXQgYnJhY2tldHMsIGFuZCBiaW5vY3VsYXIgcmV0aWNsZVxuICAgIHRoaXMucmFkaW9XYXZlR2Z4ID0gdGhpcy5hZGQuZ3JhcGhpY3MoKS5zZXREZXB0aCg2KTtcbiAgICB0aGlzLmRyb25lSHVkR2Z4ID0gdGhpcy5hZGQuZ3JhcGhpY3MoKS5zZXREZXB0aCg3KTtcbiAgICB0aGlzLnJldGljbGVHZnggPSB0aGlzLmFkZC5ncmFwaGljcygpLnNldERlcHRoKDgpO1xuXG4gICAgLy8gQWltIHN0YXJ0cyBpbiB1cHBlci1yaWdodCB0d2lsaWdodCBza3lcbiAgICB0aGlzLmFpbVggPSB3ICogMC42MjtcbiAgICB0aGlzLmFpbVkgPSBoICogMC4zNjtcblxuICAgIC8vIExheW91dCB3b3JsZCBmb3IgY3VycmVudCB2aWV3cG9ydFxuICAgIHRoaXMubGF5b3V0V29ybGQodywgaCk7XG4gICAgdGhpcy5yZXNpemVIYW5kbGVyID0gKGdhbWVTaXplOiBQaGFzZXIuU3RydWN0cy5TaXplKSA9PiB7XG4gICAgICB0aGlzLmxheW91dFdvcmxkKGdhbWVTaXplLndpZHRoLCBnYW1lU2l6ZS5oZWlnaHQpO1xuICAgIH07XG4gICAgdGhpcy5zY2FsZS5vbigncmVzaXplJywgdGhpcy5yZXNpemVIYW5kbGVyKTtcblxuICAgIC8vIEtleWJvYXJkIGlucHV0XG4gICAgaWYgKHRoaXMuaW5wdXQua2V5Ym9hcmQpIHtcbiAgICAgIHRoaXMua2V5cyA9IHtcbiAgICAgICAgbGVmdDogdGhpcy5pbnB1dC5rZXlib2FyZC5hZGRLZXkoUGhhc2VyLklucHV0LktleWJvYXJkLktleUNvZGVzLkxFRlQpLFxuICAgICAgICByaWdodDogdGhpcy5pbnB1dC5rZXlib2FyZC5hZGRLZXkoUGhhc2VyLklucHV0LktleWJvYXJkLktleUNvZGVzLlJJR0hUKSxcbiAgICAgICAgdXA6IHRoaXMuaW5wdXQua2V5Ym9hcmQuYWRkS2V5KFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXlDb2Rlcy5VUCksXG4gICAgICAgIGRvd246IHRoaXMuaW5wdXQua2V5Ym9hcmQuYWRkS2V5KFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXlDb2Rlcy5ET1dOKSxcbiAgICAgICAgYTogdGhpcy5pbnB1dC5rZXlib2FyZC5hZGRLZXkoUGhhc2VyLklucHV0LktleWJvYXJkLktleUNvZGVzLkEpLFxuICAgICAgICBkOiB0aGlzLmlucHV0LmtleWJvYXJkLmFkZEtleShQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5Q29kZXMuRCksXG4gICAgICAgIHc6IHRoaXMuaW5wdXQua2V5Ym9hcmQuYWRkS2V5KFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXlDb2Rlcy5XKSxcbiAgICAgICAgczogdGhpcy5pbnB1dC5rZXlib2FyZC5hZGRLZXkoUGhhc2VyLklucHV0LktleWJvYXJkLktleUNvZGVzLlMpLFxuICAgICAgICBzcGFjZTogdGhpcy5pbnB1dC5rZXlib2FyZC5hZGRLZXkoUGhhc2VyLklucHV0LktleWJvYXJkLktleUNvZGVzLlNQQUNFKSxcbiAgICAgICAgZW50ZXI6IHRoaXMuaW5wdXQua2V5Ym9hcmQuYWRkS2V5KFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXlDb2Rlcy5FTlRFUiksXG4gICAgICB9O1xuICAgIH1cblxuICAgIC8vIFBvaW50ZXIgLyBUb3VjaCBpbnB1dCBkaXJlY3RseSBvbiBjYW52YXNcbiAgICB0aGlzLmlucHV0Lm9uKCdwb2ludGVybW92ZScsIChwOiBQaGFzZXIuSW5wdXQuUG9pbnRlcikgPT4ge1xuICAgICAgaWYgKHRoaXMuc2NyZWVuICE9PSAncGxheWluZycpIHJldHVybjtcbiAgICAgIGlmIChwLmlzRG93biB8fCAhd2luZG93Lm1hdGNoTWVkaWEoJyhwb2ludGVyOiBjb2Fyc2UpJykubWF0Y2hlcykge1xuICAgICAgICB0aGlzLmFpbVggPSBQaGFzZXIuTWF0aC5DbGFtcChwLngsIDI4LCB0aGlzLnNjYWxlLndpZHRoIC0gMjgpO1xuICAgICAgICB0aGlzLmFpbVkgPSBQaGFzZXIuTWF0aC5DbGFtcChwLnksIDU2LCB0aGlzLnNjYWxlLmhlaWdodCAtIDk2KTtcbiAgICAgIH1cbiAgICB9KTtcblxuICAgIHRoaXMuaW5wdXQub24oJ3BvaW50ZXJkb3duJywgKHA6IFBoYXNlci5JbnB1dC5Qb2ludGVyKSA9PiB7XG4gICAgICB0aGlzLnVubG9ja0FuZFN0YXJ0QXVkaW8oKTtcbiAgICAgIGlmICh0aGlzLnNjcmVlbiAhPT0gJ3BsYXlpbmcnKSByZXR1cm47XG4gICAgICB0aGlzLnBvaW50ZXJEb3duID0gdHJ1ZTtcbiAgICAgIHRoaXMuYWltWCA9IFBoYXNlci5NYXRoLkNsYW1wKHAueCwgMjgsIHRoaXMuc2NhbGUud2lkdGggLSAyOCk7XG4gICAgICB0aGlzLmFpbVkgPSBQaGFzZXIuTWF0aC5DbGFtcChwLnksIDU2LCB0aGlzLnNjYWxlLmhlaWdodCAtIDk2KTtcbiAgICAgIC8vIElmIGNsaWNraW5nL3RhcHBpbmcgbmVhciBhbiBhbHJlYWR5LWxvY2tlZCBkcm9uZSwgdHJhbnNtaXQgaW1tZWRpYXRlbHkhXG4gICAgICBjb25zdCBsb2NrZWQgPSB0aGlzLmdldExvY2tlZERyb25lKCk7XG4gICAgICBpZiAobG9ja2VkKSB7XG4gICAgICAgIGNvbnN0IGRpc3QgPSBQaGFzZXIuTWF0aC5EaXN0YW5jZS5CZXR3ZWVuKHAueCwgcC55LCBsb2NrZWQuc3ByaXRlLngsIGxvY2tlZC5zcHJpdGUueSk7XG4gICAgICAgIGlmIChkaXN0IDwgMTEwIHx8ICF3aW5kb3cubWF0Y2hNZWRpYSgnKHBvaW50ZXI6IGNvYXJzZSknKS5tYXRjaGVzKSB7XG4gICAgICAgICAgdGhpcy50cmFuc21pdFJhZGlvUmVwb3J0KCk7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9KTtcblxuICAgIHRoaXMuaW5wdXQub24oJ3BvaW50ZXJ1cCcsICgpID0+IHtcbiAgICAgIHRoaXMucG9pbnRlckRvd24gPSBmYWxzZTtcbiAgICB9KTtcblxuICAgIC8vIEJpbmQgRE9NIEhVRCBjb250cm9sc1xuICAgIHRoaXMuYmluZERvbVVpKCk7XG5cbiAgICAvLyBTcGF3biAyIGF0bW9zcGhlcmljIHBhdHJvbCBkcm9uZXMgb24gdGl0bGUgc2NyZWVuIHNvIHRoZSBsaXZlIHdvcmxkIGZlZWxzIGFsaXZlXG4gICAgdGhpcy5zcGF3bkRyb25lKHRydWUpO1xuICAgIHRoaXMuc3Bhd25Ecm9uZSh0cnVlKTtcblxuICAgIC8vIEV4cG9zZSBkZXRlcm1pbmlzdGljIHdpbmRvdy5nYW1lIGhhbmRsZVxuICAgIHRoaXMucmVnaXN0ZXJXaW5kb3dIYW5kbGUoKTtcblxuICAgIC8vIENsZWFuIHVwIGxpc3RlbmVycyBvbiBzaHV0ZG93blxuICAgIHRoaXMuZXZlbnRzLm9uY2UoUGhhc2VyLlNjZW5lcy5FdmVudHMuU0hVVERPV04sICgpID0+IHtcbiAgICAgIGlmICh0aGlzLnJlc2l6ZUhhbmRsZXIpIHtcbiAgICAgICAgdGhpcy5zY2FsZS5vZmYoJ3Jlc2l6ZScsIHRoaXMucmVzaXplSGFuZGxlcik7XG4gICAgICB9XG4gICAgICBmb3IgKGNvbnN0IGZuIG9mIHRoaXMuZG9tQ2xlYW51cCkgZm4oKTtcbiAgICAgIHRoaXMuZG9tQ2xlYW51cCA9IFtdO1xuICAgIH0pO1xuICB9XG5cbiAgcHJpdmF0ZSBiaW5kRG9tVWkoKTogdm9pZCB7XG4gICAgdGhpcy5lbEh1ZFRvcCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdodWQtdG9wJykhO1xuICAgIHRoaXMuZWxIdWRCb3R0b20gPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnaHVkLWJvdHRvbScpITtcbiAgICB0aGlzLmVsU2NvcmUgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnaHVkLXNjb3JlJykhO1xuICAgIHRoaXMuZWxXYXZlID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2h1ZC13YXZlJykhO1xuICAgIHRoaXMuZWxMaXZlcyA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdodWQtbGl2ZXMnKSE7XG4gICAgdGhpcy5lbEhpbnQgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmFkaW8taGludCcpITtcbiAgICB0aGlzLmVsQnRuUmFkaW8gPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnYnRuLXJhZGlvJykgYXMgSFRNTEJ1dHRvbkVsZW1lbnQ7XG4gICAgdGhpcy5lbEJ0bk11dGUgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnYnRuLW11dGUnKSBhcyBIVE1MQnV0dG9uRWxlbWVudDtcbiAgICB0aGlzLmVsVGl0bGVPdmVybGF5ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3RpdGxlLW92ZXJsYXknKSE7XG4gICAgdGhpcy5lbEdhbWVPdmVyT3ZlcmxheSA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdnYW1lb3Zlci1vdmVybGF5JykhO1xuICAgIHRoaXMuZWxCdG5TdGFydCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdidG4tc3RhcnQnKSBhcyBIVE1MQnV0dG9uRWxlbWVudDtcbiAgICB0aGlzLmVsQnRuUmVzdGFydCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdidG4tcmVzdGFydCcpIGFzIEhUTUxCdXR0b25FbGVtZW50O1xuICAgIHRoaXMuZWxHb1Njb3JlID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2dvLXNjb3JlJykhO1xuICAgIHRoaXMuZWxHb0Jlc3QgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZ28tYmVzdCcpITtcbiAgICB0aGlzLmVsR29SZXBvcnRlZCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdnby1yZXBvcnRlZCcpITtcblxuICAgIC8vIERldmljZS1hd2FyZSBjb250cm9sIGluc3RydWN0aW9uc1xuICAgIGNvbnN0IGNvbnRyb2xzQ29weSA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjb250cm9scy1jb3B5Jyk7XG4gICAgaWYgKGNvbnRyb2xzQ29weSAmJiB3aW5kb3cubWF0Y2hNZWRpYSgnKHBvaW50ZXI6IGNvYXJzZSknKS5tYXRjaGVzKSB7XG4gICAgICBjb250cm9sc0NvcHkudGV4dENvbnRlbnQgPSAnXHUwNDEyXHUwNDM1XHUwNDM0XHUwNDM4XHUwNDQyXHUwNDM1IFx1MDQzRlx1MDQzMFx1MDQzQlx1MDQ0Q1x1MDQ0Nlx1MDQzNVx1MDQzQyBcdTA0M0ZcdTA0M0UgXHUwNDNEXHUwNDM1XHUwNDMxXHUwNDQzIFx1MjAxNCBcdTA0MzFcdTA0MzhcdTA0M0RcdTA0M0VcdTA0M0FcdTA0M0JcdTA0NEMgXHUwMEI3IFx1MDQxQVx1MDQzRFx1MDQzRVx1MDQzRlx1MDQzQVx1MDQzMCBcdTAwQUJcdTA0MjBcdTA0MTBcdTA0MjZcdTA0MThcdTA0MkZcdTAwQkIgXHUyMDE0IFx1MDQzNFx1MDQzRVx1MDQzQVx1MDQzQlx1MDQzMFx1MDQzNCc7XG4gICAgfVxuXG4gICAgLy8gRW5hYmxlIFN0YXJ0IGJ1dHRvbiBub3cgdGhhdCBzY2VuZSBpcyByZWFkeVxuICAgIHRoaXMuZWxCdG5TdGFydC5kaXNhYmxlZCA9IGZhbHNlO1xuICAgIHRoaXMuZWxCdG5TdGFydC50ZXh0Q29udGVudCA9ICdcdTA0MURcdTA0MTBcdTA0MjdcdTA0MTBcdTA0MjJcdTA0MkMgXHUwNDEyXHUwNDEwXHUwNDI1XHUwNDIyXHUwNDIzJztcbiAgICB0aGlzLmVsVGl0bGVPdmVybGF5LmNsYXNzTGlzdC5yZW1vdmUoJ2hpZGRlbicpO1xuICAgIHRoaXMuZWxHYW1lT3Zlck92ZXJsYXkuY2xhc3NMaXN0LmFkZCgnaGlkZGVuJyk7XG4gICAgdGhpcy5lbEh1ZFRvcC5jbGFzc0xpc3QucmVtb3ZlKCd2aXNpYmxlJyk7XG4gICAgdGhpcy5lbEh1ZEJvdHRvbS5jbGFzc0xpc3QucmVtb3ZlKCd2aXNpYmxlJyk7XG5cbiAgICBjb25zdCBvblN0YXJ0ID0gKCkgPT4ge1xuICAgICAgdGhpcy51bmxvY2tBbmRTdGFydEF1ZGlvKCk7XG4gICAgICB0aGlzLmF1ZGlvLnBsYXlTZngoJ2NsaWNrJyk7XG4gICAgICB0aGlzLnN0YXJ0V2F0Y2goKTtcbiAgICB9O1xuICAgIGNvbnN0IG9uUmVzdGFydCA9ICgpID0+IHtcbiAgICAgIHRoaXMudW5sb2NrQW5kU3RhcnRBdWRpbygpO1xuICAgICAgdGhpcy5hdWRpby5wbGF5U2Z4KCdjbGljaycpO1xuICAgICAgdGhpcy5zdGFydFdhdGNoKCk7XG4gICAgfTtcbiAgICBjb25zdCBvblJhZGlvID0gKGU6IEV2ZW50KSA9PiB7XG4gICAgICBlLnN0b3BQcm9wYWdhdGlvbigpO1xuICAgICAgdGhpcy51bmxvY2tBbmRTdGFydEF1ZGlvKCk7XG4gICAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdwbGF5aW5nJykge1xuICAgICAgICB0aGlzLnRyYW5zbWl0UmFkaW9SZXBvcnQoKTtcbiAgICAgIH1cbiAgICB9O1xuICAgIGNvbnN0IG9uTXV0ZSA9IChlOiBFdmVudCkgPT4ge1xuICAgICAgZS5zdG9wUHJvcGFnYXRpb24oKTtcbiAgICAgIHRoaXMudW5sb2NrQW5kU3RhcnRBdWRpbygpO1xuICAgICAgdGhpcy5hdWRpby50b2dnbGVNdXRlKCk7XG4gICAgICB0aGlzLnN5bmNNdXRlQnV0dG9uKCk7XG4gICAgfTtcblxuICAgIHRoaXMuZWxCdG5TdGFydC5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsIG9uU3RhcnQpO1xuICAgIHRoaXMuZWxCdG5SZXN0YXJ0LmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgb25SZXN0YXJ0KTtcbiAgICB0aGlzLmVsQnRuUmFkaW8uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCBvblJhZGlvKTtcbiAgICB0aGlzLmVsQnRuTXV0ZS5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsIG9uTXV0ZSk7XG5cbiAgICB0aGlzLmRvbUNsZWFudXAucHVzaCgoKSA9PiB7XG4gICAgICB0aGlzLmVsQnRuU3RhcnQucmVtb3ZlRXZlbnRMaXN0ZW5lcignY2xpY2snLCBvblN0YXJ0KTtcbiAgICAgIHRoaXMuZWxCdG5SZXN0YXJ0LnJlbW92ZUV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgb25SZXN0YXJ0KTtcbiAgICAgIHRoaXMuZWxCdG5SYWRpby5yZW1vdmVFdmVudExpc3RlbmVyKCdjbGljaycsIG9uUmFkaW8pO1xuICAgICAgdGhpcy5lbEJ0bk11dGUucmVtb3ZlRXZlbnRMaXN0ZW5lcignY2xpY2snLCBvbk11dGUpO1xuICAgIH0pO1xuXG4gICAgdGhpcy5zeW5jTXV0ZUJ1dHRvbigpO1xuICAgIHRoaXMuc3luY0h1ZCgpO1xuICB9XG5cbiAgcHJpdmF0ZSBzeW5jTXV0ZUJ1dHRvbigpOiB2b2lkIHtcbiAgICBpZiAoIXRoaXMuZWxCdG5NdXRlKSByZXR1cm47XG4gICAgdGhpcy5lbEJ0bk11dGUudGV4dENvbnRlbnQgPSB0aGlzLmF1ZGlvLmlzTXV0ZWQoKSA/ICdcdTA0MjJcdTA0MThcdTA0MjVcdTA0MUUnIDogJ1x1MDQxN1x1MDQxMlx1MDQyM1x1MDQxQSc7XG4gIH1cblxuICBwcml2YXRlIHVubG9ja0FuZFN0YXJ0QXVkaW8oKTogdm9pZCB7XG4gICAgdGhpcy5hdWRpby51bmxvY2soKTtcbiAgICB0aGlzLmF1ZGlvLnBsYXlCZ20oJ2JnbScsIHsgbG9vcDogdHJ1ZSwgdm9sdW1lOiAwLjQyLCBmYWRlTXM6IDYwMCB9KTtcbiAgfVxuXG4gIHByaXZhdGUgc3RhcnRXYXRjaCgpOiB2b2lkIHtcbiAgICB0aGlzLnNjcmVlbiA9ICdwbGF5aW5nJztcbiAgICB0aGlzLnNjb3JlID0gMDtcbiAgICB0aGlzLmxpdmVzID0gMztcbiAgICB0aGlzLndhdmUgPSAxO1xuICAgIHRoaXMucmVwb3J0ZWRDb3VudCA9IDA7XG4gICAgdGhpcy5jb21ibyA9IDA7XG4gICAgdGhpcy5zcGF3blRpbWVyID0gMC43O1xuICAgIHRoaXMucmFkaW9QdWxzZXMgPSBbXTtcbiAgICB0aGlzLnRyYWNlcnMgPSBbXTtcblxuICAgIC8vIENsZWFyIHRpdGxlLXNjcmVlbiBkcm9uZXNcbiAgICBmb3IgKGNvbnN0IGQgb2YgdGhpcy5kcm9uZXMpIHtcbiAgICAgIGQuc3ByaXRlLmRlc3Ryb3koKTtcbiAgICB9XG4gICAgdGhpcy5kcm9uZXMgPSBbXTtcblxuICAgIHRoaXMuZWxUaXRsZU92ZXJsYXkuY2xhc3NMaXN0LmFkZCgnaGlkZGVuJyk7XG4gICAgdGhpcy5lbEdhbWVPdmVyT3ZlcmxheS5jbGFzc0xpc3QuYWRkKCdoaWRkZW4nKTtcbiAgICB0aGlzLmVsSHVkVG9wLmNsYXNzTGlzdC5hZGQoJ3Zpc2libGUnKTtcbiAgICB0aGlzLmVsSHVkQm90dG9tLmNsYXNzTGlzdC5hZGQoJ3Zpc2libGUnKTtcblxuICAgIC8vIFNwYXduIGZpcnN0IGRyb25lIHByb21wdGx5IHNvIGdhbWVwbGF5IGJlZ2lucyBpbW1lZGlhdGVseVxuICAgIHRoaXMuc3Bhd25Ecm9uZShmYWxzZSk7XG4gICAgdGhpcy5zeW5jSHVkKCk7XG4gICAgdGhpcy5zeW5jV2luZG93U3RhdGUoKTtcbiAgfVxuXG4gIHByaXZhdGUgdHJpZ2dlckdhbWVPdmVyKCk6IHZvaWQge1xuICAgIHRoaXMuc2NyZWVuID0gJ2dhbWVvdmVyJztcbiAgICBpZiAodGhpcy5zY29yZSA+IHRoaXMuaGlnaFNjb3JlKSB7XG4gICAgICB0aGlzLmhpZ2hTY29yZSA9IHRoaXMuc2NvcmU7XG4gICAgICB2b2lkIHNhdmVTdGF0ZTxQZXJzaXN0ZWRXYXRjaFNhdmU+KFNBVkVfS0VZLCB7IGhpZ2hTY29yZTogdGhpcy5oaWdoU2NvcmUgfSk7XG4gICAgfVxuICAgIHRoaXMuZWxIdWRUb3AuY2xhc3NMaXN0LnJlbW92ZSgndmlzaWJsZScpO1xuICAgIHRoaXMuZWxIdWRCb3R0b20uY2xhc3NMaXN0LnJlbW92ZSgndmlzaWJsZScpO1xuICAgIHRoaXMuZWxHb1Njb3JlLnRleHRDb250ZW50ID0gU3RyaW5nKHRoaXMuc2NvcmUpO1xuICAgIHRoaXMuZWxHb0Jlc3QudGV4dENvbnRlbnQgPSBTdHJpbmcodGhpcy5oaWdoU2NvcmUpO1xuICAgIHRoaXMuZWxHb1JlcG9ydGVkLnRleHRDb250ZW50ID0gU3RyaW5nKHRoaXMucmVwb3J0ZWRDb3VudCk7XG4gICAgdGhpcy5lbEdhbWVPdmVyT3ZlcmxheS5jbGFzc0xpc3QucmVtb3ZlKCdoaWRkZW4nKTtcbiAgICB0aGlzLnN5bmNXaW5kb3dTdGF0ZSgpO1xuICB9XG5cbiAgcHJpdmF0ZSBsYXlvdXRXb3JsZCh3OiBudW1iZXIsIGg6IG51bWJlcik6IHZvaWQge1xuICAgIC8vIEludGVnZXIgcGl4ZWwgc2NhbGUgZm9yIGNyaXNwIDE2LWJpdCBzcHJpdGVzXG4gICAgY29uc3QgaXNOYXJyb3cgPSB3IDwgNTIwO1xuICAgIGNvbnN0IG9ic1NjYWxlID0gaXNOYXJyb3cgPyAyIDogaCA+PSA2NDAgPyAzIDogMjtcbiAgICBjb25zdCBwYXJhcGV0U2NhbGUgPSBpc05hcnJvdyA/IDIgOiAyO1xuICAgIGNvbnN0IHBhcmFwZXRIID0gNDggKiBwYXJhcGV0U2NhbGU7XG5cbiAgICAvLyBTa3kgZmlsbHMgZW50aXJlIHZpZXdwb3J0XG4gICAgdGhpcy5za3lCZy5zZXRQb3NpdGlvbigwLCAwKS5zZXRTaXplKHcsIGgpO1xuICAgIGNvbnN0IHNreVNjYWxlWSA9IGggLyAxMDI0O1xuICAgIHRoaXMuc2t5Qmcuc2V0VGlsZVNjYWxlKHNreVNjYWxlWSwgc2t5U2NhbGVZKTtcblxuICAgIC8vIFNreWxpbmUgc2l0cyByaWdodCBhYm92ZSB0aGUgcm9vZnRvcCBwYXJhcGV0XG4gICAgY29uc3Qgc2t5bGluZUggPSBNYXRoLm1heCgyMjAsIE1hdGgucm91bmQoaCAqIDAuNzgpKTtcbiAgICBjb25zdCBza3lsaW5lU2NhbGUgPSBza3lsaW5lSCAvIDEwMjQ7XG4gICAgdGhpcy5za3lsaW5lTGF5ZXJcbiAgICAgIC5zZXRQb3NpdGlvbigwLCBoIC0gcGFyYXBldEggLSBza3lsaW5lSCArIE1hdGgucm91bmQoc2t5bGluZUggKiAwLjA4KSlcbiAgICAgIC5zZXRTaXplKHcsIHNreWxpbmVIKVxuICAgICAgLnNldFRpbGVTY2FsZShza3lsaW5lU2NhbGUsIHNreWxpbmVTY2FsZSk7XG5cbiAgICAvLyBSb29mdG9wIGNvbmNyZXRlIHBhcmFwZXQgYW5jaG9yZWQgYXQgYm90dG9tXG4gICAgdGhpcy5wYXJhcGV0TGF5ZXJcbiAgICAgIC5zZXRQb3NpdGlvbigwLCBoIC0gcGFyYXBldEgpXG4gICAgICAuc2V0U2l6ZSh3LCBwYXJhcGV0SClcbiAgICAgIC5zZXRUaWxlU2NhbGUocGFyYXBldFNjYWxlLCBwYXJhcGV0U2NhbGUpO1xuXG4gICAgLy8gT2JzZXJ2ZXIgc3RhbmRzIG9uIHRoZSByb29mdG9wIGRlY2ssIGxlZnQtc2lkZSBmYWNpbmcgUklHSFRcbiAgICBjb25zdCBvYnNYID0gTWF0aC5yb3VuZChNYXRoLm1heCg1NCwgTWF0aC5taW4odyAqIDAuMTYsIDE3MCkpKTtcbiAgICBjb25zdCBvYnNZID0gTWF0aC5yb3VuZChoIC0gcGFyYXBldEggKyAyOCAqIHBhcmFwZXRTY2FsZSk7XG4gICAgdGhpcy5vYnNlcnZlci5zZXRQb3NpdGlvbihvYnNYLCBvYnNZKS5zZXRTY2FsZShvYnNTY2FsZSk7XG5cbiAgICAvLyBDbGFtcCBhaW0gaW5zaWRlIGFjdGl2ZSBza3kgYXJlYVxuICAgIHRoaXMuYWltWCA9IFBoYXNlci5NYXRoLkNsYW1wKHRoaXMuYWltWCwgMjgsIHcgLSAyOCk7XG4gICAgdGhpcy5haW1ZID0gUGhhc2VyLk1hdGguQ2xhbXAodGhpcy5haW1ZLCA1NiwgaCAtIHBhcmFwZXRIIC0gMTIpO1xuICB9XG5cbiAgcHJpdmF0ZSBzcGF3bkRyb25lKGFtYmllbnQ6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICBjb25zdCB3ID0gdGhpcy5zY2FsZS53aWR0aDtcbiAgICBjb25zdCBoID0gdGhpcy5zY2FsZS5oZWlnaHQ7XG4gICAgY29uc3QgcGFyYXBldEggPSA5NjtcbiAgICBjb25zdCBza3lUb3AgPSA3NjtcbiAgICBjb25zdCBza3lCb3R0b20gPSBNYXRoLm1heChza3lUb3AgKyA4MCwgaCAtIHBhcmFwZXRIIC0gOTApO1xuXG4gICAgLy8gRGV0ZXJtaW5lIGRyb25lIHR5cGUgYmFzZWQgb24gd2F2ZVxuICAgIGNvbnN0IHJvbGwgPSBNYXRoLnJhbmRvbSgpO1xuICAgIGxldCBraW5kOiBEcm9uZUVudGl0eVsna2luZCddID0gJ3Njb3V0JztcbiAgICBpZiAoIWFtYmllbnQgJiYgdGhpcy53YXZlID49IDIgJiYgcm9sbCA+IDAuNjgpIGtpbmQgPSAnZmFzdCc7XG4gICAgZWxzZSBpZiAoIWFtYmllbnQgJiYgdGhpcy53YXZlID49IDMgJiYgcm9sbCA8IDAuMjUpIGtpbmQgPSAnaGlnaCc7XG5cbiAgICBjb25zdCBzY2FsZSA9IGtpbmQgPT09ICdoaWdoJyA/IDIgOiB3IDwgNTIwID8gMiA6IDM7XG4gICAgY29uc3QgeSA9IFBoYXNlci5NYXRoLkJldHdlZW4oc2t5VG9wLCBza3lCb3R0b20pO1xuICAgIGNvbnN0IGZyb21SaWdodCA9IHRydWU7IC8vIERyb25lcyBhcHByb2FjaCBmcm9tIGVhc3Rlcm4gaG9yaXpvbiAocmlnaHQpIHRvd2FyZCBvYnNlcnZlciBwb3N0IChsZWZ0KVxuICAgIGNvbnN0IHN0YXJ0WCA9IGZyb21SaWdodCA/IHcgKyA0OCA6IC00ODtcblxuICAgIGNvbnN0IGJhc2VTcGVlZCA9XG4gICAgICBraW5kID09PSAnZmFzdCdcbiAgICAgICAgPyA5MiArIHRoaXMud2F2ZSAqIDEwXG4gICAgICAgIDoga2luZCA9PT0gJ2hpZ2gnXG4gICAgICAgICAgPyA1NiArIHRoaXMud2F2ZSAqIDdcbiAgICAgICAgICA6IDY0ICsgdGhpcy53YXZlICogODtcbiAgICBjb25zdCBzcGVlZCA9IGFtYmllbnQgPyAzNiArIE1hdGgucmFuZG9tKCkgKiAxOCA6IGJhc2VTcGVlZCAqICgwLjkgKyBNYXRoLnJhbmRvbSgpICogMC4yNSk7XG5cbiAgICBjb25zdCBzcHJpdGUgPSB0aGlzLmFkZFxuICAgICAgLnNwcml0ZShzdGFydFgsIHksICd2dm5fZHJvbmVfMScpXG4gICAgICAuc2V0U2NhbGUoc2NhbGUpXG4gICAgICAuc2V0RmxpcFgodHJ1ZSkgLy8gZmx5aW5nIHJpZ2h0LXRvLWxlZnQgYWNyb3NzIHR3aWxpZ2h0IHNreVxuICAgICAgLnNldERlcHRoKDQpXG4gICAgICAucGxheSgnZHJvbmVfZmx5Jyk7XG5cbiAgICBjb25zdCBmcmVxID0gKDE0MiArIE1hdGguZmxvb3IoTWF0aC5yYW5kb20oKSAqIDE4KSkgKyAnLicgKyBNYXRoLmZsb29yKE1hdGgucmFuZG9tKCkgKiA5KTtcblxuICAgIHRoaXMuZHJvbmVzLnB1c2goe1xuICAgICAgaWQ6IHRoaXMubmV4dERyb25lSWQrKyxcbiAgICAgIHNwcml0ZSxcbiAgICAgIHZ4OiAtc3BlZWQsXG4gICAgICB2eTogMCxcbiAgICAgIGJhc2VZOiB5LFxuICAgICAgYm9iUGhhc2U6IE1hdGgucmFuZG9tKCkgKiBNYXRoLlBJICogMixcbiAgICAgIGJvYkFtcDoga2luZCA9PT0gJ2Zhc3QnID8gMTQgOiA4LFxuICAgICAgbG9ja1Byb2dyZXNzOiAwLFxuICAgICAgbG9ja2VkOiBmYWxzZSxcbiAgICAgIHJlcG9ydGVkOiBmYWxzZSxcbiAgICAgIHJlcG9ydEZhZGU6IDAsXG4gICAgICBraW5kLFxuICAgICAgZnJlcUxhYmVsOiBgJHtmcmVxfSBcdTA0MUNcdTA0MTNcdTA0NDZgLFxuICAgIH0pO1xuICB9XG5cbiAgcHJpdmF0ZSBnZXRMb2NrZWREcm9uZSgpOiBEcm9uZUVudGl0eSB8IG51bGwge1xuICAgIGZvciAoY29uc3QgZCBvZiB0aGlzLmRyb25lcykge1xuICAgICAgaWYgKGQubG9ja2VkICYmICFkLnJlcG9ydGVkKSByZXR1cm4gZDtcbiAgICB9XG4gICAgcmV0dXJuIG51bGw7XG4gIH1cblxuICBwcml2YXRlIHRyYW5zbWl0UmFkaW9SZXBvcnQoKTogdm9pZCB7XG4gICAgY29uc3QgdGFyZ2V0ID0gdGhpcy5nZXRMb2NrZWREcm9uZSgpO1xuICAgIGlmICghdGFyZ2V0KSB7XG4gICAgICAvLyBTaG9ydCBzdGF0aWMgY2xpY2sgaWYgbm8gdGFyZ2V0IGxvY2tlZFxuICAgICAgdGhpcy5hdWRpby5wbGF5U2Z4KCdjbGljaycsIHsgcmF0ZTogMC43NSB9KTtcbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICB0YXJnZXQucmVwb3J0ZWQgPSB0cnVlO1xuICAgIHRhcmdldC5yZXBvcnRGYWRlID0gMS4wO1xuICAgIHRoaXMucmVwb3J0ZWRDb3VudCArPSAxO1xuICAgIHRoaXMuY29tYm8gKz0gMTtcbiAgICBjb25zdCBiYXNlUHRzID0gdGFyZ2V0LmtpbmQgPT09ICdmYXN0JyA/IDE1MCA6IHRhcmdldC5raW5kID09PSAnaGlnaCcgPyAxMjAgOiAxMDA7XG4gICAgY29uc3QgYm9udXMgPSBNYXRoLm1pbih0aGlzLmNvbWJvIC0gMSwgNSkgKiAyMDtcbiAgICB0aGlzLnNjb3JlICs9IGJhc2VQdHMgKyBib251cztcblxuICAgIC8vIEFkdmFuY2Ugd2F2ZSBldmVyeSA1IGNvbmZpcm1lZCByZXBvcnRzXG4gICAgY29uc3QgbmV4dFdhdmUgPSAxICsgTWF0aC5mbG9vcih0aGlzLnJlcG9ydGVkQ291bnQgLyA1KTtcbiAgICBpZiAobmV4dFdhdmUgPiB0aGlzLndhdmUpIHtcbiAgICAgIHRoaXMud2F2ZSA9IG5leHRXYXZlO1xuICAgIH1cblxuICAgIGlmICh0aGlzLnNjb3JlID4gdGhpcy5oaWdoU2NvcmUpIHtcbiAgICAgIHRoaXMuaGlnaFNjb3JlID0gdGhpcy5zY29yZTtcbiAgICB9XG5cbiAgICAvLyBWaXN1YWwgcmFkaW8gcHVsc2UgZnJvbSBvYnNlcnZlcidzIGFudGVubmEgdGlwIVxuICAgIGNvbnN0IGFudGVubmFYID0gdGhpcy5vYnNlcnZlci54IC0gMTIgKiB0aGlzLm9ic2VydmVyLnNjYWxlWDtcbiAgICBjb25zdCBhbnRlbm5hWSA9IHRoaXMub2JzZXJ2ZXIueSAtIDYwICogdGhpcy5vYnNlcnZlci5zY2FsZVk7XG4gICAgdGhpcy5yYWRpb1B1bHNlcy5wdXNoKFxuICAgICAgeyB4OiBhbnRlbm5hWCwgeTogYW50ZW5uYVksIHI6IDYsIGFscGhhOiAwLjk1LCBjb2xvcjogMHhmZmM4NDUgfSxcbiAgICAgIHsgeDogYW50ZW5uYVgsIHk6IGFudGVubmFZLCByOiAxNiwgYWxwaGE6IDAuNywgY29sb3I6IDB4M2NlNmY1IH0sXG4gICAgKTtcbiAgICB0aGlzLnRyYWNlcnMucHVzaCh7XG4gICAgICB4MTogYW50ZW5uYVgsXG4gICAgICB5MTogYW50ZW5uYVksXG4gICAgICB4MjogdGFyZ2V0LnNwcml0ZS54LFxuICAgICAgeTI6IHRhcmdldC5zcHJpdGUueSxcbiAgICAgIGFscGhhOiAwLjg1LFxuICAgIH0pO1xuICAgIHRoaXMucmFkaW9GbGFzaFRpbWVyID0gMC4yNTtcblxuICAgIHRoaXMuYXVkaW8ucGxheVNmeCgncmFkaW8nKTtcbiAgICBuYXZpZ2F0b3IudmlicmF0ZT8uKDE4KTtcbiAgICB0aGlzLnN5bmNIdWQoKTtcbiAgfVxuXG4gIHVwZGF0ZShfdGltZTogbnVtYmVyLCBkZWx0YTogbnVtYmVyKTogdm9pZCB7XG4gICAgaWYgKHRoaXMuaXNQYXVzZWQpIHJldHVybjtcbiAgICBjb25zdCBkdCA9IE1hdGgubWluKGRlbHRhIC8gMTAwMCwgMC4wNSk7XG4gICAgdGhpcy5zdGVwU2ltdWxhdGlvbihkdCk7XG4gIH1cblxuICBwdWJsaWMgc3RlcFNpbXVsYXRpb24oZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IHcgPSB0aGlzLnNjYWxlLndpZHRoO1xuICAgIGNvbnN0IGggPSB0aGlzLnNjYWxlLmhlaWdodDtcbiAgICBjb25zdCBwYXJhcGV0SCA9IDk2O1xuXG4gICAgLy8gS2V5Ym9hcmQgJiBnYW1lcGFkIGFpbWluZyArIHN0YXJ0L3RyYW5zbWl0IHRyaWdnZXJzXG4gICAgaWYgKHRoaXMua2V5cykge1xuICAgICAgaWYgKHRoaXMuc2NyZWVuID09PSAndGl0bGUnICYmIChQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuSnVzdERvd24odGhpcy5rZXlzLnNwYWNlKSB8fCBQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuSnVzdERvd24odGhpcy5rZXlzLmVudGVyKSkpIHtcbiAgICAgICAgdGhpcy51bmxvY2tBbmRTdGFydEF1ZGlvKCk7XG4gICAgICAgIHRoaXMuc3RhcnRXYXRjaCgpO1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdnYW1lb3ZlcicgJiYgKFBoYXNlci5JbnB1dC5LZXlib2FyZC5KdXN0RG93bih0aGlzLmtleXMuc3BhY2UpIHx8IFBoYXNlci5JbnB1dC5LZXlib2FyZC5KdXN0RG93bih0aGlzLmtleXMuZW50ZXIpKSkge1xuICAgICAgICB0aGlzLnVubG9ja0FuZFN0YXJ0QXVkaW8oKTtcbiAgICAgICAgdGhpcy5zdGFydFdhdGNoKCk7XG4gICAgICAgIHJldHVybjtcbiAgICAgIH1cblxuICAgICAgaWYgKHRoaXMuc2NyZWVuID09PSAncGxheWluZycpIHtcbiAgICAgICAgY29uc3QgYWltU3BlZWQgPSAzNDA7XG4gICAgICAgIGxldCBkeCA9IDA7XG4gICAgICAgIGxldCBkeSA9IDA7XG4gICAgICAgIGlmICh0aGlzLmtleXMubGVmdC5pc0Rvd24gfHwgdGhpcy5rZXlzLmEuaXNEb3duKSBkeCAtPSAxO1xuICAgICAgICBpZiAodGhpcy5rZXlzLnJpZ2h0LmlzRG93biB8fCB0aGlzLmtleXMuZC5pc0Rvd24pIGR4ICs9IDE7XG4gICAgICAgIGlmICh0aGlzLmtleXMudXAuaXNEb3duIHx8IHRoaXMua2V5cy53LmlzRG93bikgZHkgLT0gMTtcbiAgICAgICAgaWYgKHRoaXMua2V5cy5kb3duLmlzRG93biB8fCB0aGlzLmtleXMucy5pc0Rvd24pIGR5ICs9IDE7XG5cbiAgICAgICAgLy8gSGFyZHdhcmUgZ2FtZXBhZCBwb2xsaW5nXG4gICAgICAgIGNvbnN0IHBhZHMgPSBuYXZpZ2F0b3IuZ2V0R2FtZXBhZHMgPyBuYXZpZ2F0b3IuZ2V0R2FtZXBhZHMoKSA6IFtdO1xuICAgICAgICBjb25zdCBwYWQgPSBwYWRzPy5bMF07XG4gICAgICAgIGlmIChwYWQpIHtcbiAgICAgICAgICBpZiAoTWF0aC5hYnMocGFkLmF4ZXNbMF0gfHwgMCkgPiAwLjE4KSBkeCArPSBwYWQuYXhlc1swXTtcbiAgICAgICAgICBpZiAoTWF0aC5hYnMocGFkLmF4ZXNbMV0gfHwgMCkgPiAwLjE4KSBkeSArPSBwYWQuYXhlc1sxXTtcbiAgICAgICAgICBpZiAocGFkLmJ1dHRvbnNbMF0/LnByZXNzZWQgJiYgdGhpcy5nZXRMb2NrZWREcm9uZSgpKSB7XG4gICAgICAgICAgICB0aGlzLnRyYW5zbWl0UmFkaW9SZXBvcnQoKTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICBpZiAoZHggIT09IDAgfHwgZHkgIT09IDApIHtcbiAgICAgICAgICBjb25zdCBsZW4gPSBNYXRoLmh5cG90KGR4LCBkeSk7XG4gICAgICAgICAgdGhpcy5haW1YID0gUGhhc2VyLk1hdGguQ2xhbXAodGhpcy5haW1YICsgKGR4IC8gTWF0aC5tYXgoMSwgbGVuKSkgKiBhaW1TcGVlZCAqIGR0LCAyOCwgdyAtIDI4KTtcbiAgICAgICAgICB0aGlzLmFpbVkgPSBQaGFzZXIuTWF0aC5DbGFtcCh0aGlzLmFpbVkgKyAoZHkgLyBNYXRoLm1heCgxLCBsZW4pKSAqIGFpbVNwZWVkICogZHQsIDU2LCBoIC0gcGFyYXBldEggLSAxMik7XG4gICAgICAgIH1cblxuICAgICAgICBpZiAoUGhhc2VyLklucHV0LktleWJvYXJkLkp1c3REb3duKHRoaXMua2V5cy5zcGFjZSkgfHwgUGhhc2VyLklucHV0LktleWJvYXJkLkp1c3REb3duKHRoaXMua2V5cy5lbnRlcikpIHtcbiAgICAgICAgICB0aGlzLnRyYW5zbWl0UmFkaW9SZXBvcnQoKTtcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH1cblxuICAgIC8vIFN1YnRsZSB0d2lsaWdodCBjbG91ZCBkcmlmdCArIHBhcmFsbGF4IHBhbiB0aWVkIHRvIGJpbm9jdWxhciBhaW1cbiAgICB0aGlzLmFtYmllbnRUaW1lciArPSBkdDtcbiAgICBjb25zdCBub3JtQWltWCA9IHcgPiAwID8gKHRoaXMuYWltWCAvIHcgLSAwLjUpIDogMDtcbiAgICB0aGlzLnNreUJnLnRpbGVQb3NpdGlvblggPSB0aGlzLmFtYmllbnRUaW1lciAqIDQgKyBub3JtQWltWCAqIDI2O1xuICAgIHRoaXMuc2t5bGluZUxheWVyLnRpbGVQb3NpdGlvblggPSBub3JtQWltWCAqIDcyO1xuICAgIHRoaXMucGFyYXBldExheWVyLnRpbGVQb3NpdGlvblggPSBub3JtQWltWCAqIDE0MDtcblxuICAgIC8vIFNwYXduIGxvZ2ljXG4gICAgaWYgKHRoaXMuc2NyZWVuID09PSAncGxheWluZycpIHtcbiAgICAgIHRoaXMuc3Bhd25UaW1lciAtPSBkdDtcbiAgICAgIGNvbnN0IG1heERyb25lcyA9IE1hdGgubWluKDYsIDIgKyB0aGlzLndhdmUpO1xuICAgICAgaWYgKHRoaXMuc3Bhd25UaW1lciA8PSAwICYmIHRoaXMuZHJvbmVzLmxlbmd0aCA8IG1heERyb25lcykge1xuICAgICAgICB0aGlzLnNwYXduRHJvbmUoZmFsc2UpO1xuICAgICAgICB0aGlzLnNwYXduVGltZXIgPSBNYXRoLm1heCgxLjE1LCAyLjcgLSB0aGlzLndhdmUgKiAwLjIyKSArIE1hdGgucmFuZG9tKCkgKiAwLjc7XG4gICAgICB9XG4gICAgfSBlbHNlIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3RpdGxlJykge1xuICAgICAgLy8gR2VudGxlIGJhY2tncm91bmQgcGF0cm9sc1xuICAgICAgaWYgKHRoaXMuZHJvbmVzLmxlbmd0aCA8IDIpIHtcbiAgICAgICAgdGhpcy5zcGF3bkRyb25lKHRydWUpO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIFVwZGF0ZSBkcm9uZXMgJiBvcHRpY2FsIGJpbm9jdWxhciBsb2NrLW9uXG4gICAgY29uc3QgbG9ja1JhZGl1cyA9IHcgPCA1MjAgPyA3OCA6IDcyO1xuICAgIGxldCBsb2NrZWROb3c6IERyb25lRW50aXR5IHwgbnVsbCA9IG51bGw7XG5cbiAgICBmb3IgKGxldCBpID0gdGhpcy5kcm9uZXMubGVuZ3RoIC0gMTsgaSA+PSAwOyBpLS0pIHtcbiAgICAgIGNvbnN0IGQgPSB0aGlzLmRyb25lc1tpXTtcbiAgICAgIGlmIChkLnJlcG9ydGVkKSB7XG4gICAgICAgIGQucmVwb3J0RmFkZSAtPSBkdCAqIDIuMjtcbiAgICAgICAgZC5zcHJpdGUueSAtPSAyOCAqIGR0O1xuICAgICAgICBkLnNwcml0ZS5zZXRBbHBoYShNYXRoLm1heCgwLCBkLnJlcG9ydEZhZGUpKTtcbiAgICAgICAgaWYgKGQucmVwb3J0RmFkZSA8PSAwKSB7XG4gICAgICAgICAgZC5zcHJpdGUuZGVzdHJveSgpO1xuICAgICAgICAgIHRoaXMuZHJvbmVzLnNwbGljZShpLCAxKTtcbiAgICAgICAgfVxuICAgICAgICBjb250aW51ZTtcbiAgICAgIH1cblxuICAgICAgZC5ib2JQaGFzZSArPSBkdCAqIChkLmtpbmQgPT09ICdmYXN0JyA/IDQuMiA6IDIuNik7XG4gICAgICBkLnNwcml0ZS54ICs9IGQudnggKiBkdDtcbiAgICAgIGQuc3ByaXRlLnkgPSBkLmJhc2VZICsgTWF0aC5zaW4oZC5ib2JQaGFzZSkgKiBkLmJvYkFtcDtcblxuICAgICAgaWYgKHRoaXMuc2NyZWVuID09PSAncGxheWluZycpIHtcbiAgICAgICAgY29uc3QgZGlzdCA9IFBoYXNlci5NYXRoLkRpc3RhbmNlLkJldHdlZW4odGhpcy5haW1YLCB0aGlzLmFpbVksIGQuc3ByaXRlLngsIGQuc3ByaXRlLnkpO1xuICAgICAgICBpZiAoZGlzdCA8PSBsb2NrUmFkaXVzKSB7XG4gICAgICAgICAgY29uc3QgcHJldkxvY2tlZCA9IGQubG9ja2VkO1xuICAgICAgICAgIGQubG9ja1Byb2dyZXNzID0gTWF0aC5taW4oMSwgZC5sb2NrUHJvZ3Jlc3MgKyBkdCAqIDEuNDUpO1xuICAgICAgICAgIGlmIChkLmxvY2tQcm9ncmVzcyA+PSAxKSB7XG4gICAgICAgICAgICBkLmxvY2tlZCA9IHRydWU7XG4gICAgICAgICAgICBpZiAoIXByZXZMb2NrZWQpIHtcbiAgICAgICAgICAgICAgdGhpcy5hdWRpby5wbGF5U2Z4KCdsb2NrJyk7XG4gICAgICAgICAgICAgIG5hdmlnYXRvci52aWJyYXRlPy4oMTApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgIH1cbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICBkLmxvY2tQcm9ncmVzcyA9IE1hdGgubWF4KDAsIGQubG9ja1Byb2dyZXNzIC0gZHQgKiAwLjU1KTtcbiAgICAgICAgICBpZiAoZC5sb2NrUHJvZ3Jlc3MgPCAwLjIpIGQubG9ja2VkID0gZmFsc2U7XG4gICAgICAgIH1cbiAgICAgICAgaWYgKGQubG9ja2VkICYmICFsb2NrZWROb3cpIGxvY2tlZE5vdyA9IGQ7XG4gICAgICB9XG5cbiAgICAgIC8vIENoZWNrIGlmIGRyb25lIGV4aXRlZCBsZWZ0IGVkZ2VcbiAgICAgIGlmIChkLnNwcml0ZS54IDwgLTU2KSB7XG4gICAgICAgIGQuc3ByaXRlLmRlc3Ryb3koKTtcbiAgICAgICAgdGhpcy5kcm9uZXMuc3BsaWNlKGksIDEpO1xuXG4gICAgICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3BsYXlpbmcnKSB7XG4gICAgICAgICAgdGhpcy5saXZlcyAtPSAxO1xuICAgICAgICAgIHRoaXMuY29tYm8gPSAwO1xuICAgICAgICAgIHRoaXMuc2hha2VUaW1lciA9IDAuMjU7XG4gICAgICAgICAgdGhpcy5hdWRpby5wbGF5U2Z4KCdhbGVydCcpO1xuICAgICAgICAgIG5hdmlnYXRvci52aWJyYXRlPy4oNDApO1xuICAgICAgICAgIHRoaXMuc3luY0h1ZCgpO1xuICAgICAgICAgIGlmICh0aGlzLmxpdmVzIDw9IDApIHtcbiAgICAgICAgICAgIHRoaXMudHJpZ2dlckdhbWVPdmVyKCk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuXG4gICAgLy8gVXBkYXRlIHJhZGlvIHB1bHNlc1xuICAgIGZvciAobGV0IGkgPSB0aGlzLnJhZGlvUHVsc2VzLmxlbmd0aCAtIDE7IGkgPj0gMDsgaS0tKSB7XG4gICAgICBjb25zdCBwID0gdGhpcy5yYWRpb1B1bHNlc1tpXTtcbiAgICAgIHAuciArPSBkdCAqIDEzMDtcbiAgICAgIHAuYWxwaGEgLT0gZHQgKiAxLjY7XG4gICAgICBpZiAocC5hbHBoYSA8PSAwKSB0aGlzLnJhZGlvUHVsc2VzLnNwbGljZShpLCAxKTtcbiAgICB9XG5cbiAgICAvLyBVcGRhdGUgdHJhY2VyIGxpbmVzXG4gICAgZm9yIChsZXQgaSA9IHRoaXMudHJhY2Vycy5sZW5ndGggLSAxOyBpID49IDA7IGktLSkge1xuICAgICAgY29uc3QgdCA9IHRoaXMudHJhY2Vyc1tpXTtcbiAgICAgIHQuYWxwaGEgLT0gZHQgKiAyLjU7XG4gICAgICBpZiAodC5hbHBoYSA8PSAwKSB0aGlzLnRyYWNlcnMuc3BsaWNlKGksIDEpO1xuICAgIH1cblxuICAgIGlmICh0aGlzLnJhZGlvRmxhc2hUaW1lciA+IDApIHRoaXMucmFkaW9GbGFzaFRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5yYWRpb0ZsYXNoVGltZXIgLSBkdCk7XG4gICAgaWYgKHRoaXMuc2hha2VUaW1lciA+IDApIHtcbiAgICAgIHRoaXMuc2hha2VUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMuc2hha2VUaW1lciAtIGR0KTtcbiAgICAgIGNvbnN0IG1hZyA9IHRoaXMuc2hha2VUaW1lciAqIDE4O1xuICAgICAgdGhpcy5jYW1lcmFzLm1haW4uc2V0U2Nyb2xsKChNYXRoLnJhbmRvbSgpIC0gMC41KSAqIG1hZywgKE1hdGgucmFuZG9tKCkgLSAwLjUpICogbWFnKTtcbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5jYW1lcmFzLm1haW4uc2V0U2Nyb2xsKDAsIDApO1xuICAgIH1cblxuICAgIC8vIFJlbmRlciBkaWVnZXRpYyBncmFwaGljcyAoc2NhbiBjb25lLCBkcm9uZSBicmFja2V0cywgYmlub2N1bGFyIHJldGljbGUsIHJhZGlvIHdhdmVzKVxuICAgIHRoaXMucmVuZGVyRGllZ2V0aWNHcmFwaGljcyhsb2NrZWROb3cpO1xuXG4gICAgLy8gVXBkYXRlIHJhZGlvIGJ1dHRvbiByZWFkaW5lc3MgJiBjb250ZXh0dWFsIGhpbnRcbiAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdwbGF5aW5nJykge1xuICAgICAgaWYgKGxvY2tlZE5vdykge1xuICAgICAgICB0aGlzLmVsQnRuUmFkaW8uY2xhc3NMaXN0LmFkZCgncmVhZHknKTtcbiAgICAgICAgdGhpcy5lbEhpbnQudGV4dENvbnRlbnQgPSBgXHUwNDI2XHUwNDE1XHUwNDFCXHUwNDJDIFx1MDQxN1x1MDQxMFx1MDQyNVx1MDQxMlx1MDQxMFx1MDQyN1x1MDQxNVx1MDQxRFx1MDQxMCAoJHtsb2NrZWROb3cuZnJlcUxhYmVsfSkgXHUyMDE0IFx1MDQzRlx1MDQzNVx1MDQ0MFx1MDQzNVx1MDQzNFx1MDQzMFx1MDQzOVx1MDQ0Mlx1MDQzNSBcdTA0MzRcdTA0M0VcdTA0M0FcdTA0M0JcdTA0MzBcdTA0MzQhYDtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRoaXMuZWxCdG5SYWRpby5jbGFzc0xpc3QucmVtb3ZlKCdyZWFkeScpO1xuICAgICAgICB0aGlzLmVsSGludC50ZXh0Q29udGVudCA9XG4gICAgICAgICAgdGhpcy5kcm9uZXMubGVuZ3RoID4gMFxuICAgICAgICAgICAgPyAnXHUwNDIzXHUwNDM0XHUwNDM1XHUwNDQwXHUwNDM2XHUwNDM4XHUwNDMyXHUwNDMwXHUwNDM5XHUwNDQyXHUwNDM1IFx1MDQzMVx1MDQzOFx1MDQzRFx1MDQzRVx1MDQzQVx1MDQzQlx1MDQ0QyBcdTA0M0RcdTA0MzAgXHUwNDExXHUwNDFGXHUwNDFCXHUwNDEwIFx1MDQzNFx1MDQzQlx1MDQ0RiBcdTA0MzdcdTA0MzBcdTA0NDVcdTA0MzJcdTA0MzBcdTA0NDJcdTA0MzAgXHUwNDQ2XHUwNDM1XHUwNDNCXHUwNDM4J1xuICAgICAgICAgICAgOiAnXHUwNDFEXHUwNDM1XHUwNDMxXHUwNDNFIFx1MDQ0N1x1MDQzOFx1MDQ0MVx1MDQ0Mlx1MDQzRVx1MDQzNSBcdTIwMTQgXHUwNDNGXHUwNDQwXHUwNDNFXHUwNDM0XHUwNDNFXHUwNDNCXHUwNDM2XHUwNDMwXHUwNDM5XHUwNDQyXHUwNDM1IFx1MDQzRFx1MDQzMFx1MDQzMVx1MDQzQlx1MDQ0RVx1MDQzNFx1MDQzNVx1MDQzRFx1MDQzOFx1MDQzNSBcdTA0MzdcdTA0MzAgXHUwNDMzXHUwNDNFXHUwNDQwXHUwNDM4XHUwNDM3XHUwNDNFXHUwNDNEXHUwNDQyXHUwNDNFXHUwNDNDJztcbiAgICAgIH1cbiAgICB9XG5cbiAgICB0aGlzLnN5bmNXaW5kb3dTdGF0ZSgpO1xuICB9XG5cbiAgcHJpdmF0ZSByZW5kZXJEaWVnZXRpY0dyYXBoaWNzKGxvY2tlZERyb25lOiBEcm9uZUVudGl0eSB8IG51bGwpOiB2b2lkIHtcbiAgICB0aGlzLnNjYW5CZWFtR2Z4LmNsZWFyKCk7XG4gICAgdGhpcy5yYWRpb1dhdmVHZnguY2xlYXIoKTtcbiAgICB0aGlzLmRyb25lSHVkR2Z4LmNsZWFyKCk7XG4gICAgdGhpcy5yZXRpY2xlR2Z4LmNsZWFyKCk7XG5cbiAgICAvLyBSYWRpbyB3YXZlcyBmcm9tIG9ic2VydmVyJ3MgYW50ZW5uYVxuICAgIGZvciAoY29uc3QgcCBvZiB0aGlzLnJhZGlvUHVsc2VzKSB7XG4gICAgICB0aGlzLnJhZGlvV2F2ZUdmeC5saW5lU3R5bGUoMiwgcC5jb2xvciwgTWF0aC5tYXgoMCwgcC5hbHBoYSkpO1xuICAgICAgdGhpcy5yYWRpb1dhdmVHZnguc3Ryb2tlQ2lyY2xlKHAueCwgcC55LCBwLnIpO1xuICAgIH1cbiAgICBmb3IgKGNvbnN0IHRyIG9mIHRoaXMudHJhY2Vycykge1xuICAgICAgdGhpcy5yYWRpb1dhdmVHZngubGluZVN0eWxlKDIsIDB4NGNlNWYyLCBNYXRoLm1heCgwLCB0ci5hbHBoYSkpO1xuICAgICAgdGhpcy5yYWRpb1dhdmVHZngubGluZUJldHdlZW4odHIueDEsIHRyLnkxLCB0ci54MiwgdHIueTIpO1xuICAgIH1cblxuICAgIGlmICh0aGlzLnNjcmVlbiAhPT0gJ3BsYXlpbmcnKSByZXR1cm47XG5cbiAgICAvLyBTdWJ0bGUgb3B0aWNhbCBzaWdodGxpbmUgY29uZSBmcm9tIG9ic2VydmVyJ3MgYmlub2N1bGFycyB0b3dhcmQgYWltIHJldGljbGVcbiAgICBjb25zdCBiaW5vWCA9IHRoaXMub2JzZXJ2ZXIueCArIDE1ICogdGhpcy5vYnNlcnZlci5zY2FsZVg7XG4gICAgY29uc3QgYmlub1kgPSB0aGlzLm9ic2VydmVyLnkgLSA0NiAqIHRoaXMub2JzZXJ2ZXIuc2NhbGVZO1xuICAgIGNvbnN0IGFuZ2xlID0gTWF0aC5hdGFuMih0aGlzLmFpbVkgLSBiaW5vWSwgdGhpcy5haW1YIC0gYmlub1gpO1xuICAgIGNvbnN0IHNwcmVhZCA9IDAuMDg7XG4gICAgY29uc3QgZGlzdCA9IFBoYXNlci5NYXRoLkRpc3RhbmNlLkJldHdlZW4oYmlub1gsIGJpbm9ZLCB0aGlzLmFpbVgsIHRoaXMuYWltWSk7XG4gICAgdGhpcy5zY2FuQmVhbUdmeC5maWxsU3R5bGUobG9ja2VkRHJvbmUgPyAweGY2YzQ1MyA6IDB4N2FjN2U4LCAwLjA2KTtcbiAgICB0aGlzLnNjYW5CZWFtR2Z4LmZpbGxUcmlhbmdsZShcbiAgICAgIGJpbm9YLFxuICAgICAgYmlub1ksXG4gICAgICBiaW5vWCArIE1hdGguY29zKGFuZ2xlIC0gc3ByZWFkKSAqIGRpc3QsXG4gICAgICBiaW5vWSArIE1hdGguc2luKGFuZ2xlIC0gc3ByZWFkKSAqIGRpc3QsXG4gICAgICBiaW5vWCArIE1hdGguY29zKGFuZ2xlICsgc3ByZWFkKSAqIGRpc3QsXG4gICAgICBiaW5vWSArIE1hdGguc2luKGFuZ2xlICsgc3ByZWFkKSAqIGRpc3QsXG4gICAgKTtcblxuICAgIC8vIERyb25lIHRhcmdldCBicmFja2V0cyAmIGxvY2sgcHJvZ3Jlc3MgYXJjc1xuICAgIGZvciAoY29uc3QgZCBvZiB0aGlzLmRyb25lcykge1xuICAgICAgaWYgKGQucmVwb3J0ZWQpIGNvbnRpbnVlO1xuICAgICAgY29uc3Qgc3ggPSBkLnNwcml0ZS54O1xuICAgICAgY29uc3Qgc3kgPSBkLnNwcml0ZS55O1xuICAgICAgaWYgKGQubG9ja1Byb2dyZXNzID4gMC4wMikge1xuICAgICAgICBjb25zdCBjb2wgPSBkLmxvY2tlZCA/IDB4ZjZjNDUzIDogMHg0Y2U1ZjI7XG4gICAgICAgIGNvbnN0IHIgPSAzMDtcbiAgICAgICAgdGhpcy5kcm9uZUh1ZEdmeC5saW5lU3R5bGUoMiwgY29sLCAwLjkpO1xuICAgICAgICAvLyBDb3JuZXIgYnJhY2tldHNcbiAgICAgICAgY29uc3QgYiA9IDg7XG4gICAgICAgIHRoaXMuZHJvbmVIdWRHZngubGluZUJldHdlZW4oc3ggLSByLCBzeSAtIHIsIHN4IC0gciArIGIsIHN5IC0gcik7XG4gICAgICAgIHRoaXMuZHJvbmVIdWRHZngubGluZUJldHdlZW4oc3ggLSByLCBzeSAtIHIsIHN4IC0gciwgc3kgLSByICsgYik7XG4gICAgICAgIHRoaXMuZHJvbmVIdWRHZngubGluZUJldHdlZW4oc3ggKyByLCBzeSAtIHIsIHN4ICsgciAtIGIsIHN5IC0gcik7XG4gICAgICAgIHRoaXMuZHJvbmVIdWRHZngubGluZUJldHdlZW4oc3ggKyByLCBzeSAtIHIsIHN4ICsgciwgc3kgLSByICsgYik7XG4gICAgICAgIHRoaXMuZHJvbmVIdWRHZngubGluZUJldHdlZW4oc3ggLSByLCBzeSArIHIsIHN4IC0gciArIGIsIHN5ICsgcik7XG4gICAgICAgIHRoaXMuZHJvbmVIdWRHZngubGluZUJldHdlZW4oc3ggLSByLCBzeSArIHIsIHN4IC0gciwgc3kgKyByIC0gYik7XG4gICAgICAgIHRoaXMuZHJvbmVIdWRHZngubGluZUJldHdlZW4oc3ggKyByLCBzeSArIHIsIHN4ICsgciAtIGIsIHN5ICsgcik7XG4gICAgICAgIHRoaXMuZHJvbmVIdWRHZngubGluZUJldHdlZW4oc3ggKyByLCBzeSArIHIsIHN4ICsgciwgc3kgKyByIC0gYik7XG5cbiAgICAgICAgLy8gTG9jayBwcm9ncmVzcyBiYXIgYmVsb3cgZHJvbmVcbiAgICAgICAgY29uc3QgYmFyVyA9IDQ4O1xuICAgICAgICB0aGlzLmRyb25lSHVkR2Z4LmZpbGxTdHlsZSgweDBkMTExYSwgMC44NSk7XG4gICAgICAgIHRoaXMuZHJvbmVIdWRHZnguZmlsbFJlY3Qoc3ggLSBiYXJXIC8gMiwgc3kgKyByICsgNSwgYmFyVywgNSk7XG4gICAgICAgIHRoaXMuZHJvbmVIdWRHZnguZmlsbFN0eWxlKGNvbCwgMSk7XG4gICAgICAgIHRoaXMuZHJvbmVIdWRHZnguZmlsbFJlY3Qoc3ggLSBiYXJXIC8gMiwgc3kgKyByICsgNSwgTWF0aC5yb3VuZChiYXJXICogZC5sb2NrUHJvZ3Jlc3MpLCA1KTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBCaW5vY3VsYXIgcmV0aWNsZSAodHdpbiB0YWN0aWNhbCBtaWxpdGFyeSBtaWwtZG90IHJpbmcpXG4gICAgY29uc3QgcnggPSB0aGlzLmFpbVg7XG4gICAgY29uc3QgcnkgPSB0aGlzLmFpbVk7XG4gICAgY29uc3QgcmV0Q29sb3IgPSBsb2NrZWREcm9uZSA/IDB4ZjZjNDUzIDogMHg4Y2Q2ZjA7XG4gICAgY29uc3QgcmV0UmFkaXVzID0gNDY7XG5cbiAgICB0aGlzLnJldGljbGVHZngubGluZVN0eWxlKDIsIHJldENvbG9yLCAwLjc4KTtcbiAgICB0aGlzLnJldGljbGVHZnguc3Ryb2tlQ2lyY2xlKHJ4LCByeSwgcmV0UmFkaXVzKTtcbiAgICB0aGlzLnJldGljbGVHZngubGluZVN0eWxlKDEsIHJldENvbG9yLCAwLjQ1KTtcbiAgICB0aGlzLnJldGljbGVHZnguc3Ryb2tlQ2lyY2xlKHJ4LCByeSwgcmV0UmFkaXVzIC0gMTApO1xuXG4gICAgLy8gQ3Jvc3NoYWlyIHRpY2tzXG4gICAgdGhpcy5yZXRpY2xlR2Z4LmxpbmVTdHlsZSgyLCByZXRDb2xvciwgMC44NSk7XG4gICAgdGhpcy5yZXRpY2xlR2Z4LmxpbmVCZXR3ZWVuKHJ4IC0gcmV0UmFkaXVzIC0gMTAsIHJ5LCByeCAtIDE0LCByeSk7XG4gICAgdGhpcy5yZXRpY2xlR2Z4LmxpbmVCZXR3ZWVuKHJ4ICsgMTQsIHJ5LCByeCArIHJldFJhZGl1cyArIDEwLCByeSk7XG4gICAgdGhpcy5yZXRpY2xlR2Z4LmxpbmVCZXR3ZWVuKHJ4LCByeSAtIHJldFJhZGl1cyAtIDEwLCByeCwgcnkgLSAxNCk7XG4gICAgdGhpcy5yZXRpY2xlR2Z4LmxpbmVCZXR3ZWVuKHJ4LCByeSArIDE0LCByeCwgcnkgKyByZXRSYWRpdXMgKyAxMCk7XG5cbiAgICAvLyBDZW50ZXIgbWlsLWRvdFxuICAgIHRoaXMucmV0aWNsZUdmeC5maWxsU3R5bGUobG9ja2VkRHJvbmUgPyAweGZmNTY2NiA6IDB4NGNlNWYyLCAxKTtcbiAgICB0aGlzLnJldGljbGVHZnguZmlsbFJlY3QocnggLSAxLCByeSAtIDEsIDMsIDMpO1xuICB9XG5cbiAgcHJpdmF0ZSBzeW5jSHVkKCk6IHZvaWQge1xuICAgIGlmICghdGhpcy5lbFNjb3JlKSByZXR1cm47XG4gICAgdGhpcy5lbFNjb3JlLnRleHRDb250ZW50ID0gU3RyaW5nKHRoaXMuc2NvcmUpO1xuICAgIHRoaXMuZWxXYXZlLnRleHRDb250ZW50ID0gU3RyaW5nKHRoaXMud2F2ZSk7XG4gICAgdGhpcy5lbExpdmVzLnRleHRDb250ZW50ID0gJ1x1MjVBMCcucmVwZWF0KE1hdGgubWF4KDAsIHRoaXMubGl2ZXMpKSArICdcdTI1QTEnLnJlcGVhdChNYXRoLm1heCgwLCAzIC0gdGhpcy5saXZlcykpO1xuICB9XG5cbiAgcHJpdmF0ZSBnZXRXYXRjaFN0YXRlKCk6IFdhdGNoU3RhdGUge1xuICAgIGNvbnN0IGxvY2tlZCA9IHRoaXMuZ2V0TG9ja2VkRHJvbmUoKTtcbiAgICByZXR1cm4ge1xuICAgICAgc2NyZWVuOiB0aGlzLnNjcmVlbixcbiAgICAgIHNjb3JlOiB0aGlzLnNjb3JlLFxuICAgICAgaGlnaFNjb3JlOiB0aGlzLmhpZ2hTY29yZSxcbiAgICAgIGxpdmVzOiB0aGlzLmxpdmVzLFxuICAgICAgd2F2ZTogdGhpcy53YXZlLFxuICAgICAgcmVwb3J0ZWRDb3VudDogdGhpcy5yZXBvcnRlZENvdW50LFxuICAgICAgY29tYm86IHRoaXMuY29tYm8sXG4gICAgICBkcm9uZXNBY3RpdmU6IHRoaXMuZHJvbmVzLmZpbHRlcigoZCkgPT4gIWQucmVwb3J0ZWQpLmxlbmd0aCxcbiAgICAgIGxvY2tlZERyb25lSWQ6IGxvY2tlZCA/IGxvY2tlZC5pZCA6IG51bGwsXG4gICAgICBwbGF5ZXI6IHtcbiAgICAgICAgeDogTWF0aC5yb3VuZCh0aGlzLm9ic2VydmVyPy54ID8/IDApLFxuICAgICAgICB5OiBNYXRoLnJvdW5kKHRoaXMub2JzZXJ2ZXI/LnkgPz8gMCksXG4gICAgICAgIGFpbVg6IE1hdGgucm91bmQodGhpcy5haW1YKSxcbiAgICAgICAgYWltWTogTWF0aC5yb3VuZCh0aGlzLmFpbVkpLFxuICAgICAgfSxcbiAgICB9O1xuICB9XG5cbiAgcHJpdmF0ZSBzeW5jV2luZG93U3RhdGUoKTogdm9pZCB7XG4gICAgaWYgKHdpbmRvdy5nYW1lKSB7XG4gICAgICB3aW5kb3cuZ2FtZS5zdGF0ZSA9IHRoaXMuZ2V0V2F0Y2hTdGF0ZSgpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgcmVnaXN0ZXJXaW5kb3dIYW5kbGUoKTogdm9pZCB7XG4gICAgd2luZG93LmdhbWUgPSB7XG4gICAgICBzdGF0ZTogdGhpcy5nZXRXYXRjaFN0YXRlKCksXG4gICAgICBzaW06IChzZWNvbmRzOiBudW1iZXIpID0+IHtcbiAgICAgICAgY29uc3Qgc3RlcHMgPSBNYXRoLm1heCgxLCBNYXRoLnJvdW5kKHNlY29uZHMgKiA2MCkpO1xuICAgICAgICBjb25zdCBzdGVwRHQgPSBzZWNvbmRzIC8gc3RlcHM7XG4gICAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgc3RlcHM7IGkrKykge1xuICAgICAgICAgIHRoaXMuc3RlcFNpbXVsYXRpb24oc3RlcER0KTtcbiAgICAgICAgfVxuICAgICAgfSxcbiAgICAgIHBhdXNlOiAoKSA9PiB7XG4gICAgICAgIHRoaXMuaXNQYXVzZWQgPSB0cnVlO1xuICAgICAgfSxcbiAgICAgIHJlc3VtZTogKCkgPT4ge1xuICAgICAgICB0aGlzLmlzUGF1c2VkID0gZmFsc2U7XG4gICAgICB9LFxuICAgIH07XG4gIH1cbn1cbiIsICIvKipcbiAqIEBmaWxlb3ZlcnZpZXcgUGxhdGZvcm0gc3RvcmFnZSwgYXV0by1zYXZlLCBhbmQgdG91Y2gtZ2FtZXBhZCBoZWxwZXJzIGZvclxuICogUGlsbG93Zm9ydCBXZWIgZ2FtZXMuXG4gKlxuICogV3JhcHMgYHdpbmRvdy5waWxsb3dmb3J0Py5zdG9yYWdlYCAod2l0aCBhIHNhZmUgYGxvY2FsU3RvcmFnZWAgZmFsbGJhY2sgZm9yXG4gKiBsb2NhbCBwbGF5dGVzdHMgYW5kIHN0YW5kYWxvbmUgcHJldmlld3MpIGFuZCBgd2luZG93LnBpbGxvd2ZvcnQ/LmdhbWVwYWRgXG4gKiBzbyBnYW1lcyBkbyBub3QgbmVlZCB0byByZS1pbXBsZW1lbnQgcGVyc2lzdGVuY2UgcGx1bWJpbmcgb3IgcmVhZCBTREsgYC5kLnRzYFxuICogZmlsZXMgb24gZXZlcnkgYnVpbGQuXG4gKi9cblxuLyoqIEEgdG91Y2gtZ2FtZXBhZCBidXR0b24gc3BlYyBtYXRjaGluZyBgcGlsbG93Zm9ydC9nYW1lcGFkLmQudHNgLiAqL1xuZXhwb3J0IHR5cGUgR2FtZXBhZEJ1dHRvbiA9IHRydWUgfCBzdHJpbmcgfCB7bGFiZWw6IHN0cmluZzsga2V5OiBzdHJpbmd9O1xuXG4vKiogVG91Y2gtZ2FtZXBhZCBjb250cm9sIGxheW91dCBtYXRjaGluZyBgcGlsbG93Zm9ydC9nYW1lcGFkLmQudHNgLiAqL1xuZXhwb3J0IGludGVyZmFjZSBHYW1lcGFkQ29udHJvbHMge1xuICBkcGFkPzogdHJ1ZSB8ICdhcnJvd3MnIHwgJ3dhc2QnO1xuICBhPzogR2FtZXBhZEJ1dHRvbjtcbiAgYj86IEdhbWVwYWRCdXR0b247XG4gIHg/OiBHYW1lcGFkQnV0dG9uO1xuICB5PzogR2FtZXBhZEJ1dHRvbjtcbiAgbG9vaz86IChkeDogbnVtYmVyLCBkeTogbnVtYmVyKSA9PiB2b2lkO1xuICB6b29tPzogdHJ1ZTtcbn1cblxuLyoqIE9wdGlvbnMgZm9yIHJlZ2lzdGVyQXV0b1NhdmUoKSwgbWF0Y2hpbmcgYHBpbGxvd2ZvcnQvc3RvcmFnZS5kLnRzYC4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgQXV0b1NhdmVPcHRpb25zIHtcbiAgLyoqIFBlcmlvZGljIHNhdmUgaW50ZXJ2YWwgaW4gbXMgKGRlZmF1bHQgMTAwMDAsIG1pbiAxMDAwOyAwIGRpc2FibGVzKS4gKi9cbiAgaW50ZXJ2YWxNcz86IG51bWJlcjtcbiAgLyoqIFdoZW4gc2V0LCBwZXJzaXN0cyB0aGUgY2FsbGJhY2sncyByZXR1cm4gdmFsdWUgdW5kZXIgdGhpcyBzaW5nbGUga2V5LiAqL1xuICBrZXk/OiBzdHJpbmc7XG59XG5cbi8qKiBDYWxsYmFjayBwYXNzZWQgdG8gcmVnaXN0ZXJBdXRvU2F2ZSgpLiAqL1xuZXhwb3J0IHR5cGUgQXV0b1NhdmVDYWxsYmFjayA9IChcbiAgcmVhc29uOiBzdHJpbmcsXG4pID0+XG4gIHwgUmVjb3JkPHN0cmluZywgdW5rbm93bj5cbiAgfCB1bmtub3duXG4gIHwgdm9pZFxuICB8IFByb21pc2U8UmVjb3JkPHN0cmluZywgdW5rbm93bj4gfCB1bmtub3duIHwgdm9pZD47XG5cbmludGVyZmFjZSBQaWxsb3dmb3J0U3RvcmFnZSB7XG4gIGdldDxUID0gdW5rbm93bj4oa2V5OiBzdHJpbmcsIGRlZmF1bHRWYWx1ZT86IFQpOiBQcm9taXNlPFQgfCBudWxsPjtcbiAgc2V0PFQ+KGtleTogc3RyaW5nLCB2YWx1ZTogVCk6IFByb21pc2U8VD47XG4gIGRlbGV0ZShrZXk6IHN0cmluZyk6IFByb21pc2U8dm9pZD47XG4gIG9uQXV0b1NhdmUoY2FsbGJhY2s6IEF1dG9TYXZlQ2FsbGJhY2ssIG9wdGlvbnM/OiBBdXRvU2F2ZU9wdGlvbnMpOiAoKSA9PiB2b2lkO1xufVxuXG5pbnRlcmZhY2UgUGlsbG93Zm9ydEdsb2JhbCB7XG4gIHN0b3JhZ2U/OiBQaWxsb3dmb3J0U3RvcmFnZTtcbiAgZ2FtZXBhZD86IHtcbiAgICBzZXRDb250cm9scyhjb250cm9sczogR2FtZXBhZENvbnRyb2xzIHwgbnVsbCk6IHZvaWQ7XG4gIH07XG59XG5cbi8qKlxuICogTWF4IHRpbWUgKG1zKSB0byB3YWl0IGZvciB0aGUgcGFyZW50LWZyYW1lIHN0b3JhZ2UgYnJpZGdlIGJlZm9yZSBmYWxsaW5nIGJhY2tcbiAqIHRvIGBsb2NhbFN0b3JhZ2VgLiBQcmV2ZW50cyAxNXMgZnJlZXplcyB3aGVuIGEgZ2FtZSBpcyBlbWJlZGRlZCBpbiBhbiBpZnJhbWVcbiAqIHdpdGhvdXQgUGlsbG93Zm9ydCdzIHN0b3JhZ2UgaG9zdCAoZS5nLiBaaXBsaW5lIFN4UyBvciBDcm93ZFBpeCkuXG4gKi9cbmNvbnN0IEhPU1RfU1RPUkFHRV9USU1FT1VUX01TID0gMjAwMDtcblxuLyoqIFN0b3JhZ2UgaW5zdGFuY2VzIHRoYXQgdGltZWQgb3V0IHdpdGggbm8gaG9zdCByZXNwb25kZXIgKGNpcmN1aXQgYnJlYWtlcikuICovXG5jb25zdCB0aW1lZE91dFN0b3JhZ2VzID0gbmV3IFdlYWtTZXQ8UGlsbG93Zm9ydFN0b3JhZ2U+KCk7XG5cbmZ1bmN0aW9uIGdldFBpbGxvd2ZvcnQoKTogUGlsbG93Zm9ydEdsb2JhbCB8IHVuZGVmaW5lZCB7XG4gIHJldHVybiAoZ2xvYmFsVGhpcyBhcyB7cGlsbG93Zm9ydD86IFBpbGxvd2ZvcnRHbG9iYWx9KS5waWxsb3dmb3J0O1xufVxuXG5mdW5jdGlvbiBjYWxsSG9zdFN0b3JhZ2U8VD4oXG4gIHN0b3JhZ2U6IFBpbGxvd2ZvcnRTdG9yYWdlLFxuICBmbjogKCkgPT4gUHJvbWlzZTxUPixcbik6IFByb21pc2U8VD4ge1xuICBpZiAodGltZWRPdXRTdG9yYWdlcy5oYXMoc3RvcmFnZSkpIHtcbiAgICByZXR1cm4gUHJvbWlzZS5yZWplY3QobmV3IEVycm9yKCdIb3N0IHN0b3JhZ2UgdGltZWQgb3V0JykpO1xuICB9XG4gIHJldHVybiBuZXcgUHJvbWlzZTxUPigocmVzb2x2ZSwgcmVqZWN0KSA9PiB7XG4gICAgbGV0IHNldHRsZWQgPSBmYWxzZTtcbiAgICBjb25zdCB0aW1lciA9IHNldFRpbWVvdXQoKCkgPT4ge1xuICAgICAgaWYgKHNldHRsZWQpIHJldHVybjtcbiAgICAgIHNldHRsZWQgPSB0cnVlO1xuICAgICAgdGltZWRPdXRTdG9yYWdlcy5hZGQoc3RvcmFnZSk7XG4gICAgICBjb25zb2xlLndhcm4oXG4gICAgICAgICdbd2ViLWtpdF0gaG9zdCBzdG9yYWdlIHRpbWVkIG91dDsgZmFsbGluZyBiYWNrIHRvIGxvY2FsU3RvcmFnZSBmb3IgdGhpcyBzZXNzaW9uLicsXG4gICAgICApO1xuICAgICAgcmVqZWN0KG5ldyBFcnJvcignSG9zdCBzdG9yYWdlIHRpbWVkIG91dCcpKTtcbiAgICB9LCBIT1NUX1NUT1JBR0VfVElNRU9VVF9NUyk7XG5cbiAgICBQcm9taXNlLnJlc29sdmUoKVxuICAgICAgLnRoZW4oZm4pXG4gICAgICAudGhlbihcbiAgICAgICAgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgY2xlYXJUaW1lb3V0KHRpbWVyKTtcbiAgICAgICAgICBpZiAoIXNldHRsZWQpIHtcbiAgICAgICAgICAgIHNldHRsZWQgPSB0cnVlO1xuICAgICAgICAgICAgcmVzb2x2ZSh2YWx1ZSk7XG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgICAoZXJyKSA9PiB7XG4gICAgICAgICAgY2xlYXJUaW1lb3V0KHRpbWVyKTtcbiAgICAgICAgICBpZiAoIXNldHRsZWQpIHtcbiAgICAgICAgICAgIHNldHRsZWQgPSB0cnVlO1xuICAgICAgICAgICAgcmVqZWN0KGVycik7XG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgKTtcbiAgfSk7XG59XG5cbmZ1bmN0aW9uIHJlYWRMb2NhbFN0b3JhZ2U8VD4oa2V5OiBzdHJpbmcsIGRlZmF1bHRWYWx1ZTogVCk6IFQge1xuICB0cnkge1xuICAgIGNvbnN0IHJhdyA9IGdsb2JhbFRoaXMubG9jYWxTdG9yYWdlPy5nZXRJdGVtKGtleSk7XG4gICAgaWYgKHJhdyA9PT0gbnVsbCB8fCByYXcgPT09IHVuZGVmaW5lZCkgcmV0dXJuIGRlZmF1bHRWYWx1ZTtcbiAgICByZXR1cm4gSlNPTi5wYXJzZShyYXcpIGFzIFQ7XG4gIH0gY2F0Y2gge1xuICAgIHJldHVybiBkZWZhdWx0VmFsdWU7XG4gIH1cbn1cblxuZnVuY3Rpb24gd3JpdGVMb2NhbFN0b3JhZ2Uoa2V5OiBzdHJpbmcsIHZhbHVlOiB1bmtub3duKTogdm9pZCB7XG4gIHRyeSB7XG4gICAgaWYgKHZhbHVlID09PSB1bmRlZmluZWQpIHtcbiAgICAgIGdsb2JhbFRoaXMubG9jYWxTdG9yYWdlPy5yZW1vdmVJdGVtKGtleSk7XG4gICAgICByZXR1cm47XG4gICAgfVxuICAgIGNvbnN0IHNlcmlhbGl6ZWQgPSBKU09OLnN0cmluZ2lmeSh2YWx1ZSk7XG4gICAgaWYgKHNlcmlhbGl6ZWQgIT09IHVuZGVmaW5lZCkge1xuICAgICAgZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LnNldEl0ZW0oa2V5LCBzZXJpYWxpemVkKTtcbiAgICB9XG4gIH0gY2F0Y2gge1xuICAgIC8vIE9wYXF1ZSBibG9iOiBpZnJhbWVzIGFuZCBxdW90YSBlcnJvcnMgdGhyb3c7IGlnbm9yZSBzYWZlbHkuXG4gIH1cbn1cblxuLyoqXG4gKiBSZWFkcyBwZXJzaXN0ZWQgSlNPTiBmb3IgYGtleWAsIGZhbGxpbmcgYmFjayB0byBgbG9jYWxTdG9yYWdlYCBhbmQgdGhlblxuICogYGRlZmF1bHRWYWx1ZWAgd2hlbiBtaXNzaW5nIG9yIHVucmVhZGFibGUuXG4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBsb2FkU3RhdGU8VD4oa2V5OiBzdHJpbmcsIGRlZmF1bHRWYWx1ZTogVCk6IFByb21pc2U8VD4ge1xuICBjb25zdCBzdG9yYWdlID0gZ2V0UGlsbG93Zm9ydCgpPy5zdG9yYWdlO1xuICBpZiAoc3RvcmFnZT8uZ2V0KSB7XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IHZhbHVlID0gYXdhaXQgY2FsbEhvc3RTdG9yYWdlKHN0b3JhZ2UsICgpID0+XG4gICAgICAgIHN0b3JhZ2UuZ2V0PFQ+KGtleSwgZGVmYXVsdFZhbHVlKSxcbiAgICAgICk7XG4gICAgICByZXR1cm4gdmFsdWUgPT09IG51bGwgfHwgdmFsdWUgPT09IHVuZGVmaW5lZCA/IGRlZmF1bHRWYWx1ZSA6IHZhbHVlO1xuICAgIH0gY2F0Y2gge1xuICAgICAgLy8gRmFsbCB0aHJvdWdoIHRvIGxvY2FsU3RvcmFnZSBmYWxsYmFjay5cbiAgICB9XG4gIH1cbiAgcmV0dXJuIHJlYWRMb2NhbFN0b3JhZ2Uoa2V5LCBkZWZhdWx0VmFsdWUpO1xufVxuXG4vKipcbiAqIFBlcnNpc3RzIEpTT04tc2VyaWFsaXphYmxlIGB2YWx1ZWAgdW5kZXIgYGtleWAgdmlhIHBsYXRmb3JtIHN0b3JhZ2UsIGZhbGxpbmdcbiAqIGJhY2sgdG8gYGxvY2FsU3RvcmFnZWAuIE5ldmVyIHRocm93cyBvbiBzdG9yYWdlIHVuYXZhaWxhYmlsaXR5LlxuICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gc2F2ZVN0YXRlPFQ+KGtleTogc3RyaW5nLCB2YWx1ZTogVCk6IFByb21pc2U8VD4ge1xuICBjb25zdCBzdG9yYWdlID0gZ2V0UGlsbG93Zm9ydCgpPy5zdG9yYWdlO1xuICBpZiAoc3RvcmFnZT8uc2V0KSB7XG4gICAgdHJ5IHtcbiAgICAgIHJldHVybiBhd2FpdCBjYWxsSG9zdFN0b3JhZ2Uoc3RvcmFnZSwgKCkgPT4gc3RvcmFnZS5zZXQoa2V5LCB2YWx1ZSkpO1xuICAgIH0gY2F0Y2gge1xuICAgICAgLy8gRmFsbCB0aHJvdWdoIHRvIGxvY2FsU3RvcmFnZSBmYWxsYmFjay5cbiAgICB9XG4gIH1cbiAgd3JpdGVMb2NhbFN0b3JhZ2Uoa2V5LCB2YWx1ZSk7XG4gIHJldHVybiB2YWx1ZTtcbn1cblxuLyoqIERlbGV0ZXMgYGtleWAgZnJvbSBwbGF0Zm9ybSBzdG9yYWdlIChvciBgbG9jYWxTdG9yYWdlYCBmYWxsYmFjaykuICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gZGVsZXRlU3RhdGUoa2V5OiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+IHtcbiAgY29uc3Qgc3RvcmFnZSA9IGdldFBpbGxvd2ZvcnQoKT8uc3RvcmFnZTtcbiAgaWYgKHN0b3JhZ2U/LmRlbGV0ZSkge1xuICAgIHRyeSB7XG4gICAgICBhd2FpdCBjYWxsSG9zdFN0b3JhZ2Uoc3RvcmFnZSwgKCkgPT4gc3RvcmFnZS5kZWxldGUoa2V5KSk7XG4gICAgICByZXR1cm47XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBGYWxsIHRocm91Z2ggdG8gbG9jYWxTdG9yYWdlIGZhbGxiYWNrLlxuICAgIH1cbiAgfVxuICB0cnkge1xuICAgIGdsb2JhbFRoaXMubG9jYWxTdG9yYWdlPy5yZW1vdmVJdGVtKGtleSk7XG4gIH0gY2F0Y2gge1xuICAgIC8vIElnbm9yZSBpbiBvcGFxdWUgaWZyYW1lcy5cbiAgfVxufVxuXG5mdW5jdGlvbiBtaXJyb3JBdXRvU2F2ZVRvTG9jYWxTdG9yYWdlKFxuICBkYXRhOiB1bmtub3duLFxuICBvcHRpb25zOiBBdXRvU2F2ZU9wdGlvbnMsXG4pOiB2b2lkIHtcbiAgaWYgKGRhdGEgPT09IHVuZGVmaW5lZCB8fCBkYXRhID09PSBudWxsKSByZXR1cm47XG4gIGlmIChvcHRpb25zLmtleSkge1xuICAgIHdyaXRlTG9jYWxTdG9yYWdlKG9wdGlvbnMua2V5LCBkYXRhKTtcbiAgfSBlbHNlIGlmICh0eXBlb2YgZGF0YSA9PT0gJ29iamVjdCcgJiYgIUFycmF5LmlzQXJyYXkoZGF0YSkpIHtcbiAgICBmb3IgKGNvbnN0IFtrLCB2XSBvZiBPYmplY3QuZW50cmllcyhkYXRhIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+KSkge1xuICAgICAgaWYgKHYgIT09IHVuZGVmaW5lZCkgd3JpdGVMb2NhbFN0b3JhZ2Uoaywgdik7XG4gICAgfVxuICB9XG59XG5cbmFzeW5jIGZ1bmN0aW9uIHBlcnNpc3RBdXRvU2F2ZVJlc3VsdChcbiAgZGF0YTogdW5rbm93bixcbiAgb3B0aW9uczogQXV0b1NhdmVPcHRpb25zLFxuKTogUHJvbWlzZTx2b2lkPiB7XG4gIGlmIChkYXRhID09PSB1bmRlZmluZWQgfHwgZGF0YSA9PT0gbnVsbCkgcmV0dXJuO1xuICBpZiAob3B0aW9ucy5rZXkpIHtcbiAgICBhd2FpdCBzYXZlU3RhdGUob3B0aW9ucy5rZXksIGRhdGEpO1xuICB9IGVsc2UgaWYgKHR5cGVvZiBkYXRhID09PSAnb2JqZWN0JyAmJiAhQXJyYXkuaXNBcnJheShkYXRhKSkge1xuICAgIGF3YWl0IFByb21pc2UuYWxsKFxuICAgICAgT2JqZWN0LmVudHJpZXMoZGF0YSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPilcbiAgICAgICAgLmZpbHRlcigoWywgdl0pID0+IHYgIT09IHVuZGVmaW5lZClcbiAgICAgICAgLm1hcCgoW2ssIHZdKSA9PiBzYXZlU3RhdGUoaywgdikpLFxuICAgICk7XG4gIH1cbn1cblxuLyoqXG4gKiBSZWdpc3RlcnMgYW4gYXV0by1zYXZlIGNhbGxiYWNrIHVzaW5nIGBwaWxsb3dmb3J0LnN0b3JhZ2Uub25BdXRvU2F2ZWAgd2hlblxuICogYXZhaWxhYmxlLCBvciBmYWxscyBiYWNrIHRvIGB2aXNpYmlsaXR5Y2hhbmdlYCwgYHBhZ2VoaWRlYCwgYW5kIGEgcGVyaW9kaWNcbiAqIHRpbWVyIHdyaXRpbmcgdGhyb3VnaCBgc2F2ZVN0YXRlYC4gUmV0dXJucyBgdW5zdWJzY3JpYmUoKWAuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiByZWdpc3RlckF1dG9TYXZlKFxuICBjYWxsYmFjazogQXV0b1NhdmVDYWxsYmFjayxcbiAgb3B0aW9uczogQXV0b1NhdmVPcHRpb25zID0ge30sXG4pOiAoKSA9PiB2b2lkIHtcbiAgY29uc3Qgc3RvcmFnZSA9IGdldFBpbGxvd2ZvcnQoKT8uc3RvcmFnZTtcbiAgaWYgKHN0b3JhZ2U/Lm9uQXV0b1NhdmUgJiYgIXRpbWVkT3V0U3RvcmFnZXMuaGFzKHN0b3JhZ2UpKSB7XG4gICAgcmV0dXJuIHN0b3JhZ2Uub25BdXRvU2F2ZShhc3luYyAocmVhc29uKSA9PiB7XG4gICAgICBjb25zdCBkYXRhID0gYXdhaXQgY2FsbGJhY2socmVhc29uKTtcbiAgICAgIGlmICh0aW1lZE91dFN0b3JhZ2VzLmhhcyhzdG9yYWdlKSkge1xuICAgICAgICBhd2FpdCBwZXJzaXN0QXV0b1NhdmVSZXN1bHQoZGF0YSwgb3B0aW9ucyk7XG4gICAgICAgIHJldHVybiB1bmRlZmluZWQ7XG4gICAgICB9XG4gICAgICAvLyBNaXJyb3IgdG8gbG9jYWxTdG9yYWdlIChjYXVnaHQgbm8tb3AgaW4gcmVhbCBQaWxsb3dmb3J0IGdhbWUgaWZyYW1lcylcbiAgICAgIC8vIHNvIGhvc3RsZXNzIGlmcmFtZXMgc3RpbGwgcGVyc2lzdCBpZiBubyBlYXJsaWVyIHJlYWQgdGltZWQgb3V0LCB3aGlsZVxuICAgICAgLy8gcmV0dXJuaW5nIGBkYXRhYCBwcmVzZXJ2ZXMgc3RvcmFnZS5qcydzIHNldEJhdGNoICsgZmx1c2hJbW1lZGlhdGUuXG4gICAgICBtaXJyb3JBdXRvU2F2ZVRvTG9jYWxTdG9yYWdlKGRhdGEsIG9wdGlvbnMpO1xuICAgICAgcmV0dXJuIGRhdGE7XG4gICAgfSwgb3B0aW9ucyk7XG4gIH1cblxuICBsZXQgZGlzcG9zZWQgPSBmYWxzZTtcbiAgY29uc3QgcnVuID0gYXN5bmMgKHJlYXNvbjogc3RyaW5nKSA9PiB7XG4gICAgaWYgKGRpc3Bvc2VkKSByZXR1cm47XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IGRhdGEgPSBhd2FpdCBjYWxsYmFjayhyZWFzb24pO1xuICAgICAgYXdhaXQgcGVyc2lzdEF1dG9TYXZlUmVzdWx0KGRhdGEsIG9wdGlvbnMpO1xuICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICBjb25zb2xlLmVycm9yKCdbd2ViLWtpdF0gYXV0by1zYXZlOicsIGVycm9yKTtcbiAgICB9XG4gIH07XG5cbiAgY29uc3QgYWJvcnQgPSBuZXcgQWJvcnRDb250cm9sbGVyKCk7XG4gIGNvbnN0IGxpc3RlbmVyT3B0cyA9IHtzaWduYWw6IGFib3J0LnNpZ25hbH07XG4gIGNvbnN0IGRvYyA9IChnbG9iYWxUaGlzIGFzIHtkb2N1bWVudD86IERvY3VtZW50fSkuZG9jdW1lbnQ7XG4gIGNvbnN0IHdpbiA9IChnbG9iYWxUaGlzIGFzIHt3aW5kb3c/OiBXaW5kb3d9KS53aW5kb3c7XG4gIGRvYz8uYWRkRXZlbnRMaXN0ZW5lcihcbiAgICAndmlzaWJpbGl0eWNoYW5nZScsXG4gICAgKCkgPT4ge1xuICAgICAgaWYgKGRvYz8udmlzaWJpbGl0eVN0YXRlID09PSAnaGlkZGVuJykgdm9pZCBydW4oJ3Zpc2liaWxpdHljaGFuZ2UnKTtcbiAgICB9LFxuICAgIGxpc3RlbmVyT3B0cyxcbiAgKTtcbiAgd2luPy5hZGRFdmVudExpc3RlbmVyKCdwYWdlaGlkZScsICgpID0+IHZvaWQgcnVuKCdwYWdlaGlkZScpLCBsaXN0ZW5lck9wdHMpO1xuXG4gIGNvbnN0IHJhd0ludGVydmFsID0gb3B0aW9ucy5pbnRlcnZhbE1zID8/IDEwMDAwO1xuICBsZXQgdGltZXI6IFJldHVyblR5cGU8dHlwZW9mIHNldEludGVydmFsPiB8IG51bGwgPSBudWxsO1xuICBpZiAoTnVtYmVyLmlzRmluaXRlKHJhd0ludGVydmFsKSAmJiByYXdJbnRlcnZhbCA+IDApIHtcbiAgICBjb25zdCBjbGFtcGVkTXMgPSBNYXRoLm1heCgxMDAwLCByYXdJbnRlcnZhbCk7XG4gICAgdGltZXIgPSBzZXRJbnRlcnZhbCgoKSA9PiB2b2lkIHJ1bignaW50ZXJ2YWwnKSwgY2xhbXBlZE1zKTtcbiAgfVxuXG4gIHJldHVybiAoKSA9PiB7XG4gICAgZGlzcG9zZWQgPSB0cnVlO1xuICAgIGFib3J0LmFib3J0KCk7XG4gICAgaWYgKHRpbWVyICE9PSBudWxsKSBjbGVhckludGVydmFsKHRpbWVyKTtcbiAgfTtcbn1cblxuLyoqXG4gKiBTaG93cyBvciB1cGRhdGVzIHRvdWNoIGNvbnRyb2xzIG9uIHBob25lcywgb3IgaGlkZXMgdGhlbSB3aGVuIGBudWxsYC5cbiAqIFNhZmUgbm8tb3Agd2hlbiB0aGUgdG91Y2gtZ2FtZXBhZCBzY3JpcHQgaXMgbm90IGxvYWRlZC5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHNldFRvdWNoQ29udHJvbHMoY29udHJvbHM6IEdhbWVwYWRDb250cm9scyB8IG51bGwpOiB2b2lkIHtcbiAgdHJ5IHtcbiAgICAoXG4gICAgICBnbG9iYWxUaGlzIGFzIHtwaWxsb3dmb3J0PzogUGlsbG93Zm9ydEdsb2JhbH1cbiAgICApLnBpbGxvd2ZvcnQ/LmdhbWVwYWQ/LnNldENvbnRyb2xzKGNvbnRyb2xzKTtcbiAgfSBjYXRjaCB7XG4gICAgLy8gSWdub3JlIGlmIHRvdWNoLWdhbWVwYWQgaG9zdCBzY3JpcHQgaXMgdW5hdmFpbGFibGUuXG4gIH1cbn1cbiIsICIvKipcbiAqIEBmaWxlb3ZlcnZpZXcgRW5naW5lLWFnbm9zdGljIFdlYiBBdWRpbyBwbHVtYmluZyBmb3IgUGlsbG93Zm9ydCBXZWIgZ2FtZXMuXG4gKlxuICogSGFuZGxlcyBmaXJzdC1nZXN0dXJlIEF1ZGlvQ29udGV4dCB1bmxvY2ssIGlmcmFtZS1zYWZlIGBmZXRjaChzdHJpbmcpYCBhdWRpb1xuICogbG9hZGluZywgbG9vcGluZyBCR00gd2l0aCBjcm9zc2ZhZGUvc3RvcCwgcmF0ZS1saW1pdGVkIG9uZS1zaG90IFNGWCwgdm9sdW1lXG4gKiBidXNlcywgYW5kIG9wdGlvbmFsIG11dGUgcGVyc2lzdGVuY2UuIENvbnRhaW5zIG5vIHByZXNldCBzb3VuZHM7IGV4cG9zZXNcbiAqIGBjb250ZXh0YCBhbmQgYHNmeEdhaW5gL2BiZ21HYWluYCBzbyBnYW1lcyB3aXRoIGN1c3RvbSBXZWIgQXVkaW8gc3ludGhzIGNhblxuICogY29ubmVjdCBpbnRvIHRoZSBzYW1lIHVubG9ja2VkLCBtdXRlLWF3YXJlIGJ1cy5cbiAqL1xuXG5pbXBvcnQge2xvYWRTdGF0ZSwgc2F2ZVN0YXRlfSBmcm9tICdAcGlsbG93Zm9ydC93ZWIta2l0L3BsYXRmb3JtJztcblxuLyoqIE9wdGlvbnMgZm9yIGNyZWF0ZUF1ZGlvKCkuICovXG5leHBvcnQgaW50ZXJmYWNlIEF1ZGlvT3B0aW9ucyB7XG4gIC8qKiBJbml0aWFsIEJHTSBidXMgZ2FpbiBpbiBbMCwgMV0uIERlZmF1bHQgMC41LiAqL1xuICBiZ21Wb2x1bWU/OiBudW1iZXI7XG4gIC8qKiBJbml0aWFsIFNGWCBidXMgZ2FpbiBpbiBbMCwgMV0uIERlZmF1bHQgMC44LiAqL1xuICBzZnhWb2x1bWU/OiBudW1iZXI7XG4gIC8qKiBJbml0aWFsIG11dGUgc3RhdGUgKG92ZXJyaWRkZW4gaWYgYG11dGVTdG9yYWdlS2V5YCBoYXMgYSBzYXZlZCB2YWx1ZSkuICovXG4gIG11dGVkPzogYm9vbGVhbjtcbiAgLyoqIFdoZW4gc2V0LCBsb2FkcyBhbmQgcGVyc2lzdHMgdGhlIG11dGUgYm9vbGVhbiB1bmRlciB0aGlzIHN0b3JhZ2Uga2V5LiAqL1xuICBtdXRlU3RvcmFnZUtleT86IHN0cmluZztcbiAgLyoqIERlZmF1bHQgbWluaW11bSBtcyBiZXR3ZWVuIGlkZW50aWNhbCBTRlggcGxheXMuIERlZmF1bHQgNDAuICovXG4gIGRlZmF1bHRTZnhNaW5HYXBNcz86IG51bWJlcjtcbiAgLyoqIFRlc3QgaG9vayBmb3Igc3VwcGx5aW5nIGEgZmFrZSBBdWRpb0NvbnRleHQuICovXG4gIGNyZWF0ZUNvbnRleHQ/OiAoKSA9PiBBdWRpb0NvbnRleHQ7XG4gIC8qKiBUZXN0IGhvb2sgZm9yIHRoZSBtb25vdG9uaWMgY2xvY2sgKG1zKS4gRGVmYXVsdHMgdG8gYHBlcmZvcm1hbmNlLm5vd2AuICovXG4gIG5vdz86ICgpID0+IG51bWJlcjtcbn1cblxuLyoqIE9wdGlvbnMgZm9yIHBsYXlCZ20oKS4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgQmdtUGxheU9wdGlvbnMge1xuICBsb29wPzogYm9vbGVhbjtcbiAgLyoqIFBlci10cmFjayBnYWluIG11bHRpcGxpZXIgaW4gWzAsIDFdLiBEZWZhdWx0IDEuICovXG4gIHZvbHVtZT86IG51bWJlcjtcbiAgLyoqIE9wdGlvbmFsIGZhZGUtaW4vb3V0IGR1cmF0aW9uIGluIG1zLiBEZWZhdWx0IDAuICovXG4gIGZhZGVNcz86IG51bWJlcjtcbn1cblxuLyoqIE9wdGlvbnMgZm9yIHBsYXlTZngoKS4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgU2Z4UGxheU9wdGlvbnMge1xuICAvKiogUGVyLXBsYXkgZ2FpbiBtdWx0aXBsaWVyIGluIFswLCAxXS4gRGVmYXVsdCAxLiAqL1xuICB2b2x1bWU/OiBudW1iZXI7XG4gIC8qKiBCYXNlIHBsYXliYWNrIHJhdGUuIERlZmF1bHQgMS4gKi9cbiAgcmF0ZT86IG51bWJlcjtcbiAgLyoqIFJhbmRvbSBcdTAwQjEgcGxheWJhY2sgcmF0ZSBzcHJlYWQgKGUuZy4gMC4wOCBcdTIxOTIgW3JhdGUtMC4wOCwgcmF0ZSswLjA4XSkuICovXG4gIGppdHRlcj86IG51bWJlcjtcbiAgLyoqIE1pbmltdW0gbXMgYmV0d2VlbiBwbGF5cyBvZiB0aGUgc2FtZSBrZXkuIERlZmF1bHRzIHRvIGBkZWZhdWx0U2Z4TWluR2FwTXNgLiAqL1xuICBtaW5HYXBNcz86IG51bWJlcjtcbn1cblxuLyoqIEhhbmRsZSByZXR1cm5lZCBieSBjcmVhdGVBdWRpbygpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBBdWRpb01hbmFnZXIge1xuICAvKiogVW5sb2NrZWQgQXVkaW9Db250ZXh0IChudWxsIGJlZm9yZSBmaXJzdCB1bmxvY2sgb3Igd2hlbiB1bnN1cHBvcnRlZCkuICovXG4gIHJlYWRvbmx5IGNvbnRleHQ6IEF1ZGlvQ29udGV4dCB8IG51bGw7XG4gIC8qKiBCR00gZ2FpbiBidXMgZm9yIGN1c3RvbSByb3V0aW5nLiAqL1xuICByZWFkb25seSBiZ21HYWluOiBHYWluTm9kZSB8IG51bGw7XG4gIC8qKiBTRlggZ2FpbiBidXMgZm9yIGN1c3RvbSBXZWIgQXVkaW8gc3ludGhzLiAqL1xuICByZWFkb25seSBzZnhHYWluOiBHYWluTm9kZSB8IG51bGw7XG4gIC8qKiBMYXppbHkgY3JlYXRlcyBhbmQgcmVzdW1lcyB0aGUgQXVkaW9Db250ZXh0OyBzYWZlIHRvIGNhbGwgcmVwZWF0ZWRseS4gKi9cbiAgdW5sb2NrKCk6IFByb21pc2U8dm9pZD47XG4gIC8qKiBQcmVsb2FkcyBuYW1lZCBhdWRpbyBVUkxzIGluIHBhcmFsbGVsOyBuZXZlciByZWplY3RzIG9uIG1pc3NpbmcgZmlsZXMuICovXG4gIGxvYWQoXG4gICAgdHJhY2tzOiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmcgfCBVUkw+LFxuICApOiBQcm9taXNlPHtsb2FkZWQ6IHN0cmluZ1tdOyBmYWlsZWQ6IHN0cmluZ1tdfT47XG4gIC8qKiBQbGF5cyBhIHByZWxvYWRlZCBrZXkgb3IgVVJMIGFzIGxvb3BpbmcgQkdNLiAqL1xuICBwbGF5QmdtKGtleU9yVXJsOiBzdHJpbmcsIG9wdGlvbnM/OiBCZ21QbGF5T3B0aW9ucyk6IHZvaWQ7XG4gIC8qKiBTdG9wcyBhY3RpdmUgQkdNICh3aXRoIG9wdGlvbmFsIGZhZGUtb3V0IGluIG1zKS4gKi9cbiAgc3RvcEJnbShmYWRlTXM/OiBudW1iZXIpOiB2b2lkO1xuICAvKiogUGxheXMgYSBwcmVsb2FkZWQga2V5IG9yIFVSTCBhcyBhIG9uZS1zaG90IFNGWC4gKi9cbiAgcGxheVNmeChrZXlPclVybDogc3RyaW5nLCBvcHRpb25zPzogU2Z4UGxheU9wdGlvbnMpOiB2b2lkO1xuICBzZXRNdXRlZChtdXRlZDogYm9vbGVhbik6IHZvaWQ7XG4gIHRvZ2dsZU11dGUoKTogYm9vbGVhbjtcbiAgaXNNdXRlZCgpOiBib29sZWFuO1xuICBzZXRCZ21Wb2x1bWUodm9sdW1lOiBudW1iZXIpOiB2b2lkO1xuICBzZXRTZnhWb2x1bWUodm9sdW1lOiBudW1iZXIpOiB2b2lkO1xuICAvKiogU3RvcHMgYXVkaW8sIHJlbW92ZXMgZ2VzdHVyZSBsaXN0ZW5lcnMsIGFuZCBjbG9zZXMgdGhlIEF1ZGlvQ29udGV4dC4gKi9cbiAgZGlzcG9zZSgpOiB2b2lkO1xufVxuXG5mdW5jdGlvbiBjbGFtcDAxKHY6IG51bWJlcik6IG51bWJlciB7XG4gIHJldHVybiBOdW1iZXIuaXNGaW5pdGUodikgPyBNYXRoLm1pbigxLCBNYXRoLm1heCgwLCB2KSkgOiAwO1xufVxuXG5hc3luYyBmdW5jdGlvbiByZWFkU2F2ZWRNdXRlKGtleTogc3RyaW5nKTogUHJvbWlzZTxib29sZWFuIHwgbnVsbD4ge1xuICBjb25zdCB2YWwgPSBhd2FpdCBsb2FkU3RhdGU8Ym9vbGVhbiB8IG51bGw+KGtleSwgbnVsbCk7XG4gIHJldHVybiB0eXBlb2YgdmFsID09PSAnYm9vbGVhbicgPyB2YWwgOiBudWxsO1xufVxuXG5mdW5jdGlvbiB3cml0ZVNhdmVkTXV0ZShrZXk6IHN0cmluZywgbXV0ZWQ6IGJvb2xlYW4pOiB2b2lkIHtcbiAgdm9pZCBzYXZlU3RhdGUoa2V5LCBtdXRlZCk7XG59XG5cbi8qKiBDcmVhdGVzIGFuIGVuZ2luZS1hZ25vc3RpYyBXZWIgQXVkaW8gbWFuYWdlciB3aXRoIGF1dG9tYXRpYyBnZXN0dXJlIHVubG9jay4gKi9cbmV4cG9ydCBmdW5jdGlvbiBjcmVhdGVBdWRpbyhvcHRpb25zOiBBdWRpb09wdGlvbnMgPSB7fSk6IEF1ZGlvTWFuYWdlciB7XG4gIGxldCBiZ21Wb2x1bWUgPSBjbGFtcDAxKG9wdGlvbnMuYmdtVm9sdW1lID8/IDAuNSk7XG4gIGxldCBzZnhWb2x1bWUgPSBjbGFtcDAxKG9wdGlvbnMuc2Z4Vm9sdW1lID8/IDAuOCk7XG4gIGxldCBtdXRlZCA9IEJvb2xlYW4ob3B0aW9ucy5tdXRlZCA/PyBmYWxzZSk7XG4gIGNvbnN0IG11dGVTdG9yYWdlS2V5ID0gb3B0aW9ucy5tdXRlU3RvcmFnZUtleTtcbiAgY29uc3QgZGVmYXVsdFNmeE1pbkdhcE1zID0gTWF0aC5tYXgoMCwgb3B0aW9ucy5kZWZhdWx0U2Z4TWluR2FwTXMgPz8gNDApO1xuICBjb25zdCBub3cgPSBvcHRpb25zLm5vdyA/PyAoKCkgPT4gcGVyZm9ybWFuY2Uubm93KCkpO1xuXG4gIGxldCBjdHg6IEF1ZGlvQ29udGV4dCB8IG51bGwgPSBudWxsO1xuICBsZXQgbWFzdGVyR2FpbjogR2Fpbk5vZGUgfCBudWxsID0gbnVsbDtcbiAgbGV0IGJnbUdhaW46IEdhaW5Ob2RlIHwgbnVsbCA9IG51bGw7XG4gIGxldCBzZnhHYWluOiBHYWluTm9kZSB8IG51bGwgPSBudWxsO1xuICBsZXQgZGlzcG9zZWQgPSBmYWxzZTtcbiAgbGV0IG11dGVFeHBsaWNpdGx5U2V0ID0gZmFsc2U7XG5cbiAgY29uc3QgcmF3Qnl0ZXMgPSBuZXcgTWFwPHN0cmluZywgQXJyYXlCdWZmZXI+KCk7XG4gIGNvbnN0IGRlY29kZWQgPSBuZXcgTWFwPHN0cmluZywgQXVkaW9CdWZmZXI+KCk7XG4gIGNvbnN0IHBlbmRpbmdMb2FkcyA9IG5ldyBNYXA8c3RyaW5nLCBQcm9taXNlPHZvaWQ+PigpO1xuICBjb25zdCByZWdpc3RlcmVkS2V5cyA9IG5ldyBTZXQ8c3RyaW5nPigpO1xuICBjb25zdCBwZW5kaW5nRGVjb2RlcyA9IG5ldyBNYXA8c3RyaW5nLCBQcm9taXNlPEF1ZGlvQnVmZmVyIHwgbnVsbD4+KCk7XG4gIGNvbnN0IGxhc3RTZnhBdCA9IG5ldyBNYXA8c3RyaW5nLCBudW1iZXI+KCk7XG5cbiAgbGV0IGN1cnJlbnRCZ206IHtcbiAgICBrZXk6IHN0cmluZztcbiAgICBzb3VyY2U6IEF1ZGlvQnVmZmVyU291cmNlTm9kZTtcbiAgICBnYWluOiBHYWluTm9kZTtcbiAgfSB8IG51bGwgPSBudWxsO1xuICBsZXQgcGVuZGluZ0JnbToge2tleTogc3RyaW5nOyBvcHRzOiBCZ21QbGF5T3B0aW9uc30gfCBudWxsID0gbnVsbDtcbiAgbGV0IGxvYWRpbmdCZ21LZXk6IHN0cmluZyB8IG51bGwgPSBudWxsO1xuICBsZXQgYmdtR2VuZXJhdGlvbiA9IDA7XG5cbiAgaWYgKG11dGVTdG9yYWdlS2V5KSB7XG4gICAgdm9pZCByZWFkU2F2ZWRNdXRlKG11dGVTdG9yYWdlS2V5KS50aGVuKChzYXZlZCkgPT4ge1xuICAgICAgaWYgKCFkaXNwb3NlZCAmJiAhbXV0ZUV4cGxpY2l0bHlTZXQgJiYgc2F2ZWQgIT09IG51bGwpIHtcbiAgICAgICAgbXV0ZWQgPSBzYXZlZDtcbiAgICAgICAgc3luY0dhaW5zKCk7XG4gICAgICB9XG4gICAgfSk7XG4gIH1cblxuICBmdW5jdGlvbiBzeW5jR2FpbnMoKTogdm9pZCB7XG4gICAgaWYgKG1hc3RlckdhaW4pIG1hc3RlckdhaW4uZ2Fpbi52YWx1ZSA9IG11dGVkID8gMCA6IDE7XG4gICAgaWYgKGJnbUdhaW4pIGJnbUdhaW4uZ2Fpbi52YWx1ZSA9IGJnbVZvbHVtZTtcbiAgICBpZiAoc2Z4R2Fpbikgc2Z4R2Fpbi5nYWluLnZhbHVlID0gc2Z4Vm9sdW1lO1xuICB9XG5cbiAgZnVuY3Rpb24gZW5zdXJlQ29udGV4dCgpOiBBdWRpb0NvbnRleHQgfCBudWxsIHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybiBudWxsO1xuICAgIGlmIChjdHgpIHJldHVybiBjdHg7XG4gICAgY29uc3QgY3RvciA9XG4gICAgICBvcHRpb25zLmNyZWF0ZUNvbnRleHQgPz9cbiAgICAgICgoKSA9PiB7XG4gICAgICAgIGNvbnN0IEF1ZGlvQ3R4ID1cbiAgICAgICAgICBnbG9iYWxUaGlzLkF1ZGlvQ29udGV4dCA/P1xuICAgICAgICAgIChnbG9iYWxUaGlzIGFzIHt3ZWJraXRBdWRpb0NvbnRleHQ/OiB0eXBlb2YgQXVkaW9Db250ZXh0fSlcbiAgICAgICAgICAgIC53ZWJraXRBdWRpb0NvbnRleHQ7XG4gICAgICAgIGlmICghQXVkaW9DdHgpIHRocm93IG5ldyBFcnJvcignQXVkaW9Db250ZXh0IHVuYXZhaWxhYmxlJyk7XG4gICAgICAgIHJldHVybiBuZXcgQXVkaW9DdHgoKTtcbiAgICAgIH0pO1xuICAgIHRyeSB7XG4gICAgICBjdHggPSBjdG9yKCk7XG4gICAgICBtYXN0ZXJHYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIGJnbUdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgc2Z4R2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBiZ21HYWluLmNvbm5lY3QobWFzdGVyR2Fpbik7XG4gICAgICBzZnhHYWluLmNvbm5lY3QobWFzdGVyR2Fpbik7XG4gICAgICBtYXN0ZXJHYWluLmNvbm5lY3QoY3R4LmRlc3RpbmF0aW9uKTtcbiAgICAgIHN5bmNHYWlucygpO1xuICAgICAgcmV0dXJuIGN0eDtcbiAgICB9IGNhdGNoIHtcbiAgICAgIGN0eCA9IG51bGw7XG4gICAgICByZXR1cm4gbnVsbDtcbiAgICB9XG4gIH1cblxuICBhc3luYyBmdW5jdGlvbiBmZXRjaEJ5dGVzKHVybDogc3RyaW5nIHwgVVJMKTogUHJvbWlzZTxBcnJheUJ1ZmZlciB8IG51bGw+IHtcbiAgICB0cnkge1xuICAgICAgLy8gUGxhaW4gc3RyaW5nIGZldGNoKCkgd29ya3MgaW5zaWRlIHRoZSBibG9iOiBwcmV2aWV3IGlmcmFtZSBicmlkZ2UuXG4gICAgICBjb25zdCByZXMgPSBhd2FpdCBmZXRjaChTdHJpbmcodXJsKSk7XG4gICAgICBpZiAoIXJlcy5vaykgcmV0dXJuIG51bGw7XG4gICAgICByZXR1cm4gYXdhaXQgcmVzLmFycmF5QnVmZmVyKCk7XG4gICAgfSBjYXRjaCB7XG4gICAgICByZXR1cm4gbnVsbDtcbiAgICB9XG4gIH1cblxuICBhc3luYyBmdW5jdGlvbiByZXNvbHZlQnVmZmVyKGtleU9yVXJsOiBzdHJpbmcpOiBQcm9taXNlPEF1ZGlvQnVmZmVyIHwgbnVsbD4ge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgY29uc3QgY2FjaGVkID0gZGVjb2RlZC5nZXQoa2V5T3JVcmwpO1xuICAgIGlmIChjYWNoZWQpIHJldHVybiBjYWNoZWQ7XG4gICAgY29uc3QgaW5mbGlnaHQgPSBwZW5kaW5nRGVjb2Rlcy5nZXQoa2V5T3JVcmwpO1xuICAgIGlmIChpbmZsaWdodCkgcmV0dXJuIGluZmxpZ2h0O1xuXG4gICAgY29uc3QgdGFzayA9IChhc3luYyAoKSA9PiB7XG4gICAgICB0cnkge1xuICAgICAgICBjb25zdCBwZW5kaW5nTG9hZCA9IHBlbmRpbmdMb2Fkcy5nZXQoa2V5T3JVcmwpO1xuICAgICAgICBpZiAocGVuZGluZ0xvYWQpIHtcbiAgICAgICAgICBhd2FpdCBwZW5kaW5nTG9hZDtcbiAgICAgICAgICBpZiAoZGlzcG9zZWQpIHJldHVybiBudWxsO1xuICAgICAgICAgIGNvbnN0IGFmdGVyTG9hZCA9IGRlY29kZWQuZ2V0KGtleU9yVXJsKTtcbiAgICAgICAgICBpZiAoYWZ0ZXJMb2FkKSByZXR1cm4gYWZ0ZXJMb2FkO1xuICAgICAgICB9XG4gICAgICAgIGNvbnN0IGF1ZGlvQ3R4ID0gZW5zdXJlQ29udGV4dCgpO1xuICAgICAgICBpZiAoIWF1ZGlvQ3R4KSByZXR1cm4gbnVsbDtcbiAgICAgICAgbGV0IGJ5dGVzID0gcmF3Qnl0ZXMuZ2V0KGtleU9yVXJsKTtcbiAgICAgICAgaWYgKCFieXRlcykge1xuICAgICAgICAgIGlmIChyZWdpc3RlcmVkS2V5cy5oYXMoa2V5T3JVcmwpKSByZXR1cm4gbnVsbDtcbiAgICAgICAgICBjb25zdCBmZXRjaGVkID0gYXdhaXQgZmV0Y2hCeXRlcyhrZXlPclVybCk7XG4gICAgICAgICAgaWYgKCFmZXRjaGVkIHx8IGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICAgICAgICBieXRlcyA9IGZldGNoZWQ7XG4gICAgICAgIH1cbiAgICAgICAgLy8gU2xpY2Ugc28gZGVjb2RlQXVkaW9EYXRhIGRldGFjaGluZyB0aGUgYnVmZmVyIGRvZXMgbm90IGNvcnJ1cHQgY2FjaGUuXG4gICAgICAgIGNvbnN0IGJ1ZiA9IGF3YWl0IGF1ZGlvQ3R4LmRlY29kZUF1ZGlvRGF0YShieXRlcy5zbGljZSgwKSk7XG4gICAgICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgICAgIHJhd0J5dGVzLmRlbGV0ZShrZXlPclVybCk7XG4gICAgICAgIGRlY29kZWQuc2V0KGtleU9yVXJsLCBidWYpO1xuICAgICAgICByZXR1cm4gYnVmO1xuICAgICAgfSBjYXRjaCB7XG4gICAgICAgIHJhd0J5dGVzLmRlbGV0ZShrZXlPclVybCk7XG4gICAgICAgIHJldHVybiBudWxsO1xuICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgcGVuZGluZ0RlY29kZXMuZGVsZXRlKGtleU9yVXJsKTtcbiAgICAgIH1cbiAgICB9KSgpO1xuICAgIHBlbmRpbmdEZWNvZGVzLnNldChrZXlPclVybCwgdGFzayk7XG4gICAgcmV0dXJuIHRhc2s7XG4gIH1cblxuICBmdW5jdGlvbiBzdG9wQmdtKGZhZGVNcyA9IDApOiB2b2lkIHtcbiAgICBiZ21HZW5lcmF0aW9uKys7XG4gICAgcGVuZGluZ0JnbSA9IG51bGw7XG4gICAgbG9hZGluZ0JnbUtleSA9IG51bGw7XG4gICAgaWYgKCFjdXJyZW50QmdtKSByZXR1cm47XG4gICAgY29uc3QgYWN0aXZlID0gY3VycmVudEJnbTtcbiAgICBjdXJyZW50QmdtID0gbnVsbDtcbiAgICB0cnkge1xuICAgICAgaWYgKGZhZGVNcyA+IDAgJiYgY3R4ICYmIGFjdGl2ZS5nYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUpIHtcbiAgICAgICAgY29uc3QgdCA9IGN0eC5jdXJyZW50VGltZTtcbiAgICAgICAgYWN0aXZlLmdhaW4uZ2Fpbi5jYW5jZWxTY2hlZHVsZWRWYWx1ZXM/Lih0KTtcbiAgICAgICAgYWN0aXZlLmdhaW4uZ2Fpbi5zZXRWYWx1ZUF0VGltZT8uKGFjdGl2ZS5nYWluLmdhaW4udmFsdWUsIHQpO1xuICAgICAgICBhY3RpdmUuZ2Fpbi5nYWluLmxpbmVhclJhbXBUb1ZhbHVlQXRUaW1lKDAsIHQgKyBmYWRlTXMgLyAxMDAwKTtcbiAgICAgICAgYWN0aXZlLnNvdXJjZS5zdG9wKHQgKyBmYWRlTXMgLyAxMDAwKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGFjdGl2ZS5zb3VyY2Uuc3RvcCgpO1xuICAgICAgfVxuICAgIH0gY2F0Y2gge1xuICAgICAgLy8gU291cmNlIG1heSBhbHJlYWR5IGhhdmUgZW5kZWQuXG4gICAgfVxuICB9XG5cbiAgZnVuY3Rpb24gc3RhcnRCZ21Ob3coa2V5OiBzdHJpbmcsIG9wdHM6IEJnbVBsYXlPcHRpb25zLCBnZW46IG51bWJlcik6IHZvaWQge1xuICAgIGxvYWRpbmdCZ21LZXkgPSBrZXk7XG4gICAgdm9pZCByZXNvbHZlQnVmZmVyKGtleSkudGhlbigoYnVmZmVyKSA9PiB7XG4gICAgICBpZiAoZ2VuID09PSBiZ21HZW5lcmF0aW9uICYmIGxvYWRpbmdCZ21LZXkgPT09IGtleSkge1xuICAgICAgICBsb2FkaW5nQmdtS2V5ID0gbnVsbDtcbiAgICAgIH1cbiAgICAgIGlmIChkaXNwb3NlZCB8fCBnZW4gIT09IGJnbUdlbmVyYXRpb24gfHwgIWJ1ZmZlciB8fCAhY3R4IHx8ICFiZ21HYWluKSB7XG4gICAgICAgIHJldHVybjtcbiAgICAgIH1cbiAgICAgIGlmIChjdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnKSB7XG4gICAgICAgIHBlbmRpbmdCZ20gPSB7a2V5LCBvcHRzfTtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuICAgICAgY29uc3Qgc291cmNlID0gY3R4LmNyZWF0ZUJ1ZmZlclNvdXJjZSgpO1xuICAgICAgY29uc3QgZ2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBjb25zdCB0YXJnZXRWb2wgPSBjbGFtcDAxKG9wdHMudm9sdW1lID8/IDEpO1xuICAgICAgc291cmNlLmJ1ZmZlciA9IGJ1ZmZlcjtcbiAgICAgIHNvdXJjZS5sb29wID0gb3B0cy5sb29wID8/IHRydWU7XG4gICAgICBzb3VyY2UuY29ubmVjdChnYWluKTtcbiAgICAgIGdhaW4uY29ubmVjdChiZ21HYWluKTtcbiAgICAgIGNvbnN0IGZhZGVNcyA9IE1hdGgubWF4KDAsIG9wdHMuZmFkZU1zID8/IDApO1xuICAgICAgaWYgKGZhZGVNcyA+IDAgJiYgZ2Fpbi5nYWluLmxpbmVhclJhbXBUb1ZhbHVlQXRUaW1lKSB7XG4gICAgICAgIGNvbnN0IHQgPSBjdHguY3VycmVudFRpbWU7XG4gICAgICAgIGdhaW4uZ2Fpbi5zZXRWYWx1ZUF0VGltZT8uKDAsIHQpO1xuICAgICAgICBnYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUodGFyZ2V0Vm9sLCB0ICsgZmFkZU1zIC8gMTAwMCk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBnYWluLmdhaW4udmFsdWUgPSB0YXJnZXRWb2w7XG4gICAgICB9XG4gICAgICBzb3VyY2Uub25lbmRlZCA9ICgpID0+IHtcbiAgICAgICAgaWYgKGN1cnJlbnRCZ20/LnNvdXJjZSA9PT0gc291cmNlKSB7XG4gICAgICAgICAgY3VycmVudEJnbSA9IG51bGw7XG4gICAgICAgIH1cbiAgICAgIH07XG4gICAgICBzb3VyY2Uuc3RhcnQoKTtcbiAgICAgIGN1cnJlbnRCZ20gPSB7a2V5LCBzb3VyY2UsIGdhaW59O1xuICAgIH0pO1xuICB9XG5cbiAgZnVuY3Rpb24gcGxheUJnbShrZXlPclVybDogc3RyaW5nLCBvcHRzOiBCZ21QbGF5T3B0aW9ucyA9IHt9KTogdm9pZCB7XG4gICAgaWYgKGRpc3Bvc2VkKSByZXR1cm47XG4gICAgaWYgKGN1cnJlbnRCZ20/LmtleSA9PT0ga2V5T3JVcmwgfHwgbG9hZGluZ0JnbUtleSA9PT0ga2V5T3JVcmwpIHJldHVybjtcbiAgICBzdG9wQmdtKG9wdHMuZmFkZU1zID8/IDApO1xuICAgIGNvbnN0IGdlbiA9ICsrYmdtR2VuZXJhdGlvbjtcbiAgICBjb25zdCBhdWRpb0N0eCA9IGVuc3VyZUNvbnRleHQoKTtcbiAgICBpZiAoIWF1ZGlvQ3R4IHx8IGF1ZGlvQ3R4LnN0YXRlID09PSAnc3VzcGVuZGVkJykge1xuICAgICAgcGVuZGluZ0JnbSA9IHtrZXk6IGtleU9yVXJsLCBvcHRzfTtcbiAgICAgIHJldHVybjtcbiAgICB9XG4gICAgc3RhcnRCZ21Ob3coa2V5T3JVcmwsIG9wdHMsIGdlbik7XG4gIH1cblxuICBhc3luYyBmdW5jdGlvbiB1bmxvY2soKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgaWYgKGRpc3Bvc2VkKSByZXR1cm47XG4gICAgY29uc3QgYXVkaW9DdHggPSBlbnN1cmVDb250ZXh0KCk7XG4gICAgaWYgKCFhdWRpb0N0eCkgcmV0dXJuO1xuICAgIGlmIChhdWRpb0N0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcpIHtcbiAgICAgIHRyeSB7XG4gICAgICAgIGF3YWl0IGF1ZGlvQ3R4LnJlc3VtZSgpO1xuICAgICAgfSBjYXRjaCB7XG4gICAgICAgIHJldHVybjtcbiAgICAgIH1cbiAgICB9XG4gICAgaWYgKGF1ZGlvQ3R4LnN0YXRlID09PSAncnVubmluZycpIHtcbiAgICAgIGFib3J0LmFib3J0KCk7XG4gICAgICBpZiAocGVuZGluZ0JnbSAmJiAhZGlzcG9zZWQpIHtcbiAgICAgICAgY29uc3Qge2tleSwgb3B0c30gPSBwZW5kaW5nQmdtO1xuICAgICAgICBwZW5kaW5nQmdtID0gbnVsbDtcbiAgICAgICAgc3RhcnRCZ21Ob3coa2V5LCBvcHRzLCBiZ21HZW5lcmF0aW9uKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBjb25zdCBhYm9ydCA9IG5ldyBBYm9ydENvbnRyb2xsZXIoKTtcbiAgY29uc3Qgd2luID0gKGdsb2JhbFRoaXMgYXMge3dpbmRvdz86IFdpbmRvd30pLndpbmRvdztcbiAgaWYgKHdpbj8uYWRkRXZlbnRMaXN0ZW5lcikge1xuICAgIGNvbnN0IG9uR2VzdHVyZSA9ICgpID0+IHtcbiAgICAgIHZvaWQgdW5sb2NrKCk7XG4gICAgfTtcbiAgICB3aW4uYWRkRXZlbnRMaXN0ZW5lcigncG9pbnRlcmRvd24nLCBvbkdlc3R1cmUsIHtzaWduYWw6IGFib3J0LnNpZ25hbH0pO1xuICAgIHdpbi5hZGRFdmVudExpc3RlbmVyKCdrZXlkb3duJywgb25HZXN0dXJlLCB7c2lnbmFsOiBhYm9ydC5zaWduYWx9KTtcbiAgfVxuXG4gIHJldHVybiB7XG4gICAgZ2V0IGNvbnRleHQoKSB7XG4gICAgICByZXR1cm4gY3R4O1xuICAgIH0sXG4gICAgZ2V0IGJnbUdhaW4oKSB7XG4gICAgICByZXR1cm4gYmdtR2FpbjtcbiAgICB9LFxuICAgIGdldCBzZnhHYWluKCkge1xuICAgICAgcmV0dXJuIHNmeEdhaW47XG4gICAgfSxcbiAgICB1bmxvY2ssXG4gICAgYXN5bmMgbG9hZCh0cmFja3MpIHtcbiAgICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuIHtsb2FkZWQ6IFtdLCBmYWlsZWQ6IE9iamVjdC5rZXlzKHRyYWNrcyl9O1xuICAgICAgY29uc3QgbG9hZGVkOiBzdHJpbmdbXSA9IFtdO1xuICAgICAgY29uc3QgZmFpbGVkOiBzdHJpbmdbXSA9IFtdO1xuICAgICAgYXdhaXQgUHJvbWlzZS5hbGwoXG4gICAgICAgIE9iamVjdC5lbnRyaWVzKHRyYWNrcykubWFwKChba2V5LCB1cmxdKSA9PiB7XG4gICAgICAgICAgcmVnaXN0ZXJlZEtleXMuYWRkKGtleSk7XG4gICAgICAgICAgY29uc3QgdGFzayA9IChhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICBjb25zdCBieXRlcyA9IGF3YWl0IGZldGNoQnl0ZXModXJsKTtcbiAgICAgICAgICAgIGlmICghYnl0ZXMgfHwgZGlzcG9zZWQpIHtcbiAgICAgICAgICAgICAgZmFpbGVkLnB1c2goa2V5KTtcbiAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgaWYgKGN0eCkge1xuICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgIGNvbnN0IGJ1ZiA9IGF3YWl0IGN0eC5kZWNvZGVBdWRpb0RhdGEoYnl0ZXMuc2xpY2UoMCkpO1xuICAgICAgICAgICAgICAgIGlmIChkaXNwb3NlZCkge1xuICAgICAgICAgICAgICAgICAgZmFpbGVkLnB1c2goa2V5KTtcbiAgICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgZGVjb2RlZC5zZXQoa2V5LCBidWYpO1xuICAgICAgICAgICAgICAgIGxvYWRlZC5wdXNoKGtleSk7XG4gICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICB9IGNhdGNoIHtcbiAgICAgICAgICAgICAgICBmYWlsZWQucHVzaChrZXkpO1xuICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmF3Qnl0ZXMuc2V0KGtleSwgYnl0ZXMpO1xuICAgICAgICAgICAgbG9hZGVkLnB1c2goa2V5KTtcbiAgICAgICAgICB9KSgpO1xuICAgICAgICAgIGNvbnN0IHRyYWNrZWQgPSB0YXNrLmZpbmFsbHkoKCkgPT4ge1xuICAgICAgICAgICAgaWYgKHBlbmRpbmdMb2Fkcy5nZXQoa2V5KSA9PT0gdHJhY2tlZCkge1xuICAgICAgICAgICAgICBwZW5kaW5nTG9hZHMuZGVsZXRlKGtleSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgfSk7XG4gICAgICAgICAgcGVuZGluZ0xvYWRzLnNldChrZXksIHRyYWNrZWQpO1xuICAgICAgICAgIHJldHVybiB0cmFja2VkO1xuICAgICAgICB9KSxcbiAgICAgICk7XG4gICAgICByZXR1cm4ge2xvYWRlZCwgZmFpbGVkfTtcbiAgICB9LFxuICAgIHBsYXlCZ20sXG4gICAgc3RvcEJnbSxcbiAgICBwbGF5U2Z4KGtleU9yVXJsLCBvcHRzID0ge30pIHtcbiAgICAgIGlmIChkaXNwb3NlZCB8fCBtdXRlZCkgcmV0dXJuO1xuICAgICAgY29uc3QgYXVkaW9DdHggPSBlbnN1cmVDb250ZXh0KCk7XG4gICAgICBpZiAoIWF1ZGlvQ3R4IHx8IGF1ZGlvQ3R4LnN0YXRlID09PSAnc3VzcGVuZGVkJyB8fCAhc2Z4R2FpbikgcmV0dXJuO1xuICAgICAgY29uc3QgbWluR2FwID0gb3B0cy5taW5HYXBNcyA/PyBkZWZhdWx0U2Z4TWluR2FwTXM7XG4gICAgICBjb25zdCB0ID0gbm93KCk7XG4gICAgICBjb25zdCBwcmV2ID0gbGFzdFNmeEF0LmdldChrZXlPclVybCk7XG4gICAgICBpZiAobWluR2FwID4gMCAmJiBwcmV2ICE9PSB1bmRlZmluZWQgJiYgdCAtIHByZXYgPCBtaW5HYXApIHJldHVybjtcbiAgICAgIGxhc3RTZnhBdC5zZXQoa2V5T3JVcmwsIHQpO1xuXG4gICAgICB2b2lkIHJlc29sdmVCdWZmZXIoa2V5T3JVcmwpLnRoZW4oKGJ1ZmZlcikgPT4ge1xuICAgICAgICBpZiAoZGlzcG9zZWQgfHwgbXV0ZWQgfHwgIWJ1ZmZlciB8fCAhY3R4IHx8ICFzZnhHYWluKSByZXR1cm47XG4gICAgICAgIGNvbnN0IHNvdXJjZSA9IGN0eC5jcmVhdGVCdWZmZXJTb3VyY2UoKTtcbiAgICAgICAgY29uc3QgZ2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICAgIHNvdXJjZS5idWZmZXIgPSBidWZmZXI7XG4gICAgICAgIGNvbnN0IGJhc2VSYXRlID0gb3B0cy5yYXRlID8/IDE7XG4gICAgICAgIGNvbnN0IGppdHRlciA9IG9wdHMuaml0dGVyID8/IDA7XG4gICAgICAgIGlmIChzb3VyY2UucGxheWJhY2tSYXRlKSB7XG4gICAgICAgICAgc291cmNlLnBsYXliYWNrUmF0ZS52YWx1ZSA9XG4gICAgICAgICAgICBqaXR0ZXIgPiAwXG4gICAgICAgICAgICAgID8gTWF0aC5tYXgoMC4yNSwgYmFzZVJhdGUgKyAoTWF0aC5yYW5kb20oKSAqIDIgLSAxKSAqIGppdHRlcilcbiAgICAgICAgICAgICAgOiBiYXNlUmF0ZTtcbiAgICAgICAgfVxuICAgICAgICBnYWluLmdhaW4udmFsdWUgPSBjbGFtcDAxKG9wdHMudm9sdW1lID8/IDEpO1xuICAgICAgICBzb3VyY2UuY29ubmVjdChnYWluKTtcbiAgICAgICAgZ2Fpbi5jb25uZWN0KHNmeEdhaW4pO1xuICAgICAgICBzb3VyY2Uuc3RhcnQoKTtcbiAgICAgIH0pO1xuICAgIH0sXG4gICAgc2V0TXV0ZWQobmV4dCkge1xuICAgICAgbXV0ZUV4cGxpY2l0bHlTZXQgPSB0cnVlO1xuICAgICAgbXV0ZWQgPSBCb29sZWFuKG5leHQpO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgICBpZiAobXV0ZVN0b3JhZ2VLZXkpIHdyaXRlU2F2ZWRNdXRlKG11dGVTdG9yYWdlS2V5LCBtdXRlZCk7XG4gICAgfSxcbiAgICB0b2dnbGVNdXRlKCkge1xuICAgICAgbXV0ZUV4cGxpY2l0bHlTZXQgPSB0cnVlO1xuICAgICAgbXV0ZWQgPSAhbXV0ZWQ7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICAgIGlmIChtdXRlU3RvcmFnZUtleSkgd3JpdGVTYXZlZE11dGUobXV0ZVN0b3JhZ2VLZXksIG11dGVkKTtcbiAgICAgIHJldHVybiBtdXRlZDtcbiAgICB9LFxuICAgIGlzTXV0ZWQ6ICgpID0+IG11dGVkLFxuICAgIHNldEJnbVZvbHVtZSh2b2x1bWUpIHtcbiAgICAgIGJnbVZvbHVtZSA9IGNsYW1wMDEodm9sdW1lKTtcbiAgICAgIHN5bmNHYWlucygpO1xuICAgIH0sXG4gICAgc2V0U2Z4Vm9sdW1lKHZvbHVtZSkge1xuICAgICAgc2Z4Vm9sdW1lID0gY2xhbXAwMSh2b2x1bWUpO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgfSxcbiAgICBkaXNwb3NlKCkge1xuICAgICAgZGlzcG9zZWQgPSB0cnVlO1xuICAgICAgc3RvcEJnbSgpO1xuICAgICAgYWJvcnQuYWJvcnQoKTtcbiAgICAgIGNvbnN0IHRvQ2xvc2UgPSBjdHg7XG4gICAgICBjdHggPSBudWxsO1xuICAgICAgbWFzdGVyR2FpbiA9IG51bGw7XG4gICAgICBiZ21HYWluID0gbnVsbDtcbiAgICAgIHNmeEdhaW4gPSBudWxsO1xuICAgICAgdm9pZCB0b0Nsb3NlPy5jbG9zZT8uKCkuY2F0Y2goKCkgPT4ge30pO1xuICAgIH0sXG4gIH07XG59XG4iXSwKICAibWFwcGluZ3MiOiAiOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUFBO0FBQUE7QUFBQSxhQUFPLFVBQVUsV0FBVztBQUFBO0FBQUE7OztBQ0E1QixNQUFBQSxpQkFBbUI7OztBQ0FuQixzQkFBbUI7OztBQzREbkIsTUFBTSwwQkFBMEI7QUFHaEMsTUFBTSxtQkFBbUIsb0JBQUksUUFBMkI7QUFFeEQsV0FBUyxnQkFBOEM7QUFDckQsV0FBUSxXQUErQztBQUFBLEVBQ3pEO0FBRUEsV0FBUyxnQkFDUCxTQUNBLElBQ1k7QUFDWixRQUFJLGlCQUFpQixJQUFJLE9BQU8sR0FBRztBQUNqQyxhQUFPLFFBQVEsT0FBTyxJQUFJLE1BQU0sd0JBQXdCLENBQUM7QUFBQSxJQUMzRDtBQUNBLFdBQU8sSUFBSSxRQUFXLENBQUMsU0FBUyxXQUFXO0FBQ3pDLFVBQUksVUFBVTtBQUNkLFlBQU0sUUFBUSxXQUFXLE1BQU07QUFDN0IsWUFBSSxRQUFTO0FBQ2Isa0JBQVU7QUFDVix5QkFBaUIsSUFBSSxPQUFPO0FBQzVCLGdCQUFRO0FBQUEsVUFDTjtBQUFBLFFBQ0Y7QUFDQSxlQUFPLElBQUksTUFBTSx3QkFBd0Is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QUFNLEtBQUssTUFBTSxLQUFLLElBQUk7QUFBQSxRQUM1QjtBQUFBLE1BQ0Y7QUFBQSxJQUNGO0FBQUEsSUFFUSxrQkFBd0I7QUFDOUIsVUFBSSxPQUFPLE1BQU07QUFDZixlQUFPLEtBQUssUUFBUSxLQUFLLGNBQWM7QUFBQSxNQUN6QztBQUFBLElBQ0Y7QUFBQSxJQUVRLHVCQUE2QjtBQUNuQyxhQUFPLE9BQU87QUFBQSxRQUNaLE9BQU8sS0FBSyxjQUFjO0FBQUEsUUFDMUIsS0FBSyxDQUFDLFlBQW9CO0FBQ3hCLGdCQUFNLFFBQVEsS0FBSyxJQUFJLEdBQUcsS0FBSyxNQUFNLFVBQVUsRUFBRSxDQUFDO0FBQ2xELGdCQUFNLFNBQVMsVUFBVTtBQUN6QixtQkFBUyxJQUFJLEdBQUcsSUFBSSxPQUFPLEtBQUs7QUFDOUIsaUJBQUssZUFBZSxNQUFNO0FBQUEsVUFDNUI7QUFBQSxRQUNGO0FBQUEsUUFDQSxPQUFPLE1BQU07QUFDWCxlQUFLLFdBQVc7QUFBQSxRQUNsQjtBQUFBLFFBQ0EsUUFBUSxNQUFNO0FBQ1osZUFBSyxXQUFXO0FBQUEsUUFDbEI7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLEVBQ0Y7OztBRHQwQkEsaUJBQWUsT0FBc0I7QUFDbkMsUUFBSSxTQUFTLFNBQVMsU0FBUyxNQUFNLE9BQU87QUFDMUMsVUFBSTtBQUNGLGNBQU0sU0FBUyxNQUFNO0FBQUEsTUFDdkIsUUFBUTtBQUFBLE1BRVI7QUFBQSxJQUNGO0FBRUEsVUFBTSxZQUFZLFNBQVMsZUFBZSxXQUFXO0FBQ3JELFFBQUksQ0FBQyxVQUFXO0FBRWhCLFVBQU0sT0FBTyxJQUFJLGVBQUFDLFFBQU8sS0FBSztBQUFBLE1BQzNCLE1BQU0sZUFBQUEsUUFBTztBQUFBLE1BQ2IsUUFBUTtBQUFBLE1BQ1IsT0FBTyxPQUFPO0FBQUEsTUFDZCxRQUFRLE9BQU87QUFBQSxNQUNmLGlCQUFpQjtBQUFBLE1BQ2pCLFVBQVU7QUFBQSxNQUNWLFdBQVc7QUFBQSxNQUNYLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxRQUNMLE1BQU0sZUFBQUEsUUFBTyxNQUFNO0FBQUEsUUFDbkIsWUFBWSxlQUFBQSxRQUFPLE1BQU07QUFBQSxNQUMzQjtBQUFBLE1BQ0EsT0FBTyxDQUFDLFVBQVU7QUFBQSxJQUNwQixDQUFDO0FBR0QsU0FBSyxRQUFRLGlCQUFpQixvQkFBb0IsQ0FBQyxNQUFNO0FBQ3ZELFFBQUUsZUFBZTtBQUFBLElBQ25CLENBQUM7QUFBQSxFQUNIO0FBRUEsT0FBSyxLQUFLOyIsCiAgIm5hbWVzIjogWyJpbXBvcnRfcGhhc2VyIiwgIlBoYXNlciIsICJQaGFzZXIiXQp9Cg==
