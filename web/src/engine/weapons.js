import * as THREE from 'three';

export const WEAPON_LIST = ['vx47', 'k90', 'm24', 'p12'];

export const WEAPONS = {
  vx47: {
    id: 'vx47',
    name: 'VX-47',
    role: 'ASSAULT RIFLE',
    damage: 26,
    headshotMult: 2.0,
    rpm: 590,
    magSize: 30,
    reserveMax: 120,
    reloadSec: 1.55,
    adsFov: 52,
    spread: 0.010,
    adsSpread: 0.0022,
    recoilPitch: 0.016,
    recoilYaw: 0.007,
    auto: true,
    moveMult: 1.0,
    range: 140,
    accent: '#e5a93c',
    hipPos: [0.24, -0.22, -0.38],
    adsPos: [0.0, -0.145, -0.28],
  },
  k90: {
    id: 'k90',
    name: 'K-90',
    role: 'SMG',
    damage: 19,
    headshotMult: 1.85,
    rpm: 860,
    magSize: 36,
    reserveMax: 144,
    reloadSec: 1.32,
    adsFov: 58,
    spread: 0.016,
    adsSpread: 0.0055,
    recoilPitch: 0.011,
    recoilYaw: 0.0085,
    auto: true,
    moveMult: 1.12,
    range: 95,
    accent: '#38bdf8',
    hipPos: [0.22, -0.21, -0.34],
    adsPos: [0.0, -0.14, -0.25],
  },
  m24: {
    id: 'm24',
    name: 'M-24',
    role: 'MARKSMAN',
    damage: 86,
    headshotMult: 2.4,
    rpm: 68,
    magSize: 6,
    reserveMax: 30,
    reloadSec: 1.95,
    adsFov: 26,
    spread: 0.048,
    adsSpread: 0.0005,
    recoilPitch: 0.048,
    recoilYaw: 0.012,
    auto: false,
    moveMult: 0.92,
    range: 180,
    scoped: true,
    accent: '#f97316',
    hipPos: [0.24, -0.23, -0.44],
    adsPos: [0.0, -0.13, -0.22],
  },
  p12: {
    id: 'p12',
    name: 'P-12',
    role: 'SIDEARM',
    damage: 24,
    headshotMult: 2.0,
    rpm: 380,
    magSize: 12,
    reserveMax: 48,
    reloadSec: 1.08,
    adsFov: 61,
    spread: 0.013,
    adsSpread: 0.004,
    recoilPitch: 0.019,
    recoilYaw: 0.006,
    auto: false,
    moveMult: 1.15,
    range: 85,
    accent: '#d6d3d1',
    hipPos: [0.21, -0.20, -0.31],
    adsPos: [0.0, -0.135, -0.24],
  },
};

function addPart(group, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  group.add(m);
  return m;
}

