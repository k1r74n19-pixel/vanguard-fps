import * as THREE from 'three';

export const MAP_LIST = ['outpost', 'foundry'];

export const MAP_META = {
  outpost: {
    id: 'outpost',
    name: 'SUNLIT OUTPOST',
    subtitle: 'Desert courtyard & twin ramparts',
    themeColor: '#e5a93c',
  },
  foundry: {
    id: 'foundry',
    name: 'IRON FOUNDRY',
    subtitle: 'Industrial hall & raised catwalks',
    themeColor: '#38bdf8',
  },
};

function makeBoxDef(x, y, z, w, h, d, tex, rx = null, ry = null, tint = null) {
  return { x, y, z, w, h, d, tex, rx, ry, tint };
}

function buildSteps(x, zStart, zEnd, width, maxH, count, tex) {
  const arr = [];
  const dz = (zEnd - zStart) / count;
  const stepD = Math.abs(dz);
  for (let i = 0; i < count; i++) {
    const h = maxH * ((i + 1) / count);
    const z = zStart + dz * (i + 0.5);
    arr.push(makeBoxDef(x, h / 2, z, width, h, stepD + 0.04, tex, 1, 0.5));
  }
  return arr;
}

export function getMapConfig(mapId) {
  if (mapId === 'foundry') return getFoundryConfig();
  return getOutpostConfig();
}

