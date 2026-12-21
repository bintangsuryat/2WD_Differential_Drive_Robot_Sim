import * as THREE from 'three';

/**
 * Generates a procedural chevron rubber tire tread bump/albedo canvas texture.
 */
export function createTireTreadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#171a20';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle matte vulcanized rubber micro-grain
  ctx.fillStyle = '#1e222a';
  for (let i = 0; i < 1400; i++) {
    const x = (i * 73) % canvas.width;
    const y = (i * 41) % canvas.height;
    ctx.fillRect(x, y, 2, 1);
  }

  // Subtle dark tread shadow lines under the 3D lugs + sidewall molding rings
  const numTreads = 20;
  const stepX = canvas.width / numTreads;
  ctx.strokeStyle = '#0d0f14';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';

  for (let i = -1; i <= numTreads; i++) {
    const x = i * stepX;
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x + stepX * 0.45, canvas.height * 0.5);
    ctx.lineTo(x, canvas.height - 12);
    ctx.stroke();
  }

  // Center rib seam
  ctx.fillStyle = '#0b0d11';
  ctx.fillRect(0, canvas.height * 0.5 - 2, canvas.width, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a 20-slot optical encoder disc texture.
 */
export function createEncoderDiscTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Outer matte black disc
  ctx.fillStyle = '#11151d';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // 20 radial encoder slots
  const slots = 20;
  for (let i = 0; i < slots; i++) {
    const a0 = (i / slots) * Math.PI * 2;
    const a1 = ((i + 0.48) / slots) * Math.PI * 2;
    ctx.fillStyle = i === 0 ? '#22D3EE' : '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a0) * size * 0.24, cy + Math.sin(a0) * size * 0.24);
    ctx.arc(cx, cy, size * 0.43, a0, a1);
    ctx.lineTo(cx + Math.cos(a1) * size * 0.24, cy + Math.sin(a1) * size * 0.24);
    ctx.arc(cx, cy, size * 0.24, a1, a0, true);
    ctx.closePath();
    ctx.fill();
  }

  // Center shaft hole ring
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.14, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a BeanBot precision dark lab arena floor grid texture.
 */
export function createArenaFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#060A0D';
  ctx.fillRect(0, 0, size, size);

  // Sub-grid (10x10 per tile)
  const minor = size / 10;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const p = i * minor;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Major tile border (Cyprox emerald)
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.24)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(0, 0, size, size);

  // Corner crosshairs (Cyan)
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.42)';
  ctx.lineWidth = 2;
  const tick = 14;
  ctx.beginPath();
  ctx.moveTo(0, tick);
  ctx.lineTo(0, 0);
  ctx.lineTo(tick, 0);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6); // 3m / 6 = 0.5m major grid squares
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Soft radial contact shadow texture for grounding beneath the chassis.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48,
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a crisp center-arena floor emblem texture with the Bean Electronics logo.
 * Draws the matte light badge plate immediately, then composites the logo once loaded.
 */
export function createArenaLogoDecalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const drawBadge = (logoImg?: HTMLImageElement) => {
    ctx.clearRect(0, 0, width, height);

    const pad = 12;
    const rx = pad;
    const ry = pad;
    const rw = width - pad * 2;
    const rh = height - pad * 2;
    const radius = 28;

    // Soft opaque frosted plate (translucency controlled on Three.js material) so multiply blends seamlessly
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, radius);
    ctx.fillStyle = '#d4e0dd';
    ctx.fill();

    // Subtle emerald outer border
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.58)';
    ctx.stroke();

    // Inner hairline frame
    ctx.beginPath();
    ctx.roundRect(rx + 10, ry + 10, rw - 20, rh - 20, radius - 8);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.stroke();

    if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
      const innerW = rw - 110;
      const innerH = rh - 56;
      const imgAspect = logoImg.naturalWidth / logoImg.naturalHeight;
      let drawW = innerW;
      let drawH = drawW / imgAspect;
      if (drawH > innerH) {
        drawH = innerH;
        drawW = drawH * imgAspect;
      }
      const dx = (width - drawW) / 2;
      const dy = (height - drawH) / 2;
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(logoImg, dx, dy, drawW, drawH);
      ctx.restore();
    }
  };

  drawBadge();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;

  const img = new Image();
  img.onload = () => {
    drawBadge(img);
    tex.needsUpdate = true;
  };
  img.src = '/assets/bean-electronics-logo.png';

  return tex;
}
