// Authentic 1:1 Chrome T-Rex Runner (pixel-art sprites, clean minimal horizon,
// snappy Chrome physics, HI score persistence, theme-matched palette).
// Supports live immortal auto-play banner mode and full playable modal mode.

const TREX_STAND = [
  '...........########...',
  '..........##.######...',
  '..........##########..',
  '..........##########..',
  '..........##########..',
  '..........#####.......',
  '..........########....',
  '#........######.......',
  '#.......########......',
  '##.....###########....',
  '###...########..##....',
  '####.#########........',
  '.#############........',
  '..###########.........',
  '...#########..........',
  '....#######...........',
  '.....###.###..........',
  '.....##...##..........',
  '.....#....##..........',
  '.....##...###.........',
];

const TREX_RUN_A = [
  '...........########...',
  '..........##.######...',
  '..........##########..',
  '..........##########..',
  '..........##########..',
  '..........#####.......',
  '..........########....',
  '#........######.......',
  '#.......########......',
  '##.....###########....',
  '###...########..##....',
  '####.#########........',
  '.#############........',
  '..###########.........',
  '...#########..........',
  '....#######...........',
  '.....###.##...........',
  '.....##...#...........',
  '.....#....##..........',
  '.....##...............',
];

const TREX_RUN_B = [
  '...........########...',
  '..........##.######...',
  '..........##########..',
  '..........##########..',
  '..........##########..',
  '..........#####.......',
  '..........########....',
  '#........######.......',
  '#.......########......',
  '##.....###########....',
  '###...########..##....',
  '####.#########........',
  '.#############........',
  '..###########.........',
  '...#########..........',
  '....#######...........',
  '.....##..###..........',
  '......#...##..........',
  '......##...#..........',
  '...........##.........',
];

const TREX_DEAD = [
  '...........########...',
  '..........#..######...',
  '..........#.#.######..',
  '..........##########..',
  '..........##########..',
  '..........#####.......',
  '..........########....',
  '#........######.......',
  '#.......########......',
  '##.....###########....',
  '###...########..##....',
  '####.#########........',
  '.#############........',
  '..###########.........',
  '...#########..........',
  '....#######...........',
  '.....###.###..........',
  '.....##...##..........',
  '.....#....##..........',
  '.....##...###.........',
];

const TREX_DUCK_A = [
  '.............................',
  '.............................',
  '.............................',
  '.............................',
  '.............................',
  '.............................',
  '#...................########.',
  '##.................##.######.',
  '###.....####################.',
  '####..######################.',
  '.###########################.',
  '..#####################......',
  '...##################........',
  '....#######..##..............',
  '.....##..##...#..............',
  '.....#....#...##.............',
  '.....##......................',
];

const TREX_DUCK_B = [
  '.............................',
  '.............................',
  '.............................',
  '.............................',
  '.............................',
  '.............................',
  '#...................########.',
  '##.................##.######.',
  '###.....####################.',
  '####..######################.',
  '.###########################.',
  '..#####################......',
  '...##################........',
  '.....##..##..###.............',
  '......#...#...##.............',
  '......##..##.................',
  '.............................',
];

const PTERO_A = [
  '.....##..........',
  '....###..........',
  '...####..........',
  '..#####..##......',
  '.###########.....',
  '#############....',
  '...#####..####...',
  '...........####..',
  '............###..',
];

const PTERO_B = [
  '............###..',
  '...........####..',
  '...#####..####...',
  '#############....',
  '.###########.....',
  '..#####..##......',
  '...####..........',
  '....###..........',
  '.....##..........',
];

const CACTUS_SMALL = [
  '....##....',
  '....##....',
  '....##..#.',
  '.#..##..#.',
  '.#..##..#.',
  '.#..##..#.',
  '.#####..#.',
  '..####.##.',
  '....####..',
  '....##....',
  '....##....',
  '....##....',
  '....##....',
];