function getOutpostConfig() {
  const half = 22;
  const boxes = [
    // Perimeter walls
    makeBoxDef(0, 3.0, -half, half * 2 + 1, 6.0, 1.4, 'sandstoneWall', 10, 1.5),
    makeBoxDef(0, 3.0, half, half * 2 + 1, 6.0, 1.4, 'sandstoneWall', 10, 1.5),
    makeBoxDef(-half, 3.0, 0, 1.4, 6.0, half * 2 + 1, 'sandstoneWall', 10, 1.5),
    makeBoxDef(half, 3.0, 0, 1.4, 6.0, half * 2 + 1, 'sandstoneWall', 10, 1.5),

    // Corner battlements (decorative tall towers)
    makeBoxDef(-19.5, 4.2, -19.5, 4.5, 8.4, 4.5, 'sandstoneWall', 1.5, 2.2),
    makeBoxDef(19.5, 4.2, -19.5, 4.5, 8.4, 4.5, 'sandstoneWall', 1.5, 2.2),
    makeBoxDef(-19.5, 4.2, 19.5, 4.5, 8.4, 4.5, 'sandstoneWall', 1.5, 2.2),
    makeBoxDef(19.5, 4.2, 19.5, 4.5, 8.4, 4.5, 'sandstoneWall', 1.5, 2.2),

    // Central monument bunker & four arches
    makeBoxDef(0, 2.2, 0, 3.8, 4.4, 3.8, 'sandstoneWall', 1.2, 1.2),
    makeBoxDef(0, 4.65, 0, 4.6, 0.5, 4.6, 'hazard', 2, 0.4),

    // Inner mid cover walls (clear sightline breaks)
    makeBoxDef(-6.5, 1.1, 0, 1.1, 2.2, 5.2, 'sandstoneWall', 1.6, 0.7),
    makeBoxDef(6.5, 1.1, 0, 1.1, 2.2, 5.2, 'sandstoneWall', 1.6, 0.7),
    makeBoxDef(0, 0.9, -7.2, 4.4, 1.8, 1.0, 'woodCrate', 2, 1),
    makeBoxDef(0, 0.9, 7.2, 4.4, 1.8, 1.0, 'woodCrate', 2, 1),

    // Side lane pillars & archway lintels (seated above pillars to avoid z-fighting)
    makeBoxDef(-12.5, 2.6, -6.5, 2.0, 5.2, 2.0, 'sandstoneWall', 1, 1.6),
    makeBoxDef(-12.5, 2.6, 6.5, 2.0, 5.2, 2.0, 'sandstoneWall', 1, 1.6),
    makeBoxDef(-12.5, 5.65, 0, 2.2, 0.9, 15.2, 'sandstoneWall', 4, 0.4),

    makeBoxDef(12.5, 2.6, -6.5, 2.0, 5.2, 2.0, 'sandstoneWall', 1, 1.6),
    makeBoxDef(12.5, 2.6, 6.5, 2.0, 5.2, 2.0, 'sandstoneWall', 1, 1.6),
    makeBoxDef(12.5, 5.65, 0, 2.2, 0.9, 15.2, 'sandstoneWall', 4, 0.4),

    // Elevated north & south sniper platforms
    makeBoxDef(-14.5, 1.1, -14.5, 7.0, 2.2, 4.2, 'sandstoneWall', 2.2, 0.7),
    makeBoxDef(-14.5, 2.65, -12.6, 7.0, 0.9, 0.5, 'hazard', 2.5, 0.3), // half-wall parapet
    ...buildSteps(-9.4, -10.5, -14.5, 3.0, 2.2, 6, 'hazard'),

    makeBoxDef(14.5, 1.1, 14.5, 7.0, 2.2, 4.2, 'sandstoneWall', 2.2, 0.7),
    makeBoxDef(14.5, 2.65, 12.6, 7.0, 0.9, 0.5, 'hazard', 2.5, 0.3),
    ...buildSteps(9.4, 10.5, 14.5, 3.0, 2.2, 6, 'hazard'),

    // Spawn protection cover walls & tactical crates
    makeBoxDef(0, 1.15, -15.5, 6.2, 2.3, 1.2, 'sandstoneWall', 2, 0.7),
    makeBoxDef(0, 1.15, 15.5, 6.2, 2.3, 1.2, 'sandstoneWall', 2, 0.7),

    // Crate stacks (great crouch/head-glitch cover)
    makeBoxDef(-16.5, 0.75, 0, 1.5, 1.5, 1.5, 'woodCrate', 1, 1),
    makeBoxDef(-16.5, 0.75, 1.65, 1.5, 1.5, 1.5, 'milCrate', 1, 1),
    makeBoxDef(-16.5, 2.25, 0.8, 1.4, 1.4, 1.4, 'woodCrate', 1, 1),

    makeBoxDef(16.5, 0.75, 0, 1.5, 1.5, 1.5, 'woodCrate', 1, 1),
    makeBoxDef(16.5, 0.75, -1.65, 1.5, 1.5, 1.5, 'milCrate', 1, 1),
    makeBoxDef(16.5, 2.25, -0.8, 1.4, 1.4, 1.4, 'woodCrate', 1, 1),

    makeBoxDef(-8.0, 0.7, 10.5, 1.4, 1.4, 1.4, 'milCrate', 1, 1),
    makeBoxDef(8.0, 0.7, -10.5, 1.4, 1.4, 1.4, 'milCrate', 1, 1),

    makeBoxDef(-4.6, 0.65, -4.6, 1.3, 1.3, 1.3, 'woodCrate', 1, 1),
    makeBoxDef(4.6, 0.65, 4.6, 1.3, 1.3, 1.3, 'woodCrate', 1, 1),

    makeBoxDef(12.2, 0.75, -14.8, 1.6, 1.5, 1.6, 'milCrate', 1, 1),
    makeBoxDef(-12.2, 0.75, 14.8, 1.6, 1.5, 1.6, 'milCrate', 1, 1),
  ];

  return {
    id: 'outpost',
    name: 'SUNLIT OUTPOST',
    bounds: { minX: -half + 0.7, maxX: half - 0.7, minZ: -half + 0.7, maxZ: half - 0.7 },
    floorTex: 'sandFloor',
    floorRepeat: 12,
    boxes,
    lighting: {
      skyTop: '#2c5c8f',
      skyMid: '#7fb0d4',
      skyHorizon: '#edd2a6',
      fogColor: '#dfc69e',
      fogNear: 28,
      fogFar: 92,
      hemiSky: 0xffeccf,
      hemiGround: 0x8b6e4e,
      hemiInt: 0.85,
      sunColor: 0xfff3d4,
      sunInt: 1.55,
      sunPos: [26, 38, 18],
      fillColor: 0x8cc0f2,
      fillInt: 0.45,
    },
    spawns: {
      blue: [
        { x: -3.5, y: 0, z: -18.5, yaw: Math.PI },
        { x: 3.5, y: 0, z: -18.5, yaw: Math.PI },
        { x: 8.5, y: 0, z: -17.5, yaw: Math.PI * 0.9 },
        { x: -7.5, y: 0, z: -17.0, yaw: Math.PI * 1.1 },
      ],
      orange: [
        { x: 3.5, y: 0, z: 18.5, yaw: 0 },
        { x: -3.5, y: 0, z: 18.5, yaw: 0 },
        { x: -8.5, y: 0, z: 17.5, yaw: -0.25 },
        { x: 7.5, y: 0, z: 17.0, yaw: 0.25 },
      ],
      ffa: [
        { x: -4.0, y: 0, z: -18.2, yaw: Math.PI },
        { x: 4.0, y: 0, z: 18.2, yaw: 0 },
        { x: -18.2, y: 0, z: -6.0, yaw: -Math.PI / 2 },
        { x: 18.2, y: 0, z: 6.0, yaw: Math.PI / 2 },
        { x: 14.5, y: 0, z: -17.0, yaw: Math.PI * 0.78 },
        { x: -14.5, y: 0, z: 17.0, yaw: -0.6 },
        { x: -18.2, y: 0, z: 8.5, yaw: -Math.PI * 0.6 },
        { x: 18.2, y: 0, z: -8.5, yaw: Math.PI * 0.4 },
      ],
    },
    pickups: [
      { id: 'hp1', type: 'health', x: -14.5, y: 0.5, z: -8.5 },
      { id: 'hp2', type: 'health', x: 14.5, y: 0.5, z: 8.5 },
      { id: 'am1', type: 'ammo', x: -9.5, y: 0.5, z: 0 },
      { id: 'am2', type: 'ammo', x: 9.5, y: 0.5, z: 0 },
      { id: 'hp3', type: 'health', x: 0, y: 0.5, z: -11.5 },
      { id: 'am3', type: 'ammo', x: 0, y: 0.5, z: 11.5 },
    ],
    // Connected tactical waypoint graph for AI bot navigation
    waypoints: [
      { x: 0, y: 0, z: -18.2, neighbors: [1, 2, 3] },        // 0 N spawn
      { x: -8.5, y: 0, z: -13.5, neighbors: [0, 4, 5] },     // 1 NW lane
      { x: 0, y: 0, z: -11.2, neighbors: [0, 3, 4, 6] },     // 2 N mid
      { x: 8.5, y: 0, z: -14.0, neighbors: [0, 2, 6, 7] },   // 3 NE lane
      { x: -9.5, y: 0, z: -4.5, neighbors: [1, 2, 8, 9] },   // 4 Mid-left N
      { x: -17.5, y: 0, z: -7.5, neighbors: [1, 8, 10] },    // 5 Far W-N
      { x: 9.5, y: 0, z: -4.5, neighbors: [2, 3, 11, 12] },  // 6 Mid-right N
      { x: 17.5, y: 0, z: -7.5, neighbors: [3, 12, 13] },    // 7 Far E-N
      { x: -9.5, y: 0, z: 4.5, neighbors: [4, 5, 14, 15] },  // 8 Mid-left S
      { x: 0, y: 0, z: -4.6, neighbors: [4, 6] },            // 9 N core (unused direct jump)
      { x: -17.5, y: 0, z: 7.5, neighbors: [5, 8, 14] },     // 10 Far W-S
      { x: 9.5, y: 0, z: 4.5, neighbors: [6, 12, 16, 17] },  // 11 Mid-right S
      { x: 17.5, y: 0, z: 7.5, neighbors: [6, 7, 11, 17] },  // 12 Far E-S
      { x: 14.5, y: 0, z: -17.0, neighbors: [3, 7] },        // 13 NE corner
      { x: -8.5, y: 0, z: 14.0, neighbors: [8, 10, 15, 18] },// 14 SW lane
      { x: 0, y: 0, z: 11.2, neighbors: [8, 14, 16, 18] },   // 15 S mid
      { x: 8.5, y: 0, z: 13.5, neighbors: [11, 15, 18] },    // 16 SE lane
      { x: 14.5, y: 0, z: 17.5, neighbors: [11, 12, 16, 18] }, // 17 SE corner
      { x: 0, y: 0, z: 18.2, neighbors: [14, 15, 16, 17] },  // 18 S spawn
    ],
    menuCam: { center: [0, 2.5, 0], radius: 19, height: 11.5 },
  };
}

