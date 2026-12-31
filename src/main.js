import './styles.css';
import { THEMES, applyThemeToDocument } from './themes.js';
import { RetroAudio } from './audio.js';
import { DeskScene } from './scene.js';
import { MacOSController } from './os.js';

let themeIdx = Number(localStorage.getItem('ooo-theme-idx') || 0) % THEMES.length;
let isNight = localStorage.getItem('ooo-night') === 'true';
let mode = 'sleep'; // 'boot' | 'awake' | 'sleep'
let bootTimerIds = [];

const audio = new RetroAudio();
applyThemeToDocument(THEMES[themeIdx]);

const scene = new DeskScene(document.getElementById('scene-container'), {
  initialTheme: THEMES[themeIdx],
  audio,
  onWakeRequested: () => setMode('awake'),
  onLampToggled: (on) => showDeskHint(on ? 'Desk Lamp: ON' : 'Desk Lamp: OFF'),
  onReady: () => {
    window.__APP_READY__ = true;
  },
});

const os = new MacOSController({
  audio,
  initialTheme: THEMES[themeIdx],
  onSleep: () => setMode('sleep'),
  onRestart: () => runBootSequence(),
  onThemeCycle: () => cycleTheme(),
  onNightToggle: () => toggleNight(),
  onVolumeChange: (v) => setVolume(v),
  onMuteToggle: () => toggleMute(),
});

// Sleep Dock controls
const sleepNightToggle = document.getElementById('sleep-night-toggle');
const sleepVol = document.getElementById('sleep-volume');
const deskHint = document.getElementById('desk-hint');
let hintTimer = null;

function showDeskHint(text) {
  if (!deskHint) return;
  deskHint.textContent = text;
  deskHint.hidden = false;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => {
    deskHint.hidden = true;
  }, 1900);
}

function syncSliders(valPercent) {
  ['os-volume', 'sleep-volume'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = String(valPercent);
    el.style.setProperty('--attr-min', el.min || 0);
    el.style.setProperty('--attr-max', el.max || 100);
    el.style.setProperty('--control-value', String(valPercent));
  });
}

function setVolume(vol01) {
  audio.unlock();
  audio.setVolume(vol01);
  audio.playVolumeTick(vol01);
  syncSliders(Math.round(vol01 * 100));
}

function toggleMute() {
  audio.unlock();
  const next = !audio.muted;
  audio.setMuted(next);
  os.renderSpeakerIcon(next);
  ['os-mute-btn', 'sleep-mute-btn'].forEach((id) => {
    const b = document.getElementById(id);
    if (b) b.setAttribute('aria-pressed', String(next));
  });
  ['os-mute-label', 'sleep-mute-label'].forEach((id) => {
    const s = document.getElementById(id);
    if (s) s.textContent = next ? 'Muted' : 'Sound On';
  });
}

function cycleTheme() {
  themeIdx = (themeIdx + 1) % THEMES.length;
  const theme = THEMES[themeIdx];
  localStorage.setItem('ooo-theme-idx', String(themeIdx));
  applyThemeToDocument(theme);
  scene.setTheme(theme);
  os.setTheme(theme);
  audio.playThemeSwitch();
  if (mode === 'sleep') {
    showDeskHint(`Theme: ${theme.name} (${themeIdx + 1}/${THEMES.length})`);
  }
}

function toggleNight(forceVal = null) {
  isNight = forceVal === null ? !isNight : !!forceVal;
  localStorage.setItem('ooo-night', String(isNight));
  sleepNightToggle.checked = isNight;
  scene.setNight(isNight);
  audio.playNightToggle(isNight);
  if (mode === 'sleep') {
    showDeskHint(isNight ? 'Night Mode — Lamp & CRT Glow' : 'Day Mode — Golden-Hour Blinds');
  }
}

const crtShutter = document.getElementById('crt-shutter');
let shutterTimer = null;

function playCrtShutter(direction, onMidpoint) {
  if (!crtShutter) {
    onMidpoint?.();
    return;
  }
  if (shutterTimer) {
    clearTimeout(shutterTimer);
    shutterTimer = null;
  }
  crtShutter.classList.remove('is-turning-off', 'is-turning-on');
  // Force reflow so rapid Sleep/Wake toggles replay cleanly
  void crtShutter.offsetWidth;
  if (direction === 'off') {
    crtShutter.classList.add('is-turning-off');
    shutterTimer = setTimeout(() => {
      onMidpoint?.();
    }, 540);
    setTimeout(() => {
      crtShutter.classList.remove('is-turning-off');
    }, 980);
  } else {
    onMidpoint?.();
    crtShutter.classList.add('is-turning-on');
    shutterTimer = setTimeout(() => {
      crtShutter.classList.remove('is-turning-on');
    }, 950);
  }
}

function setMode(nextMode) {
  if (mode === nextMode) return;
  const prev = mode;
  mode = nextMode;

  if (prev === 'awake' && nextMode === 'sleep') {
    audio.playSleepZoom(false);
    audio.setHumActive(false);
    playCrtShutter('off', () => {
      document.body.dataset.mode = 'sleep';
      scene.setMode('sleep');
    });
    return;
  }

  if (prev === 'sleep' && nextMode === 'awake') {
    audio.playSleepZoom(true);
    audio.playFloppySeek();
    playCrtShutter('on', () => {
      document.body.dataset.mode = 'awake';
      scene.setMode('awake');
      audio.setHumActive(true);
    });
    return;
  }

  document.body.dataset.mode = nextMode;
  scene.setMode(nextMode);
  audio.setHumActive(nextMode === 'awake');
}

function clearBootTimers() {
  bootTimerIds.forEach((id) => clearTimeout(id));
  bootTimerIds = [];
}

