package com.vanguard.fps;

import android.content.Context;
import android.content.res.AssetManager;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Pure-Java embedded static HTTP asset server (loopback for WebView + optional LAN share)
 * and RFC 6455 WebSocket multiplayer room server + UDP discovery beacon.
 * Zero external JAR dependencies.
 */
public class LanGameServer {
    public static final int LAN_HTTP_PORT = 8764;
    public static final int LAN_WS_PORT = 8765;
    public static final int DISCOVERY_PORT = 8766;
    private static final String WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

    private final AssetManager assets;
    private ServerSocket localHttpSocket;
    private volatile int localHttpPort = 0;
    private volatile boolean localRunning = false;

    private volatile boolean lanRunning = false;
    private ServerSocket lanHttpSocket;
    private ServerSocket lanWsSocket;
    private Thread beaconThread;
    private volatile String roomName = "VANGUARD ROOM";
    private volatile String roomCode = "LAN1";
    private volatile String hostPlayerId = null;
    private volatile boolean inMatch = false;
    private volatile JSONObject roomConfig = defaultConfig();

    private final AtomicInteger nextPlayerId = new AtomicInteger(1);
    private final Map<String, ClientSession> clients = new ConcurrentHashMap<>();
    private final List<ClientSession> clientOrder = new CopyOnWriteArrayList<>();

    public LanGameServer(Context context) {
        this.assets = context.getAssets();
    }

    private static JSONObject defaultConfig() {
        JSONObject o = new JSONObject();
        try {
            o.put("mapId", "outpost");
            o.put("mode", "ffa");
            o.put("difficulty", "veteran");
            o.put("botCount", 2);
            o.put("targetKills", 15);
        } catch (Exception ignored) {}
        return o;
    }

    private static String makeRoomCode() {
        String chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        Random r = new Random();
        StringBuilder sb = new StringBuilder(4);
        for (int i = 0; i < 4; i++) sb.append(chars.charAt(r.nextInt(chars.length())));
        return sb.toString();
    }

    public synchronized int startLocalLoopbackHttp() throws IOException {
        if (localRunning && localHttpPort > 0) return localHttpPort;
        localHttpSocket = new ServerSocket();
        localHttpSocket.setReuseAddress(true);
        localHttpSocket.bind(new InetSocketAddress("127.0.0.1", 0));
        localHttpPort = localHttpSocket.getLocalPort();
        localRunning = true;
        Thread t = new Thread(() -> acceptHttpLoop(localHttpSocket, () -> localRunning), "VfpsLocalHttp");
        t.setDaemon(true);
        t.start();
        return localHttpPort;
    }

    public synchronized JSONObject startLanHost(String name) {
        JSONObject res = new JSONObject();
        try {
            stopLanHost();
            roomName = (name == null || name.trim().isEmpty()) ? "VANGUARD ROOM" : name.trim().toUpperCase();
            if (roomName.length() > 24) roomName = roomName.substring(0, 24);
            roomCode = makeRoomCode();
            roomConfig = defaultConfig();
            hostPlayerId = null;
            inMatch = false;
            clients.clear();
            clientOrder.clear();

            lanWsSocket = new ServerSocket();
            lanWsSocket.setReuseAddress(true);
            lanWsSocket.bind(new InetSocketAddress("0.0.0.0", LAN_WS_PORT));

            lanHttpSocket = new ServerSocket();
            lanHttpSocket.setReuseAddress(true);
            lanHttpSocket.bind(new InetSocketAddress("0.0.0.0", LAN_HTTP_PORT));

            lanRunning = true;

            Thread wsAccept = new Thread(() -> {
                while (lanRunning) {
                    try {
                        Socket s = lanWsSocket.accept();
                        s.setTcpNoDelay(true);
                        Thread ct = new Thread(() -> handleWebSocketClient(s), "VfpsWsClient");
                        ct.setDaemon(true);
                        ct.start();
                    } catch (IOException e) {
                        if (!lanRunning) break;
                    }
                }
            }, "VfpsLanWs");
            wsAccept.setDaemon(true);
            wsAccept.start();

            Thread httpAccept = new Thread(() -> acceptHttpLoop(lanHttpSocket, () -> lanRunning), "VfpsLanHttp");
            httpAccept.setDaemon(true);
            httpAccept.start();

            beaconThread = new Thread(this::runBeaconLoop, "VfpsBeacon");
            beaconThread.setDaemon(true);
            beaconThread.start();

            res.put("ok", true);
            res.put("ip", getLocalIpAddress());
            res.put("wsPort", LAN_WS_PORT);
            res.put("httpPort", LAN_HTTP_PORT);
            res.put("roomCode", roomCode);
        } catch (Exception e) {
            stopLanHost();
            try {
                res.put("ok", false);
                res.put("error", e.getMessage());
            } catch (Exception ignored) {}
        }
        return res;
    }

