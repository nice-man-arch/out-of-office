// Procedural CanvasTexture generators & shared Bayer 4x4 dithered CRT renderer

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Shared live Bayer-dithered rolling hills + clouds + bouncing pixel logo
export class CrtLandscapeRenderer {
  constructor(width = 256, height = 192, { showLogo = true, bannerMode = false } = {}) {
    this.width = width;
    this.height = height;
    this.showLogo = showLogo;
    this.bannerMode = bannerMode;
    this.canvas = makeCanvas(width, height);
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: false });
    this.ctx.imageSmoothingEnabled = false;
    this.imageData = this.ctx.createImageData(width, height);
    this.theme = null;
    this.lastDraw = 0;

    // Bouncing retro pixel badge state
    this.bx = width * 0.34;
    this.by = height * 0.28;
    this.vx = bannerMode ? 36 : 42;
    this.vy = bannerMode ? 18 : 26;
    this.bw = bannerMode ? 52 : 66;
    this.bh = bannerMode ? 18 : 24;
  }

  setTheme(theme) {
    this.theme = theme;
    this.lastDraw = 0;
  }

  update(timeSec, dtSec = 0.016, force = false) {
    if (!this.theme) return false;
    const interval = this.bannerMode ? 0.05 : 0.04;
    if (!force && timeSec - this.lastDraw < interval) return false;
    this.lastDraw = timeSec;

    const { width: W, height: H } = this;
    const p = this.theme.crt;
    const skyTop = hexToRgb(p.skyTop);
    const skyBot = hexToRgb(p.skyBottom);
    const sunCol = hexToRgb(p.sun);
    const cloudCol = hexToRgb(p.cloud);
    const hillFar = hexToRgb(p.hillFar);
    const hillMid = hexToRgb(p.hillMid);
    const hillNear = hexToRgb(p.hillNear);

    const data = this.imageData.data;
    const sunX = W * 0.72;
    const sunY = H * (this.bannerMode ? 0.38 : 0.34);
    const sunR = H * (this.bannerMode ? 0.21 : 0.16);
    const scroll = timeSec * 14;

    const cloudOffsetA = (timeSec * 8) % (W + 80);
    const cloudOffsetB = (timeSec * 5 + 140) % (W + 100);

    for (let y = 0; y < H; y++) {
      const ny = y / H;
      const bRow = BAYER_4X4[y & 3];
      for (let x = 0; x < W; x++) {
        const thresh = (bRow[x & 3] + 0.5) / 16;
        // Sky gradient using ordered Bayer dithering
        const skyT = Math.min(1, Math.max(0, ny * 1.45));
        let col = skyT > thresh ? skyBot : skyTop;

        // Subtle mid-tone band for richer sky depth
        const band = Math.max(0, Math.min(1, (ny - 0.18) * 2.2));
        if (ny < 0.72 && Math.abs(band - 0.5) < 0.35 && band > thresh) {
          col = [
            Math.round((skyTop[0] + skyBot[0]) * 0.5),
            Math.round((skyTop[1] + skyBot[1]) * 0.5),
            Math.round((skyTop[2] + skyBot[2]) * 0.5),
          ];
        }

        // Retro striped sun disk
        const dx = x - sunX;
        const dy = y - sunY;
        const dist = Math.hypot(dx, dy);
        if (dist < sunR) {
          const sunCut = dy > sunR * 0.25 && ((y >> 1) & 1) === 0;
          if (!sunCut) {
            col = sunCol;
          }
        } else if (dist < sunR + 10 && 1 - (dist - sunR) / 10 > thresh * 1.4) {
          col = skyBot;
        }

        // Pixelated drifting clouds
        const cxA = (x + cloudOffsetA - 40) % (W + 80) - 40;
        const cxB = (x + cloudOffsetB - 50) % (W + 100) - 50;
        const inCloudA =
          (Math.abs(cxA - 65) < 28 && y >= H * 0.18 && y <= H * 0.24) ||
          (Math.abs(cxA - 56) < 16 && y >= H * 0.13 && y <= H * 0.19) ||
          (Math.abs(cxA - 74) < 14 && y >= H * 0.15 && y <= H * 0.19);
        const inCloudB =
          (Math.abs(cxB - 180) < 22 && y >= H * 0.28 && y <= H * 0.33) ||
          (Math.abs(cxB - 172) < 12 && y >= H * 0.24 && y <= H * 0.29);
        if (inCloudA || inCloudB) {
          const cEdge = y > H * 0.22 && (inCloudA || y > H * 0.31);
          col = cEdge && thresh > 0.55 ? skyBot : cloudCol;
        }

        // Three parallax rolling hills with dithered crests
        const h1 =
          H * (this.bannerMode ? 0.58 : 0.56) +
          Math.sin((x + scroll * 0.45) * 0.022) * (H * 0.08) +
          Math.cos((x + scroll * 0.2) * 0.047) * (H * 0.03);
        const h2 =
          H * (this.bannerMode ? 0.72 : 0.69) +
          Math.sin((x + scroll * 0.85 + 90) * 0.028) * (H * 0.075);
        const h3 =
          H * (this.bannerMode ? 0.85 : 0.82) +
          Math.sin((x + scroll * 1.4 + 40) * 0.036) * (H * 0.055);

        if (y >= h3) {
          const depth = (y - h3) / 14;
          col = depth > thresh * 0.9 ? hillNear : hillMid;
        } else if (y >= h2) {
          const depth = (y - h2) / 10;
          col = depth > thresh * 0.8 ? hillMid : hillFar;
        } else if (y >= h1) {
          const depth = (y - h1) / 8;
          col = depth > thresh * 0.75 ? hillFar : skyBot;
        }

        // Subtle CRT scanline dimming
        const scan = (y & 1) === 1 ? 0.9 : 1.0;
        const idx = (y * W + x) * 4;
        data[idx] = Math.round(col[0] * scan);
        data[idx + 1] = Math.round(col[1] * scan);
        data[idx + 2] = Math.round(col[2] * scan);
        data[idx + 3] = 255;
      }
    }

    this.ctx.putImageData(this.imageData, 0, 0);

    // Draw tiny swaying pixel palm tree on near hill crest
    const palmX = Math.floor(((W * 0.22 - timeSec * 12) % (W + 40) + (W + 40)) % (W + 40)) - 20;
    const palmBaseY = Math.floor(
      H * (this.bannerMode ? 0.85 : 0.82) +
        Math.sin((palmX + scroll * 1.4 + 40) * 0.036) * (H * 0.055)
    );
    this._drawPixelPalm(palmX, palmBaseY + 2, p.hillNear, p.accent, Math.sin(timeSec * 2.2) * 2);

    // Draw bouncing DVD-style pixel "OOO" logo badge
    if (this.showLogo) {
      const safeDt = Math.min(0.08, Math.max(0.008, dtSec));
      this.bx += this.vx * safeDt;
      this.by += this.vy * safeDt;
      const minX = 10;
      const minY = 10;
      const maxX = W - this.bw - 10;
      const maxY = H * (this.bannerMode ? 0.72 : 0.66) - this.bh;
      if (this.bx <= minX) {
        this.bx = minX;
        this.vx = Math.abs(this.vx);
      } else if (this.bx >= maxX) {
        this.bx = maxX;
        this.vx = -Math.abs(this.vx);
      }
      if (this.by <= minY) {
        this.by = minY;
        this.vy = Math.abs(this.vy);
      } else if (this.by >= maxY) {
        this.by = maxY;
        this.vy = -Math.abs(this.vy);
      }

      const x = Math.round(this.bx);
      const y = Math.round(this.by);
      this.ctx.fillStyle = p.hillNear;
      this.ctx.fillRect(x + 2, y + 2, this.bw, this.bh);
      this.ctx.fillStyle = p.logoBg;
      this.ctx.fillRect(x, y, this.bw, this.bh);
      this.ctx.strokeStyle = p.logoFg;
      this.ctx.lineWidth = 2;
      this.ctx.strokeRect(x + 1, y + 1, this.bw - 2, this.bh - 2);

      // Tiny smiley square icon on left side of badge
      this.ctx.fillStyle = p.logoFg;
      const iy = y + Math.floor((this.bh - 10) / 2);
      this.ctx.fillRect(x + 6, iy, 10, 10);
      this.ctx.fillStyle = p.logoBg;
      this.ctx.fillRect(x + 8, iy + 2, 2, 2);
      this.ctx.fillRect(x + 12, iy + 2, 2, 2);
      this.ctx.fillRect(x + 8, iy + 6, 6, 2);

      // "OOO" text
      this.ctx.fillStyle = p.logoFg;
      this.ctx.font = `bold ${this.bannerMode ? 11 : 14}px "VT323", monospace`;
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText('OOO', x + 21, y + this.bh / 2 + 1);
    }

    // Clean 1:1 CRT screensaver (no bottom text clutter)

    return true;
  }

  _drawPixelPalm(x, baseY, color, rimColor, sway) {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    const h = this.bannerMode ? 24 : 30;
    for (let i = 0; i < h; i += 2) {
      const curve = Math.sin((i / h) * 1.4) * (4 + sway);
      ctx.fillRect(Math.round(x + curve), Math.round(baseY - i), 3, 2);
    }
    const tx = Math.round(x + Math.sin(1.4) * (4 + sway));
    const ty = Math.round(baseY - h);
    const fronds = [
      [-14, 4],
      [-11, -3],
      [-5, -6],
      [6, -5],
      [13, -1],
      [14, 5],
    ];
    for (const [fx, fy] of fronds) {
      for (let t = 0; t <= 1; t += 0.14) {
        const px = Math.round(tx + fx * t);
        const py = Math.round(ty + fy * t + t * t * 6);
        ctx.fillStyle = t < 0.5 ? rimColor : color;
        ctx.fillRect(px, py, 3, 2);
      }
    }
  }
}