const CACTUS_LARGE = [
  '.....##.....',
  '....####....',
  '....####..#.',
  '....####..##',
  '.#..####..##',
  '.##.####..##',
  '.##.####..##',
  '.##.####..##',
  '.##.####..##',
  '.#######..##',
  '..######.###',
  '....########',
  '....######..',
  '....####....',
  '....####....',
  '....####....',
  '....####....',
  '....####....',
];

const CLOUD_SPRITE = [
  '........######........',
  '......##########......',
  '...###############....',
  '..##################..',
  '.####################.',
];

const REPLAY_ICON = [
  '..######..',
  '.##....##.',
  '##......#.',
  '##...#####',
  '##....###.',
  '##.....#..',
  '.##....##.',
  '..######..',
];

const HI_KEY = 'ooo-dino-hi';

function drawSprite(ctx, rows, x, y, pixel, color) {
  ctx.fillStyle = color;
  for (let r = 0; r < rows.length; r++) {
    const line = rows[r];
    for (let c = 0; c < line.length; c++) {
      if (line[c] === '#') {
        ctx.fillRect(Math.round(x + c * pixel), Math.round(y + r * pixel), pixel, pixel);
      }
    }
  }
}

export class DinoGame {
  constructor(canvas, { autoPlay = false, theme = null, audio = null, onScoreChange = null } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.autoPlay = autoPlay;
    this.audio = audio;
    this.onScoreChange = onScoreChange;
    this.pixel = autoPlay ? 2 : 3;

    this.w = canvas.width;
    this.h = canvas.height;
    this.groundY = this.h - (autoPlay ? 16 : 26);
    this.dinoX = autoPlay ? 32 : 56;

    this.palette = this._extractPalette(theme);
    this.hiScore = 0;
    try {
      this.hiScore = Number(localStorage.getItem(HI_KEY) || 0) || 0;
    } catch {}

    this.paused = false;
    this.gameOver = false;
    this.reset();
  }

  _extractPalette(theme) {
    const c = theme?.crt || {};
    return {
      bg: c.sky || '#242e5c',
      fg: c.sun || c.ink || '#f0f4ff',
      muted: c.cloud || '#99a8c8',
      horizon: c.skyMid || c.hillFar || '#485888',
    };
  }

  setTheme(theme) {
    this.palette = this._extractPalette(theme);
  }

  reset() {
    this.score = 0;
    this.speed = this.autoPlay ? 165 : 300;
    this.time = 0;
    this.legTimer = 0;
    this.legFrame = 0;
    this.dinoY = 0;
    this.velY = 0;
    this.isDucking = false;
    this.gameOver = false;
    this.lastMilestone = 0;
    this.flashTimer = 0;
    this.spawnTimer = this.autoPlay ? 0.85 : 1.05;
    this.obstacles = [];
    this.clouds = [
      { x: this.w * 0.24, y: this.h * 0.22 },
      { x: this.w * 0.62, y: this.h * 0.16 },
      { x: this.w * 0.88, y: this.h * 0.28 },
    ];
    this.bumps = Array.from({ length: 24 }, (_, i) => ({
      x: i * (this.w / 18),
      len: 1 + ((i * 5) % 4),
      yOff: (i % 3) * 2 + 3,
    }));
    this.onScoreChange?.({ score: 0, hiScore: this.hiScore, gameOver: false });
  }

  jump() {
    if (this.gameOver) {
      this.reset();
      return;
    }
    if (this.dinoY <= 0.5) {
      this.velY = this.autoPlay ? 340 : 510;
      if (!this.autoPlay) this.audio?.playClick?.();
    }
  }

  setDuck(ducking) {
    this.isDucking = !!ducking;
    if (ducking && this.dinoY > 0) {
      this.velY = Math.min(this.velY, -460);
    }
  }