    public synchronized void stopLanHost() {
        lanRunning = false;
        for (ClientSession c : clientOrder) c.close();
        clients.clear();
        clientOrder.clear();
        hostPlayerId = null;
        if (lanWsSocket != null) {
            try { lanWsSocket.close(); } catch (IOException ignored) {}
            lanWsSocket = null;
        }
        if (lanHttpSocket != null) {
            try { lanHttpSocket.close(); } catch (IOException ignored) {}
            lanHttpSocket = null;
        }
        if (beaconThread != null) {
            beaconThread.interrupt();
            beaconThread = null;
        }
    }

    public synchronized void shutdownAll() {
        stopLanHost();
        localRunning = false;
        if (localHttpSocket != null) {
            try { localHttpSocket.close(); } catch (IOException ignored) {}
            localHttpSocket = null;
        }
    }

    private interface Flag { boolean get(); }

    private void acceptHttpLoop(ServerSocket ss, Flag running) {
        while (running.get()) {
            try {
                Socket s = ss.accept();
                Thread t = new Thread(() -> serveHttp(s), "VfpsHttpReq");
                t.setDaemon(true);
                t.start();
            } catch (IOException e) {
                if (!running.get()) break;
            }
        }
    }

    private void serveHttp(Socket socket) {
        try (Socket s = socket;
             InputStream rawIn = s.getInputStream();
             OutputStream rawOut = new BufferedOutputStream(s.getOutputStream())) {
            s.setSoTimeout(5000);
            String reqLine = readLineAscii(rawIn);
            if (reqLine == null || reqLine.isEmpty()) return;
            // Drain headers
            String line;
            while ((line = readLineAscii(rawIn)) != null && !line.isEmpty()) { /* ignore */ }

            String[] parts = reqLine.split(" ");
            String target = parts.length >= 2 ? parts[1] : "/";
            int q = target.indexOf('?');
            if (q >= 0) target = target.substring(0, q);
            if (target.equals("/health")) {
                byte[] body = "{\"ok\":true}".getBytes(StandardCharsets.UTF_8);
                writeHttpResponse(rawOut, 200, "OK", "application/json", body);
                return;
            }
            if (target.equals("/") || target.isEmpty()) target = "/index.html";
            if (target.equals("/favicon.ico")) target = "/favicon.png";
            if (target.contains("..") || !target.startsWith("/")) target = "/index.html";
            String assetPath = "www" + target;
            byte[] data = readAsset(assetPath);
            if (data == null) {
                assetPath = "www/index.html";
                data = readAsset(assetPath);
            }
            if (data == null) {
                writeHttpResponse(rawOut, 404, "Not Found", "text/plain", "Not found".getBytes(StandardCharsets.UTF_8));
                return;
            }
            writeHttpResponse(rawOut, 200, "OK", mimeType(assetPath), data);
        } catch (IOException ignored) {}
    }

    private void writeHttpResponse(OutputStream out, int code, String status, String mime, byte[] body) throws IOException {
        String header = "HTTP/1.1 " + code + " " + status + "\r\n" +
                "Content-Type: " + mime + "\r\n" +
                "Content-Length: " + body.length + "\r\n" +
                "Cache-Control: no-cache\r\n" +
                "Connection: close\r\n\r\n";
        out.write(header.getBytes(StandardCharsets.US_ASCII));
        out.write(body);
        out.flush();
    }

