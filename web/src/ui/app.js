import './hud.css';
import { VanguardGame } from '../engine/game.js';
import { NetClient, defaultServerWsUrl, getAndroidBridge, normalizeWsUrl } from '../engine/net.js';
import { sound } from '../engine/audio.js';

const $ = (id) => document.getElementById(id);
const androidBridge = getAndroidBridge();
const detectedTouch = Boolean(androidBridge)
  || (window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false)
  || ('ontouchstart' in window && navigator.maxTouchPoints > 0);

const storedTouch = localStorage.getItem('vfps_touch');
const state = {
  mapId: 'outpost',
  mode: 'ffa',
  difficulty: 'veteran',
  weapon: 'vx47',
  botCount: 5,
  targetKills: 15,
  isTouchDevice: detectedTouch,
  touchForced: storedTouch === null ? null : storedTouch === '1',
  lastRoomConfig: null,
  lanPollTimer: null,
};

// Persist callsign & settings
const savedName = localStorage.getItem('vfps_name') || 'VANGUARD';
$('player-name').value = savedName;
const savedSens = Number(localStorage.getItem('vfps_sens') || '1.0');
$('set-sens').value = savedSens;
$('set-sens-val').textContent = savedSens.toFixed(1);
const savedVol = Number(localStorage.getItem('vfps_vol') || '0.7');
$('set-vol').value = savedVol;
$('set-vol-val').textContent = `${Math.round(savedVol * 100)}%`;
sound.setVolume(savedVol);

const savedMute = localStorage.getItem('vfps_mute') === '1';
$('set-mute').checked = savedMute;
sound.setMuted(savedMute);

const storedAutoFire = localStorage.getItem('vfps_autofire');
const savedAutoFire = storedAutoFire === null ? state.isTouchDevice : storedAutoFire === '1';
$('set-autofire').checked = savedAutoFire;
$('set-touch').checked = state.touchForced !== null ? state.touchForced : state.isTouchDevice;

// Show Android native LAN/Hotspot panel when inside APK
if (androidBridge) {
  $('android-lan-box').classList.remove('hidden');
  $('android-lan-box').style.display = 'flex';
}
$('mp-server-url').value = localStorage.getItem('vfps_server') || defaultServerWsUrl();

const net = new NetClient();
let hitmarkerTimeout = null;
let damageDirTimeout = null;
let damageVigTimeout = null;

const game = new VanguardGame($('game-canvas'), $('radar-canvas'), {
  onHud: updateHud,
  onKillFeed: addKillFeed,
  onHitmarker: showHitmarker,
  onDamageDir: showDamageDir,
  onMatchEnd: showMatchEnd,
  onPointerLock: (locked) => {
    const showPrompt = game.phase === 'playing' && !locked && !isTouchActive();
    $('lock-prompt').classList.toggle('hidden', !showPrompt);
  },
  onScope: (scoped) => {
    $('scope-overlay').classList.toggle('hidden', !scoped);
    $('crosshair').classList.toggle('hidden', scoped);
  },
  onPauseToggle: () => {
    if (game.phase === 'playing') {
      game.setPaused(true);
      openPauseModal();
    } else if (game.phase === 'paused') {
      $('pause-modal').classList.add('hidden');
      game.setPaused(false);
      updateTouchVisibility();
      if (!isTouchActive()) game.requestPointerLock();
    }
  },
});
game.sensitivity = savedSens;
game.autoFire = savedAutoFire;

function isTouchActive() {
  return state.touchForced !== null ? state.touchForced : state.isTouchDevice;
}

function updateTouchVisibility() {
  const show = game.phase === 'playing' && isTouchActive();
  $('touch-controls').classList.toggle('hidden', !show);
  if (show) $('lock-prompt').classList.add('hidden');
}

// ==================== MENU TABS & CHIPS ====================
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.unlock();
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    $('panel-bots').classList.toggle('hidden', tab !== 'bots');
    $('panel-multiplayer').classList.toggle('hidden', tab !== 'multiplayer');
    $('panel-settings').classList.toggle('hidden', tab !== 'settings');
    if (tab === 'multiplayer' && androidBridge) {
      startLanPolling();
    } else {
      stopLanPolling();
    }
  });
});