// nsakura cherry-blossom screensaver ported to HTML5 Canvas for the 3D CRT monitor
export class NsakuraScreensaver {
  constructor(width = 256, height = 192) {
    this.width = width;
    this.height = height;
    this.canvas = makeCanvas(width, height);
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.theme = null;
    this.lastDraw = 0;
    this.lastGust = 0;
    this.gustInterval = 2.0;
    this.groundY = height - 10;

    // Static tree branches & sakura blossom clusters
    this.petals = [];
    this._seedTreePetals();
  }

  _seedTreePetals() {
    this.petals = [];
    const W = this.width;
    const H = this.height;
    // Dense layered bonsai-style sakura canopy clusters (back rose -> mid pink -> top highlight)
    const clusters = [
      // Main crown
      [W * 0.45, H * 0.24, 48, 22],
      [W * 0.34, H * 0.30, 38, 18],
      [W * 0.58, H * 0.29, 44, 20],
      // Sweeping left bough
      [W * 0.24, H * 0.40, 34, 16],
      [W * 0.16, H * 0.46, 22, 12],
      // Sweeping right bough
      [W * 0.68, H * 0.38, 36, 17],
      [W * 0.77, H * 0.44, 24, 12],
      // Lower fuller center canopy
      [W * 0.46, H * 0.38, 42, 18],
      [W * 0.38, H * 0.42, 30, 14],
      [W * 0.56, H * 0.42, 32, 14],
    ];
    for (let i = 0; i < 520; i++) {
      const c = clusters[i % clusters.length];
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.pow(Math.random(), 0.62);
      const hx = c[0] + Math.cos(ang) * c[2] * rad;
      const hy = c[1] + Math.sin(ang) * c[3] * rad;
      // Layer shading based on height inside the canopy (brighter pale pink on top, deeper rose underneath)
      const relY = (hy - H * 0.12) / (H * 0.42);
      let tint = '#ff9ebb';
      if (relY < 0.32) tint = i % 2 === 0 ? '#fff0f5' : '#ffd1e1';
      else if (relY < 0.62) tint = i % 3 === 0 ? '#ffbdd2' : '#ff8fb3';
      else tint = i % 2 === 0 ? '#d85f86' : '#b8466b';

      this.petals.push({
        homeX: hx,
        homeY: hy,
        x: hx,
        y: hy,
        dx: 0,
        phase: Math.random() * Math.PI * 2,
        state: 'attached',
        restTimer: 0,
        tint,
        size: i % 5 === 0 ? 4 : i % 2 === 0 ? 3 : 2,
        fallable: i % 3 === 0,
      });
    }
  }

