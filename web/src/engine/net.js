// Unified multiplayer WebSocket client + Android native LAN/Hotspot bridge

export function getAndroidBridge() {
  return typeof window !== 'undefined' && window.VanguardAndroid ? window.VanguardAndroid : null;
}

export class NetClient {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.isHost = false;
    this.roomCode = '';
    this.playerId = '';
    this.url = '';
    this.rtt = 0;
    this._pingTimer = null;
    this._handlers = new Map();
  }

  on(type, fn) {
    this._handlers.set(type, fn);
  }

  _emit(type, payload) {
    const fn = this._handlers.get(type);
    if (fn) fn(payload);
  }

  connect(url, opts = {}) {
    return new Promise((resolve, reject) => {
      this.disconnect();
      this.url = url;
      let settled = false;

      let ws;
      try {
        ws = new WebSocket(url);
      } catch (err) {
        reject(err);
        return;
      }
      this.ws = ws;

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ws.close(); } catch {}
          reject(new Error('Connection timed out'));
        }
      }, 6000);

      ws.onopen = () => {
        clearTimeout(timeout);
        this.connected = true;
        this.send({
          type: 'hello',
          name: opts.name || 'OPERATOR',
          action: opts.action || 'join',
          roomCode: (opts.roomCode || '').toUpperCase(),
          config: opts.config || null,
        });
        this._startPing();
        if (!settled) {
          settled = true;
          resolve();
        }
        this._emit('open', { url });
      };

      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === 'pong' && msg.t) {
          this.rtt = Math.max(0, Math.round(performance.now() - msg.t));
          this._emit('rtt', this.rtt);
          return;
        }
        if (msg.type === 'welcome') {
          this.playerId = msg.playerId;
          this.roomCode = msg.roomCode;
          this.isHost = Boolean(msg.isHost);
        }
        if (msg.type === 'room_state' && msg.hostId) {
          this.isHost = msg.hostId === this.playerId;
          this.roomCode = msg.roomCode || this.roomCode;
        }
        this._emit(msg.type, msg);
      };

      ws.onerror = () => {
        if (!settled) {
          clearTimeout(timeout);
          settled = true;
          reject(new Error('Unable to reach server'));
        }
        this._emit('error', { message: 'Network error' });
      };

      ws.onclose = () => {
        clearTimeout(timeout);
        this._stopPing();
        const wasConnected = this.connected;
        this.connected = false;
        this.ws = null;
        if (wasConnected) {
          this._emit('close', {});
        } else if (!settled) {
          settled = true;
          reject(new Error('Connection closed'));
        }
      };
    });
  }

  send(msg) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  _startPing() {
    this._stopPing();
    this._pingTimer = setInterval(() => {
      this.send({ type: 'ping', t: performance.now() });
    }, 2500);
  }

  _stopPing() {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
  }

  disconnect() {
    this._stopPing();
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      this.connected = false;
      try { old.close(); } catch {}
    }
    this.isHost = false;
    this.roomCode = '';
    this.playerId = '';
  }

  // Host LAN / Hotspot server directly on Android APK
  startAndroidLanHost(roomName = 'VANGUARD ROOM') {
    const bridge = getAndroidBridge();
    if (!bridge || !bridge.startLanHost) return null;
    try {
      const raw = bridge.startLanHost(roomName);
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  stopAndroidLanHost() {
    const bridge = getAndroidBridge();
    if (bridge && bridge.stopLanHost) {
      try { bridge.stopLanHost(); } catch {}
    }
  }

  scanAndroidLanRooms() {
    const bridge = getAndroidBridge();
    if (!bridge || !bridge.getDiscoveredRooms) return [];
    try {
      return JSON.parse(bridge.getDiscoveredRooms() || '[]');
    } catch {
      return [];
    }
  }

  getAndroidLocalIp() {
    const bridge = getAndroidBridge();
    if (!bridge || !bridge.getLocalIp) return '';
    try {
      return bridge.getLocalIp() || '';
    } catch {
      return '';
    }
  }
}

export function normalizeWsUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return defaultServerWsUrl();
  if (/^wss?:\/\//i.test(trimmed)) return trimmed;
  if (/^https:\/\//i.test(trimmed)) return `wss://${trimmed.slice(8)}`;
  if (/^http:\/\//i.test(trimmed)) return `ws://${trimmed.slice(7)}`;
  const hostPart = trimmed.split('/')[0];
  const hasPort = /:\d+$/.test(hostPart) || hostPart.endsWith(']');
  return `ws://${hasPort ? trimmed : `${trimmed}:8765`}`;
}

export function defaultServerWsUrl() {
  if (typeof window === 'undefined') return 'ws://localhost:8765';
  const loc = window.location;
  // When opened via Node server or Android host HTTP server
  if (loc.protocol === 'https:') {
    return `wss://${loc.host}`;
  }
  if (loc.protocol === 'http:' && loc.hostname && loc.hostname !== '127.0.0.1' && loc.hostname !== 'localhost') {
    // If served by Android LanGameServer HTTP (8764), WS is on 8765
    const wsPort = loc.port === '8764' ? '8765' : loc.port;
    return `ws://${loc.hostname}${wsPort ? ':' + wsPort : ''}`;
  }
  return 'ws://localhost:8765';
}