document.querySelectorAll('.chip-row').forEach((row) => {
  const group = row.dataset.group;
  row.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      row.querySelectorAll('.chip').forEach(c => c.classList.remove('selected'));
      chip.classList.add('selected');
      const val = chip.dataset.val;
      if (group === 'map') {
        state.mapId = val;
        game.loadMap(val);
        game._spawnMenuPreviewBots();
      } else if (group === 'mode') {
        state.mode = val;
      } else if (group === 'difficulty') {
        state.difficulty = val;
      } else if (group === 'weapon') {
        state.weapon = val;
      }
    });
  });
});

$('bot-count').addEventListener('input', (e) => {
  state.botCount = Number(e.target.value);
  $('bot-count-val').textContent = state.botCount;
});
$('lobby-bots').addEventListener('input', (e) => {
  $('lobby-bots-val').textContent = e.target.value;
});
$('target-kills').addEventListener('change', (e) => {
  state.targetKills = Number(e.target.value);
});
$('player-name').addEventListener('input', (e) => {
  localStorage.setItem('vfps_name', e.target.value.trim().toUpperCase() || 'VANGUARD');
});

// Settings
$('set-sens').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  game.sensitivity = v;
  $('set-sens-val').textContent = v.toFixed(1);
  localStorage.setItem('vfps_sens', String(v));
});
$('set-vol').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  sound.setVolume(v);
  $('set-vol-val').textContent = `${Math.round(v * 100)}%`;
  localStorage.setItem('vfps_vol', String(v));
});
$('set-autofire').addEventListener('change', (e) => {
  game.autoFire = e.target.checked;
  localStorage.setItem('vfps_autofire', e.target.checked ? '1' : '0');
});
$('set-touch').addEventListener('change', (e) => {
  state.touchForced = e.target.checked;
  localStorage.setItem('vfps_touch', e.target.checked ? '1' : '0');
  updateTouchVisibility();
});
$('set-mute').addEventListener('change', (e) => {
  sound.setMuted(e.target.checked);
  localStorage.setItem('vfps_mute', e.target.checked ? '1' : '0');
});

// ==================== DEPLOY OFFLINE BOT MATCH ====================
$('btn-deploy').addEventListener('click', () => {
  const name = $('player-name').value.trim().toUpperCase() || 'VANGUARD';
  localStorage.setItem('vfps_name', name);
  $('menu-overlay').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('kill-feed').innerHTML = '';
  resetTouchVisuals();
  game.startOfflineMatch({
    playerName: name,
    mapId: state.mapId,
    mode: state.mode,
    difficulty: state.difficulty,
    botCount: state.botCount,
    targetKills: state.targetKills,
    weapon: state.weapon,
  });
  updateTouchVisibility();
  if (!isTouchActive()) {
    game.requestPointerLock();
  }
});

// ==================== MULTIPLAYER & LAN HOSTING ====================
function setMpStatus(text, cls = '') {
  const el = $('mp-status');
  el.textContent = text;
  el.className = `mp-status ${cls}`;
}

function startLanPolling() {
  stopLanPolling();
  const refresh = () => {
    const rooms = net.scanAndroidLanRooms();
    const list = $('lan-rooms-list');
    list.innerHTML = '';
    if (!rooms.length) return;
    for (const r of rooms) {
      const item = document.createElement('div');
      item.className = 'lan-room-item';
      item.innerHTML = `<span><strong>${escapeHtml(r.name || 'LAN ROOM')}</strong> &bull; ${escapeHtml(r.ip)}</span><span style="color:var(--amber);font-weight:800;">JOIN</span>`;
      item.addEventListener('click', () => {
        const wsUrl = `ws://${r.ip}:${r.wsPort || 8765}`;
        $('mp-server-url').value = wsUrl;
        connectMp(wsUrl, 'join', r.roomCode || '');
      });
      list.appendChild(item);
    }
  };
  refresh();
  state.lanPollTimer = setInterval(refresh, 1800);
}

function stopLanPolling() {
  if (state.lanPollTimer) {
    clearInterval(state.lanPollTimer);
    state.lanPollTimer = null;
  }
}