function getFoundryConfig() {
  const half = 22;
  const boxes = [
    // Perimeter walls
    makeBoxDef(0, 3.6, -half, half * 2 + 1, 7.2, 1.4, 'concreteWall', 10, 1.6),
    makeBoxDef(0, 3.6, half, half * 2 + 1, 7.2, 1.4, 'concreteWall', 10, 1.6),
    makeBoxDef(-half, 3.6, 0, 1.4, 7.2, half * 2 + 1, 'concreteWall', 10, 1.6),
    makeBoxDef(half, 3.6, 0, 1.4, 7.2, half * 2 + 1, 'concreteWall', 10, 1.6),

    // Overhead structural steel trusses (high enough never to interfere)
    makeBoxDef(0, 7.1, -10, half * 2, 0.7, 1.2, 'steelPlate', 12, 0.5),
    makeBoxDef(0, 7.1, 0, half * 2, 0.7, 1.2, 'steelPlate', 12, 0.5),
    makeBoxDef(0, 7.1, 10, half * 2, 0.7, 1.2, 'steelPlate', 12, 0.5),

    // Twin central smelter pillars (open middle corridor!)
    makeBoxDef(-4.2, 3.4, -3.5, 2.4, 6.8, 2.4, 'steelPlate', 1, 2.4),
    makeBoxDef(4.2, 3.4, -3.5, 2.4, 6.8, 2.4, 'steelPlate', 1, 2.4),
    makeBoxDef(-4.2, 3.4, 3.5, 2.4, 6.8, 2.4, 'steelPlate', 1, 2.4),
    makeBoxDef(4.2, 3.4, 3.5, 2.4, 6.8, 2.4, 'steelPlate', 1, 2.4),
    // Low center hazard divider
    makeBoxDef(0, 0.65, 0, 3.0, 1.3, 1.2, 'hazard', 2, 0.6),

    // Side steel bunkers / walls
    makeBoxDef(-13.5, 1.9, 0, 1.2, 3.8, 9.5, 'concreteWall', 3, 1.2),
    makeBoxDef(13.5, 1.9, 0, 1.2, 3.8, 9.5, 'concreteWall', 3, 1.2),

    // Raised West & East Catwalks with step ramps
    makeBoxDef(-17.8, 1.0, -5.0, 4.4, 2.0, 10.0, 'steelPlate', 1.5, 0.8),
    ...buildSteps(-17.8, 3.8, 0.0, 3.2, 2.0, 6, 'hazard'),

    makeBoxDef(17.8, 1.0, 5.0, 4.4, 2.0, 10.0, 'steelPlate', 1.5, 0.8),
    ...buildSteps(17.8, -3.8, 0.0, 3.2, 2.0, 6, 'hazard'),

    // Spawn divider baffles
    makeBoxDef(-6.5, 1.25, -15.5, 5.0, 2.5, 1.1, 'concreteWall', 1.5, 0.9),
    makeBoxDef(6.5, 1.25, -15.5, 5.0, 2.5, 1.1, 'concreteWall', 1.5, 0.9),
    makeBoxDef(-6.5, 1.25, 15.5, 5.0, 2.5, 1.1, 'concreteWall', 1.5, 0.9),
    makeBoxDef(6.5, 1.25, 15.5, 5.0, 2.5, 1.1, 'concreteWall', 1.5, 0.9),

    // Shipping crate clusters
    makeBoxDef(0, 0.75, -10.8, 1.7, 1.5, 2.8, 'milCrate', 1, 1),
    makeBoxDef(0, 0.75, 10.8, 1.7, 1.5, 2.8, 'milCrate', 1, 1),
    makeBoxDef(-9.2, 0.75, -9.2, 1.6, 1.5, 1.6, 'milCrate', 1, 1),
    makeBoxDef(9.2, 0.75, -9.2, 1.6, 1.5, 1.6, 'woodCrate', 1, 1),
    makeBoxDef(-9.2, 0.75, 9.2, 1.6, 1.5, 1.6, 'woodCrate', 1, 1),
    makeBoxDef(9.2, 0.75, 9.2, 1.6, 1.5, 1.6, 'milCrate', 1, 1),
    makeBoxDef(-9.2, 2.25, -9.2, 1.3, 1.5, 1.3, 'woodCrate', 1, 1),
    makeBoxDef(9.2, 2.25, 9.2, 1.3, 1.5, 1.3, 'woodCrate', 1, 1),
  ];

  return {
    id: 'foundry',
    name: 'IRON FOUNDRY',
    bounds: { minX: -half + 0.7, maxX: half - 0.7, minZ: -half + 0.7, maxZ: half - 0.7 },
    floorTex: 'concreteFloor',
    floorRepeat: 10,
    boxes,
    lighting: {
      skyTop: '#243447',
      skyMid: '#4f6d8a',
      skyHorizon: '#b9cad8',
      fogColor: '#8d9faf',
      fogNear: 26,
      fogFar: 88,
      hemiSky: 0xdbeafe,
      hemiGround: 0x3b4149,
      hemiInt: 0.9,
      sunColor: 0xfff0d4,
      sunInt: 1.4,
      sunPos: [-20, 40, -16],
      fillColor: 0xf59e0b,
      fillInt: 0.4,
    },
    spawns: {
      blue: [
        { x: -3.2, y: 0, z: -18.5, yaw: Math.PI },
        { x: 3.2, y: 0, z: -18.5, yaw: Math.PI },
        { x: -11.5, y: 0, z: -18.0, yaw: Math.PI },
        { x: 11.5, y: 0, z: -18.0, yaw: Math.PI },
      ],
      orange: [
        { x: 3.2, y: 0, z: 18.5, yaw: 0 },
        { x: -3.2, y: 0, z: 18.5, yaw: 0 },
        { x: 11.5, y: 0, z: 18.0, yaw: 0 },
        { x: -11.5, y: 0, z: 18.0, yaw: 0 },
      ],
      ffa: [
        { x: 0, y: 0, z: -18.5, yaw: Math.PI },
        { x: 0, y: 0, z: 18.5, yaw: 0 },
        { x: -11.0, y: 0, z: -18.0, yaw: Math.PI },
        { x: 11.0, y: 0, z: 18.0, yaw: 0 },
        { x: -18.0, y: 0, z: 12.0, yaw: -Math.PI * 0.4 },
        { x: 18.0, y: 0, z: -12.0, yaw: Math.PI * 0.6 },
        { x: -11.0, y: 0, z: 17.5, yaw: -0.2 },
        { x: 11.0, y: 0, z: -17.5, yaw: Math.PI * 0.8 },
      ],
    },
    pickups: [
      { id: 'hp1', type: 'health', x: 0, y: 0.5, z: -6.8 },
      { id: 'hp2', type: 'health', x: 0, y: 0.5, z: 6.8 },
      { id: 'am1', type: 'ammo', x: -10.5, y: 0.5, z: 0 },
      { id: 'am2', type: 'ammo', x: 10.5, y: 0.5, z: 0 },
      { id: 'hp3', type: 'health', x: -17.5, y: 0.5, z: 14.5 },
      { id: 'am3', type: 'ammo', x: 17.5, y: 0.5, z: -14.5 },
    ],
    waypoints: [
      { x: 0, y: 0, z: -18.0, neighbors: [1, 2, 3] },
      { x: -10.5, y: 0, z: -14.0, neighbors: [0, 4] },
      { x: 0, y: 0, z: -13.0, neighbors: [0, 4, 5, 6] },
      { x: 10.5, y: 0, z: -14.0, neighbors: [0, 6] },
      { x: -10.5, y: 0, z: -4.5, neighbors: [1, 2, 7] },
      { x: 0, y: 0, z: -6.5, neighbors: [2, 4, 6, 8] },
      { x: 10.5, y: 0, z: -4.5, neighbors: [2, 3, 9] },
      { x: -10.5, y: 0, z: 4.5, neighbors: [4, 10, 11] },
      { x: 0, y: 0, z: 6.5, neighbors: [5, 7, 9, 12] },
      { x: 10.5, y: 0, z: 4.5, neighbors: [6, 12, 13] },
      { x: -10.5, y: 0, z: 14.0, neighbors: [7, 12] },
      { x: -17.5, y: 0, z: 14.0, neighbors: [7, 10, 12] },
      { x: 0, y: 0, z: 13.0, neighbors: [8, 10, 13, 14] },
      { x: 10.5, y: 0, z: 14.0, neighbors: [9, 12, 14] },
      { x: 0, y: 0, z: 18.0, neighbors: [10, 12, 13] },
    ],
    menuCam: { center: [0, 2.8, 0], radius: 19.5, height: 10.5 },
  };
}

