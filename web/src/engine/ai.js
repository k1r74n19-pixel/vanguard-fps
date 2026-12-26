import { hasLineOfSight, moveAndSlide, PLAYER_RADIUS, STAND_HEIGHT, JUMP_VEL } from './physics.js';
import { WEAPONS } from './weapons.js';

export const BOT_NAMES = [
  'VIPER', 'SPECTRE', 'KESTREL', 'NOMAD', 'STRIKER', 'WARDEN', 'FALCON', 'GHOST',
  'JACKAL', 'IRONCLAD', 'ROOK', 'VECTOR', 'ATLAS', 'SHADOW',
];

export const DIFFICULTY_PRESETS = {
  recruit: { speed: 4.5, reactionSec: 0.72, aimError: 0.115, burstGap: 0.34, sightRange: 28, turnSpeed: 3.8 },
  veteran: { speed: 5.4, reactionSec: 0.42, aimError: 0.062, burstGap: 0.22, sightRange: 36, turnSpeed: 5.8 },
  elite:   { speed: 6.2, reactionSec: 0.24, aimError: 0.032, burstGap: 0.14, sightRange: 42, turnSpeed: 8.2 },
};

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function findNearestWaypoint(x, z, waypoints) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < waypoints.length; i++) {
    const dx = waypoints[i].x - x;
    const dz = waypoints[i].z - z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function bfsNextWaypoint(start, goal, waypoints) {
  if (start === goal) return goal;
  const queue = [start];
  const prev = new Map([[start, -1]]);
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur === goal) break;
    const nbrs = waypoints[cur]?.neighbors || [];
    for (const n of nbrs) {
      if (!prev.has(n)) {
        prev.set(n, cur);
        queue.push(n);
      }
    }
  }
  if (!prev.has(goal)) return start;
  let step = goal;
  while (prev.get(step) !== start && prev.get(step) !== -1) {
    step = prev.get(step);
  }
  return step;
}