async function connectMp(rawWsUrl, action, roomCode = '', stopHostOnFail = false) {
  const wsUrl = normalizeWsUrl(rawWsUrl);
  const name = $('player-name').value.trim().toUpperCase() || 'VANGUARD';
  localStorage.setItem('vfps_name', name);
  if (!stopHostOnFail) localStorage.setItem('vfps_server', wsUrl);
  setMpStatus('Connecting to server...', '');
  try {
    await net.connect(wsUrl, {
      name,
      action,
      roomCode,
      config: {
        mapId: state.mapId,
        mode: state.mode,
        difficulty: state.difficulty,
        botCount: 2,
        targetKills: state.targetKills,
      },
    });
  } catch (err) {
    if (stopHostOnFail) net.stopAndroidLanHost();
    setMpStatus(`Connection failed: ${err.message}. Check IP/port or start server.`, 'err');
  }
}

$('btn-create-mp').addEventListener('click', () => {
  const url = normalizeWsUrl($('mp-server-url').value);
  $('mp-server-url').value = url;
  connectMp(url, 'create');
});

$('btn-join-mp').addEventListener('click', () => {
  const url = normalizeWsUrl($('mp-server-url').value);
  $('mp-server-url').value = url;
  const code = $('mp-room-code').value.trim().toUpperCase();
  connectMp(url, 'join', code);
});

$('btn-host-lan').addEventListener('click', () => {
  const name = $('player-name').value.trim().toUpperCase() || 'VANGUARD';
  const info = net.startAndroidLanHost(`${name}'S ROOM`);
  if (!info || !info.ok) {
    const errDetail = info?.error ? ` (${info.error})` : '';
    setMpStatus(`Could not start LAN server on this device${errDetail}.`, 'err');
    return;
  }
  const hostWs = `ws://127.0.0.1:${info.wsPort || 8765}`;
  $('mp-server-url').value = info.ip ? `ws://${info.ip}:${info.wsPort || 8765}` : hostWs;
  $('lobby-host-info').innerHTML = info.ip
    ? `LAN IP: <strong>${escapeHtml(info.ip)}:${info.wsPort}</strong><br/>Browser URL: http://${escapeHtml(info.ip)}:${info.httpPort}`
    : `Local server ready on port ${info.wsPort} (turn on Wi-Fi or Hotspot to let friends join)`;
  connectMp(hostWs, 'create', '', true);
});

// Wire network events
net.on('welcome', (msg) => {
  $('mp-connect-view').classList.add('hidden');
  $('mp-lobby-view').classList.remove('hidden');
  $('mp-lobby-view').style.display = 'flex';
  $('lobby-code').textContent = msg.roomCode || 'LIVE';
  setMpStatus('Connected!', 'ok');
});

net.on('room_state', (msg) => {
  state.lastRoomConfig = msg.config;
  const isHost = msg.hostId === net.playerId;
  $('lobby-code').textContent = msg.roomCode || 'LIVE';
  $('lobby-host-controls').style.opacity = isHost ? '1' : '0.55';
  $('lobby-host-controls').style.pointerEvents = isHost ? 'auto' : 'none';
  $('btn-start-mp').classList.toggle('hidden', !isHost);
  $('btn-switch-team').classList.toggle('hidden', msg.config?.mode !== 'tdm');

  if (msg.config) {
    $('lobby-map').value = msg.config.mapId || 'outpost';
    $('lobby-mode').value = msg.config.mode || 'ffa';
    $('lobby-bots').value = msg.config.botCount ?? 2;
    $('lobby-bots-val').textContent = msg.config.botCount ?? 2;
    $('lobby-target').value = String(msg.config.targetKills || 15);
  }

  const list = $('lobby-players');
  list.innerHTML = '';
  for (const p of msg.players || []) {
    const row = document.createElement('div');
    row.className = 'lobby-row';
    const dotColor = p.team === 'blue' ? '#38bdf8' : '#f97316';
    row.innerHTML = `<span><span class="team-dot" style="background:${dotColor}"></span>${escapeHtml(p.name)}${p.id === net.playerId ? ' (YOU)' : ''}</span><span style="color:var(--muted);font-size:11px;">${p.id === msg.hostId ? 'HOST' : p.team.toUpperCase()}</span>`;
    list.appendChild(row);
  }

  if (game.isMultiplayer) game.handleNetEvent(msg);
});

net.on('match_started', (msg) => {
  stopLanPolling();
  $('menu-overlay').classList.add('hidden');
  $('end-modal').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('kill-feed').innerHTML = '';
  resetTouchVisuals();
  game.startMultiplayerMatch(net, { ...msg, weapon: state.weapon });
  updateTouchVisibility();
  if (!isTouchActive()) game.requestPointerLock();
});

