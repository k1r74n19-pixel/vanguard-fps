# Vanguard FPS

3D tactical first-person shooter supporting **offline AI bot battles**, **serverless LAN/hotspot multiplayer** directly inside the Android APK, and **dedicated WebSocket room multiplayer** playable in any desktop or mobile browser.

## Features

- **Play vs Smart AI Bots (Offline)** — Choose between **Free-For-All (FFA)** and **Team Deathmatch (TDM)**, **1–7 bots**, and **3 difficulty tiers** (Easy / Med / Pro). Bots navigate via BFS waypoint pathfinding, fight with line-of-sight checks, strafe during combat, turn toward gunfire/damage, seek health pickups when injured, and reload behind cover.
- **Multiplayer (Zero-Server LAN/Hotspot + Dedicated WebSocket)**
  - **Android APK LAN Host**: One phone taps **Host LAN Match On This Phone** to start an embedded pure-Java RFC 6455 WebSocket server (`:8765`), static HTTP server (`:8764`), and UDP discovery beacon (`:8766`). Nearby phones on the same Wi-Fi or mobile hotspot auto-discover the room — and friends without the APK can even join via browser at `http://<host-ip>:8764`!
  - **Dedicated / Online Server**: Run `node server/server.js` for multi-room 4-letter room codes, team balancing, host migration, live ping/RTT, and optional bot fill alongside human players.
- **Two Tactical 3D Maps** — **Sunlit Outpost** (desert courtyard, ramparts, stacked crates) and **Iron Foundry** (industrial steel hall, raised catwalks, trusses), built with procedural PBR Canvas textures.
- **4 Weapons & Crisp Gunfeel** — **VX-47** Assault Rifle, **K-90** SMG, **M-24** Marksman Sniper (with optical scope overlay), and **P-12** Sidearm. Recoil, ADS zoom, reload animations, tracer beams, hit sparks, headshots, hitmarkers, directional damage arrows, dynamic crosshair, rotating radar/minimap, kill feed, and procedural Web Audio SFX.
- **Desktop & Mobile Touch Controls** — Full Pointer Lock + keyboard/mouse support on PC, plus dual-thumb virtual joystick, drag-to-look, drag-while-firing **FIRE** button, **ADS**, **JUMP**, **DUCK**, **RLD**, **SWAP**, and optional **Auto-Fire** on mobile.

## Controls

| Platform | Move | Aim | Fire | ADS / Scope | Reload | Swap | Jump / Crouch |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Desktop** | `WASD` / Arrows (`Shift` Sprint) | Mouse | Left Click | Right Click | `R` | `1–4` / `Q` / Scroll | `Space` / `C` |
| **Android / Mobile** | Left Virtual Joystick | Drag right screen (or drag `FIRE`) | `FIRE` / Auto-Fire | `ADS` | `RLD` | `SWAP` | `JUMP` / `DUCK` |

## Run Locally (Browser + Multiplayer Server)

```bash
# 1. Install & build the web client
cd web
npm install
npm run build

# 2. Start the Node.js multiplayer + static HTTP server
cd ../server
npm install
npm start
```

Open `http://localhost:8765` (or the LAN IP printed in the terminal for phones/PCs on the same Wi-Fi).

## Build the Android `.apk`

The Android wrapper uses pure Android SDK APIs (`aapt2`, `javac`, `d8`, `zipalign`, `apksigner`) with **zero external Gradle/Maven dependencies**.

```bash
chmod +x android/build-apk.sh
./android/build-apk.sh
```

Output: `release/VanguardFPS.apk` (installable on Android 7.0+ / API 24+).

> Note: You can also download freshly built APKs from GitHub Actions artifacts (`.github/workflows/build-apk.yml`).

## Project Structure

```
vanguard-fps/
├── web/                  # Three.js 3D FPS engine, AI bots, Web Audio SFX, HUD & touch controls
│   └── src/
│       ├── engine/       # game.js, maps.js, physics.js, weapons.js, characters.js, ai.js, audio.js, textures.js, net.js
│       └── ui/           # app.js, hud.css
├── server/               # Standalone Node.js WebSocket multiplayer + HTTP server (server.js)
├── android/              # Pure-Java Android APK wrapper (MainActivity, LanGameServer, LanDiscovery, build-apk.sh)
└── .github/workflows/    # CI build-apk.yml
```
