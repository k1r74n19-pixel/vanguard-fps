import * as THREE from 'three';
import { createTextureBank } from './textures.js';
import { sound } from './audio.js';
import { buildMapScene, getMapConfig } from './maps.js';
import { WEAPON_LIST, WEAPONS, buildViewmodel } from './weapons.js';
import { createSoldierMesh } from './characters.js';
import {
  PLAYER_RADIUS, STAND_HEIGHT, CROUCH_HEIGHT, EYE_STAND, EYE_CROUCH, JUMP_VEL,
  moveAndSlide, raycastWorld, raycastPlayer,
} from './physics.js';
import { BotBrain, BOT_NAMES } from './ai.js';

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class VanguardGame {
  constructor(canvas, radarCanvas, callbacks = {}) {
    this.canvas = canvas;
    this.radarCanvas = radarCanvas;
    this.radarCtx = radarCanvas ? radarCanvas.getContext('2d') : null;
    this.cb = callbacks; // onHud, onKillFeed, onHitmarker, onDamageDir, onMatchEnd, onPointerLock, onScope

    // Renderer tuned for crisp visuals + solid mobile WebView 60fps
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 220);
    this.scene.add(this.camera);

    // Viewmodel camera layer attached directly to camera
    this.viewmodelAnchor = new THREE.Group();
    this.camera.add(this.viewmodelAnchor);
    this.muzzleLight = new THREE.PointLight(0xffb84d, 0, 10);
    this.muzzleLight.position.set(0.15, -0.05, -0.6);
    this.camera.add(this.muzzleLight);

    this.texBank = createTextureBank();
    this.viewmodels = {};
    for (const id of WEAPON_LIST) {
      const vm = buildViewmodel(id, this.texBank.muzzleFlash);
      vm.visible = false;
      this.viewmodelAnchor.add(vm);
      this.viewmodels[id] = vm;
    }

    // Active scene state
    this.mapId = 'outpost';
    this.mapCfg = null;
    this.mapGroup = null;
    this.colliders = [];
    this.pickups = [];

    // Transient FX
    this.tracers = [];
    this.sparks = [];
    this.sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);

    // Entities
    this.mode = 'ffa'; // 'ffa' | 'tdm'
    this.difficulty = 'veteran';
    this.targetKills = 15;
    this.isMultiplayer = false;
    this.isMpHost = false;
    this.net = null;

    this.bots = []; // BotBrain[]
    this.botMeshes = new Map();
    this.remotes = new Map(); // id -> remote player state + mesh

    // Local player state
    this.phase = 'menu'; // 'menu' | 'playing' | 'paused' | 'ended'
    this.player = {
      id: 'local',
      name: 'VANGUARD',
      team: 'blue',
      pos: { x: 0, y: 0, z: 0 },
      vel: { x: 0, y: 0, z: 0 },
      yaw: 0,
      pitch: 0,
      hp: 100,
      maxHp: 100,
      alive: true,
      respawnTimer: 0,
      kills: 0,
      deaths: 0,
      weaponIdx: 0,
      ammo: {},
      reserve: {},
      reloading: false,
      reloadProgress: 0,
      reloadTimer: 0,
      fireCooldown: 0,
      isCrouching: false,
      isSprinting: false,
      onGround: true,
      ads: false,
      eyeHeight: EYE_STAND,
      recoilPitch: 0,
      recoilYaw: 0,
      vmFlash: 0,
      bobTime: 0,
      stepTimer: 0,
      lastFireTime: 0,
      spawnInvulnTimer: 0,
    };
    this._resetWeapons();

    // Input state
    this.keys = new Set();
    this.mouseDown = false;
    this.touchMove = { x: 0, y: 0, active: false };
    this.touchFiring = false;
    this.touchAds = false;
    this.touchCrouch = false;
    this.pointerLocked = false;
    this.sensitivity = 1.0;
    this.autoFire = false;
    this.touchControlsForced = null;

    // Timers
    this.matchTimeLeft = 300;
    this.teamScores = { blue: 0, orange: 0 };
    this.menuAngle = 0;
    this.hudTimer = 0;
    this.netStateTimer = 0;
    this.botNetTimer = 0;
    this.lastFrameTime = performance.now();
    this.rafId = 0;
    this.disposed = false;
    this.muzzleFlashLightTimer = 0;
    this.hitShake = 0;
    this.spawnCounter = 0;

    // Bind handlers
    this._onResize = () => this.resize();
    this._onKeyDown = (e) => this._handleKey(e, true);
    this._onKeyUp = (e) => this._handleKey(e, false);
    this._onMouseMove = (e) => this._handleMouseMove(e);
    this._onMouseDown = (e) => this._handleMouseBtn(e, true);
    this._onMouseUp = (e) => this._handleMouseBtn(e, false);
    this._onWheel = (e) => this._handleWheel(e);
    this._onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      if (this.cb.onPointerLock) this.cb.onPointerLock(this.pointerLocked);
    };
    this._onContext = (e) => { if (this.phase === 'playing') e.preventDefault(); };

    window.addEventListener('resize', this._onResize);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    canvas.addEventListener('contextmenu', this._onContext);

    // Load default map immediately for lush live menu backdrop
    this.loadMap('outpost');
    this._spawnMenuPreviewBots();
    this._loop(performance.now());
  }

  _resetWeapons() {
    for (const id of WEAPON_LIST) {
      this.player.ammo[id] = WEAPONS[id].magSize;
      this.player.reserve[id] = WEAPONS[id].reserveMax;
    }
    this.player.reloading = false;
    this.player.reloadTimer = 0;
    this.player.reloadProgress = 0;
    this.player.fireCooldown = 0;
  }

  get currentWeapon() {
    return WEAPONS[WEAPON_LIST[this.player.weaponIdx]] || WEAPONS.vx47;
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _disposeObject(root, disposeTextures = false) {
    if (!root) return;
    const sharedFlash = this.texBank ? this.texBank.muzzleFlash : null;
    const mats = new Set();
    root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => mats.add(m));
        else mats.add(obj.material);
      }
    });
    for (const m of mats) {
      if (disposeTextures && m.map && m.map !== sharedFlash) {
        m.map.dispose();
      }
      m.dispose();
    }
  }

  loadMap(mapId) {
    this.mapId = mapId;
    if (this.mapGroup) {
      this.scene.remove(this.mapGroup);
      this._disposeObject(this.mapGroup, true);
      this.mapGroup = null;
    }
    this._clearEntities();
    this._clearFx();

    this.mapCfg = getMapConfig(mapId);
    const built = buildMapScene(this.scene, this.mapCfg, this.texBank);
    this.mapGroup = built.group;
    this.colliders = built.colliders;
    this.pickups = built.pickupMeshes;
  }

  _clearEntities() {
    for (const m of this.botMeshes.values()) {
      this.scene.remove(m);
      this._disposeObject(m, true);
    }
    this.botMeshes.clear();
    this.bots = [];

    for (const r of this.remotes.values()) {
      if (r.mesh) {
        this.scene.remove(r.mesh);
        this._disposeObject(r.mesh, true);
      }
    }
    this.remotes.clear();
  }

  _clearFx() {
    for (const t of this.tracers) {
      this.scene.remove(t.mesh);
      t.mesh.geometry.dispose();
      t.mat.dispose();
    }
    this.tracers = [];
    for (const s of this.sparks) {
      this.scene.remove(s.mesh);
      s.mesh.material.dispose();
    }
    this.sparks = [];
  }

  _spawnMenuPreviewBots() {
    const previewCount = 4;
    for (let i = 0; i < previewCount; i++) {
      const team = i % 2 === 0 ? 'blue' : 'orange';
      const bot = new BotBrain(`preview_${i}`, BOT_NAMES[i], team, 'vx47', 'recruit');
      const sp = this._pickSpawn(team);
      bot.respawn(sp);
      const mesh = createSoldierMesh(bot.name, bot.team, this.texBank.muzzleFlash, true);
      mesh.position.set(bot.pos.x, bot.pos.y, bot.pos.z);
      this.scene.add(mesh);
      this.bots.push(bot);
      this.botMeshes.set(bot.id, mesh);
    }
  }

  _pickSpawn(team) {
    const cfg = this.mapCfg;
    const pool = this.mode === 'tdm'
      ? (cfg.spawns[team] || cfg.spawns.ffa)
      : cfg.spawns.ffa;
    // Choose spawn farthest from living enemies to prevent spawn-camping
    let best = pool[this.spawnCounter % pool.length];
    this.spawnCounter++;
    let bestScore = -1;
    for (const sp of pool) {
      let minDist = 999;
      if (this.phase === 'playing' && this.player.alive && (this.mode !== 'tdm' || this.player.team !== team)) {
        minDist = Math.min(minDist, Math.hypot(this.player.pos.x - sp.x, this.player.pos.z - sp.z));
      }
      for (const b of this.bots) {
        if (!b.alive) continue;
        if (this.mode === 'tdm' && b.team === team) continue;
        minDist = Math.min(minDist, Math.hypot(b.pos.x - sp.x, b.pos.z - sp.z));
      }
      for (const r of this.remotes.values()) {
        if (!r.alive) continue;
        if (this.mode === 'tdm' && r.team === team) continue;
        minDist = Math.min(minDist, Math.hypot(r.pos.x - sp.x, r.pos.z - sp.z));
      }
      const jitter = Math.random() * 2.5;
      if (minDist + jitter > bestScore) {
        bestScore = minDist + jitter;
        best = sp;
      }
    }
    return best;
  }

  startOfflineMatch(opts = {}) {
    sound.unlock();
    this.isMultiplayer = false;
    this.isMpHost = false;
    this.net = null;
    this.mode = opts.mode || 'ffa';
    this.difficulty = opts.difficulty || 'veteran';
    this.targetKills = Number(opts.targetKills) || 15;
    this.player.name = (opts.playerName || 'VANGUARD').toUpperCase().slice(0, 14);
    this.player.team = opts.team || 'blue';
    this.player.id = 'local';
    this.player.weaponIdx = Math.max(0, WEAPON_LIST.indexOf(opts.weapon || 'vx47'));

    this.loadMap(opts.mapId || 'outpost');
    this._resetMatchCounters();
    this._respawnLocal();

    // Spawn smart AI bots
    const botCount = Math.max(1, Math.min(7, Number(opts.botCount) || 5));
    for (let i = 0; i < botCount; i++) {
      let team;
      if (this.mode === 'tdm') {
        // Fill teams evenly balancing player's side
        const blueCount = this.bots.filter(b => b.team === 'blue').length + (this.player.team === 'blue' ? 1 : 0);
        const orangeCount = this.bots.filter(b => b.team === 'orange').length + (this.player.team === 'orange' ? 1 : 0);
        team = blueCount <= orangeCount ? 'blue' : 'orange';
      } else {
        team = 'orange';
      }
      const wId = WEAPON_LIST[i % 3]; // Rifles, SMGs, Marksman variety!
      const bot = new BotBrain(`bot_${i}`, BOT_NAMES[i % BOT_NAMES.length], team, wId, this.difficulty);
      bot.respawn(this._pickSpawn(team));
      const mesh = createSoldierMesh(bot.name, bot.team, this.texBank.muzzleFlash, this.mode !== 'tdm' || bot.team !== this.player.team);
      this.scene.add(mesh);
      this.bots.push(bot);
      this.botMeshes.set(bot.id, mesh);
    }

    this.phase = 'playing';
    this._selectViewmodel(this.currentWeapon.id);
    this._emitHud();
  }

  startMultiplayerMatch(netClient, matchInfo) {
    sound.unlock();
    this.isMultiplayer = true;
    this.net = netClient;
    this.isMpHost = Boolean(netClient.isHost);
    this.mode = matchInfo.mode || 'ffa';
    this.difficulty = matchInfo.difficulty || 'veteran';
    this.targetKills = Number(matchInfo.targetKills) || 15;
    this.player.id = netClient.playerId;

    const myEntry = (matchInfo.players || []).find(p => p.id === this.player.id);
    if (myEntry) {
      this.player.name = myEntry.name;
      this.player.team = myEntry.team || 'blue';
    }
    this.player.weaponIdx = Math.max(0, WEAPON_LIST.indexOf(matchInfo.weapon || 'vx47'));

    this.loadMap(matchInfo.mapId || 'outpost');
    this._resetMatchCounters();
    this._respawnLocal();

    // Create remote player meshes
    for (const p of matchInfo.players || []) {
      if (p.id === this.player.id) continue;
      this._ensureRemotePlayer(p.id, p.name, p.team || 'orange');
    }

    // Bots in multiplayer: host runs AI simulation, clients mirror via bot_batch
    const botCount = Math.max(0, Math.min(6, Number(matchInfo.botCount) || 0));
    for (let i = 0; i < botCount; i++) {
      let team = 'orange';
      if (this.mode === 'tdm') {
        const blue = (matchInfo.players || []).filter(p => p.team === 'blue').length + this.bots.filter(b => b.team === 'blue').length;
        const orange = (matchInfo.players || []).filter(p => p.team === 'orange').length + this.bots.filter(b => b.team === 'orange').length;
        team = blue <= orange ? 'blue' : 'orange';
      }
      const wId = WEAPON_LIST[i % 3];
      const bot = new BotBrain(`bot_${i}`, BOT_NAMES[i % BOT_NAMES.length], team, wId, this.difficulty);
      bot.respawn(this._pickSpawn(team));
      const mesh = createSoldierMesh(bot.name, bot.team, this.texBank.muzzleFlash, this.mode !== 'tdm' || bot.team !== this.player.team);
      this.scene.add(mesh);
      this.bots.push(bot);
      this.botMeshes.set(bot.id, mesh);
    }

    this.phase = 'playing';
    this._selectViewmodel(this.currentWeapon.id);
    this._emitHud();
  }

  _resetMatchCounters() {
    this.teamScores = { blue: 0, orange: 0 };
    this.matchTimeLeft = 300;
    this.player.kills = 0;
    this.player.deaths = 0;
    this.keys.clear();
    this.mouseDown = false;
    this.touchFiring = false;
    this.touchAds = false;
    this.touchCrouch = false;
  }

  _respawnLocal() {
    const sp = this._pickSpawn(this.player.team);
    this.player.pos.x = sp.x;
    this.player.pos.y = sp.y || 0;
    this.player.pos.z = sp.z;
    this.player.vel.x = 0;
    this.player.vel.y = 0;
    this.player.vel.z = 0;
    this.player.yaw = sp.yaw || 0;
    this.player.pitch = 0;
    this.player.hp = this.player.maxHp;
    this.player.alive = true;
    this.player.respawnTimer = 0;
    this.player.spawnInvulnTimer = 1.6;
    this.player.ads = false;
    this.player.recoilPitch = 0;
    this.player.recoilYaw = 0;
    this._resetWeapons();
    if (this.cb.onScope) this.cb.onScope(false);
  }

  _ensureRemotePlayer(id, name, team) {
    if (this.remotes.has(id)) return this.remotes.get(id);
    const mesh = createSoldierMesh(name, team, this.texBank.muzzleFlash, this.mode !== 'tdm' || team !== this.player.team);
    this.scene.add(mesh);
    const r = {
      id,
      name: name || 'PLAYER',
      team: team || 'orange',
      pos: { x: 0, y: 0, z: 0 },
      targetPos: { x: 0, y: 0, z: 0 },
      yaw: 0,
      targetYaw: 0,
      pitch: 0,
      hp: 100,
      maxHp: 100,
      alive: true,
      isCrouching: false,
      weaponId: 'vx47',
      kills: 0,
      deaths: 0,
      speed: 0,
      lastFireTime: 0,
      mesh,
    };
    this.remotes.set(id, r);
    return r;
  }

  // Called by app.js when WebSocket messages arrive during an active match
  handleNetEvent(msg) {
    if (!this.isMultiplayer) return;

    if (msg.type === 'player_state' && msg.id && msg.id !== this.player.id) {
      const r = this._ensureRemotePlayer(msg.id, msg.name, msg.team);
      r.targetPos.x = msg.x;
      r.targetPos.y = msg.y;
      r.targetPos.z = msg.z;
      r.targetYaw = msg.yaw;
      r.pitch = msg.pitch || 0;
      r.isCrouching = Boolean(msg.crouch);
      r.alive = msg.alive !== false;
      r.hp = msg.hp ?? r.hp;
      r.weaponId = msg.w || r.weaponId;
      if (msg.team) r.team = msg.team;
      if (msg.kills !== undefined) r.kills = msg.kills;
      if (msg.deaths !== undefined) r.deaths = msg.deaths;
      if (Math.hypot(r.pos.x - r.targetPos.x, r.pos.z - r.targetPos.z) > 10) {
        r.pos.x = r.targetPos.x;
        r.pos.y = r.targetPos.y;
        r.pos.z = r.targetPos.z;
      }
    } else if (msg.type === 'player_left' && msg.id) {
      const r = this.remotes.get(msg.id);
      if (r) {
        this.scene.remove(r.mesh);
        this.remotes.delete(msg.id);
      }
    } else if (msg.type === 'shot' && msg.id !== this.player.id) {
      const dist = Math.hypot(msg.ox - this.player.pos.x, msg.oz - this.player.pos.z);
      sound.playGunshot(msg.w || 'vx47', dist);
      this._spawnTracer(
        { x: msg.ox, y: msg.oy, z: msg.oz },
        { x: msg.tx, y: msg.ty, z: msg.tz },
        msg.team === 'blue' ? 0x7dd3fc : 0xfdba74
      );
      const r = this.remotes.get(msg.id);
      if (r && r.mesh) r.mesh.userData.triggerFlash();
      if (r) {
        r.lastFireTime = performance.now();
      } else if (typeof msg.id === 'string' && msg.id.startsWith('bot_')) {
        const bm = this.botMeshes.get(msg.id);
        if (bm) bm.userData.triggerFlash();
        const bot = this.bots.find(b => b.id === msg.id);
        if (bot) bot.lastFireTime = performance.now();
      }
    } else if (msg.type === 'hit') {
      if (msg.targetId === this.player.id && this.player.alive) {
        this._damageLocalPlayer(msg.damage, msg.attackerId, msg.attackerName, msg.attackerTeam, { x: msg.ax, y: msg.ay, z: msg.az }, msg.weaponId, msg.headshot);
      } else if (typeof msg.targetId === 'string' && msg.targetId.startsWith('bot_') && this.isMpHost) {
        const bot = this.bots.find(b => b.id === msg.targetId);
        if (bot && bot.alive) {
          this._damageBot(bot, msg.damage, msg.attackerId, msg.attackerName, msg.attackerTeam, { x: msg.ax, y: msg.ay, z: msg.az }, msg.weaponId, msg.headshot);
        }
      }
    } else if (msg.type === 'kill') {
      if (this.cb.onKillFeed) this.cb.onKillFeed(msg);
      if (msg.killerTeam && this.mode === 'tdm') {
        this.teamScores[msg.killerTeam] = (this.teamScores[msg.killerTeam] || 0) + 1;
      }
      if (msg.killerId === this.player.id) {
        this.player.kills++;
        sound.playHitmarker(msg.headshot, true);
      }
      const r = this.remotes.get(msg.killerId);
      if (r) r.kills++;
      const v = this.remotes.get(msg.victimId);
      if (v) { v.deaths++; v.alive = false; }
      const b = this.bots.find(x => x.id === msg.victimId);
      if (b && !this.isMpHost) { b.alive = false; }
      this._checkWinCondition();
    } else if (msg.type === 'bot_batch' && !this.isMpHost && Array.isArray(msg.bots)) {
      for (const bd of msg.bots) {
        let bot = this.bots.find(b => b.id === bd.id);
        if (!bot) {
          bot = new BotBrain(bd.id, bd.n, bd.t, bd.w, this.difficulty);
          const mesh = createSoldierMesh(bot.name, bot.team, this.texBank.muzzleFlash, this.mode !== 'tdm' || bot.team !== this.player.team);
          this.scene.add(mesh);
          this.bots.push(bot);
          this.botMeshes.set(bot.id, mesh);
        }
        bot.pos.x = bd.x; bot.pos.y = bd.y; bot.pos.z = bd.z;
        bot.yaw = bd.yaw; bot.pitch = bd.p || 0;
        bot.hp = bd.hp; bot.alive = bd.a;
        bot.kills = bd.k || 0; bot.deaths = bd.d || 0;
        bot.team = bd.t;
      }
    } else if (msg.type === 'pickup' && msg.pickupId) {
      const p = this.pickups.find(x => x.id === msg.pickupId);
      if (p) {
        p.active = false;
        p.respawnAt = performance.now() + 14000;
        p.mesh.visible = false;
      }
    } else if (msg.type === 'match_end') {
      this._endMatch(msg.winner, msg.winnerId || null);
    } else if (msg.type === 'room_state' && msg.hostId) {
      this.isMpHost = msg.hostId === this.player.id;
    }
  }

  clearInputs() {
    this.keys.clear();
    this.mouseDown = false;
    this.touchFiring = false;
    this.touchMove.x = 0;
    this.touchMove.y = 0;
    this.touchMove.active = false;
    this.touchAds = false;
    this.player.ads = false;
    if (this.cb.onScope) this.cb.onScope(false);
  }

  setPaused(paused) {
    if (this.phase === 'menu' || this.phase === 'ended') return;
    this.phase = paused ? 'paused' : 'playing';
    if (paused) {
      this.clearInputs();
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    }
  }

  returnToMenu() {
    this.phase = 'menu';
    this.isMultiplayer = false;
    this.net = null;
    this.clearInputs();
    this.touchCrouch = false;
    if (document.pointerLockElement) document.exitPointerLock();
    this.viewmodelAnchor.visible = false;
    if (this.cb.onScope) this.cb.onScope(false);
    this._clearEntities();
    this._clearFx();
    this._spawnMenuPreviewBots();
  }

  requestPointerLock() {
    if (this.phase !== 'playing') return;
    sound.unlock();
    if (this.canvas.requestPointerLock) {
      try {
        this.canvas.requestPointerLock();
      } catch {}
    }
  }

  // Mobile Touch Controls API
  setTouchMove(x, y) {
    this.touchMove.x = Math.max(-1, Math.min(1, x));
    this.touchMove.y = Math.max(-1, Math.min(1, y));
    this.touchMove.active = Math.hypot(x, y) > 0.08;
  }

  addLookDelta(dx, dy) {
    if (this.phase !== 'playing' || !this.player.alive) return;
    const fovScale = this.player.ads ? (this.currentWeapon.scoped ? 0.30 : 0.55) : 1.0;
    const sens = 0.0042 * this.sensitivity * fovScale;
    this.player.yaw -= dx * sens;
    this.player.pitch = Math.max(-1.42, Math.min(1.42, this.player.pitch - dy * sens));
  }

  setTouchFire(active) {
    sound.unlock();
    this.touchFiring = Boolean(active);
    if (active && !this.currentWeapon.auto) {
      this._tryFireLocal();
    }
  }

  toggleAds() {
    this.touchAds = !this.touchAds;
    this.player.ads = this.touchAds;
    if (this.cb.onScope) this.cb.onScope(this.player.ads && Boolean(this.currentWeapon.scoped));
  }

  toggleCrouch() {
    this.touchCrouch = !this.touchCrouch;
  }

  triggerJump() {
    if (this.phase === 'playing' && this.player.alive && this.player.onGround) {
      this.player.vel.y = JUMP_VEL;
      this.player.onGround = false;
    }
  }

  triggerReload() {
    if (this.phase !== 'playing' || !this.player.alive) return;
    const w = this.currentWeapon;
    if (this.player.reloading) return;
    if (this.player.ammo[w.id] >= w.magSize || this.player.reserve[w.id] <= 0) return;
    this.player.reloading = true;
    this.player.reloadTimer = w.reloadSec;
    this.player.reloadProgress = 0;
    this.player.ads = false;
    this.touchAds = false;
    if (this.cb.onScope) this.cb.onScope(false);
    sound.playReloadStep('out');
  }

  cycleWeapon(dir = 1) {
    const next = (this.player.weaponIdx + dir + WEAPON_LIST.length) % WEAPON_LIST.length;
    this.selectWeaponByIndex(next);
  }

  selectWeaponByIndex(idx) {
    if (idx < 0 || idx >= WEAPON_LIST.length || idx === this.player.weaponIdx) return;
    this.player.weaponIdx = idx;
    this.player.reloading = false;
    this.player.reloadTimer = 0;
    this.player.reloadProgress = 0;
    this.player.ads = false;
    this.touchAds = false;
    this.player.fireCooldown = 0.22;
    this._selectViewmodel(WEAPON_LIST[idx]);
    if (this.cb.onScope) this.cb.onScope(false);
    sound.playSwitch();
  }

  _selectViewmodel(id) {
    this.viewmodelAnchor.visible = this.phase === 'playing';
    for (const k of WEAPON_LIST) {
      this.viewmodels[k].visible = k === id;
    }
  }

  _handleKey(e, down) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code) && this.phase === 'playing') {
      e.preventDefault();
    }
    if (down) {
      this.keys.add(e.code);
      if (this.phase === 'playing') {
        if (e.code === 'KeyR') this.triggerReload();
        if (e.code === 'Digit1') this.selectWeaponByIndex(0);
        if (e.code === 'Digit2') this.selectWeaponByIndex(1);
        if (e.code === 'Digit3') this.selectWeaponByIndex(2);
        if (e.code === 'Digit4') this.selectWeaponByIndex(3);
        if (e.code === 'Space') this.triggerJump();
        if (e.code === 'KeyQ') this.cycleWeapon(1);
        if (e.code === 'KeyP' || e.code === 'Tab' || (e.code === 'Escape' && !this.pointerLocked)) {
          if (this.cb.onPauseToggle) this.cb.onPauseToggle();
        }
      } else if (this.phase === 'paused' && (e.code === 'KeyP' || e.code === 'Tab' || e.code === 'Escape')) {
        if (this.cb.onPauseToggle) this.cb.onPauseToggle();
      }
    } else {
      this.keys.delete(e.code);
    }
  }

  _handleMouseMove(e) {
    if (this.phase !== 'playing' || !this.pointerLocked || !this.player.alive) return;
    const fovScale = this.player.ads ? (this.currentWeapon.scoped ? 0.30 : 0.52) : 1.0;
    const sens = 0.0022 * this.sensitivity * fovScale;
    this.player.yaw -= e.movementX * sens;
    this.player.pitch = Math.max(-1.44, Math.min(1.44, this.player.pitch - e.movementY * sens));
  }

  _handleMouseBtn(e, down) {
    if (this.phase !== 'playing') return;
    // Ignore UI button clicks
    if (e.target && e.target !== this.canvas && down) return;
    sound.unlock();
    if (e.button === 0) {
      this.mouseDown = down;
      if (down && this.pointerLocked && !this.currentWeapon.auto) {
        this._tryFireLocal();
      } else if (down && !this.pointerLocked && !this._isCoarsePointer()) {
        this.requestPointerLock();
      }
    } else if (e.button === 2) {
      this.player.ads = down && this.player.alive;
      if (this.cb.onScope) this.cb.onScope(this.player.ads && Boolean(this.currentWeapon.scoped));
    }
  }

  _handleWheel(e) {
    if (this.phase !== 'playing') return;
    this.cycleWeapon(e.deltaY > 0 ? 1 : -1);
  }

  _isCoarsePointer() {
    return window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  }

  _getAimRay() {
    const yaw = this.player.yaw + this.player.recoilYaw;
    const pitch = this.player.pitch + this.player.recoilPitch;
    const cp = Math.cos(pitch);
    const dir = {
      x: -Math.sin(yaw) * cp,
      y: Math.sin(pitch),
      z: -Math.cos(yaw) * cp,
    };
    const origin = {
      x: this.player.pos.x,
      y: this.player.pos.y + this.player.eyeHeight,
      z: this.player.pos.z,
    };
    return { origin, dir };
  }

  _checkTargetUnderCrosshair() {
    const { origin, dir } = this._getAimRay();
    const worldHit = raycastWorld(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, 90, this.colliders);
    const maxDist = worldHit ? worldHit.t : 90;
    let closest = null;
    let bestT = maxDist;

    const testEntity = (ent) => {
      if (!ent.alive) return;
      if (this.mode === 'tdm' && ent.team === this.player.team) return;
      const h = raycastPlayer(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, bestT, ent.pos, ent.isCrouching);
      if (h && h.t < bestT) {
        bestT = h.t;
        closest = { name: ent.name, hp: ent.hp, maxHp: ent.maxHp || 100, team: ent.team };
      }
    };
    for (const b of this.bots) testEntity(b);
    for (const r of this.remotes.values()) testEntity(r);
    return closest;
  }

  _tryFireLocal() {
    const p = this.player;
    if (!p.alive || p.reloading || p.fireCooldown > 0) return;
    const w = this.currentWeapon;
    if (p.ammo[w.id] <= 0) {
      sound.playEmpty();
      p.fireCooldown = 0.35;
      this.triggerReload();
      return;
    }

    p.ammo[w.id]--;
    p.fireCooldown = 60 / w.rpm;
    p.vmFlash = 0.065;
    p.lastFireTime = performance.now();
    this.muzzleFlashLightTimer = 0.05;
    sound.playGunshot(w.id, 0);

    // Recoil kick
    p.recoilPitch += w.recoilPitch * (p.ads ? 0.62 : 1.0);
    p.recoilYaw += (Math.random() - 0.5) * 2 * w.recoilYaw * (p.ads ? 0.55 : 1.0);
    this.hitShake = Math.min(0.03, this.hitShake + 0.012);

    // Calculate ray with spread
    const { origin, dir } = this._getAimRay();
    const movingFactor = Math.hypot(p.vel.x, p.vel.z) > 1.5 ? 1.35 : 1.0;
    const sp = (p.ads ? w.adsSpread : w.spread) * movingFactor;
    const dx = dir.x + (Math.random() - 0.5) * sp;
    const dy = dir.y + (Math.random() - 0.5) * sp;
    const dz = dir.z + (Math.random() - 0.5) * sp;
    const dLen = Math.hypot(dx, dy, dz) || 1;
    const rdx = dx / dLen, rdy = dy / dLen, rdz = dz / dLen;

    const wallHit = raycastWorld(origin.x, origin.y, origin.z, rdx, rdy, rdz, w.range, this.colliders);
    let maxDist = wallHit ? wallHit.t : w.range;
    let endPt = wallHit
      ? { x: wallHit.x, y: wallHit.y, z: wallHit.z }
      : { x: origin.x + rdx * w.range, y: origin.y + rdy * w.range, z: origin.z + rdz * w.range };

    // Hit test enemies (bots + remote humans)
    let hitTarget = null;
    let hitInfo = null;
    const testHit = (ent, isRemote) => {
      if (!ent.alive) return;
      if (this.mode === 'tdm' && ent.team === p.team) return;
      const h = raycastPlayer(origin.x, origin.y, origin.z, rdx, rdy, rdz, maxDist, ent.pos, ent.isCrouching);
      if (h && h.t < maxDist) {
        maxDist = h.t;
        hitTarget = { ent, isRemote };
        hitInfo = h;
      }
    };
    for (const b of this.bots) testHit(b, false);
    for (const r of this.remotes.values()) testHit(r, true);

    if (hitTarget && hitInfo) {
      endPt = { x: hitInfo.x, y: hitInfo.y, z: hitInfo.z };
      const dmg = Math.round(w.damage * (hitInfo.headshot ? w.headshotMult : 1));
      this._spawnSparks(endPt, hitInfo.headshot ? 0xfacc15 : 0xf97316, 6);

      if (hitTarget.isRemote) {
        if (this.isMultiplayer && this.net) {
          this.net.send({
            type: 'hit',
            targetId: hitTarget.ent.id,
            damage: dmg,
            headshot: hitInfo.headshot,
            weaponId: w.id,
            attackerId: p.id,
            attackerName: p.name,
            attackerTeam: p.team,
            ax: p.pos.x, ay: p.pos.y, az: p.pos.z,
          });
        }
        if (hitTarget.ent.mesh) hitTarget.ent.mesh.userData.triggerHitFlash();
        sound.playHitmarker(hitInfo.headshot, false);
        if (this.cb.onHitmarker) this.cb.onHitmarker(hitInfo.headshot, false);
      } else {
        const bot = hitTarget.ent;
        const bm = this.botMeshes.get(bot.id);
        if (bm) bm.userData.triggerHitFlash();
        if (this.isMultiplayer && !this.isMpHost && this.net) {
          this.net.send({
            type: 'hit',
            targetId: bot.id,
            damage: dmg,
            headshot: hitInfo.headshot,
            weaponId: w.id,
            attackerId: p.id,
            attackerName: p.name,
            attackerTeam: p.team,
            ax: p.pos.x, ay: p.pos.y, az: p.pos.z,
          });
          sound.playHitmarker(hitInfo.headshot, false);
          if (this.cb.onHitmarker) this.cb.onHitmarker(hitInfo.headshot, false);
        } else {
          const killed = this._damageBot(bot, dmg, p.id, p.name, p.team, p.pos, w.id, hitInfo.headshot);
          sound.playHitmarker(hitInfo.headshot, killed);
          if (this.cb.onHitmarker) this.cb.onHitmarker(hitInfo.headshot, killed);
        }
      }
    } else if (wallHit) {
      this._spawnSparks(endPt, 0xe5d3b3, 4);
    }

    // Muzzle tracer slightly offset from camera right-below
    const startTracer = new THREE.Vector3(0.22, -0.14, -0.55).applyMatrix4(this.camera.matrixWorld);
    this._spawnTracer(startTracer, endPt, 0xffe49e);

    if (this.isMultiplayer && this.net) {
      this.net.send({
        type: 'shot',
        id: p.id,
        team: p.team,
        w: w.id,
        ox: startTracer.x, oy: startTracer.y, oz: startTracer.z,
        tx: endPt.x, ty: endPt.y, tz: endPt.z,
      });
    }

    if (p.ammo[w.id] === 0 && p.reserve[w.id] > 0) {
      this.triggerReload();
    }
  }

  _damageBot(bot, damage, attackerId, attackerName, attackerTeam, attackerPos, weaponId, headshot) {
    if (!bot.alive) return false;
    bot.hp -= damage;
    bot.onDamagedBy(attackerPos);
    const bm = this.botMeshes.get(bot.id);
    if (bm) bm.userData.triggerHitFlash();

    if (bot.hp <= 0) {
      bot.hp = 0;
      bot.alive = false;
      bot.deaths++;
      bot.respawnTimer = 3.0;
      const killMsg = {
        killerId: attackerId, killerName: attackerName, killerTeam: attackerTeam,
        victimId: bot.id, victimName: bot.name, victimTeam: bot.team,
        weaponId, headshot,
      };
      if (attackerId === this.player.id) {
        this.player.kills++;
      } else {
        const kb = this.bots.find(x => x.id === attackerId);
        if (kb) kb.kills++;
      }
      if (this.mode === 'tdm' && attackerTeam) {
        this.teamScores[attackerTeam] = (this.teamScores[attackerTeam] || 0) + 1;
      }
      if (this.cb.onKillFeed) this.cb.onKillFeed(killMsg);
      if (this.isMultiplayer && this.isMpHost && this.net) {
        this.net.send({ type: 'kill', ...killMsg });
      }
      this._checkWinCondition();
      return true;
    }
    return false;
  }

  _damageLocalPlayer(damage, attackerId, attackerName, attackerTeam, attackerPos, weaponId, headshot) {
    const p = this.player;
    if (!p.alive || this.phase !== 'playing' || p.spawnInvulnTimer > 0) return;
    p.hp -= damage;
    this.hitShake = Math.min(0.06, this.hitShake + 0.032);
    sound.playHurt();

    // Calculate relative damage direction arc for HUD
    if (attackerPos && this.cb.onDamageDir) {
      const dx = attackerPos.x - p.pos.x;
      const dz = attackerPos.z - p.pos.z;
      const worldAngle = Math.atan2(-dx, -dz);
      const relAngle = normalizeAngle(worldAngle - p.yaw);
      this.cb.onDamageDir(relAngle);
    }

    if (p.hp <= 0) {
      p.hp = 0;
      p.alive = false;
      p.deaths++;
      p.respawnTimer = 3.0;
      p.ads = false;
      this.touchAds = false;
      this.mouseDown = false;
      this.touchFiring = false;
      if (this.cb.onScope) this.cb.onScope(false);

      const killMsg = {
        killerId: attackerId, killerName: attackerName, killerTeam: attackerTeam,
        victimId: p.id, victimName: p.name, victimTeam: p.team,
        weaponId, headshot,
      };
      const kb = this.bots.find(x => x.id === attackerId);
      if (kb) kb.kills++;
      if (this.mode === 'tdm' && attackerTeam) {
        this.teamScores[attackerTeam] = (this.teamScores[attackerTeam] || 0) + 1;
      }
      if (this.cb.onKillFeed) this.cb.onKillFeed(killMsg);
      if (this.isMultiplayer && this.net) {
        this.net.send({ type: 'kill', ...killMsg });
      }
      this._checkWinCondition();
    }
  }

  _checkWinCondition() {
    if (this.phase !== 'playing') return;
    if (this.isMultiplayer && !this.isMpHost) return;

    let winner = null;
    let winnerId = null;
    if (this.mode === 'tdm') {
      if (this.teamScores.blue >= this.targetKills) winner = 'BLUE TEAM';
      else if (this.teamScores.orange >= this.targetKills) winner = 'ORANGE TEAM';
    } else {
      const all = this._getScoreboard();
      if (all.length > 0 && all[0].kills >= this.targetKills) {
        winner = all[0].name;
        winnerId = all[0].id;
      }
    }
    if (!winner && this.matchTimeLeft <= 0) {
      if (this.mode === 'tdm') {
        winner = this.teamScores.blue > this.teamScores.orange
          ? 'BLUE TEAM'
          : this.teamScores.orange > this.teamScores.blue ? 'ORANGE TEAM' : 'DRAW';
      } else {
        const all = this._getScoreboard();
        winner = all[0]?.name || 'DRAW';
        winnerId = all[0]?.id || null;
      }
    }
    if (winner) {
      if (this.isMultiplayer && this.net) {
        this.net.send({ type: 'match_end', winner, winnerId });
      }
      this._endMatch(winner, winnerId);
    }
  }

  _endMatch(winner, winnerId = null) {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.clearInputs();
    if (document.pointerLockElement) document.exitPointerLock();
    if (this.cb.onScope) this.cb.onScope(false);
    const board = this._getScoreboard();
    const won = this.mode === 'tdm'
      ? winner === (this.player.team === 'blue' ? 'BLUE TEAM' : 'ORANGE TEAM')
      : (winnerId ? winnerId === this.player.id : winner === this.player.name);
    sound.playMatchEnd(won);
    if (this.cb.onMatchEnd) {
      this.cb.onMatchEnd({ winner, winnerId, won, scoreboard: board, mode: this.mode, teamScores: { ...this.teamScores } });
    }
  }

  _getScoreboard() {
    const rows = [
      { id: this.player.id, name: this.player.name, team: this.player.team, kills: this.player.kills, deaths: this.player.deaths, isYou: true, isBot: false },
    ];
    for (const r of this.remotes.values()) {
      rows.push({ id: r.id, name: r.name, team: r.team, kills: r.kills, deaths: r.deaths, isYou: false, isBot: false });
    }
    for (const b of this.bots) {
      rows.push({ id: b.id, name: b.name, team: b.team, kills: b.kills, deaths: b.deaths, isYou: false, isBot: true });
    }
    rows.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    return rows;
  }

  _spawnTracer(start, end, colorHex) {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(start.x, start.y, start.z),
      new THREE.Vector3(end.x, end.y, end.z),
    ]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ mesh: line, mat, life: 0.08, maxLife: 0.08 });
  }

  _spawnSparks(pt, colorHex, count = 5) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex });
      const m = new THREE.Mesh(this.sparkGeo, mat);
      m.position.set(pt.x, pt.y, pt.z);
      this.scene.add(m);
      this.sparks.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 6.5,
        vy: 1.5 + Math.random() * 4.5,
        vz: (Math.random() - 0.5) * 6.5,
        life: 0.25 + Math.random() * 0.16,
      });
    }
  }

  _handleBotShoot(bot, origin, dir, weapon) {
    const distToPlayer = Math.hypot(origin.x - this.player.pos.x, origin.z - this.player.pos.z);
    sound.playGunshot(weapon.id, distToPlayer);
    const bm = this.botMeshes.get(bot.id);
    if (bm) bm.userData.triggerFlash();

    const wallHit = raycastWorld(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, weapon.range, this.colliders);
    let maxDist = wallHit ? wallHit.t : weapon.range;
    let endPt = wallHit
      ? { x: wallHit.x, y: wallHit.y, z: wallHit.z }
      : { x: origin.x + dir.x * 48, y: origin.y + dir.y * 48, z: origin.z + dir.z * 48 };

    // Test against local player, other bots, and remote players
    let hit = null;
    if (this.player.alive && (this.mode !== 'tdm' || bot.team !== this.player.team)) {
      const h = raycastPlayer(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxDist, this.player.pos, this.player.isCrouching);
      if (h && h.t < maxDist) {
        maxDist = h.t;
        hit = { kind: 'local', h };
      }
    }
    for (const other of this.bots) {
      if (!other.alive || other.id === bot.id) continue;
      if (this.mode === 'tdm' && other.team === bot.team) continue;
      const h = raycastPlayer(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxDist, other.pos, other.isCrouching);
      if (h && h.t < maxDist) {
        maxDist = h.t;
        hit = { kind: 'bot', ent: other, h };
      }
    }
    for (const r of this.remotes.values()) {
      if (!r.alive) continue;
      if (this.mode === 'tdm' && r.team === bot.team) continue;
      const h = raycastPlayer(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxDist, r.pos, r.isCrouching);
      if (h && h.t < maxDist) {
        maxDist = h.t;
        hit = { kind: 'remote', ent: r, h };
      }
    }

    if (hit) {
      endPt = { x: hit.h.x, y: hit.h.y, z: hit.h.z };
      const diffScale = bot.difficulty === 'recruit' ? 0.48 : bot.difficulty === 'elite' ? 0.84 : 0.64;
      const dmg = Math.round(weapon.damage * diffScale * (hit.h.headshot ? 1.4 : 1));
      if (hit.kind === 'local') {
        this._damageLocalPlayer(dmg, bot.id, bot.name, bot.team, bot.pos, weapon.id, hit.h.headshot);
      } else if (hit.kind === 'bot') {
        this._damageBot(hit.ent, dmg, bot.id, bot.name, bot.team, bot.pos, weapon.id, hit.h.headshot);
      } else if (hit.kind === 'remote' && this.isMultiplayer && this.net) {
        this.net.send({
          type: 'hit',
          targetId: hit.ent.id,
          damage: dmg,
          headshot: hit.h.headshot,
          weaponId: weapon.id,
          attackerId: bot.id,
          attackerName: bot.name,
          attackerTeam: bot.team,
          ax: bot.pos.x, ay: bot.pos.y, az: bot.pos.z,
        });
      }
    }

    this._spawnTracer(origin, endPt, bot.team === 'blue' ? 0x7dd3fc : 0xfdba74);
    if (this.isMultiplayer && this.isMpHost && this.net) {
      this.net.send({
        type: 'shot',
        id: bot.id,
        team: bot.team,
        w: weapon.id,
        ox: origin.x, oy: origin.y, oz: origin.z,
        tx: endPt.x, ty: endPt.y, tz: endPt.z,
      });
    }
  }

  _updatePickups(dt, nowMs) {
    for (const p of this.pickups) {
      if (!p.active) {
        if (nowMs >= p.respawnAt) {
          p.active = true;
          p.mesh.visible = true;
        }
        continue;
      }
      p.spinBox.rotation.y += dt * 1.6;
      p.mesh.position.y = p.y + Math.sin(nowMs * 0.003 + p.x) * 0.1;

      if (this.phase === 'playing' && this.player.alive) {
        const d = Math.hypot(this.player.pos.x - p.x, this.player.pos.z - p.z);
        if (d < 1.35 && Math.abs(this.player.pos.y - p.y) < 1.4) {
          let consumed = false;
          if (p.type === 'health' && this.player.hp < this.player.maxHp) {
            this.player.hp = Math.min(this.player.maxHp, this.player.hp + 45);
            consumed = true;
          } else if (p.type === 'ammo') {
            const w = this.currentWeapon;
            if (this.player.reserve[w.id] < w.reserveMax) {
              this.player.reserve[w.id] = Math.min(w.reserveMax, this.player.reserve[w.id] + w.magSize * 2);
              consumed = true;
            }
          }
          if (consumed) {
            p.active = false;
            p.respawnAt = nowMs + 14000;
            p.mesh.visible = false;
            sound.playPickup();
            if (this.isMultiplayer && this.net) {
              this.net.send({ type: 'pickup', pickupId: p.id });
            }
          }
        }
      }
    }
  }

  _updateLocalPlayer(dt) {
    const p = this.player;
    const w = this.currentWeapon;

    if (!p.alive) {
      p.respawnTimer -= dt;
      if (p.respawnTimer <= 0) {
        this._respawnLocal();
      }
      return;
    }

    if (p.fireCooldown > 0) p.fireCooldown -= dt;
    if (p.spawnInvulnTimer > 0) p.spawnInvulnTimer -= dt;

    // Reload progress
    if (p.reloading) {
      p.reloadTimer -= dt;
      p.reloadProgress = 1 - Math.max(0, p.reloadTimer / w.reloadSec);
      if (p.reloadTimer <= 0) {
        const need = w.magSize - p.ammo[w.id];
        const take = Math.min(need, p.reserve[w.id]);
        p.ammo[w.id] += take;
        p.reserve[w.id] -= take;
        p.reloading = false;
        p.reloadProgress = 0;
        sound.playReloadStep('rack');
      }
    }

    // Movement input (Keyboard + Virtual Joystick)
    let moveFwd = 0, moveRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveFwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveFwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

    if (this.touchMove.active) {
      moveFwd -= this.touchMove.y;
      moveRight += this.touchMove.x;
    }

    const inputMag = Math.min(1, Math.hypot(moveFwd, moveRight));
    if (inputMag > 0.01) {
      const n = Math.hypot(moveFwd, moveRight);
      moveFwd /= n; moveRight /= n;
    }

    p.isCrouching = this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.touchCrouch;
    const pushSprint = this.touchMove.active && Math.hypot(this.touchMove.x, this.touchMove.y) > 0.85;
    p.isSprinting = !p.isCrouching && !p.ads && inputMag > 0.2 && moveFwd > 0.1 && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || pushSprint);

    const baseSpeed = 6.9 * w.moveMult;
    const speed = baseSpeed * (p.isCrouching ? 0.56 : p.ads ? 0.65 : p.isSprinting ? 1.32 : 1.0);

    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw);
    const rightZ = -Math.sin(p.yaw);

    const wishX = (fwdX * moveFwd + rightX * moveRight) * speed * inputMag;
    const wishZ = (fwdZ * moveFwd + rightZ * moveRight) * speed * inputMag;
    const accel = p.onGround ? 14 : 4.5;
    p.vel.x += (wishX - p.vel.x) * Math.min(1, accel * dt);
    p.vel.z += (wishZ - p.vel.z) * Math.min(1, accel * dt);

    const h = p.isCrouching ? CROUCH_HEIGHT : STAND_HEIGHT;
    p.onGround = moveAndSlide(p.pos, p.vel, PLAYER_RADIUS, h, dt, this.colliders, this.mapCfg.bounds);

    // Smooth eye height lerp
    const targetEye = p.isCrouching ? EYE_CROUCH : EYE_STAND;
    p.eyeHeight += (targetEye - p.eyeHeight) * Math.min(1, dt * 14);

    // Footsteps
    const horizSpeed = Math.hypot(p.vel.x, p.vel.z);
    if (p.onGround && horizSpeed > 1.8) {
      p.bobTime += dt * horizSpeed * 1.6;
      p.stepTimer -= dt;
      if (p.stepTimer <= 0) {
        sound.playFootstep(p.isSprinting);
        p.stepTimer = p.isSprinting ? 0.28 : p.isCrouching ? 0.52 : 0.39;
      }
    }

    // Recoil recovery & hit shake decay
    p.recoilPitch += (0 - p.recoilPitch) * Math.min(1, dt * 11);
    p.recoilYaw += (0 - p.recoilYaw) * Math.min(1, dt * 11);
    this.hitShake *= Math.max(0, 1 - dt * 14);

    // Firing check (mouse, touch, or mobile auto-fire when crosshair locks on enemy!)
    const targetUnder = this._checkTargetUnderCrosshair();
    this._lockedTarget = targetUnder;
    const wantAutoFire = this.autoFire && Boolean(targetUnder);
    if (w.auto && ((this.mouseDown && this.pointerLocked) || this.touchFiring || wantAutoFire)) {
      this._tryFireLocal();
    } else if (!w.auto && wantAutoFire && p.fireCooldown <= 0) {
      this._tryFireLocal();
    }

    // Camera transform
    const bobY = p.onGround ? Math.sin(p.bobTime) * 0.032 * Math.min(1, horizSpeed / 6) : 0;
    const bobX = p.onGround ? Math.cos(p.bobTime * 0.5) * 0.018 * Math.min(1, horizSpeed / 6) : 0;
    this.camera.position.set(
      p.pos.x + (Math.random() - 0.5) * this.hitShake,
      p.pos.y + p.eyeHeight + bobY + (Math.random() - 0.5) * this.hitShake,
      p.pos.z
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = p.yaw + p.recoilYaw;
    this.camera.rotation.x = p.pitch + p.recoilPitch;
    this.camera.rotation.z = 0;

    // Smooth ADS FOV zoom
    const desiredFov = p.ads ? w.adsFov : (p.isSprinting ? 78 : 74);
    if (Math.abs(this.camera.fov - desiredFov) > 0.1) {
      this.camera.fov += (desiredFov - this.camera.fov) * Math.min(1, dt * 14);
      this.camera.updateProjectionMatrix();
    }

    // Viewmodel transform & animation
    const vm = this.viewmodels[w.id];
    const hideForScope = p.ads && Boolean(w.scoped);
    this.viewmodelAnchor.visible = !hideForScope;
    if (vm) {
      const targetPos = p.ads ? w.adsPos : w.hipPos;
      const reloadDrop = p.reloading ? Math.sin(p.reloadProgress * Math.PI) * 0.14 : 0;
      const kickZ = p.vmFlash > 0 ? 0.06 : 0;
      vm.position.x += (targetPos[0] + bobX * (p.ads ? 0.2 : 0.7) - vm.position.x) * Math.min(1, dt * 16);
      vm.position.y += (targetPos[1] + bobY * (p.ads ? 0.2 : 0.65) - reloadDrop - vm.position.y) * Math.min(1, dt * 16);
      vm.position.z += (targetPos[2] + kickZ - vm.position.z) * Math.min(1, dt * 18);
      vm.rotation.x = p.reloading ? -Math.sin(p.reloadProgress * Math.PI) * 0.35 : p.recoilPitch * 0.6;

      if (vm.userData.magMesh) {
        vm.userData.magMesh.position.y = p.reloading
          ? vm.userData.magHomeY - Math.sin(p.reloadProgress * Math.PI) * 0.18
          : vm.userData.magHomeY;
      }

      if (p.vmFlash > 0) {
        p.vmFlash -= dt;
        vm.userData.flashGroup.visible = true;
        vm.userData.flashGroup.rotation.z = Math.random() * Math.PI;
      } else {
        vm.userData.flashGroup.visible = false;
      }
    }
    if (this.muzzleFlashLightTimer > 0) {
      this.muzzleFlashLightTimer -= dt;
      this.muzzleLight.intensity = 3.2;
    } else {
      this.muzzleLight.intensity = 0;
    }
  }

  _updateBots(dt) {
    // Only simulate bots in menu preview, offline, or as multiplayer host
    const simBots = this.phase === 'menu' || !this.isMultiplayer || this.isMpHost;

    for (const bot of this.bots) {
      const mesh = this.botMeshes.get(bot.id);
      if (!bot.alive) {
        if (mesh) mesh.visible = false;
        if (simBots && this.phase === 'playing') {
          bot.respawnTimer -= dt;
          if (bot.respawnTimer <= 0) bot.respawn(this._pickSpawn(bot.team));
        }
        continue;
      }
      if (simBots) {
        const targets = [];
        if (this.phase === 'playing' && this.player.alive) {
          targets.push({ ...this.player, mode: this.mode });
        }
        for (const r of this.remotes.values()) {
          if (r.alive) targets.push({ ...r, mode: this.mode });
        }
        for (const ob of this.bots) {
          if (ob.id !== bot.id && ob.alive) targets.push({ ...ob, mode: this.mode });
        }
        bot.update(dt, this.mapCfg, this.colliders, targets, this.pickups, (b, orig, dir, w) => {
          if (this.phase === 'playing') this._handleBotShoot(b, orig, dir, w);
        });
      }

      if (mesh) {
        mesh.visible = true;
        mesh.position.set(bot.pos.x, bot.pos.y, bot.pos.z);
        mesh.rotation.y = bot.yaw;
        const showPlate = this.phase === 'playing' && (this.mode === 'tdm' && bot.team === this.player.team || Math.hypot(bot.pos.x - this.player.pos.x, bot.pos.z - this.player.pos.z) < 22);
        mesh.userData.updateVisual(dt, bot.speed, bot.isCrouching, bot.pitch, bot.hp, bot.maxHp, bot.name, bot.team, showPlate);
      }
    }
  }

  _updateRemotes(dt) {
    for (const r of this.remotes.values()) {
      if (!r.alive) {
        r.mesh.visible = false;
        continue;
      }
      r.mesh.visible = true;
      const oldX = r.pos.x, oldZ = r.pos.z;
      r.pos.x += (r.targetPos.x - r.pos.x) * Math.min(1, dt * 14);
      r.pos.y += (r.targetPos.y - r.pos.y) * Math.min(1, dt * 14);
      r.pos.z += (r.targetPos.z - r.pos.z) * Math.min(1, dt * 14);
      r.yaw = normalizeAngle(r.yaw + normalizeAngle(r.targetYaw - r.yaw) * Math.min(1, dt * 14));
      r.speed = Math.hypot(r.pos.x - oldX, r.pos.z - oldZ) / Math.max(0.001, dt);

      r.mesh.position.set(r.pos.x, r.pos.y, r.pos.z);
      r.mesh.rotation.y = r.yaw;
      const showPlate = this.mode === 'tdm' && r.team === this.player.team || Math.hypot(r.pos.x - this.player.pos.x, r.pos.z - this.player.pos.z) < 24;
      r.mesh.userData.updateVisual(dt, r.speed, r.isCrouching, r.pitch, r.hp, r.maxHp, r.name, r.team, showPlate);
    }
  }

  _updateFx(dt) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        t.mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        t.mat.opacity = t.life / t.maxLife;
      }
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        s.mesh.material.dispose();
        this.sparks.splice(i, 1);
      } else {
        s.vy -= 18 * dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        const sc = Math.max(0.2, s.life * 3);
        s.mesh.scale.set(sc, sc, sc);
      }
    }
  }

  _renderRadar() {
    const ctx = this.radarCtx;
    if (!ctx || !this.mapCfg || this.phase !== 'playing') return;
    const size = this.radarCanvas.width;
    const half = size / 2;
    const scale = 2.65; // px per meter
    const p = this.player;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = 'rgba(13, 18, 24, 0.86)';
    ctx.fillRect(0, 0, size, size);

    // Subtle range rings
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(half, half, half * 0.45, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(half, half, half * 0.82, 0, Math.PI * 2); ctx.stroke();

    // Rotate map into player-forward coordinates
    ctx.translate(half, half);
    ctx.rotate(p.yaw);

    // Walls
    ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
    for (const c of this.colliders) {
      if (c.h > 6.5) continue; // skip high overhead trusses
      const rx = (c.minX - p.pos.x) * scale;
      const rz = (c.minZ - p.pos.z) * scale;
      ctx.fillRect(rx, rz, c.w * scale, c.d * scale);
    }

    // Pickups
    for (const pk of this.pickups) {
      if (!pk.active) continue;
      ctx.fillStyle = pk.type === 'health' ? '#22c55e' : '#e5a93c';
      ctx.fillRect((pk.x - p.pos.x) * scale - 2, (pk.z - p.pos.z) * scale - 2, 4, 4);
    }

    // Bots & Remotes
    const now = performance.now();
    const drawUnit = (u) => {
      if (!u.alive) return;
      const isAlly = this.mode === 'tdm' && u.team === p.team;
      const ux = (u.pos.x - p.pos.x) * scale;
      const uz = (u.pos.z - p.pos.z) * scale;
      const dist = Math.hypot(u.pos.x - p.pos.x, u.pos.z - p.pos.z);
      const firedRecently = now - (u.lastFireTime || 0) < 2200;
      if (!isAlly && dist > 18 && !firedRecently) return;
      ctx.fillStyle = isAlly ? '#38bdf8' : '#f97316';
      ctx.beginPath();
      ctx.arc(ux, uz, isAlly ? 3.5 : 3.8, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const b of this.bots) drawUnit(b);
    for (const r of this.remotes.values()) drawUnit(r);

    ctx.restore();

    // Player chevron in center
    ctx.save();
    ctx.translate(half, half);
    ctx.fillStyle = '#e5a93c';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 4);
    ctx.lineTo(0, 1.5);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Crisp outer rim
    ctx.strokeStyle = 'rgba(229, 169, 60, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(half, half, half - 1, 0, Math.PI * 2);
    ctx.stroke();
  }

  _emitHud() {
    if (!this.cb.onHud) return;
    const p = this.player;
    const w = this.currentWeapon;
    const board = this._getScoreboard();
    this.cb.onHud({
      hp: Math.ceil(p.hp),
      maxHp: p.maxHp,
      alive: p.alive,
      respawnTimer: Math.max(0, p.respawnTimer),
      weaponId: w.id,
      weaponName: w.name,
      weaponIdx: p.weaponIdx,
      ammo: p.ammo[w.id],
      magSize: w.magSize,
      reserve: p.reserve[w.id],
      reloading: p.reloading,
      reloadProgress: p.reloadProgress,
      ads: p.ads,
      spread: (p.ads ? w.adsSpread : w.spread) * (Math.hypot(p.vel.x, p.vel.z) > 1.5 ? 1.5 : 1),
      mode: this.mode,
      timeLeft: Math.max(0, Math.ceil(this.matchTimeLeft)),
      targetKills: this.targetKills,
      teamScores: { ...this.teamScores },
      topScore: board[0]?.kills || 0,
      yourKills: p.kills,
      yourDeaths: p.deaths,
      lockedTarget: this._lockedTarget || null,
      scoreboard: board,
      rtt: this.net ? this.net.rtt : 0,
      isMp: this.isMultiplayer,
    });
  }

  _loop(now) {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (this.phase === 'menu') {
      this.menuAngle += dt * 0.14;
      const mc = this.mapCfg.menuCam;
      this.camera.position.set(
        mc.center[0] + Math.cos(this.menuAngle) * mc.radius,
        mc.height + Math.sin(this.menuAngle * 1.3) * 1.0,
        mc.center[2] + Math.sin(this.menuAngle) * mc.radius
      );
      this.camera.lookAt(mc.center[0], mc.center[1], mc.center[2]);
      this.viewmodelAnchor.visible = false;
      this._updatePickups(dt, now);
      this._updateBots(dt);
    } else if (this.phase === 'playing') {
      this.matchTimeLeft -= dt;
      if (this.matchTimeLeft <= 0) this._checkWinCondition();
      this._updateLocalPlayer(dt);
      this._updateBots(dt);
      this._updateRemotes(dt);
      this._updatePickups(dt, now);
      this._updateFx(dt);
      this._renderRadar();

      // Network sync @ 20 Hz for local player
      if (this.isMultiplayer && this.net && this.net.connected) {
        this.netStateTimer += dt;
        if (this.netStateTimer >= 0.05) {
          this.netStateTimer = 0;
          this.net.send({
            type: 'player_state',
            id: this.player.id,
            name: this.player.name,
            team: this.player.team,
            x: +this.player.pos.x.toFixed(2),
            y: +this.player.pos.y.toFixed(2),
            z: +this.player.pos.z.toFixed(2),
            yaw: +this.player.yaw.toFixed(3),
            pitch: +this.player.pitch.toFixed(3),
            crouch: this.player.isCrouching,
            alive: this.player.alive,
            hp: Math.ceil(this.player.hp),
            w: this.currentWeapon.id,
            kills: this.player.kills,
            deaths: this.player.deaths,
          });
        }
        if (this.isMpHost && this.bots.length > 0) {
          this.botNetTimer += dt;
          if (this.botNetTimer >= 0.085) {
            this.botNetTimer = 0;
            this.net.send({
              type: 'bot_batch',
              bots: this.bots.map(b => ({
                id: b.id, n: b.name, t: b.team, w: b.weaponId,
                x: +b.pos.x.toFixed(2), y: +b.pos.y.toFixed(2), z: +b.pos.z.toFixed(2),
                yaw: +b.yaw.toFixed(2), p: +b.pitch.toFixed(2),
                hp: Math.ceil(b.hp), a: b.alive, k: b.kills, d: b.deaths,
              })),
            });
          }
        }
      }

      this.hudTimer += dt;
      if (this.hudTimer >= 0.06) {
        this.hudTimer = 0;
        this._emitHud();
      }
    } else {
      // Paused or match ended: keep camera steady with soft FX fade
      this._updateFx(dt);
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('wheel', this._onWheel);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    this.canvas.removeEventListener('contextmenu', this._onContext);
    this.renderer.dispose();
  }
}