for (const evType of ['player_state', 'player_left', 'shot', 'hit', 'kill', 'bot_batch', 'pickup', 'match_end']) {
  net.on(evType, (msg) => game.handleNetEvent(msg));
}

net.on('error', (msg) => {
  if (msg.message) setMpStatus(msg.message, 'err');
});

net.on('close', () => {
  if ((game.phase === 'playing' || game.phase === 'paused' || game.phase === 'ended') && game.isMultiplayer) {
    exitToMainMenu();
    setMpStatus('Disconnected from host.', 'err');
  }
  $('mp-lobby-view').classList.add('hidden');
  $('mp-connect-view').classList.remove('hidden');
  $('mp-connect-view').style.display = 'flex';
});

const pushLobbyConfig = () => {
  net.send({
    type: 'set_config',
    config: {
      mapId: $('lobby-map').value,
      mode: $('lobby-mode').value,
      botCount: Number($('lobby-bots').value),
      targetKills: Number($('lobby-target').value),
      difficulty: state.difficulty,
    },
  });
};
$('lobby-map').addEventListener('change', pushLobbyConfig);
$('lobby-mode').addEventListener('change', pushLobbyConfig);
$('lobby-bots').addEventListener('change', pushLobbyConfig);
$('lobby-target').addEventListener('change', pushLobbyConfig);

$('btn-switch-team').addEventListener('click', () => {
  net.send({ type: 'set_team' });
});

$('btn-leave-lobby').addEventListener('click', () => {
  net.disconnect();
  net.stopAndroidLanHost();
  $('mp-lobby-view').classList.add('hidden');
  $('mp-connect-view').classList.remove('hidden');
  $('mp-connect-view').style.display = 'flex';
});

$('btn-start-mp').addEventListener('click', () => {
  net.send({ type: 'start_match' });
});

// ==================== HUD UPDATES ====================
function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let resetTouchVisuals = () => {};

function updateHud(d) {
  $('hud-hp').textContent = d.hp;
  const fill = $('hud-hp-fill');
  fill.style.width = `${Math.max(0, Math.min(100, (d.hp / d.maxHp) * 100))}%`;
  fill.style.background = d.hp > 50 ? 'var(--green)' : d.hp > 25 ? 'var(--amber)' : 'var(--red)';

  $('hud-weapon').textContent = d.weaponName;
  $('hud-ammo').textContent = d.ammo;
  $('hud-ammo').style.color = d.ammo <= Math.ceil(d.magSize * 0.25) ? 'var(--red)' : 'var(--text)';
  $('hud-reserve').textContent = `/ ${d.reserve}`;

  const pills = $('hud-slots').children;
  for (let i = 0; i < pills.length; i++) {
    pills[i].classList.toggle('active', i === d.weaponIdx);
  }

  $('hud-timer').textContent = formatTime(d.timeLeft);
  if (d.mode === 'tdm') {
    $('hud-score-left').textContent = d.teamScores.blue || 0;
    $('hud-score-left').className = 'score-blue';
    $('hud-score-right').textContent = d.teamScores.orange || 0;
    $('hud-score-right').className = 'score-orange';
  } else {
    $('hud-score-left').textContent = d.yourKills;
    $('hud-score-left').className = 'score-amber';
    $('hud-score-right').textContent = d.targetKills;
    $('hud-score-right').className = 'ping-badge';
  }

  $('hud-ping').classList.toggle('hidden', !d.isMp);
  if (d.isMp) $('hud-ping').textContent = `${d.rtt}ms`;

  // Keep touch button highlights synchronized with weapon/reload/respawn state
  $('btn-ads').classList.toggle('active', Boolean(game.touchAds && d.alive));
  $('btn-crouch').classList.toggle('active', Boolean(game.touchCrouch));

  // Dynamic crosshair gap
  const gap = Math.round(7 + d.spread * 320);
  const ch = $('crosshair');
  ch.querySelector('.ch-top').style.top = `${12 - Math.min(8, gap - 6)}px`;
  ch.querySelector('.ch-bottom').style.bottom = `${12 - Math.min(8, gap - 6)}px`;
  ch.querySelector('.ch-left').style.left = `${12 - Math.min(8, gap - 6)}px`;
  ch.querySelector('.ch-right').style.right = `${12 - Math.min(8, gap - 6)}px`;

  // Target lock name tag
  const tag = $('target-tag');
  if (d.lockedTarget) {
    tag.classList.remove('hidden');
    tag.textContent = `${d.lockedTarget.name} (${Math.ceil(d.lockedTarget.hp)})`;
  } else {
    tag.classList.add('hidden');
  }

  // Reload bar
  $('reload-bar-wrap').classList.toggle('hidden', !d.reloading);
  if (d.reloading) {
    $('reload-bar').style.width = `${Math.round(d.reloadProgress * 100)}%`;
  }

  // Respawn banner
  $('respawn-banner').classList.toggle('hidden', d.alive);
  if (!d.alive) {
    $('respawn-countdown').textContent = `RESPAWNING IN ${d.respawnTimer.toFixed(1)}s`;
  }

  // Keep pause table fresh
  if (game.phase === 'paused') {
    renderScoreTable($('pause-board'), d.scoreboard, false);
  }
}

