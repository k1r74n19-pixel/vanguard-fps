package com.vanguard.fps;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Listens for UDP LAN room discovery beacons broadcasted by nearby Vanguard FPS hosts.
 */
public class LanDiscovery {
    private static class Entry {
        final JSONObject json;
        final long seenAt;
        Entry(JSONObject json, long seenAt) {
            this.json = json;
            this.seenAt = seenAt;
        }
    }

    private volatile boolean running = false;
    private DatagramSocket socket;
    private Thread thread;
    private final Map<String, Entry> rooms = new ConcurrentHashMap<>();

    public synchronized void start() {
        if (running) return;
        running = true;
        thread = new Thread(() -> {
            try {
                socket = new DatagramSocket(null);
                socket.setReuseAddress(true);
                socket.bind(new InetSocketAddress(LanGameServer.DISCOVERY_PORT));
                byte[] buf = new byte[1024];
                while (running) {
                    DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                    socket.receive(pkt);
                    String text = new String(pkt.getData(), 0, pkt.getLength(), StandardCharsets.UTF_8);
                    try {
                        JSONObject o = new JSONObject(text);
                        if (!"vanguard-fps".equals(o.optString("app"))) continue;
                        String ip = o.optString("ip", "");
                        if (ip.isEmpty()) ip = pkt.getAddress().getHostAddress();
                        o.put("ip", ip);
                        String key = ip + ":" + o.optInt("wsPort", LanGameServer.LAN_WS_PORT);
                        rooms.put(key, new Entry(o, System.currentTimeMillis()));
                    } catch (Exception ignored) {}
                }
            } catch (Exception e) {
                if (running) {
                    android.util.Log.w("VanguardFPS", "LAN discovery stopped: " + e.getMessage());
                }
            } finally {
                stop();
            }
        }, "VfpsLanDiscovery");
        thread.setDaemon(true);
        thread.start();
    }

    public synchronized void stop() {
        running = false;
        if (socket != null) {
            socket.close();
            socket = null;
        }
    }

    public String getRoomsJson() {
        long now = System.currentTimeMillis();
        JSONArray arr = new JSONArray();
        Iterator<Map.Entry<String, Entry>> it = rooms.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, Entry> e = it.next();
            if (now - e.getValue().seenAt > 6500) {
                it.remove();
            } else {
                arr.put(e.getValue().json);
            }
        }
        return arr.toString();
    }
}