export function buildMapScene(scene, mapCfg, texBank) {
  const group = new THREE.Group();
  const colliders = [];

  // Sky dome
  const l = mapCfg.lighting;
  const skyTex = texBank.createSkyTexture(l.skyTop, l.skyMid, l.skyHorizon);
  const skyGeo = new THREE.SphereGeometry(120, 24, 16);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  group.add(sky);

  // Fog
  scene.fog = new THREE.Fog(l.fogColor, l.fogNear, l.fogFar);
  scene.background = new THREE.Color(l.fogColor);

  // Lights
  const hemi = new THREE.HemisphereLight(l.hemiSky, l.hemiGround, l.hemiInt);
  group.add(hemi);

  const sun = new THREE.DirectionalLight(l.sunColor, l.sunInt);
  sun.position.set(l.sunPos[0], l.sunPos[1], l.sunPos[2]);
  sun.castShadow = false; // crisp fast mobile performance
  group.add(sun);

  const fill = new THREE.DirectionalLight(l.fillColor, l.fillInt);
  fill.position.set(-l.sunPos[0], 18, -l.sunPos[2]);
  group.add(fill);

  // Floor
  const floorSize = (mapCfg.bounds.maxX - mapCfg.bounds.minX) + 4;
  const floorGeo = new THREE.PlaneGeometry(floorSize, floorSize);
  const floorMat = new THREE.MeshStandardMaterial({
    map: texBank.get(mapCfg.floorTex, mapCfg.floorRepeat, mapCfg.floorRepeat),
    roughness: 0.9,
    metalness: 0.04,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  // Outer ground apron beyond walls
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshBasicMaterial({ color: mapCfg.id === 'outpost' ? 0xb5956b : 0x454d56 })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.05;
  group.add(apron);

  // Build map boxes and exact AABB colliders
  const matCache = new Map();
  for (const b of mapCfg.boxes) {
    const rx = b.rx ?? Math.max(1, Math.round(Math.max(b.w, b.d) / 3));
    const ry = b.ry ?? Math.max(1, Math.round(b.h / 2.5));
    const key = `${b.tex}_${rx}_${ry}`;
    let mat = matCache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        map: texBank.get(b.tex, rx, ry),
        roughness: b.tex === 'steelPlate' ? 0.52 : 0.85,
        metalness: b.tex === 'steelPlate' ? 0.45 : 0.08,
      });
      matCache.set(key, mat);
    }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), mat);
    mesh.position.set(b.x, b.y, b.z);
    group.add(mesh);

    colliders.push({
      minX: b.x - b.w / 2,
      maxX: b.x + b.w / 2,
      minY: b.y - b.h / 2,
      maxY: b.y + b.h / 2,
      minZ: b.z - b.d / 2,
      maxZ: b.z + b.d / 2,
      h: b.h,
      w: b.w,
      d: b.d,
      x: b.x,
      z: b.z,
    });
  }

  // Pickups
  const pickupMeshes = [];
  for (const p of mapCfg.pickups) {
    const pg = new THREE.Group();
    const isHp = p.type === 'health';
    const baseColor = isHp ? 0x22c55e : 0xe5a93c;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.58, 20),
      new THREE.MeshBasicMaterial({ color: baseColor, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.44;
    pg.add(ring);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.40, 0.40),
      new THREE.MeshStandardMaterial({
        color: isHp ? 0xf1f5f9 : 0x3b4436,
        emissive: baseColor,
        emissiveIntensity: 0.25,
        roughness: 0.4,
      })
    );
    pg.add(box);

    if (isHp) {
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.42), new THREE.MeshBasicMaterial({ color: 0x16a34a }));
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.42), new THREE.MeshBasicMaterial({ color: 0x16a34a }));
      pg.add(c1, c2);
    } else {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.1, 0.42), new THREE.MeshBasicMaterial({ color: 0xe5a93c }));
      pg.add(stripe);
    }

    pg.position.set(p.x, p.y, p.z);
    group.add(pg);
    pickupMeshes.push({ ...p, mesh: pg, spinBox: box, active: true, respawnAt: 0 });
  }

  scene.add(group);
  return { group, colliders, pickupMeshes };
}