  setTheme(theme) {
    this.theme = theme;
    this.lastDraw = 0;
  }

  update(timeSec, dtSec = 0.016, force = false) {
    if (!this.theme) return false;
    if (!force && timeSec - this.lastDraw < 0.035) return false;
    this.lastDraw = timeSec;

    const { width: W, height: H } = this;
    const p = this.theme.crt;
    const ctx = this.ctx;

    // Bayer-inspired deep night sky gradient
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, p.skyTop);
    grad.addColorStop(1, p.hillNear);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle pixel stars
    ctx.fillStyle = p.sun;
    for (let s = 0; s < 18; s++) {
      const sx = (s * 73 + 19) % (W - 8);
      const sy = (s * 37 + 11) % Math.floor(H * 0.45);
      if ((Math.floor(timeSec * 2) + s) % 5 !== 0) {
        ctx.fillRect(sx, sy, 2, 2);
      }
    }

    // Subtle soft glowing pixel moon behind right canopy
    const moonX = Math.round(W * 0.78);
    const moonY = Math.round(H * 0.22);
    ctx.fillStyle = p.sun;
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.arc(moonX, moonY, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.arc(moonX, moonY, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Grounded curved hill mound
    ctx.fillStyle = p.hillMid;
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, this.groundY + 4);
    ctx.quadraticCurveTo(W * 0.48, this.groundY - 12, W, this.groundY + 6);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Organic tapered sakura trunk with flared roots & gnarled spreading limbs
    const drawTaper = (x1, y1, cx, cy, x2, y2, w1, w2, color) => {
      const steps = 16;
      ctx.fillStyle = color;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const inv = 1 - t;
        const x = inv * inv * x1 + 2 * inv * t * cx + t * t * x2;
        const y = inv * inv * y1 + 2 * inv * t * cy + t * t * y2;
        const r = (w1 + (w2 - w1) * t) * 0.5;
        ctx.beginPath();
        ctx.arc(Math.round(x), Math.round(y), Math.max(1, r), 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const barkDark = '#2d1a21';
    const barkMid = '#462a34';
    const barkHi = '#683f4d';

    // Flared roots anchoring tree into the hill
    drawTaper(W * 0.47, this.groundY - 8, W * 0.41, this.groundY - 2, W * 0.34, this.groundY + 4, 12, 3, barkDark);
    drawTaper(W * 0.50, this.groundY - 8, W * 0.55, this.groundY - 2, W * 0.63, this.groundY + 4, 12, 3, barkDark);
    // Main curving tapered trunk
    drawTaper(W * 0.49, this.groundY + 3, W * 0.44, H * 0.70, W * 0.47, H * 0.43, 20, 9, barkDark);
    drawTaper(W * 0.50, this.groundY + 2, W * 0.45, H * 0.70, W * 0.48, H * 0.43, 12, 5, barkMid);
    drawTaper(W * 0.51, this.groundY - 2, W * 0.47, H * 0.68, W * 0.49, H * 0.46, 5, 2, barkHi);

    // Primary sweeping limbs
    drawTaper(W * 0.46, H * 0.52, W * 0.34, H * 0.47, W * 0.22, H * 0.42, 9, 3, barkDark);
    drawTaper(W * 0.48, H * 0.48, W * 0.58, H * 0.43, W * 0.70, H * 0.39, 9, 3, barkDark);
    drawTaper(W * 0.47, H * 0.45, W * 0.43, H * 0.34, W * 0.44, H * 0.25, 7, 2.5, barkDark);

    // Secondary delicate twigs
    drawTaper(W * 0.32, H * 0.46, W * 0.27, H * 0.38, W * 0.28, H * 0.31, 4, 1.5, barkMid);
    drawTaper(W * 0.26, H * 0.43, W * 0.19, H * 0.44, W * 0.15, H * 0.47, 3.5, 1.2, barkMid);
    drawTaper(W * 0.60, H * 0.42, W * 0.64, H * 0.34, W * 0.62, H * 0.28, 4, 1.5, barkMid);
    drawTaper(W * 0.66, H * 0.40, W * 0.73, H * 0.42, W * 0.78, H * 0.45, 3.5, 1.2, barkMid);
    drawTaper(W * 0.45, H * 0.35, W * 0.38, H * 0.31, W * 0.34, H * 0.28, 3.5, 1.2, barkMid);
    drawTaper(W * 0.46, H * 0.34, W * 0.53, H * 0.30, W * 0.57, H * 0.27, 3.5, 1.2, barkMid);

    // Gust trigger matching nsakura physics (only subset detaches so canopy always stays lush!)
    if (timeSec - this.lastGust >= this.gustInterval) {
      this.lastGust = timeSec;
      this.gustInterval = 1.6 + Math.random() * 2.2;
      for (const leaf of this.petals) {
        if (leaf.fallable && leaf.state === 'attached' && Math.random() < 0.08) {
          leaf.state = 'falling';
          leaf.dx = (Math.random() - 0.35) * 0.45;
          leaf.phase = Math.random() * Math.PI * 2;
        }
      }
    }

    const step = Math.min(3, Math.max(0.5, dtSec * 30));
    for (const leaf of this.petals) {
      if (leaf.state === 'falling') {
        leaf.y += 0.95 * step;
        leaf.phase += 0.09 * step;
        leaf.x += (leaf.dx + Math.sin(leaf.phase) * 0.55) * step;
        if (leaf.y >= this.groundY - 2) {
          leaf.y = this.groundY - 2;
          leaf.state = 'resting';
          leaf.restTimer = 4.0 + Math.random() * 4.0;
        }
      } else if (leaf.state === 'resting') {
        leaf.restTimer -= dtSec;
        if (leaf.restTimer <= 0) {
          leaf.state = 'attached';
          leaf.x = leaf.homeX;
          leaf.y = leaf.homeY;
        }
      } else {
        leaf.phase += 0.025 * step;
      }

      const drawX = leaf.state === 'attached' ? leaf.homeX + Math.sin(leaf.phase) * 1.6 : leaf.x;
      const drawY = leaf.state === 'attached' ? leaf.homeY : leaf.y;
      ctx.fillStyle = leaf.tint;
      ctx.fillRect(Math.round(drawX), Math.round(drawY), leaf.size, leaf.size);
    }

    // Subtle CRT scanline dimming
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    for (let y = 1; y < H; y += 2) {
      ctx.fillRect(0, y, W, 1);
    }

    return true;
  }
}

// Micro-grain ABS plastic bump/roughness map for retro beige Macintosh shell
export function createPlasticGrainTexture() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 148 + Math.floor((Math.random() - 0.5) * 34);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Sticky note CanvasTexture generator using Caveat handwritten font
export function createStickyNoteTexture(text, bgColor = '#fff08d', accent = '#d4b82e', ink = '#242018') {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');

  // Paper base gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, bgColor);
  grad.addColorStop(1, shiftColor(bgColor, -14));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle adhesive strip tint at top
  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  ctx.fillRect(0, 0, 256, 30);

  // Subtle paper fibers
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 4, 1);
  }