function addKillFeed(k) {
  const feed = $('kill-feed');
  const el = document.createElement('div');
  el.className = 'kill-entry';
  const kc = k.killerTeam === 'blue' ? '#38bdf8' : '#f97316';
  const vc = k.victimTeam === 'blue' ? '#38bdf8' : '#f97316';
  const hs = k.headshot ? ' [HS]' : '';
  el.innerHTML = `<span style="color:${kc}">${escapeHtml(k.killerName)}</span> <span style="color:var(--muted);font-size:10px;">${escapeHtml((k.weaponId || 'gun').toUpperCase())}${hs}</span> <span style="color:${vc}">${escapeHtml(k.victimName)}</span>`;
  feed.prepend(el);
  while (feed.children.length > 4) feed.lastChild.remove();
  setTimeout(() => { if (el.parentNode) el.remove(); }, 4800);
}

function showHitmarker(isHeadshot, isKill) {
  const hm = $('hitmarker');
  hm.classList.remove('show', 'head', 'kill');
  void hm.offsetWidth;
  hm.classList.add('show');
  if (isKill) hm.classList.add('kill');
  else if (isHeadshot) hm.classList.add('head');
  clearTimeout(hitmarkerTimeout);
  hitmarkerTimeout = setTimeout(() => hm.classList.remove('show', 'head', 'kill'), 170);
}

function showDamageDir(relAngleRad) {
  const arrow = $('damage-arrow');
  const deg = (relAngleRad * 180) / Math.PI;
  arrow.style.transform = `translate(-50%, -50%) rotate(${-deg}deg)`;
  arrow.style.opacity = '0.92';
  clearTimeout(damageDirTimeout);
  damageDirTimeout = setTimeout(() => { arrow.style.opacity = '0'; }, 480);

  const vig = $('damage-vignette');
  vig.style.opacity = '0.95';
  clearTimeout(damageVigTimeout);
  damageVigTimeout = setTimeout(() => { vig.style.opacity = '0'; }, 240);
}

function renderScoreTable(tbody, rows, includeKd) {
  tbody.innerHTML = '';
  rows.forEach((r, idx) => {
    const tr = document.createElement('tr');
    if (r.isYou) tr.className = 'you';
    const kd = r.deaths > 0 ? (r.kills / r.deaths).toFixed(2) : r.kills.toFixed(2);
    tr.innerHTML = `<td>${idx + 1}</td><td>${escapeHtml(r.name)}${r.isBot ? ' <span style="color:var(--muted);font-size:10px;">BOT</span>' : ''}</td><td>${r.kills}</td><td>${r.deaths}</td>${includeKd ? `<td>${kd}</td>` : ''}`;
    tbody.appendChild(tr);
  });
}

function openPauseModal() {
  resetTouchVisuals();
  $('touch-controls').classList.add('hidden');
  renderScoreTable($('pause-board'), game._getScoreboard(), false);
  $('pause-modal').classList.remove('hidden');
  $('lock-prompt').classList.add('hidden');
}