  _spawnObstacle() {
    const roll = Math.random();
    const px = this.pixel;
    if (!this.autoPlay && this.score > 220 && roll < 0.22) {
      const alt = Math.random() < 0.5 ? 20 : 54;
      this.obstacles.push({
        type: 'ptero',
        x: this.w + 20,
        y: this.groundY - alt - PTERO_A.length * px,
        w: PTERO_A[0].length * px,
        h: PTERO_A.length * px,
      });
      return;
    }
    const isLarge = roll > 0.52;
    const count = roll > 0.78 ? 2 : 1;
    const sprite = isLarge ? CACTUS_LARGE : CACTUS_SMALL;
    const unitW = sprite[0].length * px;
    const totalW = unitW * count - (count > 1 ? px * 2 : 0);
    this.obstacles.push({
      type: 'cactus',
      sprite,
      count,
      x: this.w + 20,
      y: this.groundY - sprite.length * px + px,
      w: totalW,
      h: sprite.length * px - px,
    });
  }

  _dinoRect() {
    const px = this.pixel;
    const duck = this.isDucking && this.dinoY <= 0.5;
    const sw = (duck ? TREX_DUCK_A[0].length : TREX_RUN_A[0].length) * px;
    const sh = (duck ? 11 : 18) * px;
    return {
      x: this.dinoX + 5 * px,
      y: this.groundY - sh - this.dinoY + 2 * px,
      w: sw - 9 * px,
      h: sh - 3 * px,
    };
  }

  step(dt) {
    if (this.paused) return;
    const clamped = Math.min(0.05, Math.max(0, dt));
    if (this.gameOver) {
      this.render();
      return;
    }

    this.time += clamped;
    this.legTimer += clamped;
    const stepInterval = Math.max(0.055, (this.autoPlay ? 0.095 : 0.075) - (this.speed - 250) * 0.00004);
    if (this.legTimer > stepInterval) {
      this.legTimer = 0;
      this.legFrame = 1 - this.legFrame;
    }

    // Authentic Chrome speed ramp
    const maxSpeed = this.autoPlay ? 220 : 620;
    this.speed = Math.min(maxSpeed, this.speed + clamped * (this.autoPlay ? 3.5 : 11));

    // Score ticks up like Chrome (approx 10 pts/sec ramping with speed)
    this.score += clamped * (this.speed / 28);
    const intScore = Math.floor(this.score);
    if (!this.autoPlay) {
      if (intScore > this.hiScore) {
        this.hiScore = intScore;
        try {
          localStorage.setItem(HI_KEY, String(this.hiScore));
        } catch {}
      }
      const milestone = Math.floor(intScore / 100);
      if (milestone > this.lastMilestone && milestone > 0) {
        this.lastMilestone = milestone;
        this.flashTimer = 0.55;
        this.audio?.playClick?.();
      }
      if (this.flashTimer > 0) this.flashTimer -= clamped;
    }

    // Immortal auto-play AI
    if (this.autoPlay) {
      const lookAhead = 64 + (this.speed - 160) * 0.3;
      const threat = this.obstacles.find((o) => o.x > this.dinoX + 8 && o.x - this.dinoX < lookAhead);
      if (threat && this.dinoY <= 0.5) this.jump();
    }

    // Snappy Chrome jump gravity
    const gravity = this.autoPlay ? 1150 : 1580;
    if (this.dinoY > 0 || this.velY > 0) {
      this.dinoY += this.velY * clamped;
      this.velY -= gravity * clamped;
      if (this.dinoY <= 0) {
        this.dinoY = 0;
        this.velY = 0;
      }
    }

    // Scroll clouds & horizon pebbles
    for (const cl of this.clouds) {
      cl.x -= this.speed * 0.14 * clamped;
      if (cl.x < -60) {
        cl.x = this.w + 20 + Math.random() * 80;
        cl.y = this.h * (0.14 + Math.random() * 0.24);
      }
    }
    for (const b of this.bumps) {
      b.x -= this.speed * clamped;
      if (b.x + b.len * 3 < -12) b.x += this.w + 24;
    }

    // Spawn & advance obstacles
    this.spawnTimer -= clamped;
    if (this.spawnTimer <= 0) {
      this._spawnObstacle();
      const baseGap = this.autoPlay ? 0.95 : Math.max(0.60, 1.25 - (this.speed - 300) / 720);
      this.spawnTimer = baseGap + Math.random() * (this.autoPlay ? 0.6 : 0.72);
    }

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      o.x -= this.speed * clamped;
      if (o.x + o.w < -32) this.obstacles.splice(i, 1);
    }

