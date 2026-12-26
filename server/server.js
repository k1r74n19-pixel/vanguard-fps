import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 8765);
const STATIC_DIR = path.resolve(__dirname, '../web/dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
};

const rooms = new Map(); // code -> { code, hostId, inMatch, config, clients: Map<playerId, { ws, id, name, team }> }
let nextPlayerNum = 1;

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? makeRoomCode() : code;
}

function defaultConfig(override = {}) {
  return {
    mapId: override.mapId === 'foundry' ? 'foundry' : 'outpost',
    mode: override.mode === 'tdm' ? 'tdm' : 'ffa',
    difficulty: ['recruit', 'veteran', 'elite'].includes(override.difficulty) ? override.difficulty : 'veteran',
    botCount: Math.max(0, Math.min(6, Number(override.botCount ?? 2))),
    targetKills: Math.max(5, Math.min(50, Number(override.targetKills ?? 15))),
  };
}

function serializeRoom(room) {
  return {
    type: 'room_state',
    roomCode: room.code,
    hostId: room.hostId,
    inMatch: room.inMatch,
    config: room.config,
    players: Array.from(room.clients.values()).map((c) => ({
      id: c.id,
      name: c.name,
      team: c.team,
      isHost: c.id === room.hostId,
    })),
  };
}

function sendJson(ws, obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
  }
}

function broadcastRoom(room, obj, excludeId = null) {
  const payload = JSON.stringify(obj);
  for (const c of room.clients.values()) {
    if (excludeId && c.id === excludeId) continue;
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function pickBalancedTeam(room) {
  let blue = 0, orange = 0;
  for (const c of room.clients.values()) {
    if (c.team === 'blue') blue++;
    else orange++;
  }
  return blue <= orange ? 'blue' : 'orange';
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  if (!fs.existsSync(STATIC_DIR)) {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Vanguard FPS WebSocket Server is running. Build web/dist to serve the browser client.');
    return;
  }
  let filePath = path.join(STATIC_DIR, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(STATIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(STATIC_DIR, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  let player = null;
  let room = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      sendJson(ws, { type: 'pong', t: msg.t });
      return;
    }

    if (msg.type === 'hello') {
      const playerId = `p_${nextPlayerNum++}`;
      const name = String(msg.name || 'OPERATOR').toUpperCase().slice(0, 14);
      let targetRoom = null;

      if (msg.action === 'create') {
        const code = makeRoomCode();
        targetRoom = { code, hostId: playerId, inMatch: false, config: defaultConfig(msg.config || {}), clients: new Map() };
        rooms.set(code, targetRoom);
      } else {
        const requested = String(msg.roomCode || '').toUpperCase().trim();
        if (requested && rooms.has(requested)) {
          targetRoom = rooms.get(requested);
        } else if (!requested && rooms.size > 0) {
          targetRoom = rooms.values().next().value;
        } else if (!requested) {
          const code = makeRoomCode();
          targetRoom = { code, hostId: playerId, inMatch: false, config: defaultConfig(msg.config || {}), clients: new Map() };
          rooms.set(code, targetRoom);
        } else {
          sendJson(ws, { type: 'error', message: `Room ${requested} not found.` });
          ws.close();
          return;
        }
      }

      if (targetRoom.clients.size >= 8) {
        sendJson(ws, { type: 'error', message: 'Room is full (max 8 players).' });
        ws.close();
        return;
      }

      const team = pickBalancedTeam(targetRoom);
      player = { ws, id: playerId, name, team };
      room = targetRoom;
      room.clients.set(playerId, player);

      sendJson(ws, {
        type: 'welcome',
        playerId,
        roomCode: room.code,
        isHost: room.hostId === playerId,
      });
      broadcastRoom(room, serializeRoom(room));
      return;
    }

    if (!player || !room) return;

    if (msg.type === 'set_config' && room.hostId === player.id) {
      room.config = defaultConfig(msg.config || {});
      broadcastRoom(room, serializeRoom(room));
    } else if (msg.type === 'set_team') {
      player.team = player.team === 'blue' ? 'orange' : 'blue';
      broadcastRoom(room, serializeRoom(room));
    } else if (msg.type === 'start_match' && room.hostId === player.id) {
      room.inMatch = true;
      broadcastRoom(room, {
        type: 'match_started',
        ...room.config,
        players: Array.from(room.clients.values()).map((c) => ({ id: c.id, name: c.name, team: c.team })),
      });
    } else if (['player_state', 'shot', 'hit', 'kill', 'bot_batch', 'pickup', 'match_end'].includes(msg.type)) {
      if (msg.type === 'match_end') room.inMatch = false;
      broadcastRoom(room, msg, player.id);
    }
  });

  ws.on('close', () => {
    if (!room || !player) return;
    room.clients.delete(player.id);
    broadcastRoom(room, { type: 'player_left', id: player.id });
    if (room.clients.size === 0) {
      rooms.delete(room.code);
    } else {
      if (room.hostId === player.id) {
        room.hostId = room.clients.keys().next().value;
      }
      broadcastRoom(room, serializeRoom(room));
    }
  });
});

function getLanIps() {
  const out = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] || []) {
      if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
  }
  return out;
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Vanguard FPS server listening on port ${PORT}`);
  for (const ip of getLanIps()) {
    console.log(`  LAN Browser: http://${ip}:${PORT}`);
    console.log(`  LAN WebSocket: ws://${ip}:${PORT}`);
  }
});
