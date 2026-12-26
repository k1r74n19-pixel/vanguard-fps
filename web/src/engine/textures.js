import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function addGrain(ctx, w, h, amount, seed = 42) {
  const rand = seededRand(seed);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

function configureTex(canvas, repeatX = 1, repeatY = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  return tex;
}

export function createTextureBank() {
  // 1. Desert courtyard sandstone slabs
  const sandFloorCanvas = makeCanvas(256, 256);
  {
    const ctx = sandFloorCanvas.getContext('2d');
    ctx.fillStyle = '#c8aa7e';
    ctx.fillRect(0, 0, 256, 256);
    const rand = seededRand(101);
    const tiles = 4;
    const sz = 256 / tiles;
    for (let y = 0; y < tiles; y++) {
      for (let x = 0; x < tiles; x++) {
        const shade = Math.floor((rand() - 0.5) * 18);
        ctx.fillStyle = `rgb(${202 + shade}, ${172 + shade}, ${128 + shade})`;
        ctx.fillRect(x * sz + 2, y * sz + 2, sz - 4, sz - 4);
      }
    }
    ctx.strokeStyle = 'rgba(110,88,58,0.45)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= tiles; i++) {
      ctx.beginPath(); ctx.moveTo(i * sz, 0); ctx.lineTo(i * sz, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * sz); ctx.lineTo(256, i * sz); ctx.stroke();
    }
    addGrain(ctx, 256, 256, 22, 11);
  }

  // 2. Sandstone tactical wall
  const sandstoneCanvas = makeCanvas(256, 256);
  {
    const ctx = sandstoneCanvas.getContext('2d');
    ctx.fillStyle = '#cbb18b';
    ctx.fillRect(0, 0, 256, 256);
    const rand = seededRand(202);
    const rows = 8;
    const rh = 256 / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * 32;
      for (let c = -1; c < 5; c++) {
        const shade = Math.floor((rand() - 0.5) * 20);
        ctx.fillStyle = `rgb(${210 + shade}, ${184 + shade}, ${146 + shade})`;
        ctx.fillRect(c * 64 + offset + 2, r * rh + 2, 60, rh - 4);
      }
    }
    // Lower weathered plinth band
    const grad = ctx.createLinearGradient(0, 195, 0, 256);
    grad.addColorStop(0, 'rgba(92,76,56,0)');
    grad.addColorStop(1, 'rgba(72,58,42,0.52)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 195, 256, 61);
    // Subtle plaster band
    ctx.fillStyle = 'rgba(235,222,200,0.22)';
    ctx.fillRect(0, 16, 256, 10);
    ctx.fillStyle = 'rgba(180,104,52,0.35)';
    ctx.fillRect(0, 180, 256, 8);
    addGrain(ctx, 256, 256, 24, 22);
  }

  // 3. Industrial concrete floor
  const concreteFloorCanvas = makeCanvas(256, 256);
  {
    const ctx = concreteFloorCanvas.getContext('2d');
    ctx.fillStyle = '#5c646d';
    ctx.fillRect(0, 0, 256, 256);
    const rand = seededRand(303);
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 2; x++) {
        const s = Math.floor((rand() - 0.5) * 14);
        ctx.fillStyle = `rgb(${94 + s}, ${101 + s}, ${110 + s})`;
        ctx.fillRect(x * 128 + 2, y * 128 + 2, 124, 124);
      }
    }
    ctx.strokeStyle = 'rgba(34,39,45,0.65)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1, 1, 126, 126);
    ctx.strokeRect(129, 1, 126, 126);
    ctx.strokeRect(1, 129, 126, 126);
    ctx.strokeRect(129, 129, 126, 126);
    // Faint scuff marks
    ctx.fillStyle = 'rgba(32,36,42,0.16)';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(rand() * 220, rand() * 220, 20 + rand() * 35, 3 + rand() * 6);
    }
    addGrain(ctx, 256, 256, 20, 33);
  }

  // 4. Industrial ribbed bunker wall
  const concreteWallCanvas = makeCanvas(256, 256);
  {
    const ctx = concreteWallCanvas.getContext('2d');
    ctx.fillStyle = '#6f7882';
    ctx.fillRect(0, 0, 256, 256);
    const panels = 4;
    const pw = 256 / panels;
    for (let i = 0; i < panels; i++) {
      const g = ctx.createLinearGradient(i * pw, 0, (i + 1) * pw, 0);
      g.addColorStop(0, '#5d656f');
      g.addColorStop(0.12, '#78828d');
      g.addColorStop(0.88, '#747d88');
      g.addColorStop(1, '#555d66');
      ctx.fillStyle = g;
      ctx.fillRect(i * pw, 0, pw, 256);
      // Form tie holes
      ctx.fillStyle = '#363d45';
      for (const y of [40, 128, 210]) {
        ctx.beginPath(); ctx.arc(i * pw + 14, y, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc((i + 1) * pw - 14, y, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Amber safety accent band
    ctx.fillStyle = '#d49a35';
    ctx.fillRect(0, 178, 256, 12);
    ctx.fillStyle = '#303740';
    ctx.fillRect(0, 190, 256, 66);
    addGrain(ctx, 256, 256, 18, 44);
  }

  // 5. Riveted steel plate
  const steelCanvas = makeCanvas(256, 256);
  {
    const ctx = steelCanvas.getContext('2d');
    ctx.fillStyle = '#47505a';
    ctx.fillRect(0, 0, 256, 256);
    const rand = seededRand(505);
    for (let y = 0; y < 256; y += 2) {
      ctx.fillStyle = `rgba(255,255,255,${rand() * 0.03})`;
      ctx.fillRect(0, y, 256, 1);
    }
    ctx.strokeStyle = '#262d35';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 248);
    ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(256, 128); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(128, 0); ctx.lineTo(128, 256); ctx.stroke();
    ctx.fillStyle = '#8b96a3';
    for (const [rx, ry] of [
      [16, 16], [112, 16], [144, 16], [240, 16],
      [16, 112], [112, 112], [144, 112], [240, 112],
      [16, 144], [112, 144], [144, 144], [240, 144],
      [16, 240], [112, 240], [144, 240], [240, 240],
    ]) {
      ctx.beginPath(); ctx.arc(rx, ry, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    addGrain(ctx, 256, 256, 14, 55);
  }

  // 6. Tactical wood crate
  const woodCrateCanvas = makeCanvas(256, 256);
  {
    const ctx = woodCrateCanvas.getContext('2d');
    ctx.fillStyle = '#9e7447';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(65,42,20,0.12)' : 'rgba(220,180,120,0.08)';
      ctx.fillRect(0, i * 32, 256, 30);
    }
    // Outer frame
    ctx.strokeStyle = '#6c4c2a';
    ctx.lineWidth = 24;
    ctx.strokeRect(12, 12, 232, 232);
    // Diagonal brace
    ctx.beginPath();
    ctx.moveTo(22, 234); ctx.lineTo(234, 22);
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#75532f';
    ctx.stroke();
    // Stencil mark
    ctx.fillStyle = 'rgba(26,20,12,0.55)';
    ctx.fillRect(102, 116, 52, 24);
    ctx.fillStyle = '#d4b488';
    ctx.fillRect(108, 123, 40, 4);
    ctx.fillRect(108, 131, 26, 3);
    addGrain(ctx, 256, 256, 22, 66);
  }

  // 7. Military olive/amber shipping crate
  const milCrateCanvas = makeCanvas(256, 256);
  {
    const ctx = milCrateCanvas.getContext('2d');
    ctx.fillStyle = '#4c5b48';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(18, i * 19 + 16, 220, 9);
    }
    ctx.strokeStyle = '#2d372a';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, 238, 238);
    ctx.fillStyle = '#e5a93c';
    ctx.fillRect(28, 206, 200, 14);
    ctx.fillStyle = '#1b2119';
    for (let x = 28; x < 228; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 220); ctx.lineTo(x + 12, 220);
      ctx.lineTo(x + 20, 206); ctx.lineTo(x + 8, 206);
      ctx.closePath(); ctx.fill();
    }
    addGrain(ctx, 256, 256, 16, 77);
  }

  // 8. Hazard ramp/trim stripe
  const hazardCanvas = makeCanvas(256, 64);
  {
    const ctx = hazardCanvas.getContext('2d');
    ctx.fillStyle = '#d89b2c';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#23282f';
    for (let x = -64; x < 320; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 64); ctx.lineTo(x + 24, 64);
      ctx.lineTo(x + 56, 0); ctx.lineTo(x + 32, 0);
      ctx.closePath(); ctx.fill();
    }
    addGrain(ctx, 256, 64, 15, 88);
  }

  // 9. Muzzle flash sprite
  const flashCanvas = makeCanvas(128, 128);
  {
    const ctx = flashCanvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    const cx = 64, cy = 64;
    const rad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 60);
    rad.addColorStop(0, 'rgba(255,255,245,1)');
    rad.addColorStop(0.3, 'rgba(255,215,110,0.95)');
    rad.addColorStop(0.65, 'rgba(255,115,28,0.45)');
    rad.addColorStop(1, 'rgba(255,60,0,0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(255,248,200,0.9)';
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((i * Math.PI) / 3 + 0.15);
      ctx.beginPath();
      ctx.moveTo(0, -56);
      ctx.lineTo(7, -8);
      ctx.lineTo(0, 0);
      ctx.lineTo(-7, -8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  const baseTextures = {
    sandFloor: sandFloorCanvas,
    sandstoneWall: sandstoneCanvas,
    concreteFloor: concreteFloorCanvas,
    concreteWall: concreteWallCanvas,
    steelPlate: steelCanvas,
    woodCrate: woodCrateCanvas,
    milCrate: milCrateCanvas,
    hazard: hazardCanvas,
  };

  return {
    get(name, repeatX = 1, repeatY = 1) {
      const c = baseTextures[name] || baseTextures.sandstoneWall;
      return configureTex(c, repeatX, repeatY, true);
    },
    muzzleFlash: configureTex(flashCanvas, 1, 1, true),
    createSkyTexture(topHex, midHex, horizonHex, sunHex = '#fff2c9', hasSun = true) {
      const c = makeCanvas(512, 256);
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0.0, topHex);
      g.addColorStop(0.45, midHex);
      g.addColorStop(0.75, horizonHex);
      g.addColorStop(1.0, '#695c4f');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 256);
      // Soft clouds
      ctx.fillStyle = 'rgba(255,250,240,0.16)';
      const rand = seededRand(999);
      for (let i = 0; i < 18; i++) {
        const cx = rand() * 512;
        const cy = 42 + rand() * 75;
        const rx = 25 + rand() * 55;
        const ry = 6 + rand() * 14;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (hasSun) {
        const sg = ctx.createRadialGradient(340, 88, 6, 340, 88, 72);
        sg.addColorStop(0, sunHex);
        sg.addColorStop(0.25, 'rgba(255,220,150,0.6)');
        sg.addColorStop(1, 'rgba(255,200,120,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(260, 12, 160, 160);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    },
  };
}