    // Forgiving Chrome-style bounding-box collision check
    if (!this.autoPlay) {
      const dr = this._dinoRect();
      for (const o of this.obstacles) {
        const hit =
          dr.x < o.x + o.w - 4 &&
          dr.x + dr.w > o.x + 4 &&
          dr.y < o.y + o.h - 2 &&
          dr.y + dr.h > o.y + 4;
        if (hit) {
          this.gameOver = true;
          this.audio?.playClick?.();
          break;
        }
      }
      this.onScoreChange?.({ score: intScore, hiScore: this.hiScore, gameOver: this.gameOver });
    }

    this.render();
  }

  render() {
    const ctx = this.ctx;
    const p = this.palette;
    const w = this.w;
    const h = this.h;
    const px = this.pixel;

    // Clean minimal flat background matching the active CRT theme (authentic Chrome Dino look)
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, w, h);

    // Classic flat pixel clouds
    ctx.globalAlpha = 0.28;
    for (const cl of this.clouds) {
      drawSprite(ctx, CLOUD_SPRITE, cl.x, cl.y, this.autoPlay ? 2 : 2, p.muted);
    }
    ctx.globalAlpha = 1;

    // Authentic single-pixel Chrome horizon line + scrolling pebble dots
    ctx.fillStyle = p.fg;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(0, this.groundY, w, this.autoPlay ? 1 : 2);
    ctx.globalAlpha = 0.5;
    for (const b of this.bumps) {
      ctx.fillRect(Math.round(b.x), this.groundY + b.yOff + 1, b.len * px * 0.7, this.autoPlay ? 1 : 2);
    }
    ctx.globalAlpha = 1;

    // Obstacles
    for (const o of this.obstacles) {
      if (o.type === 'ptero') {
        drawSprite(ctx, this.legFrame === 0 ? PTERO_A : PTERO_B, o.x, o.y, px, p.fg);
      } else {
        const unitW = o.sprite[0].length * px;
        for (let i = 0; i < o.count; i++) {
          drawSprite(ctx, o.sprite, o.x + i * (unitW - px * 2), o.y, px, p.fg);
        }
      }
    }

    // T-Rex sprite
    let sprite = this.legFrame === 0 ? TREX_RUN_A : TREX_RUN_B;
    if (this.gameOver) {
      sprite = TREX_DEAD;
    } else if (this.dinoY > 0.5) {
      sprite = TREX_STAND;
    } else if (this.isDucking) {
      sprite = this.legFrame === 0 ? TREX_DUCK_A : TREX_DUCK_B;
    }
    const drawY = this.groundY - sprite.length * px - this.dinoY + (this.autoPlay ? 1 : 2);
    drawSprite(ctx, sprite, this.dinoX, drawY, px, p.fg);

    // Classic Chrome score readout in top-right corner
    if (!this.autoPlay) {
      const blinkHide = this.flashTimer > 0 && Math.floor(this.flashTimer * 10) % 2 === 0;
      ctx.fillStyle = p.fg;
      ctx.font = 'bold 20px "VT323", monospace';
      ctx.textAlign = 'right';
      const hiStr = String(this.hiScore).padStart(5, '0');
      const scStr = String(Math.floor(this.score)).padStart(5, '0');
      ctx.globalAlpha = 0.65;
      ctx.fillText(`HI ${hiStr}`, w - 80, 26);
      ctx.globalAlpha = blinkHide ? 0.25 : 1;
      ctx.fillText(scStr, w - 18, 26);
      ctx.globalAlpha = 1;

      if (this.gameOver) {
        ctx.fillStyle = p.fg;
        ctx.font = 'bold 28px "VT323", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('G A M E   O V E R', w / 2, h / 2 - 22);
        drawSprite(ctx, REPLAY_ICON, w / 2 - 15, h / 2 - 2, 3, p.fg);
      }
    }
  }
}