function runBootSequence() {
  clearBootTimers();
  const fill = document.getElementById('boot-bar-fill');
  const sub = document.getElementById('boot-sub');
  fill.style.width = '0%';
  sub.textContent = 'Checking RAM · Warming CRT phosphor…';
  setMode('boot');
  scene.setMode('awake');
  audio.playBootChime();

  const steps = [
    { ms: 160, pct: 22, msg: 'Mounting 3D mahogany desk…' },
    { ms: 460, pct: 48, msg: 'Loading GLB figurines & lamp rig…' },
    { ms: 780, pct: 74, msg: 'Syncing Bayer CRT shaders…' },
    { ms: 1120, pct: 100, msg: 'Welcome — Out of Office.' },
  ];
  steps.forEach((s) => {
    bootTimerIds.push(
      setTimeout(() => {
        fill.style.width = `${s.pct}%`;
        sub.textContent = s.msg;
      }, s.ms)
    );
  });
  bootTimerIds.push(
    setTimeout(() => {
      setMode('awake');
    }, 1520)
  );
}

// Wire Sleep dock buttons
document.getElementById('sleep-wake-btn').addEventListener('click', () => setMode('awake'));
document.getElementById('sleep-theme-btn').addEventListener('click', () => cycleTheme());
document.getElementById('sleep-mute-btn').addEventListener('click', () => toggleMute());
sleepNightToggle.checked = isNight;
sleepNightToggle.addEventListener('change', () => toggleNight(sleepNightToggle.checked));
syncSliders(55);
sleepVol.addEventListener('input', () => setVolume(Number(sleepVol.value) / 100));

// Apply persisted Night Mode
scene.setNight(isNight);

// Unlock Web Audio on first user interaction
window.addEventListener('pointerdown', () => audio.unlock(), { once: true });

// Global keyboard shortcuts + live type-anywhere prompt
window.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  if (!isTyping) {
    const k = e.key.toLowerCase();
    if (k === 'z') {
      e.preventDefault();
      if (mode === 'boot') return;
      setMode(mode === 'sleep' ? 'awake' : 'sleep');
      return;
    }
    if (k === 't') {
      e.preventDefault();
      cycleTheme();
      return;
    }
    if (k === 'n') {
      e.preventDefault();
      toggleNight();
      return;
    }
    if (k === 'r') {
      e.preventDefault();
      runBootSequence();
      return;
    }
    if (
      mode === 'awake' &&
      !document.getElementById('macwrite-dialog').open &&
      !document.getElementById('dino-dialog')?.open
    ) {
      if (e.key === '/') {
        e.preventDefault();
        os.focusSearch();
        return;
      }
      // Type-anywhere directly into Search Board prompt
      if (e.key.length === 1 && /^[a-z0-9]$/i.test(e.key)) {
        const searchInput = document.getElementById('search-input');
        os.focusSearch();
        searchInput.value += e.key;
        audio.playKeyTick();
        e.preventDefault();
      }
    }
  }
});

// Expose debug helpers for automated visual verification
window.__APP_DEBUG__ = {
  setMode,
  cycleTheme,
  setThemeByIndex: (i) => {
    themeIdx = (i + THEMES.length) % THEMES.length;
    applyThemeToDocument(THEMES[themeIdx]);
    scene.setTheme(THEMES[themeIdx]);
    os.setTheme(THEMES[themeIdx]);
  },
  setNight: (v) => toggleNight(v),
  setLampOn: (v) => scene.setLampOn(v),
  openMacWrite: (s = 0) => os.openMacWrite(s),
  closeMacWrite: () => document.getElementById('macwrite-dialog')?.close(),
  snapCamera: () => {
    scene.camBlend = scene.targetCamBlend;
    scene._applyLightingTargets(true);
  },
  triggerDogWag: () => scene.triggerDogWag(),
  getInfo: () => scene.getDebugInfo(),
};

// Start directly outside on the 3D Desk View behind the old-TV static snow loader
document.body.dataset.mode = 'sleep';
scene.setMode('sleep');
scene.camBlend = 0;
scene.targetCamBlend = 0;

function runTvStaticLoader() {
  const loader = document.getElementById('tv-static-loader');
  const canvas = document.getElementById('tv-static-canvas');
  if (!loader || !canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const img = ctx.createImageData(W, H);
  const data = img.data;
  const start = performance.now();
  let rafId = 0;
  let rollY = 0;
  let dismissed = false;

  const drawFrame = (now) => {
    if (dismissed) return;
    rollY = (rollY + 2.4) % H;
    for (let y = 0; y < H; y++) {
      const distRoll = Math.abs(y - rollY);
      const bandBoost = distRoll < 10 ? 45 : distRoll < 22 ? -25 : 0;
      const rowOffset = y * W * 4;
      for (let x = 0; x < W; x++) {
        const idx = rowOffset + x * 4;
        const v = Math.max(0, Math.min(255, Math.random() * 215 + bandBoost));
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = Math.min(255, v + 6);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const elapsed = now - start;
    if (window.__APP_READY__ && elapsed >= 1150) {
      dismissed = true;
      loader.classList.add('is-hidden');
      setTimeout(() => loader.remove(), 500);
      return;
    }
    rafId = requestAnimationFrame(drawFrame);
  };
  rafId = requestAnimationFrame(drawFrame);
  // Safety fallback in case a slow asset delays __APP_READY__
  setTimeout(() => {
    if (!dismissed) {
      dismissed = true;
      cancelAnimationFrame(rafId);
      loader.classList.add('is-hidden');
      setTimeout(() => loader.remove(), 500);
    }
  }, 6000);
}

runTvStaticLoader();