  // Slight bottom border shadow crease
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 252);
  ctx.globalAlpha = 1;

  // Handwritten copy
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = text.split('\n');
  const fontSize = lines.length === 1 && text.length <= 5 ? 86 : lines.some((l) => l.length > 10) ? 48 : 56;
  ctx.font = `700 ${fontSize}px "Caveat", cursive`;

  const lineH = fontSize * 1.04;
  const startY = 136 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, 128, startY + i * lineH);
  });

  // Tiny doodle underline on short notes
  if (text.length <= 16) {
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(56, startY + lines.length * lineH * 0.52);
    ctx.quadraticCurveTo(128, startY + lines.length * lineH * 0.58, 200, startY + lines.length * lineH * 0.49);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  return c;
}

function shiftColor(hex, delta) {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (v) => Math.max(0, Math.min(255, v + delta));
  return `rgb(${clamp(r)}, ${clamp(g)}, ${clamp(b)})`;
}

// Vintage travel stickers for brown leather suitcase
export function createTravelStickerTexture(label, sub, bg, fg, style = 'pill') {
  const c = makeCanvas(256, 160);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 160);

  ctx.fillStyle = '#f8f2e4';
  if (style === 'round') {
    ctx.beginPath();
    ctx.arc(128, 80, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(128, 80, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f8f2e4';
    ctx.lineWidth = 4;
    ctx.stroke();
  } else {
    roundRect(ctx, 10, 18, 236, 124, 18);
    ctx.fill();
    ctx.fillStyle = bg;
    roundRect(ctx, 20, 28, 216, 104, 12);
    ctx.fill();
    ctx.strokeStyle = fg;
    ctx.lineWidth = 4;
    roundRect(ctx, 26, 34, 204, 92, 8);
    ctx.stroke();
  }

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 48px "Special Elite", serif';
  ctx.fillText(label, 128, 72);
  ctx.font = 'bold 20px "VT323", monospace';
  ctx.fillText(sub, 128, 108);
  return c;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// Passport cover texture
export function createPassportCoverTexture() {
  const c = makeCanvas(256, 360);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b2b4a';
  ctx.fillRect(0, 0, 256, 360);

  // Subtle leather grain
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(Math.random() * 256, Math.random() * 360, 2, 2);
  }

  ctx.strokeStyle = '#d8b45c';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, 220, 324);

  ctx.fillStyle = '#e6c56f';
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px "Special Elite", serif';
  ctx.fillText('PASSPORT', 128, 78);

  // Gold globe emblem
  ctx.strokeStyle = '#e6c56f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(128, 178, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(128, 178, 22, 44, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(84, 178);
  ctx.lineTo(172, 178);
  ctx.moveTo(91, 154);
  ctx.lineTo(165, 154);
  ctx.moveTo(91, 202);
  ctx.lineTo(165, 202);
  ctx.stroke();

  ctx.font = 'bold 18px "VT323", monospace';
  ctx.fillText('OUT OF OFFICE', 128, 266);
  ctx.fillText('REPUBLIC OF AFK', 128, 290);
  // Biometric chip mark
  ctx.strokeRect(108, 306, 40, 20);
  ctx.beginPath();
  ctx.arc(128, 316, 5, 0, Math.PI * 2);
  ctx.stroke();
  return c;
}

