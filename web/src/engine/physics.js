// Fast zero-dependency AABB movement physics & exact raycast hit detection

export const PLAYER_RADIUS = 0.42;
export const STAND_HEIGHT = 1.74;
export const CROUCH_HEIGHT = 1.16;
export const EYE_STAND = 1.56;
export const EYE_CROUCH = 0.98;
export const GRAVITY = 24.0;
export const JUMP_VEL = 8.4;
export const STEP_HEIGHT = 0.48;

export function moveAndSlide(pos, vel, radius, height, dt, colliders, bounds) {
  let onGround = false;

  // Move X and resolve
  pos.x += vel.x * dt;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (pos.y + height <= b.minY + 0.02 || pos.y >= b.maxY - 0.02) continue;
    if (pos.x + radius > b.minX && pos.x - radius < b.maxX &&
        pos.z + radius > b.minZ && pos.z - radius < b.maxZ) {
      // Step-up check for stairs / low ledges
      const stepDelta = b.maxY - pos.y;
      if (stepDelta > 0 && stepDelta <= STEP_HEIGHT && canOccupy(pos.x, b.maxY, pos.z, radius, height, colliders)) {
        pos.y = b.maxY;
        continue;
      }
      const overlapLeft = (pos.x + radius) - b.minX;
      const overlapRight = b.maxX - (pos.x - radius);
      if (overlapLeft < overlapRight) {
        pos.x = b.minX - radius;
      } else {
        pos.x = b.maxX + radius;
      }
      vel.x = 0;
    }
  }

  // Move Z and resolve
  pos.z += vel.z * dt;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (pos.y + height <= b.minY + 0.02 || pos.y >= b.maxY - 0.02) continue;
    if (pos.x + radius > b.minX && pos.x - radius < b.maxX &&
        pos.z + radius > b.minZ && pos.z - radius < b.maxZ) {
      const stepDelta = b.maxY - pos.y;
      if (stepDelta > 0 && stepDelta <= STEP_HEIGHT && canOccupy(pos.x, b.maxY, pos.z, radius, height, colliders)) {
        pos.y = b.maxY;
        continue;
      }
      const overlapFront = (pos.z + radius) - b.minZ;
      const overlapBack = b.maxZ - (pos.z - radius);
      if (overlapFront < overlapBack) {
        pos.z = b.minZ - radius;
      } else {
        pos.z = b.maxZ + radius;
      }
      vel.z = 0;
    }
  }

  // Clamp to world arena bounds
  if (bounds) {
    if (pos.x < bounds.minX + radius) { pos.x = bounds.minX + radius; vel.x = 0; }
    if (pos.x > bounds.maxX - radius) { pos.x = bounds.maxX - radius; vel.x = 0; }
    if (pos.z < bounds.minZ + radius) { pos.z = bounds.minZ + radius; vel.z = 0; }
    if (pos.z > bounds.maxZ - radius) { pos.z = bounds.maxZ - radius; vel.z = 0; }
  }

  // Move Y and resolve ground / ceiling
  vel.y -= GRAVITY * dt;
  pos.y += vel.y * dt;

  if (pos.y <= 0) {
    pos.y = 0;
    vel.y = 0;
    onGround = true;
  }

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (pos.x + radius <= b.minX + 0.01 || pos.x - radius >= b.maxX - 0.01 ||
        pos.z + radius <= b.minZ + 0.01 || pos.z - radius >= b.maxZ - 0.01) continue;
    if (pos.y < b.maxY && pos.y + height > b.minY) {
      const fromAbove = b.maxY - pos.y;
      const fromBelow = (pos.y + height) - b.minY;
      if (vel.y <= 0 && fromAbove <= fromBelow && fromAbove <= 0.85) {
        pos.y = b.maxY;
        vel.y = 0;
        onGround = true;
      } else if (vel.y > 0 && fromBelow < fromAbove) {
        pos.y = b.minY - height;
        vel.y = 0;
      }
    }
  }

  return onGround;
}

export function canOccupy(x, y, z, radius, height, colliders) {
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (y + height <= b.minY + 0.02 || y >= b.maxY - 0.02) continue;
    if (x + radius > b.minX && x - radius < b.maxX &&
        z + radius > b.minZ && z - radius < b.maxZ) {
      return false;
    }
  }
  return true;
}

export function rayAABB(ox, oy, oz, dx, dy, dz, maxDist, b) {
  let tmin = 0;
  let tmax = maxDist;
  let nx = 0, ny = 0, nz = 0;

  if (Math.abs(dx) < 1e-8) {
    if (ox < b.minX || ox > b.maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (b.minX - ox) * inv;
    let t2 = (b.maxX - ox) * inv;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nx = sign; ny = 0; nz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < b.minY || oy > b.maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (b.minY - oy) * inv;
    let t2 = (b.maxY - oy) * inv;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = sign; nz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < b.minZ || oz > b.maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (b.minZ - oz) * inv;
    let t2 = (b.maxZ - oz) * inv;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = sign; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  return { t: tmin, nx, ny, nz };
}

export function raycastWorld(ox, oy, oz, dx, dy, dz, maxDist, colliders) {
  let closest = null;
  let bestT = maxDist;
  for (let i = 0; i < colliders.length; i++) {
    const hit = rayAABB(ox, oy, oz, dx, dy, dz, bestT, colliders[i]);
    if (hit && hit.t < bestT && hit.t >= 0) {
      bestT = hit.t;
      closest = {
        t: hit.t,
        x: ox + dx * hit.t,
        y: oy + dy * hit.t,
        z: oz + dz * hit.t,
        nx: hit.nx,
        ny: hit.ny,
        nz: hit.nz,
      };
    }
  }
  return closest;
}

export function raycastPlayer(ox, oy, oz, dx, dy, dz, maxDist, targetPos, isCrouching = false) {
  const h = isCrouching ? CROUCH_HEIGHT : STAND_HEIGHT;
  // Head box (generous crisp hit registration for competitive FPS feel)
  const headCenterY = targetPos.y + (isCrouching ? 0.96 : 1.50);
  const headHalf = 0.25;
  const headBox = {
    minX: targetPos.x - headHalf, maxX: targetPos.x + headHalf,
    minY: headCenterY - 0.24, maxY: headCenterY + 0.26,
    minZ: targetPos.z - headHalf, maxZ: targetPos.z + headHalf,
  };
  const bodyBox = {
    minX: targetPos.x - 0.40, maxX: targetPos.x + 0.40,
    minY: targetPos.y, maxY: targetPos.y + h - 0.22,
    minZ: targetPos.z - 0.40, maxZ: targetPos.z + 0.40,
  };
  const headHit = rayAABB(ox, oy, oz, dx, dy, dz, maxDist, headBox);
  if (headHit && headHit.t >= 0) {
    return {
      t: headHit.t,
      headshot: true,
      x: ox + dx * headHit.t,
      y: oy + dy * headHit.t,
      z: oz + dz * headHit.t,
    };
  }
  const bodyHit = rayAABB(ox, oy, oz, dx, dy, dz, maxDist, bodyBox);
  if (bodyHit && bodyHit.t >= 0) {
    return {
      t: bodyHit.t,
      headshot: false,
      x: ox + dx * bodyHit.t,
      y: oy + dy * bodyHit.t,
      z: oz + dz * bodyHit.t,
    };
  }
  return null;
}

export function hasLineOfSight(ax, ay, az, bx, by, bz, colliders) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.05) return true;
  const inv = 1 / dist;
  return raycastWorld(ax, ay, az, dx * inv, dy * inv, dz * inv, dist - 0.05, colliders) === null;
}