function showMatchEnd(info) {
  resetTouchVisuals();
  $('touch-controls').classList.add('hidden');
  $('pause-modal').classList.add('hidden');
  $('end-modal').classList.remove('hidden');
  $('end-title').textContent = info.winner === 'DRAW' ? 'DRAW' : (info.won ? 'VICTORY' : 'DEFEAT');
  $('end-title').className = `modal-title ${info.won ? 'win' : 'lose'}`;
  $('end-subtitle').textContent = info.mode === 'tdm'
    ? `Final Score: BLUE ${info.teamScores.blue} — ORANGE ${info.teamScores.orange} (${info.winner})`
    : `Match Winner: ${info.winner}`;
  const playAgainBtn = $('btn-play-again');
  if (game.isMultiplayer && net.connected && !net.isHost) {
    playAgainBtn.textContent = 'Waiting for Host...';
    playAgainBtn.disabled = true;
    playAgainBtn.style.opacity = '0.6';
  } else {
    playAgainBtn.textContent = 'Play Again';
    playAgainBtn.disabled = false;
    playAgainBtn.style.opacity = '1';
  }
  renderScoreTable($('end-board'), info.scoreboard, true);
}

function exitToMainMenu() {
  resetTouchVisuals();
  $('pause-modal').classList.add('hidden');
  $('end-modal').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('touch-controls').classList.add('hidden');
  $('respawn-banner').classList.add('hidden');
  $('menu-overlay').classList.remove('hidden');
  $('mp-lobby-view').classList.add('hidden');
  $('mp-connect-view').classList.remove('hidden');
  $('mp-connect-view').style.display = 'flex';
  net.disconnect();
  net.stopAndroidLanHost();
  game.returnToMenu();
}

$('btn-pause').addEventListener('mousedown', (e) => e.stopPropagation());
$('btn-pause').addEventListener('click', (e) => {
  e.stopPropagation();
  game.setPaused(true);
  openPauseModal();
});
$('btn-resume').addEventListener('click', () => {
  $('pause-modal').classList.add('hidden');
  game.setPaused(false);
  updateTouchVisibility();
  if (!isTouchActive()) game.requestPointerLock();
});
$('btn-quit').addEventListener('click', exitToMainMenu);
$('btn-end-menu').addEventListener('click', exitToMainMenu);
$('btn-play-again').addEventListener('click', () => {
  if (game.isMultiplayer && net.connected) {
    if (net.isHost) {
      $('end-modal').classList.add('hidden');
      net.send({ type: 'start_match' });
    }
    return;
  }
  $('end-modal').classList.add('hidden');
  $('kill-feed').innerHTML = '';
  resetTouchVisuals();
  game.startOfflineMatch({
    playerName: $('player-name').value.trim().toUpperCase() || 'VANGUARD',
    mapId: state.mapId,
    mode: state.mode,
    difficulty: state.difficulty,
    botCount: state.botCount,
    targetKills: state.targetKills,
    weapon: state.weapon,
  });
  updateTouchVisibility();
  if (!isTouchActive()) game.requestPointerLock();
});

// Keep inputs clean and Web Audio alive across app switching / calls on Android
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (game.phase === 'playing') {
      game.clearInputs();
      resetTouchVisuals();
      if (!game.isMultiplayer) {
        game.setPaused(true);
        openPauseModal();
      }
    }
  } else {
    sound.unlock();
  }
});
window.addEventListener('blur', () => {
  if (game.phase === 'playing') {
    game.clearInputs();
    resetTouchVisuals();
  }
});

