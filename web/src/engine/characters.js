import * as THREE from 'three';

function makeNameplateSprite(name, teamColor) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.55, 0.38, 1);

  let lastKey = '';
  const draw = (label, hpRatio, color, showBar = true) => {
    const cleanLabel = (label || 'UNIT').slice(0, 12).toUpperCase();
    const clampedRatio = Math.max(0, Math.min(1, hpRatio));
    const roundedHp = Math.round(clampedRatio * 100);
    const key = `${cleanLabel}|${roundedHp}|${color}|${showBar ? 1 : 0}`;
    if (key === lastKey) return;
    lastKey = key;

    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = 'rgba(13, 18, 24, 0.72)';
    ctx.fillRect(24, 10, 208, showBar ? 42 : 30);
    ctx.fillStyle = color;
    ctx.fillRect(24, 10, 6, showBar ? 42 : 30);

    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(cleanLabel, 130, 32);

    if (showBar) {
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(42, 40, 174, 6);
      ctx.fillStyle = clampedRatio > 0.5 ? '#22c55e' : clampedRatio > 0.25 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(42, 40, 174 * clampedRatio, 6);
    }
    tex.needsUpdate = true;
  };
  draw(name, 1, teamColor, true);
  sprite.userData = { draw };
  return sprite;
}

export function createSoldierMesh(name, team = 'orange', muzzleFlashTex, isEnemy = true) {
  const root = new THREE.Group();
  const teamHex = team === 'blue' ? 0x38bdf8 : 0xf97316;
  const teamCss = team === 'blue' ? '#38bdf8' : '#f97316';
  const uniformHex = team === 'blue' ? 0x263849 : 0x3b312a;

  const bodyMat = new THREE.MeshStandardMaterial({ color: uniformHex, roughness: 0.78, metalness: 0.14 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x1f252c, roughness: 0.55, metalness: 0.42 });
  const accentMat = new THREE.MeshStandardMaterial({ color: teamHex, roughness: 0.45, metalness: 0.28, emissive: teamHex, emissiveIntensity: 0.16 });
  const visorMat = new THREE.MeshStandardMaterial({ color: team === 'blue' ? 0x7dd3fc : 0xfdba74, roughness: 0.2, metalness: 0.85, emissive: teamHex, emissiveIntensity: 0.25 });
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.4, metalness: 0.75 });

  // Legs pivot
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.24), bodyMat);
  legL.position.set(-0.15, 0.36, 0);
  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.24), bodyMat);
  legR.position.set(0.15, 0.36, 0);
  const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.16, 0.30), armorMat);
  bootL.position.set(0, -0.28, -0.03);
  legL.add(bootL);
  const bootR = bootL.clone();
  legR.add(bootR);
  root.add(legL, legR);

  // Upper body group (crouches down smoothly)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.72;
  root.add(torsoGroup);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.30), bodyMat);
  torso.position.y = 0.31;
  torsoGroup.add(torso);

  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.44, 0.35), armorMat);
  vest.position.y = 0.34;
  torsoGroup.add(vest);

  // Bright team identification stripes for crystal-clear target acquisition
  const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.37), accentMat);
  chestStripe.position.y = 0.42;
  torsoGroup.add(chestStripe);

  const padL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.28), accentMat);
  padL.position.set(-0.36, 0.50, 0);
  const padR = padL.clone();
  padR.position.x = 0.36;
  torsoGroup.add(padL, padR);

  // Head + tactical helmet + visor
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.76;
  torsoGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.36), armorMat);
  headGroup.add(head);
  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.20, 0.42), accentMat);
  helmet.position.set(0, 0.12, 0.01);
  headGroup.add(helmet);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.06), visorMat);
  visor.position.set(0, 0.0, -0.18);
  headGroup.add(visor);

  // Weapon arm group
  const armGroup = new THREE.Group();
  armGroup.position.set(0.28, 0.46, -0.05);
  torsoGroup.add(armGroup);

  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.48), bodyMat);
  armR.position.set(0, -0.04, -0.22);
  armGroup.add(armR);

  const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.62), gunMat);
  gunBody.position.set(-0.04, 0.0, -0.44);
  armGroup.add(gunBody);

  const flashMat = new THREE.MeshBasicMaterial({
    map: muzzleFlashTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), flashMat);
  flash.position.set(-0.04, 0.02, -0.78);
  flash.visible = false;
  armGroup.add(flash);

  // Floating nameplate + HP bar
  const plate = makeNameplateSprite(name, teamCss);
  plate.position.set(0, 2.08, 0);
  root.add(plate);

  const origArmorColor = armorMat.color.getHex();
  const origBodyColor = bodyMat.color.getHex();

  root.userData = {
    legL, legR, torsoGroup, headGroup, armGroup, flash, plate,
    bodyMat, armorMat, accentMat, visorMat,
    origArmorColor, origBodyColor,
    flashTimer: 0,
    hitFlashTimer: 0,
    isEnemy,
    teamCss,
    updateVisual(dt, speed, isCrouching, pitch, hp, maxHp, nameLabel, teamId, showPlate) {
      // Walk cycle
      const moveAmt = Math.min(1, speed / 5.5);
      const t = performance.now() * 0.011;
      legL.rotation.x = Math.sin(t) * 0.55 * moveAmt;
      legR.rotation.x = -Math.sin(t) * 0.55 * moveAmt;
      // Crouch
      const targetTorsoY = isCrouching ? 0.38 : 0.72;
      torsoGroup.position.y += (targetTorsoY - torsoGroup.position.y) * Math.min(1, dt * 14);
      legL.scale.y = isCrouching ? 0.58 : 1;
      legR.scale.y = isCrouching ? 0.58 : 1;
      // Aim pitch
      armGroup.rotation.x = Math.max(-0.55, Math.min(0.55, pitch || 0));
      // Muzzle flash
      if (this.flashTimer > 0) {
        this.flashTimer -= dt;
        flash.visible = true;
        flash.rotation.z = Math.random() * Math.PI;
      } else {
        flash.visible = false;
      }
      // Hit flash
      if (this.hitFlashTimer > 0) {
        this.hitFlashTimer -= dt;
        armorMat.color.setHex(0xffffff);
        bodyMat.color.setHex(0xfef2f2);
      } else {
        armorMat.color.setHex(origArmorColor);
        bodyMat.color.setHex(origBodyColor);
      }
      // Team color sync
      const desiredCss = teamId === 'blue' ? '#38bdf8' : '#f97316';
      const desiredHex = teamId === 'blue' ? 0x38bdf8 : 0xf97316;
      if (this.teamCss !== desiredCss) {
        this.teamCss = desiredCss;
        accentMat.color.setHex(desiredHex);
        accentMat.emissive.setHex(desiredHex);
        visorMat.emissive.setHex(desiredHex);
      }
      plate.visible = showPlate;
      if (showPlate) {
        plate.userData.draw(nameLabel, hp / maxHp, this.teamCss, true);
      }
    },
    triggerFlash() {
      this.flashTimer = 0.065;
    },
    triggerHitFlash() {
      this.hitFlashTimer = 0.09;
    },
  };

  return root;
}