    private byte[] readAsset(String path) {
        try (InputStream is = assets.open(path);
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) != -1) baos.write(buf, 0, n);
            return baos.toByteArray();
        } catch (IOException e) {
            return null;
        }
    }

    private static String mimeType(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html")) return "text/html; charset=utf-8";
        if (p.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (p.endsWith(".css")) return "text/css; charset=utf-8";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    private void handleWebSocketClient(Socket socket) {
        ClientSession session = null;
        try {
            InputStream in = new BufferedInputStream(socket.getInputStream());
            OutputStream out = new BufferedOutputStream(socket.getOutputStream());
            // Parse HTTP Upgrade request
            String reqLine = readLineAscii(in);
            if (reqLine == null) { socket.close(); return; }
            String wsKey = null;
            String hdr;
            while ((hdr = readLineAscii(in)) != null && !hdr.isEmpty()) {
                int idx = hdr.indexOf(':');
                if (idx > 0 && hdr.substring(0, idx).trim().equalsIgnoreCase("Sec-WebSocket-Key")) {
                    wsKey = hdr.substring(idx + 1).trim();
                }
            }
            if (wsKey == null) { socket.close(); return; }
            MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
            byte[] acceptHash = sha1.digest((wsKey + WS_MAGIC).getBytes(StandardCharsets.US_ASCII));
            String acceptKey = Base64.encodeToString(acceptHash, Base64.NO_WRAP);
            String resp = "HTTP/1.1 101 Switching Protocols\r\n" +
                    "Upgrade: websocket\r\n" +
                    "Connection: Upgrade\r\n" +
                    "Sec-WebSocket-Accept: " + acceptKey + "\r\n\r\n";
            out.write(resp.getBytes(StandardCharsets.US_ASCII));
            out.flush();

            String pid = "p_" + nextPlayerId.getAndIncrement();
            session = new ClientSession(pid, socket, out);
            DataInputStream dis = new DataInputStream(in);

            while (lanRunning && !socket.isClosed()) {
                int b0 = dis.readUnsignedByte();
                int opcode = b0 & 0x0F;
                if (opcode == 0x08) { // Close handshake
                    try { session.sendFrame(0x08, new byte[0]); } catch (Exception ignored) {}
                    break;
                }

                int b1 = dis.readUnsignedByte();
                boolean masked = (b1 & 0x80) != 0;
                long len = b1 & 0x7F;
                if (len == 126) {
                    len = dis.readUnsignedShort();
                } else if (len == 127) {
                    len = dis.readLong();
                }
                if (len > 1024 * 512) break; // guard huge frames

                byte[] maskKey = new byte[4];
                if (masked) dis.readFully(maskKey);
                byte[] payload = new byte[(int) len];
                dis.readFully(payload);
                if (masked) {
                    for (int i = 0; i < payload.length; i++) payload[i] ^= maskKey[i & 3];
                }

                if (opcode == 0x09) { // Ping -> Pong
                    session.sendFrame(0x0A, payload);
                    continue;
                }
                if (opcode != 0x01) continue; // Text only

                String text = new String(payload, StandardCharsets.UTF_8);
                processMessage(session, text);
            }
        } catch (Exception ignored) {
        } finally {
            if (session != null) {
                removeClient(session);
            } else {
                try { socket.close(); } catch (IOException ignored) {}
            }
        }
    }

    private void processMessage(ClientSession session, String raw) {
        try {
            JSONObject msg = new JSONObject(raw);
            String type = msg.optString("type", "");

            if ("ping".equals(type)) {
                JSONObject pong = new JSONObject();
                pong.put("type", "pong");
                pong.put("t", msg.opt("t"));
                session.sendJson(pong);
                return;
            }

            if ("hello".equals(type)) {
                if (clients.size() >= 8) {
                    JSONObject err = new JSONObject();
                    err.put("type", "error");
                    err.put("message", "Room is full (max 8 players).");
                    session.sendJson(err);
                    try { Thread.sleep(50); } catch (InterruptedException ignored) {}
                    try { session.sendFrame(0x08, new byte[0]); } catch (Exception ignored) {}
                    session.close();
                    return;
                }
                String name = msg.optString("name", "OPERATOR").trim().toUpperCase();
                if (name.isEmpty()) name = "OPERATOR";
                if (name.length() > 14) name = name.substring(0, 14);
                session.name = name;
                session.team = pickBalancedTeam();
                if (hostPlayerId == null) {
                    hostPlayerId = session.id;
                    if (msg.optJSONObject("config") != null) {
                        roomConfig = sanitizeConfig(msg.optJSONObject("config"));
                    }
                }
                clients.put(session.id, session);
                clientOrder.add(session);

                JSONObject wel = new JSONObject();
                wel.put("type", "welcome");
                wel.put("playerId", session.id);
                wel.put("roomCode", roomCode);
                wel.put("isHost", session.id.equals(hostPlayerId));
                session.sendJson(wel);
                broadcast(buildRoomState(), null);
                return;
            }

            if (!clients.containsKey(session.id)) return;

            if ("set_config".equals(type) && session.id.equals(hostPlayerId)) {
                roomConfig = sanitizeConfig(msg.optJSONObject("config"));
                broadcast(buildRoomState(), null);
            } else if ("set_team".equals(type)) {
                session.team = "blue".equals(session.team) ? "orange" : "blue";
                broadcast(buildRoomState(), null);
            } else if ("start_match".equals(type) && session.id.equals(hostPlayerId)) {
                inMatch = true;
                JSONObject start = new JSONObject();
                start.put("type", "match_started");
                start.put("mapId", roomConfig.optString("mapId", "outpost"));
                start.put("mode", roomConfig.optString("mode", "ffa"));
                start.put("difficulty", roomConfig.optString("difficulty", "veteran"));
                start.put("botCount", roomConfig.optInt("botCount", 2));
                start.put("targetKills", roomConfig.optInt("targetKills", 15));
                JSONArray arr = new JSONArray();
                for (ClientSession c : clientOrder) {
                    JSONObject p = new JSONObject();
                    p.put("id", c.id);
                    p.put("name", c.name);
                    p.put("team", c.team);
                    arr.put(p);
                }
                start.put("players", arr);
                broadcast(start, null);
            } else if ("player_state".equals(type) || "shot".equals(type) || "hit".equals(type)
                    || "kill".equals(type) || "bot_batch".equals(type) || "pickup".equals(type)
                    || "match_end".equals(type)) {
                if ("match_end".equals(type)) inMatch = false;
                broadcast(raw, session.id);
            }
        } catch (Exception ignored) {}
    }

    private JSONObject sanitizeConfig(JSONObject in) {
        if (in == null) return defaultConfig();
        JSONObject o = new JSONObject();
        try {
            String m = in.optString("mapId", "outpost");
            o.put("mapId", "foundry".equals(m) ? "foundry" : "outpost");
            String mode = in.optString("mode", "ffa");
            o.put("mode", "tdm".equals(mode) ? "tdm" : "ffa");
            String diff = in.optString("difficulty", "veteran");
            o.put("difficulty", ("recruit".equals(diff) || "elite".equals(diff)) ? diff : "veteran");
            o.put("botCount", Math.max(0, Math.min(6, in.optInt("botCount", 2))));
            o.put("targetKills", Math.max(5, Math.min(50, in.optInt("targetKills", 15))));
        } catch (Exception ignored) {}
        return o;
    }

    private String pickBalancedTeam() {
        int b = 0, o = 0;
        for (ClientSession c : clientOrder) {
            if ("blue".equals(c.team)) b++;
            else o++;
        }
        return b <= o ? "blue" : "orange";
    }

    private JSONObject buildRoomState() {
        JSONObject rs = new JSONObject();
        try {
            rs.put("type", "room_state");
            rs.put("roomCode", roomCode);
            rs.put("hostId", hostPlayerId == null ? "" : hostPlayerId);
            rs.put("inMatch", inMatch);
            rs.put("config", roomConfig);
            JSONArray players = new JSONArray();
            for (ClientSession c : clientOrder) {
                JSONObject p = new JSONObject();
                p.put("id", c.id);
                p.put("name", c.name);
                p.put("team", c.team);
                p.put("isHost", c.id.equals(hostPlayerId));
                players.put(p);
            }
            rs.put("players", players);
        } catch (Exception ignored) {}
        return rs;
    }

    private void removeClient(ClientSession session) {
        session.close();
        if (clients.remove(session.id) == null) return;
        clientOrder.remove(session);
        try {
            JSONObject left = new JSONObject();
            left.put("type", "player_left");
            left.put("id", session.id);
            broadcast(left, null);
        } catch (Exception ignored) {}
        if (session.id.equals(hostPlayerId)) {
            hostPlayerId = clientOrder.isEmpty() ? null : clientOrder.get(0).id;
        }
        if (!clientOrder.isEmpty()) {
            broadcast(buildRoomState(), null);
        }
    }

    private void broadcast(JSONObject obj, String excludeId) {
        broadcast(obj.toString(), excludeId);
    }

    private void broadcast(String jsonText, String excludeId) {
        byte[] bytes = jsonText.getBytes(StandardCharsets.UTF_8);
        for (ClientSession c : clientOrder) {
            if (excludeId != null && excludeId.equals(c.id)) continue;
            c.sendFrame(0x01, bytes);
        }
    }

    private void runBeaconLoop() {
        try (DatagramSocket ds = new DatagramSocket()) {
            ds.setBroadcast(true);
            while (lanRunning) {
                String ip = getLocalIpAddress();
                JSONObject payload = new JSONObject();
                payload.put("app", "vanguard-fps");
                payload.put("name", roomName);
                payload.put("roomCode", roomCode);
                payload.put("ip", ip);
                payload.put("wsPort", LAN_WS_PORT);
                payload.put("httpPort", LAN_HTTP_PORT);
                payload.put("players", clientOrder.size());
                byte[] data = payload.toString().getBytes(StandardCharsets.UTF_8);
                try {
                    DatagramPacket pkt = new DatagramPacket(data, data.length, InetAddress.getByName("255.255.255.255"), DISCOVERY_PORT);
                    ds.send(pkt);
                } catch (Exception ignored) {}
                // Also try subnet broadcast for mobile hotspots
                if (ip != null && ip.contains(".")) {
                    int lastDot = ip.lastIndexOf('.');
                    String sub = ip.substring(0, lastDot + 1) + "255";
                    try {
                        DatagramPacket pkt = new DatagramPacket(data, data.length, InetAddress.getByName(sub), DISCOVERY_PORT);
                        ds.send(pkt);
                    } catch (Exception ignored) {}
                }
                Thread.sleep(1500);
            }
        } catch (Exception ignored) {}
    }

    public static String getLocalIpAddress() {
        String fallback = "";
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface ni = ifaces.nextElement();
                if (!ni.isUp() || ni.isLoopback()) continue;
                String name = ni.getName().toLowerCase();
                Enumeration<InetAddress> addrs = ni.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress a = addrs.nextElement();
                    if (a instanceof Inet4Address && !a.isLoopbackAddress()) {
                        String ip = a.getHostAddress();
                        if (name.contains("wlan") || name.contains("ap") || name.contains("swlan")
                                || name.contains("softap") || name.contains("rndis") || name.contains("tether")) {
                            return ip;
                        }
                        if (fallback.isEmpty()) fallback = ip;
                    }
                }
            }
        } catch (Exception ignored) {}
        return fallback;
    }

    private static String readLineAscii(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int c;
        boolean gotAny = false;
        while ((c = in.read()) != -1) {
            gotAny = true;
            if (c == '\n') break;
            if (c != '\r') buf.write(c);
            if (buf.size() > 8192) break;
        }
        if (!gotAny && buf.size() == 0) return null;
        return new String(buf.toByteArray(), StandardCharsets.US_ASCII);
    }

    private static class ClientSession {
        final String id;
        final Socket socket;
        final OutputStream out;
        volatile String name = "OPERATOR";
        volatile String team = "blue";

        ClientSession(String id, Socket socket, OutputStream out) {
            this.id = id;
            this.socket = socket;
            this.out = out;
        }

        void sendJson(JSONObject obj) {
            sendFrame(0x01, obj.toString().getBytes(StandardCharsets.UTF_8));
        }

        synchronized void sendFrame(int opcode, byte[] payload) {
            if (socket.isClosed()) return;
            try {
                out.write(0x80 | (opcode & 0x0F));
                int len = payload.length;
                if (len < 126) {
                    out.write(len);
                } else if (len < 65536) {
                    out.write(126);
                    out.write((len >> 8) & 0xFF);
                    out.write(len & 0xFF);
                } else {
                    out.write(127);
                    for (int i = 7; i >= 0; i--) {
                        out.write((int) ((len >> (8 * i)) & 0xFF));
                    }
                }
                out.write(payload);
                out.flush();
            } catch (IOException e) {
                close();
            }
        }

        void close() {
            try { socket.close(); } catch (IOException ignored) {}
        }
    }
}