// ==================== MOBILE DUAL-THUMB TOUCH CONTROLS ====================
(function bindTouchControls() {
  // Left Virtual Joystick
  const joyZone = $('joy-zone');
  const joyBase = $('joy-base');
  const joyKnob = $('joy-knob');
  let joyId = null;
  let joyOrigin = { x: 0, y: 0 };
  const maxR = 40;

  joyZone.addEventListener('touchstart', (e) => {
    sound.unlock();
    if (joyId !== null) return;
    const t = e.changedTouches[0];
    joyId = t.identifier;
    joyOrigin = { x: t.clientX, y: t.clientY };
    const rect = joyZone.getBoundingClientRect();
    const baseHalf = (joyBase.offsetWidth || 112) / 2;
    const left = Math.max(4, Math.min(rect.width - baseHalf * 2 - 4, t.clientX - rect.left - baseHalf));
    const bottom = Math.max(4, Math.min(rect.height - baseHalf * 2 - 4, rect.bottom - t.clientY - baseHalf));
    joyBase.style.left = `${left}px`;
    joyBase.style.bottom = `${bottom}px`;
    e.preventDefault();
  }, { passive: false });

  joyZone.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier !== joyId) continue;
      const dx = t.clientX - joyOrigin.x;
      const dy = t.clientY - joyOrigin.y;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(maxR, dist);
      const ang = Math.atan2(dy, dx);
      const kx = Math.cos(ang) * clamped;
      const ky = Math.sin(ang) * clamped;
      joyKnob.style.transform = `translate(${kx}px, ${ky}px)`;
      game.setTouchMove(kx / maxR, ky / maxR);
      e.preventDefault();
    }
  }, { passive: false });

  const endJoy = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) {
        joyId = null;
        joyKnob.style.transform = 'translate(0, 0)';
        game.setTouchMove(0, 0);
      }
    }
  };
  joyZone.addEventListener('touchend', endJoy);
  joyZone.addEventListener('touchcancel', endJoy);

  // Right Look Drag Zone
  const lookZone = $('look-zone');
  let lookId = null;
  let lastLook = { x: 0, y: 0 };

  lookZone.addEventListener('touchstart', (e) => {
    sound.unlock();
    if (lookId !== null) return;
    const t = e.changedTouches[0];
    lookId = t.identifier;
    lastLook = { x: t.clientX, y: t.clientY };
    e.preventDefault();
  }, { passive: false });

  lookZone.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier !== lookId) continue;
      game.addLookDelta(t.clientX - lastLook.x, t.clientY - lastLook.y);
      lastLook = { x: t.clientX, y: t.clientY };
      e.preventDefault();
    }
  }, { passive: false });

  const endLook = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === lookId) lookId = null;
    }
  };
  lookZone.addEventListener('touchend', endLook);
  lookZone.addEventListener('touchcancel', endLook);

  // Fire Button (supports drag-while-firing aiming!)
  const fireBtn = $('btn-fire');
  let fireId = null;
  let lastFire = { x: 0, y: 0 };
  fireBtn.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    fireId = t.identifier;
    lastFire = { x: t.clientX, y: t.clientY };
    fireBtn.classList.add('active');
    game.setTouchFire(true);
    e.preventDefault();
  }, { passive: false });
  fireBtn.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier !== fireId) continue;
      game.addLookDelta(t.clientX - lastFire.x, t.clientY - lastFire.y);
      lastFire = { x: t.clientX, y: t.clientY };
      e.preventDefault();
    }
  }, { passive: false });
  const endFire = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === fireId) {
        fireId = null;
        fireBtn.classList.remove('active');
        game.setTouchFire(false);
      }
    }
  };
  fireBtn.addEventListener('touchend', endFire);
  fireBtn.addEventListener('touchcancel', endFire);

  // Secondary touch actions
  const tap = (id, fn) => {
    const el = $(id);
    el.addEventListener('touchstart', (e) => { fn(el); e.preventDefault(); }, { passive: false });
    el.addEventListener('click', (e) => { if (e.pointerType !== 'touch') fn(el); });
  };
  tap('btn-ads', (el) => { game.toggleAds(); el.classList.toggle('active', game.touchAds); });
  tap('btn-jump', () => game.triggerJump());
  tap('btn-crouch', (el) => { game.toggleCrouch(); el.classList.toggle('active', game.touchCrouch); });
  tap('btn-reload', () => game.triggerReload());
  tap('btn-swap', () => game.cycleWeapon(1));

  resetTouchVisuals = () => {
    joyId = null;
    lookId = null;
    fireId = null;
    joyKnob.style.transform = 'translate(0, 0)';
    fireBtn.classList.remove('active');
    $('btn-ads').classList.remove('active');
    $('btn-crouch').classList.toggle('active', Boolean(game.touchCrouch));
  };
})();

// Android hardware back button handler (returns true when consumed, false to exit app)
window.vfpsHandleBack = () => {
  if (game.phase === 'playing') {
    game.setPaused(true);
    openPauseModal();
    return true;
  }
  if (game.phase === 'paused') {
    $('pause-modal').classList.add('hidden');
    game.setPaused(false);
    updateTouchVisibility();
    return true;
  }
  if (game.phase === 'ended') {
    exitToMainMenu();
    return true;
  }
  if (!$('mp-lobby-view').classList.contains('hidden')) {
    $('btn-leave-lobby').click();
    return true;
  }
  if (!$('panel-bots').classList.contains('hidden')) {
    return false;
  }
  $('tab-bots').click();
  return true;
};