// High-res corkboard surface with world map, Polaroids, notes & "31" calendar
export function createCorkboardTexture() {
  const W = 1024;
  const H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');

  // Rich granulated cork texture
  ctx.fillStyle = '#ba8751';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 6500; i++) {
    const shade = Math.random();
    ctx.fillStyle =
      shade < 0.35 ? 'rgba(92,56,24,0.22)' : shade < 0.7 ? 'rgba(218,176,120,0.22)' : 'rgba(136,88,40,0.25)';
    const s = 2 + Math.random() * 6;
    ctx.fillRect(Math.random() * W, Math.random() * H, s, s * (0.6 + Math.random() * 0.6));
  }

  // Soft paper drop shadow helper
  const drawPaper = (x, y, w, h, rot, fill = '#f8f2e4') => {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(40, 20, 8, 0.28)';
    ctx.fillRect(-w / 2 + 6, -h / 2 + 8, w, h);
    ctx.fillStyle = fill;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  };

  // Vintage pinned world map on left side of wide corkboard
  ctx.save();
  ctx.translate(230, 225);
  ctx.rotate(-0.015);
  ctx.fillStyle = 'rgba(40, 20, 8, 0.28)';
  ctx.fillRect(-234, -142, 480, 300);
  ctx.fillStyle = '#efe2c6';
  ctx.fillRect(-240, -150, 480, 300);
  ctx.strokeStyle = '#9c7e54';
  ctx.lineWidth = 3;
  ctx.strokeRect(-228, -138, 456, 276);

  // Ocean grid lines
  ctx.strokeStyle = 'rgba(110, 145, 165, 0.22)';
  ctx.lineWidth = 1.5;
  for (let gx = -220; gx <= 220; gx += 44) {
    ctx.beginPath();
    ctx.moveTo(gx, -136);
    ctx.lineTo(gx, 136);
    ctx.stroke();
  }
  for (let gy = -120; gy <= 120; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(-226, gy);
    ctx.lineTo(226, gy);
    ctx.stroke();
  }

  // Stylized vintage map landmasses
  ctx.fillStyle = '#7e9b6e';
  const blobs = [
    [[-170, -85], [-100, -100], [-65, -55], [-90, -10], [-145, -18], [-178, -50]], // N. America
    [[-102, 5], [-60, 10], [-52, 55], [-74, 105], [-92, 92], [-108, 48]], // S. America
    [[-20, -90], [65, -96], [100, -68], [56, -42], [-10, -45]], // Europe/Russia
    [[-12, -32], [52, -32], [62, 18], [32, 82], [2, 62], [-20, 8]], // Africa
    [[64, -72], [175, -80], [185, -24], [140, 12], [82, 0]], // Asia
    [[138, 42], [190, 40], [196, 78], [146, 82]], // Australia
  ];
  for (const pts of blobs) {
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#4e6840';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Red travel route string connecting pins
  const pins = [
    [-142, -55],
    [12, -62],
    [156, -48],
    [164, 58],
  ];
  ctx.strokeStyle = '#c92e2e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pins[0][0], pins[0][1]);
  ctx.quadraticCurveTo(-65, -110, pins[1][0], pins[1][1]);
  ctx.quadraticCurveTo(90, -108, pins[2][0], pins[2][1]);
  ctx.quadraticCurveTo(188, 6, pins[3][0], pins[3][1]);
  ctx.stroke();

  pins.forEach(([px, py]) => {
    ctx.fillStyle = '#240b0b';
    ctx.beginPath();
    ctx.arc(px + 2, py + 3, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e03e31';
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffb5ab';
    ctx.beginPath();
    ctx.arc(px - 2, py - 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#5c462a';
  ctx.font = 'bold 20px "Special Elite", serif';
  ctx.textAlign = 'center';
  ctx.fillText('WORLD ROUTE — OOO', 0, 124);
  ctx.restore();

  // "31" Tear-Off Calendar on lower-right of corkboard (matching reference!)
  ctx.save();
  ctx.translate(815, 455);
  ctx.rotate(0.03);
  ctx.fillStyle = 'rgba(40, 20, 8, 0.3)';
  ctx.fillRect(-74, -92, 160, 198);
  ctx.fillStyle = '#fcfaf2';
  ctx.fillRect(-80, -100, 160, 198);
  ctx.fillStyle = '#d13a2c';
  ctx.fillRect(-80, -100, 160, 44);
  ctx.fillStyle = '#2c2c2c';
  ctx.beginPath();
  ctx.arc(-40, -90, 6, 0, Math.PI * 2);
  ctx.arc(40, -90, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff5ea';
  ctx.textAlign = 'center';
  ctx.font = 'bold 24px "VT323", monospace';
  ctx.fillText('DECEMBER', 0, -70);
  ctx.fillStyle = '#1b1a18';
  ctx.font = 'bold 116px "Jersey 20", sans-serif';
  ctx.fillText('31', 0, 42);
  ctx.fillStyle = '#d13a2c';
  ctx.font = '700 24px "Caveat", cursive';
  ctx.fillText('Gone fishing!', 0, 80);
  ctx.restore();

  // 3 Polaroids across top-center/right
  const drawPolaroid = (cx, cy, rot, caption, painter, pinColor) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(40,20,8,0.28)';
    ctx.fillRect(-66, -78, 144, 174);
    ctx.fillStyle = '#faf8f2';
    ctx.fillRect(-72, -84, 144, 174);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-60, -72, 120, 118);
    ctx.clip();
    painter(ctx);
    ctx.restore();
    ctx.fillStyle = '#222';
    ctx.textAlign = 'center';
    ctx.font = '700 26px "Caveat", cursive';
    ctx.fillText(caption, 0, 72);
    ctx.fillStyle = pinColor;
    ctx.beginPath();
    ctx.arc(0, -76, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(-2, -78, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawPolaroid(
    555,
    175,
    -0.06,
    "Maui '26",
    (p) => {
      const g = p.createLinearGradient(0, -72, 0, 46);
      g.addColorStop(0, '#ff8e53');
      g.addColorStop(0.55, '#ffd07a');
      g.addColorStop(0.56, '#1f6f8b');
      g.addColorStop(1, '#0e3f54');
      p.fillStyle = g;
      p.fillRect(-60, -72, 120, 118);
      p.fillStyle = '#fff3b8';
      p.beginPath();
      p.arc(0, -6, 22, 0, Math.PI * 2);
      p.fill();
      p.fillStyle = '#d9b580';
      p.beginPath();
      p.moveTo(-60, 26);
      p.quadraticCurveTo(0, 12, 60, 32);
      p.lineTo(60, 46);
      p.lineTo(-60, 46);
      p.closePath();
      p.fill();
    },
    '#3498db'
  );

  drawPolaroid(
    720,
    180,
    0.05,
    'No Wi-Fi!',
    (p) => {
      const g = p.createLinearGradient(0, -72, 0, 46);
      g.addColorStop(0, '#6bb3e0');
      g.addColorStop(1, '#d8edf8');
      p.fillStyle = g;
      p.fillRect(-60, -72, 120, 118);
      p.fillStyle = '#4e6f8c';
      p.beginPath();
      p.moveTo(-60, 20);
      p.lineTo(-15, -40);
      p.lineTo(28, 20);
      p.closePath();
      p.fill();
      p.fillStyle = '#3c5a73';
      p.beginPath();
      p.moveTo(-8, 22);
      p.lineTo(35, -34);
      p.lineTo(68, 22);
      p.closePath();
      p.fill();
      p.fillStyle = '#fff';
      p.beginPath();
      p.moveTo(-15, -40);
      p.lineTo(-27, -23);
      p.lineTo(-4, -22);
      p.closePath();
      p.fill();
      p.fillStyle = '#2d5a3b';
      p.fillRect(-60, 18, 120, 28);
    },
    '#e74c3c'
  );

  drawPolaroid(
    885,
    175,
    -0.04,
    'AFK coffee',
    (p) => {
      p.fillStyle = '#ffe5b8';
      p.fillRect(-60, -72, 120, 118);
      p.fillStyle = '#a66b38';
      p.fillRect(-60, 8, 120, 38);
      p.fillStyle = '#f8f5ef';
      p.fillRect(-20, -24, 42, 34);
      p.strokeStyle = '#f8f5ef';
      p.lineWidth = 6;
      p.beginPath();
      p.arc(24, -7, 10, -Math.PI * 0.5, Math.PI * 0.5);
      p.stroke();
      p.fillStyle = '#573620';
      p.fillRect(-16, -22, 34, 8);
      p.strokeStyle = 'rgba(255,255,255,0.75)';
      p.lineWidth = 3;
      p.beginPath();
      p.moveTo(-6, -34);
      p.quadraticCurveTo(-12, -46, -2, -56);
      p.moveTo(8, -32);
      p.quadraticCurveTo(14, -44, 6, -54);
      p.stroke();
    },
    '#f1c40f'
  );

  // Sticky notes on bottom-left of corkboard
  drawPaper(92, 420, 145, 130, -0.05, '#fff08d');
  ctx.save();
  ctx.translate(164, 485);
  ctx.rotate(-0.05);
  ctx.fillStyle = '#262018';
  ctx.font = '700 32px "Caveat", cursive';
  ctx.textAlign = 'center';
  ctx.fillText('Call me', 0, -14);
  ctx.fillText('next year!', 0, 20);
  ctx.fillStyle = '#27ae60';
  ctx.beginPath();
  ctx.arc(0, -52, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawPaper(256, 430, 150, 140, 0.06, '#ffb8c9');
  ctx.save();
  ctx.translate(331, 500);
  ctx.rotate(0.06);
  ctx.fillStyle = '#2b161c';
  ctx.font = '700 32px "Caveat", cursive';
  ctx.textAlign = 'center';
  ctx.fillText('Feed', 0, -14);
  ctx.fillText('the dog!', 0, 22);
  ctx.fillStyle = '#9b59b6';
  ctx.beginPath();
  ctx.arc(0, -56, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Bake warm wood frame border onto corkboard before shallow-DOF blur so frame edges blur authentically
  ctx.strokeStyle = '#6b3f1e';
  ctx.lineWidth = 42;
  ctx.strokeRect(21, 21, W - 42, H - 42);

  // Single-pass shallow-DOF blur (1 drawImage call = <2ms) — ONLY background wall is blurred!
  const blurred = makeCanvas(W, H);
  const bctx = blurred.getContext('2d');
  bctx.filter = 'blur(8.5px)';
  bctx.drawImage(c, 0, 0);
  return blurred;
}

// Framed print #1 (left): Warm red-orange sunset mountains
export function createPrintArtwork1() {
  const c = makeCanvas(384, 540);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f5eee0';
  ctx.fillRect(0, 0, 384, 540);

  const sky = ctx.createLinearGradient(0, 44, 0, 340);
  sky.addColorStop(0, '#f29e52');
  sky.addColorStop(0.65, '#f9d494');
  sky.addColorStop(1, '#fbe6bd');
  ctx.fillStyle = sky;
  ctx.fillRect(38, 44, 308, 390);

  ctx.fillStyle = '#fff8dc';
  ctx.beginPath();
  ctx.arc(210, 175, 48, 0, Math.PI * 2);
  ctx.fill();

  // Layered orange/terracotta mountains
  ctx.fillStyle = '#e06438';
  ctx.beginPath();
  ctx.moveTo(38, 340);
  ctx.lineTo(130, 235);
  ctx.lineTo(220, 310);
  ctx.lineTo(295, 220);
  ctx.lineTo(346, 290);
  ctx.lineTo(346, 434);
  ctx.lineTo(38, 434);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#b83820';
  ctx.beginPath();
  ctx.moveTo(38, 360);
  ctx.lineTo(155, 285);
  ctx.lineTo(255, 355);
  ctx.lineTo(346, 305);
  ctx.lineTo(346, 434);
  ctx.lineTo(38, 434);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#5c4a38';
  ctx.font = 'bold 20px "Special Elite", serif';
  ctx.textAlign = 'center';
  ctx.fillText('SUNSET · AFK', 192, 488);

  // Bake thin dark wood frame border before shallow-DOF blur
  ctx.strokeStyle = '#1f1812';
  ctx.lineWidth = 24;
  ctx.strokeRect(12, 12, 360, 516);

  const blurred = makeCanvas(384, 540);
  const bctx = blurred.getContext('2d');
  bctx.filter = 'blur(7.5px)';
  bctx.drawImage(c, 0, 0);
  return blurred;
}

// Framed print #2 (right): Teal/emerald mountains & sun
export function createPrintArtwork2() {
  const c = makeCanvas(384, 540);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f2ede1';
  ctx.fillRect(0, 0, 384, 540);

  const sky = ctx.createLinearGradient(0, 44, 0, 340);
  sky.addColorStop(0, '#74b9b5');
  sky.addColorStop(1, '#d8efe8');
  ctx.fillStyle = sky;
  ctx.fillRect(38, 44, 308, 390);

  ctx.fillStyle = '#fff9df';
  ctx.beginPath();
  ctx.arc(178, 170, 50, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1b6d68';
  ctx.beginPath();
  ctx.moveTo(38, 345);
  ctx.lineTo(128, 250);
  ctx.lineTo(235, 330);
  ctx.lineTo(308, 255);
  ctx.lineTo(346, 310);
  ctx.lineTo(346, 434);
  ctx.lineTo(38, 434);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0f4745';
  ctx.beginPath();
  ctx.moveTo(38, 375);
  ctx.lineTo(165, 305);
  ctx.lineTo(268, 365);
  ctx.lineTo(346, 320);
  ctx.lineTo(346, 434);
  ctx.lineTo(38, 434);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#3f524e';
  ctx.font = 'bold 20px "Special Elite", serif';
  ctx.textAlign = 'center';
  ctx.fillText('COAST · OOO', 192, 488);

  // Bake thin dark wood frame border before shallow-DOF blur
  ctx.strokeStyle = '#1f1812';
  ctx.lineWidth = 24;
  ctx.strokeRect(12, 12, 360, 516);

  const blurred = makeCanvas(384, 540);
  const bctx = blurred.getContext('2d');
  bctx.filter = 'blur(7.5px)';
  bctx.drawImage(c, 0, 0);
  return blurred;
}

export function createWallTexture() {
  const W = 1024;
  const H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c8b490';
  ctx.fillRect(0, 0, W, H);

  // Subtle organic plaster mottling matching golden-hour office wall (no noisy grain over foreground)
  let seed = 913;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 650; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 18 + rnd() * 58;
    const light = rnd() > 0.5;
    ctx.fillStyle = light ? 'rgba(240, 224, 192, 0.035)' : 'rgba(92, 68, 38, 0.045)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft warm radial corner vignette baked onto the wall itself
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.45, W * 0.16, W * 0.5, H * 0.5, W * 0.62);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(38,24,10,0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  return c;
}

export function createWallClockTexture() {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  // Soft outer rim shadow & brushed brass/wood bezel
  ctx.fillStyle = 'rgba(28,18,8,0.32)';
  ctx.beginPath();
  ctx.arc(S / 2 + 4, S / 2 + 6, 108, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#6c5234';
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, 106, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f1e7d2';
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, 92, 0, Math.PI * 2);
  ctx.fill();

  // Soft hour ticks
  ctx.strokeStyle = '#3b2e20';
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(S / 2 + Math.cos(a) * 72, S / 2 + Math.sin(a) * 72);
    ctx.lineTo(S / 2 + Math.cos(a) * 84, S / 2 + Math.sin(a) * 84);
    ctx.stroke();
  }

  // Clock hands (~10:10 classic framing)
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(S / 2, S / 2);
  ctx.lineTo(S / 2 - 36, S / 2 - 24);
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(S / 2, S / 2);
  ctx.lineTo(S / 2 + 52, S / 2 - 32);
  ctx.stroke();

  const blurred = makeCanvas(S, S);
  const bctx = blurred.getContext('2d');
  bctx.filter = 'blur(6.5px)';
  bctx.drawImage(c, 0, 0);
  return blurred;
}

export function createDeskCalendarTexture(day = null, month = null, weekday = null) {
  const now = new Date();
  const dd = day ?? now.getDate();
  const mm = (month ?? now.toLocaleString('en-US', { month: 'short' })).toUpperCase();
  const wd = (weekday ?? now.toLocaleString('en-US', { weekday: 'long' })).toUpperCase();

  const W = 512;
  const H = 600;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');

  // Warm cream card stock
  ctx.fillStyle = '#f6efe0';
  ctx.fillRect(0, 0, W, H);

  // Subtle paper border & top red header band
  ctx.fillStyle = '#b93126';
  ctx.fillRect(0, 0, W, 138);

  // Subtle top binder punch holes
  ctx.fillStyle = '#241a14';
  for (let i = 0; i < 6; i++) {
    const hx = 68 + i * 75;
    ctx.beginPath();
    ctx.arc(hx, 32, 11, 0, Math.PI * 2);
    ctx.fill();
  }

  // Month label
  ctx.fillStyle = '#fff5e4';
  ctx.font = 'bold 54px "Special Elite", serif';
  ctx.textAlign = 'center';
  ctx.fillText(mm, W / 2, 108);

  // Large retro date number
  ctx.fillStyle = '#1e1915';
  ctx.font = 'bold 260px "Special Elite", Georgia, serif';
  ctx.fillText(String(dd), W / 2, 392);

  // Divider line & weekday
  ctx.strokeStyle = '#c8baa0';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(64, 434);
  ctx.lineTo(W - 64, 434);
  ctx.stroke();

  ctx.fillStyle = '#5a4d3f';
  ctx.font = 'bold 34px "Special Elite", serif';
  ctx.fillText(wd, W / 2, 488);

  // Red "OUT OF OFFICE" stamp slightly tilted
  ctx.save();
  ctx.translate(W / 2, 544);
  ctx.rotate(-0.04);
  ctx.strokeStyle = 'rgba(185, 49, 38, 0.78)';
  ctx.lineWidth = 4;
  ctx.strokeRect(-142, -24, 284, 44);
  ctx.fillStyle = 'rgba(185, 49, 38, 0.85)';
  ctx.font = 'bold 26px "Special Elite", serif';
  ctx.fillText('OUT OF OFFICE', 0, 8);
  ctx.restore();

  return c;
}

// Draw crisp classic pixel-art icons onto <canvas> elements (zero SVGs!)
export function drawPixelIcon(canvas, kind, fg = '#141c2b', accent = '#2359b8', bg = '#f5f6f2') {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, w, h);

  const px = (x, y, cw, ch, col = fg) => {
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(cw), Math.round(ch));
  };

  const u = w / 16;
  if (kind === 'mac' || kind === 'boot') {
    px(3 * u, 1 * u, 10 * u, 12 * u, bg);
    px(3 * u, 1 * u, 10 * u, 1 * u, fg);
    px(3 * u, 12 * u, 10 * u, 1 * u, fg);
    px(3 * u, 1 * u, 1 * u, 12 * u, fg);
    px(12 * u, 1 * u, 1 * u, 12 * u, fg);
    px(5 * u, 3 * u, 6 * u, 5 * u, accent);
    px(6 * u, 4 * u, 1 * u, 2 * u, bg);
    px(9 * u, 4 * u, 1 * u, 2 * u, bg);
    px(6 * u, 7 * u, 4 * u, 0.7 * u, bg);
    px(8 * u, 10 * u, 3 * u, 0.9 * u, fg);
    px(2 * u, 13 * u, 12 * u, 2 * u, fg);
    px(3 * u, 13.4 * u, 10 * u, 1.1 * u, bg);
  } else if (kind === 'search') {
    px(3 * u, 3 * u, 7 * u, 7 * u, accent);
    px(4 * u, 4 * u, 5 * u, 5 * u, bg);
    px(9 * u, 9 * u, 2 * u, 2 * u, fg);
    px(11 * u, 11 * u, 2 * u, 2 * u, fg);
    px(12 * u, 12 * u, 2 * u, 2 * u, fg);
  } else if (kind === 'inbox') {
    px(2 * u, 4 * u, 12 * u, 9 * u, fg);
    px(3 * u, 5 * u, 10 * u, 7 * u, bg);
    px(3 * u, 5 * u, 2 * u, 2 * u, accent);
    px(5 * u, 7 * u, 2 * u, 1.5 * u, accent);
    px(7 * u, 8 * u, 2 * u, 1.5 * u, accent);
    px(9 * u, 7 * u, 2 * u, 1.5 * u, accent);
    px(11 * u, 5 * u, 2 * u, 2 * u, accent);
  } else if (kind === 'bookmarks') {
    px(4 * u, 2 * u, 8 * u, 12 * u, fg);
    px(5 * u, 3 * u, 6 * u, 9.5 * u, accent);
    px(6.5 * u, 11 * u, 3 * u, 3 * u, bg);
    px(6 * u, 5 * u, 4 * u, 1.2 * u, bg);
  } else if (kind === 'notes') {
    px(3 * u, 2 * u, 10 * u, 12 * u, fg);
    px(4 * u, 3 * u, 8 * u, 10 * u, bg);
    px(5 * u, 5 * u, 6 * u, 1 * u, accent);
    px(5 * u, 7.5 * u, 6 * u, 1 * u, fg);
    px(5 * u, 10 * u, 4 * u, 1 * u, fg);
  } else if (kind === 'theme') {
    px(3 * u, 3 * u, 10 * u, 10 * u, fg);
    px(4 * u, 4 * u, 4 * u, 4 * u, '#ff5d38');
    px(8 * u, 4 * u, 4 * u, 4 * u, '#ffb43b');
    px(4 * u, 8 * u, 4 * u, 4 * u, '#36f06e');
    px(8 * u, 8 * u, 4 * u, 4 * u, accent);
  } else if (kind === 'trash') {
    px(4 * u, 2.5 * u, 8 * u, 1.5 * u, fg);
    px(6.5 * u, 1.2 * u, 3 * u, 1.5 * u, fg);
    px(4.5 * u, 4.5 * u, 7 * u, 9.5 * u, fg);
    px(5.5 * u, 5.5 * u, 5 * u, 7.5 * u, bg);
    px(6.8 * u, 6 * u, 0.8 * u, 6 * u, fg);
    px(8.5 * u, 6 * u, 0.8 * u, 6 * u, fg);
  }
}

// Generate crisp Classic Macintosh pixel cursors as PNG data URLs (zero SVGs)
export function createPixelCursors() {
  const make = (rows, hotspotX, hotspotY) => {
    const scale = 2;
    const h = rows.length;
    const w = rows[0].length;
    const c = document.createElement('canvas');
    c.width = w * scale;
    c.height = h * scale;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ch = rows[y][x];
        if (ch === '#') {
          ctx.fillStyle = '#0f141c';
          ctx.fillRect(x * scale, y * scale, scale, scale);
        } else if (ch === '.') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x * scale, y * scale, scale, scale);
        }
      }
    }
    return `url("${c.toDataURL('image/png')}") ${hotspotX * scale} ${hotspotY * scale}`;
  };

  // Classic Mac 1-bit pointer arrow (24x32 transparent background: ' ' = transparent, '#' = black, '.' = white)
  const arrow = make(
    [
      '#           ',
      '##          ',
      '#.#         ',
      '#..#        ',
      '#...#       ',
      '#....#      ',
      '#.....#     ',
      '#......#    ',
      '#.......#   ',
      '#........#  ',
      '#.....##### ',
      '#..#..#     ',
      '#.# #..#    ',
      '##  #..#    ',
      '#    #..#   ',
      '      ##    ',
    ],
    0,
    0
  );

  // Classic Mac pointing hand cursor (32x32 transparent background)
  const pointerA = make(
    [
      '    ##          ',
      '   #..#         ',
      '   #..#         ',
      '   #..#         ',
      '   #..###       ',
      '   #..#..###    ',
      '   #..#..#..##  ',
      ' ###..#..#..#.# ',
      '#..#..........# ',
      '#.............# ',
      ' #............# ',
      ' #............# ',
      '  #..........#  ',
      '  #..........#  ',
      '   #........#   ',
      '   ##########   ',
    ],
    4,
    0
  );

  const pointerB = make(
    [
      '                ',
      '    ##          ',
      '   #..#         ',
      '   #..#         ',
      '   #..###       ',
      '   #..#..###    ',
      '   #..#..#..##  ',
      ' ###..#..#..#.# ',
      '#..#..........# ',
      '#.............# ',
      ' #............# ',
      ' #............# ',
      '  #..........#  ',
      '  #..........#  ',
      '   #........#   ',
      '   ##########   ',
    ],
    4,
    1
  );

  // Classic Mac open grab hand (4 evenly spaced 2px fingers + 1 lower-left thumb, 32x28)
  const grab = make(
    [
      '      ## ##     ',
      '   ###..#..#    ',
      '  #..#..#..###  ',
      '  #..#..#..#..# ',
      '  #..#..#..#..# ',
      '  #...........# ',
      '###...........# ',
      '#..#..........# ',
      '#.............# ',
      ' #............# ',
      '  #..........#  ',
      '   #........#   ',
      '   #........#   ',
      '    ########    ',
    ],
    6,
    6
  );

  // Classic Mac closed grabbing hand (32x28 transparent background)
  const grabbing = make(
    [
      '                ',
      '                ',
      '   ## ## ##     ',
      ' ##..#..#..##   ',
      ' #..........#   ',
      ' #..........#   ',
      ' ##.........#   ',
      '#..#........#   ',
      '#...........#   ',
      ' #..........#   ',
      '  #........#    ',
      '  #........#    ',
      '   #......#     ',
      '   ########     ',
    ],
    6,
    6
  );

  return { arrow, pointer: pointerA, pointerActive: pointerB, grab, grabbing };
}