export class BotBrain {
  constructor(id, name, team, weaponId, difficulty = 'veteran') {
    this.id = id;
    this.name = name;
    this.team = team;
    this.isBot = true;
    this.weaponId = weaponId;
    this.difficulty = difficulty;
    this.pos = { x: 0, y: 0, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.hp = 100;
    this.maxHp = 100;
    this.alive = true;
    this.respawnTimer = 0;
    this.kills = 0;
    this.deaths = 0;
    this.isCrouching = false;

    const w = WEAPONS[weaponId] || WEAPONS.vx47;
    this.ammo = w.magSize;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.reactionTimer = 0;
    this.strafeDir = Math.random() > 0.5 ? 1 : -1;
    this.strafeTimer = 1.2 + Math.random() * 1.4;
    this.goalWp = 0;
    this.stuckTimer = 0;
    this.lastPos = { x: 0, z: 0 };
    this.alertTargetPos = null;
    this.alertTimer = 0;
    this.lastTargetId = null;
    this.speed = 0;
  }

  onDamagedBy(attackerPos) {
    this.alertTargetPos = { x: attackerPos.x, y: attackerPos.y, z: attackerPos.z };
    this.alertTimer = 4.5;
  }

  respawn(spawn) {
    this.pos.x = spawn.x;
    this.pos.y = spawn.y || 0;
    this.pos.z = spawn.z;
    this.vel.x = 0;
    this.vel.y = 0;
    this.vel.z = 0;
    this.yaw = spawn.yaw || 0;
    this.pitch = 0;
    this.hp = this.maxHp;
    this.alive = true;
    this.respawnTimer = 0;
    const w = WEAPONS[this.weaponId] || WEAPONS.vx47;
    this.ammo = w.magSize;
    this.reloadTimer = 0;
    this.fireCooldown = 0.4;
    this.alertTargetPos = null;
    this.alertTimer = 0;
    this.lastTargetId = null;
  }

  update(dt, mapCfg, colliders, enemies, pickups, onShoot) {
    if (!this.alive) return;

    const cfg = DIFFICULTY_PRESETS[this.difficulty] || DIFFICULTY_PRESETS.veteran;
    const w = WEAPONS[this.weaponId] || WEAPONS.vx47;
    const waypoints = mapCfg.waypoints || [];

    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.alertTimer > 0) {
      this.alertTimer -= dt;
      if (this.alertTimer <= 0) this.alertTargetPos = null;
    }

    // Handle reload
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.ammo = w.magSize;
      }
    }

    // Find closest visible enemy
    const eyeY = this.pos.y + 1.5;
    let target = null;
    let bestDist = cfg.sightRange;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.id === this.id) continue;
      if (e.team && e.team === this.team && e.mode === 'tdm') continue;
      const dx = e.pos.x - this.pos.x;
      const dy = (e.pos.y + 1.3) - eyeY;
      const dz = e.pos.z - this.pos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > bestDist) continue;
      if (hasLineOfSight(this.pos.x, eyeY, this.pos.z, e.pos.x, e.pos.y + 1.3, e.pos.z, colliders)) {
        bestDist = dist;
        target = e;
      }
    }

    let moveX = 0;
    let moveZ = 0;

    if (target) {
      if (this.lastTargetId !== target.id) {
        this.lastTargetId = target.id;
        this.reactionTimer = cfg.reactionSec;
      }
      const dx = target.pos.x - this.pos.x;
      const dz = target.pos.z - this.pos.z;
      const dy = (target.pos.y + 1.25) - eyeY;
      const horiz = Math.max(0.01, Math.hypot(dx, dz));
      const desiredYaw = Math.atan2(-dx, -dz);
      const desiredPitch = Math.atan2(dy, horiz);

      // Smooth turn toward target
      const yawDiff = normalizeAngle(desiredYaw - this.yaw);
      this.yaw = normalizeAngle(this.yaw + Math.max(-cfg.turnSpeed * dt, Math.min(cfg.turnSpeed * dt, yawDiff)));
      this.pitch += (desiredPitch - this.pitch) * Math.min(1, dt * cfg.turnSpeed);

      // Strafe + distance control
      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafeTimer = 0.8 + Math.random() * 1.4;
        this.strafeDir = -this.strafeDir;
      }
      const rx = Math.cos(this.yaw) * this.strafeDir;
      const rz = -Math.sin(this.yaw) * this.strafeDir;
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      let push = 0;
      if (bestDist > 16) push = 0.65;
      else if (bestDist < 7) push = -0.55;
      moveX = rx * 0.78 + fwdX * push;
      moveZ = rz * 0.78 + fwdZ * push;
      this.isCrouching = this.reloadTimer > 0;

      // Fire when aimed & reaction expired
      if (this.reactionTimer > 0) {
        this.reactionTimer -= dt;
      } else if (this.reloadTimer <= 0 && Math.abs(yawDiff) < 0.24 && this.fireCooldown <= 0) {
        if (this.ammo <= 0) {
          this.reloadTimer = w.reloadSec;
        } else {
          this.ammo--;
          const baseCooldown = 60 / w.rpm;
          this.fireCooldown = Math.max(baseCooldown, cfg.burstGap * (0.7 + Math.random() * 0.6));
          // Build slightly noisy aim direction
          const errYaw = (Math.random() - 0.5) * 2 * cfg.aimError;
          const errPitch = (Math.random() - 0.5) * 2 * cfg.aimError * 0.85;
          const sy = this.yaw + errYaw;
          const sp = this.pitch + errPitch;
          const cp = Math.cos(sp);
          const dir = {
            x: -Math.sin(sy) * cp,
            y: Math.sin(sp),
            z: -Math.cos(sy) * cp,
          };
          onShoot(this, { x: this.pos.x, y: eyeY, z: this.pos.z }, dir, w);
          if (this.ammo === 0) {
            this.reloadTimer = w.reloadSec;
          }
        }
      }
    } else {
      this.lastTargetId = null;
      this.isCrouching = false;

      // Seek medkit if injured
      let goalPos = null;
      if (this.hp < 55 && pickups) {
        let bestHpDist = 24;
        for (const p of pickups) {
          if (p.active && p.type === 'health') {
            const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
            if (d < bestHpDist) { bestHpDist = d; goalPos = p; }
          }
        }
      }

      if (!goalPos && this.alertTargetPos) {
        goalPos = this.alertTargetPos;
        if (Math.hypot(goalPos.x - this.pos.x, goalPos.z - this.pos.z) < 2.2) {
          this.alertTargetPos = null;
        }
      }

      if (!goalPos && waypoints.length > 0) {
        const curWp = findNearestWaypoint(this.pos.x, this.pos.z, waypoints);
        if (Math.hypot(waypoints[this.goalWp].x - this.pos.x, waypoints[this.goalWp].z - this.pos.z) < 2.2) {
          // Pick a fresh roaming goal
          let next = Math.floor(Math.random() * waypoints.length);
          if (next === this.goalWp) next = (next + 3) % waypoints.length;
          this.goalWp = next;
        }
        const nextWpIdx = bfsNextWaypoint(curWp, this.goalWp, waypoints);
        goalPos = waypoints[nextWpIdx];
      }

      if (goalPos) {
        const dx = goalPos.x - this.pos.x;
        const dz = goalPos.z - this.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.25) {
          moveX = dx / dist;
          moveZ = dz / dist;
          const desiredYaw = Math.atan2(-moveX, -moveZ);
          const yawDiff = normalizeAngle(desiredYaw - this.yaw);
          this.yaw = normalizeAngle(this.yaw + Math.max(-cfg.turnSpeed * 0.75 * dt, Math.min(cfg.turnSpeed * 0.75 * dt, yawDiff)));
          this.pitch *= Math.max(0, 1 - dt * 5);
        }
      }

      if (this.ammo < Math.floor(w.magSize * 0.35) && this.reloadTimer <= 0) {
        this.reloadTimer = w.reloadSec;
      }
    }

    // Normalize movement vector
    const mLen = Math.hypot(moveX, moveZ);
    if (mLen > 0.01) {
      moveX /= mLen;
      moveZ /= mLen;
    }
    const desiredSpeed = cfg.speed * (this.isCrouching ? 0.55 : 1);
    this.vel.x += (moveX * desiredSpeed - this.vel.x) * Math.min(1, dt * 10);
    this.vel.z += (moveZ * desiredSpeed - this.vel.z) * Math.min(1, dt * 10);

    const onGround = moveAndSlide(this.pos, this.vel, PLAYER_RADIUS, STAND_HEIGHT, dt, colliders, mapCfg.bounds);
    this.speed = Math.hypot(this.vel.x, this.vel.z);

    // Unstuck helper: jump or switch waypoint if barely moving while trying to move
    this.stuckTimer += dt;
    if (this.stuckTimer > 0.65) {
      const moved = Math.hypot(this.pos.x - this.lastPos.x, this.pos.z - this.lastPos.z);
      if (mLen > 0.3 && moved < 0.35) {
        if (onGround) this.vel.y = JUMP_VEL * 0.9;
        if (waypoints.length > 0) {
          this.goalWp = Math.floor(Math.random() * waypoints.length);
        }
        this.strafeDir = -this.strafeDir;
      }
      this.lastPos.x = this.pos.x;
      this.lastPos.z = this.pos.z;
      this.stuckTimer = 0;
    }
  }
}