export function buildViewmodel(weaponId, muzzleFlashTex) {
  const group = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.42, metalness: 0.72 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.34, metalness: 0.82 });
  const polymer = new THREE.MeshStandardMaterial({ color: 0x2f353d, roughness: 0.78, metalness: 0.14 });
  const sandAccent = new THREE.MeshStandardMaterial({ color: 0x9b7a4a, roughness: 0.65, metalness: 0.18 });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0xe5a93c, roughness: 0.45, metalness: 0.45, emissive: 0x3b2605 });
  const opticDot = new THREE.MeshBasicMaterial({ color: 0xffc857 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x333c44, roughness: 0.88, metalness: 0.08 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xb98c6b, roughness: 0.8, metalness: 0.0 });

  let muzzleZ = -0.58;
  let magMesh = null;

  if (weaponId === 'vx47') {
    addPart(group, 0.068, 0.085, 0.34, darkMetal, 0, 0.01, -0.04); // receiver
    addPart(group, 0.056, 0.03, 0.24, sandAccent, 0, -0.025, -0.06); // lower chassis
    addPart(group, 0.054, 0.058, 0.22, polymer, 0, 0.012, -0.27); // handguard
    addPart(group, 0.022, 0.022, 0.22, steelMat, 0, 0.016, -0.45); // barrel
    addPart(group, 0.032, 0.032, 0.06, darkMetal, 0, 0.016, -0.56); // muzzle brake
    addPart(group, 0.048, 0.014, 0.28, steelMat, 0, 0.058, -0.08); // picatinny rail
    // Holographic sight
    addPart(group, 0.042, 0.036, 0.062, darkMetal, 0, 0.082, -0.01);
    addPart(group, 0.008, 0.008, 0.008, opticDot, 0, 0.086, -0.01);
    // Amber tactical stripe
    addPart(group, 0.071, 0.012, 0.14, amberMat, 0, 0.03, -0.14);
    // Magazine
    magMesh = addPart(group, 0.042, 0.14, 0.078, polymer, 0, -0.088, -0.09, 0.22, 0, 0);
    // Stock & grip
    addPart(group, 0.05, 0.068, 0.18, polymer, 0, -0.005, 0.21);
    addPart(group, 0.044, 0.11, 0.055, polymer, 0, -0.082, 0.07, -0.25, 0, 0);
    // Support hands (stylized tactical gloves)
    addPart(group, 0.065, 0.055, 0.11, gloveMat, -0.035, -0.03, -0.24, 0.1, 0.25, 0);
    addPart(group, 0.056, 0.06, 0.08, gloveMat, 0.01, -0.075, 0.06, -0.2, 0, 0);
    muzzleZ = -0.60;
  } else if (weaponId === 'k90') {
    const cyanAccent = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4, metalness: 0.4, emissive: 0x072b42 });
    addPart(group, 0.072, 0.095, 0.28, darkMetal, 0, 0.01, -0.04);
    addPart(group, 0.058, 0.062, 0.18, polymer, 0, 0.005, -0.22);
    addPart(group, 0.024, 0.024, 0.12, steelMat, 0, 0.012, -0.34);
    addPart(group, 0.038, 0.038, 0.07, darkMetal, 0, 0.012, -0.40); // suppressor tip
    addPart(group, 0.075, 0.014, 0.14, cyanAccent, 0, 0.032, -0.10);
    addPart(group, 0.04, 0.034, 0.052, darkMetal, 0, 0.078, -0.02);
    addPart(group, 0.007, 0.007, 0.007, opticDot, 0, 0.08, -0.02);
    magMesh = addPart(group, 0.036, 0.16, 0.052, steelMat, 0, -0.10, -0.12, 0.06, 0, 0);
    addPart(group, 0.046, 0.09, 0.052, polymer, 0, -0.075, 0.06, -0.18, 0, 0);
    addPart(group, 0.062, 0.055, 0.09, gloveMat, -0.032, -0.035, -0.21, 0, 0.2, 0);
    muzzleZ = -0.45;
  } else if (weaponId === 'm24') {
    const oliveMat = new THREE.MeshStandardMaterial({ color: 0x525d49, roughness: 0.72, metalness: 0.14 });
    addPart(group, 0.06, 0.068, 0.36, oliveMat, 0, -0.005, -0.05);
    addPart(group, 0.052, 0.048, 0.28, darkMetal, 0, 0.026, -0.06);
    addPart(group, 0.024, 0.024, 0.42, steelMat, 0, 0.026, -0.41); // long barrel
    addPart(group, 0.036, 0.036, 0.07, darkMetal, 0, 0.026, -0.63); // heavy brake
    // Scope tube
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.24, 10), darkMetal);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.088, -0.06);
    group.add(scope);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.026, 0.055, 10), steelMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.088, -0.185);
    group.add(lens);
    addPart(group, 0.062, 0.014, 0.12, amberMat, 0, 0.002, -0.18);
    magMesh = addPart(group, 0.042, 0.082, 0.072, steelMat, 0, -0.06, -0.08);
    addPart(group, 0.052, 0.075, 0.22, oliveMat, 0, -0.012, 0.22);
    addPart(group, 0.06, 0.052, 0.11, gloveMat, -0.03, -0.038, -0.26, 0, 0.18, 0);
    muzzleZ = -0.68;
  } else {
    // P-12 Tactical Sidearm
    addPart(group, 0.044, 0.052, 0.21, steelMat, 0, 0.032, -0.06); // slide
    addPart(group, 0.040, 0.036, 0.19, darkMetal, 0, -0.002, -0.05); // frame
    addPart(group, 0.016, 0.016, 0.045, darkMetal, 0, 0.028, -0.175); // barrel tip
    addPart(group, 0.012, 0.012, 0.012, opticDot, 0, 0.064, -0.14); // front sight
    addPart(group, 0.046, 0.01, 0.06, amberMat, 0, 0.032, -0.12);
    magMesh = addPart(group, 0.032, 0.11, 0.046, darkMetal, 0, -0.065, 0.02, -0.22, 0, 0);
    addPart(group, 0.058, 0.068, 0.072, gloveMat, 0.01, -0.068, 0.03, -0.15, 0, 0);
    addPart(group, 0.034, 0.024, 0.04, skinMat, -0.024, -0.02, -0.02);
    muzzleZ = -0.21;
  }

  // Muzzle flash crossed billboard planes
  const flashGroup = new THREE.Group();
  const flashMat = new THREE.MeshBasicMaterial({
    map: muzzleFlashTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const f1 = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), flashMat);
  const f2 = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), flashMat);
  f2.rotation.z = Math.PI / 4;
  flashGroup.add(f1, f2);
  flashGroup.position.set(0, 0.022, muzzleZ);
  flashGroup.visible = false;
  group.add(flashGroup);

  group.userData = {
    weaponId,
    flashGroup,
    magMesh,
    magHomeY: magMesh ? magMesh.position.y : 0,
    muzzleLocal: new THREE.Vector3(0, 0.022, muzzleZ),
  };
  return group;
}
