import { CrtLandscapeRenderer, drawPixelIcon, createPixelCursors } from './textures.js';
import { DinoGame } from './dino.js';

const ENGINES = {
  google: { label: 'Google', url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  ddg: { label: 'DuckDuckGo', url: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
  wiki: { label: 'Wikipedia', url: (q) => `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(q)}` },
  github: { label: 'GitHub', url: (q) => `https://github.com/search?q=${encodeURIComponent(q)}` },
  youtube: { label: 'YouTube', url: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` },
};

const DEFAULT_BOOKMARKS = [
  { label: 'GitHub', url: 'https://github.com' },
  { label: 'Hacker News', url: 'https://news.ycombinator.com' },
  { label: 'MDN Docs', url: 'https://developer.mozilla.org' },
  { label: 'Meter OOO', url: 'https://meter.com/out-of-office' },
  { label: 'Figma', url: 'https://www.figma.com' },
  { label: 'Lo-Fi Radio', url: 'https://www.youtube.com/results?search_query=lofi+beats' },
];

const DEFAULT_INBOX = [
  { text: 'Auto-Reply: Out of office until Jan 4!', source: 'Mail', query: null },
  { text: 'Dachshund Santa hat dry-cleaned', source: 'Memo', query: null },
  { text: 'Window blinds angled for golden hour', source: 'Desk', query: null },
  { text: 'Retro Macintosh screensaver check', source: 'System', query: null },
];

const DEFAULT_SECTIONS = [
  {
    id: 'ooo',
    title: '1. OOO Notice',
    body: `OUT OF OFFICE — AUTO RESPONDER\n\nHi there!\nI am currently away from my desk through January 4th, enjoying offline sunshine and zero meetings.\n\nIf you need immediate inspiration, press [Z] to step back and explore the 3D desk:\n- Click the silver desk lamp to toggle its warm spotlight\n- Drag the brass globe horizontally to give it a spin\n- Click the black-and-tan dachshund to make its tail wag\n- Press [T] anytime to cycle all 8 CRT phosphor themes\n- Press [N] to switch between golden-hour Day and lamp-lit Night\n`,
  },
  {
    id: 'itinerary',
    title: '2. Itinerary',
    body: `TRIP LOG · REPUBLIC OF AFK\n\nDec 28 — Depart SFO, stamped passport.\nDec 30 — Arrived coast, zero Slack notifications.\nDec 31 — Tear-off calendar locked on "31".\nJan 02 — Morning espresso beside the sea.\nJan 04 — Back online (slowly).\n`,
  },
  {
    id: 'guide',
    title: '3. Desk Guide',
    body: `INTERACTIVE 3D PROPS ON THE MAHOGANY DESK\n\n1. Macintosh CRT: Live Bayer-dithered landscape + 5 sticky notes. Click to wake.\n2. Architect Desk Lamp: Real SpotLight toggled by clicking the shade or arm.\n3. Tilted Brass Globe: Drag left/right to spin with rotational inertia.\n4. Dachshund Figurine: Glossy black-and-tan rigged mesh wearing a Santa hat.\n5. Leather Suitcase: Travel stickers (ALOHA / TYO / OOO).\n6. Corkboard: World map with pins, 3 Polaroids, notes, and "31" calendar.\n7. Wall Clock: Ticks in real time with subtle background soft focus.\n`,
  },
  {
    id: 'keys',
    title: '4. Shortcuts',
    body: `KEYBOARD SHORTCUTS\n\nZ — Toggle Sleep (3D Desk) / Wake (CRT OS)\nT — Cycle 8 CRT phosphor themes\nN — Toggle Day (golden-hour blinds) / Night\nR — Restart CRT boot sequence\n/ — Focus Search Board prompt\nArrows — Move focused window when its title bar is focused\nEsc — Close MacWrite modal or open menu\n`,
  },
  {
    id: 'credits',
    title: '5. About & Credits',
    body: `ABOUT THIS MACINTOSH · OOO EDITION\n\nRendered locally with Three.js (ACESFilmicToneMapping + PCFSoftShadowMap), Web Audio API synthesis, and procedural CanvasTexture Bayer dithering.\n\n3D ASSET ATTRIBUTION:\n- "Macintosh Classic" by Charlie (Poly Pizza, CC-BY 3.0)\n- "Dachshund", "Santa Hat", "Globe", "Snake Plant", "Colored Pencils", "Pencil" — Grab3D (CC0 Public Domain)\n- "desk_lamp_arm_01", "vintage_suitcase", "wall_clock", "hanging_picture_frame_01/02", "rosewood_veneer1", "beige_wall_001" — Poly Haven (CC0)\n- Earth atmospheric & specular maps — NASA/Three.js\n`,
  },
];

function safeLoad(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeSave(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export class MacOSController {
  constructor({ audio, initialTheme, onSleep, onRestart, onThemeCycle, onNightToggle, onVolumeChange, onMuteToggle }) {
    this.audio = audio;
    this.theme = initialTheme;
    this.onSleep = onSleep;
    this.onRestart = onRestart;
    this.onThemeCycle = onThemeCycle;
    this.onNightToggle = onNightToggle;
    this.onVolumeChange = onVolumeChange;
    this.onMuteToggle = onMuteToggle;

    this.engine = 'google';
    this.zCounter = 30;
    this.history = safeLoad('ooo-history', []);
    this.bookmarks = safeLoad('ooo-bookmarks', DEFAULT_BOOKMARKS);
    this.sections = safeLoad('ooo-sections', DEFAULT_SECTIONS);
    this.activeSectionIdx = 0;

    // Animated hero banner canvas — live theme-matched auto-playing Dino Runner
    this.heroCanvas = document.getElementById('hero-banner-canvas');
    this.heroDino = new DinoGame(this.heroCanvas, { autoPlay: true, theme: initialTheme });

    // Playable Dino Runner modal dialog
    this.dinoDialog = document.getElementById('dino-dialog');
    this.dinoCanvas = document.getElementById('dino-game-canvas');
    this.playDino = this.dinoCanvas
      ? new DinoGame(this.dinoCanvas, { autoPlay: false, theme: initialTheme, audio: this.audio })
      : null;
    this._bindDinoGame();

    this.announcer = document.getElementById('sr-announcer');
    this.windows = [...document.querySelectorAll('.mac-window')];
    this.mwDialog = document.getElementById('macwrite-dialog');
    this.mwEditor = document.getElementById('mw-editor');
    this.mwStatus = document.getElementById('mw-status');
    this.mwSectionsList = document.getElementById('mw-sections-list');

    this._initDialogLightDismissFallback();
    this._initCustomCursors();
    this._initMenubar();
    this._initWindowDragging();
    this._initSearchBoard();
    this._initInboxAndBookmarks();
    this._initMacWrite();
    this._initDockAndBarButtons();
    this._renderAllPixelIcons();
    if (!this._restoreWindowLayout()) {
      this.cleanUpWindows(false);
    }
    this._startClockAndBanner();
  }

  _initCustomCursors() {
    const c = createPixelCursors();
    const r = document.documentElement.style;
    r.setProperty('--cursor-arrow', c.arrow);
    r.setProperty('--cursor-pointer', c.pointer);
    r.setProperty('--cursor-pointer-active', c.pointerActive);
    r.setProperty('--cursor-grab', c.grab);
    r.setProperty('--cursor-grabbing', c.grabbing);
  }

  _announce(text) {
    if (!this.announcer) return;
    this.announcer.textContent = '';
    requestAnimationFrame(() => {
      this.announcer.textContent = text;
    });
  }

  setTheme(theme) {
    this.theme = theme;
    this.heroDino?.setTheme(theme);
    this.playDino?.setTheme(theme);
    const lbl = document.getElementById('os-theme-label');
    if (lbl) lbl.textContent = `${theme.short} [T]`;
    this._renderAllPixelIcons();
  }

  _bindDinoGame() {
    const trigger = document.getElementById('hero-dino-trigger');
    const restartBtn = document.getElementById('dino-restart-btn');
    const openGame = () => {
      if (!this.dinoDialog || !this.playDino) return;
      this.audio?.playClick?.();
      this.playDino.reset();
      if (!this.dinoDialog.open) this.dinoDialog.showModal();
      this.playDino.render();
    };
    trigger?.addEventListener('click', openGame);
    trigger?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openGame();
      }
    });
    restartBtn?.addEventListener('click', () => {
      this.audio?.playClick?.();
      this.playDino?.reset();
    });
    this.dinoCanvas?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.playDino?.jump();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.dinoDialog?.open || !this.playDino) return;
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        this.playDino.jump();
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        this.playDino.setDuck(true);
      } else if (e.key === 'Enter' && this.playDino.gameOver) {
        e.preventDefault();
        this.playDino.reset();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        this.playDino?.setDuck(false);
      }
    });
  }

  _renderAllPixelIcons() {
    const fg = this.theme.os.ink;
    const acc = this.theme.os.accent;
    const bg = this.theme.os.surface;
    document.querySelectorAll('canvas[data-icon]').forEach((cv) => {
      drawPixelIcon(cv, cv.dataset.icon, fg, acc, bg);
    });
    const bootCv = document.getElementById('boot-logo-canvas');
    if (bootCv) {
      drawPixelIcon(bootCv, 'boot', fg, acc, bg);
    }
    this.renderSpeakerIcon(this.audio?.muted);
  }

  renderSpeakerIcon(muted = false) {
    const cv = document.getElementById('os-speaker-canvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cv.width, cv.height);
    const fg = this.theme.os.ink;
    ctx.fillStyle = fg;
    // Speaker body
    ctx.fillRect(1, 5, 3, 6);
    ctx.fillRect(4, 4, 2, 8);
    ctx.fillRect(6, 2, 2, 12);
    ctx.fillRect(8, 1, 2, 14);
    if (muted) {
      ctx.fillRect(12, 5, 2, 2);
      ctx.fillRect(15, 5, 2, 2);
      ctx.fillRect(13, 7, 3, 2);
      ctx.fillRect(12, 9, 2, 2);
      ctx.fillRect(15, 9, 2, 2);
    } else {
      ctx.fillRect(12, 5, 1.5, 6);
      ctx.fillRect(14.5, 3, 1.5, 10);
    }
  }

  // Fallback light-dismiss for browsers lacking <dialog closedby="any"> (Safari)
  _initDialogLightDismissFallback() {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
      });
    });
  }

  // Continuous Application Menubar (MWG app-menus compliant)
  _initMenubar() {
    const menubar = document.querySelector('[role="menubar"]');
    const triggers = [...menubar.querySelectorAll(':scope > [popovertarget]')];
    const menuFor = (t) => document.getElementById(t.getAttribute('popovertarget'));
    const isOpen = (m) => m && m.matches(':popover-open');

    let windowFocused = true;
    window.addEventListener('blur', () => {
      windowFocused = false;
    });
    window.addEventListener('focus', () => {
      setTimeout(() => (windowFocused = true), 40);
    });

    const positionMenuFallback = (trigger, menu) => {
      if (CSS.supports('position-area: block-end')) return;
      const r = trigger.getBoundingClientRect();
      menu.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - 230))}px`;
      menu.style.top = `${r.bottom}px`;
    };

    triggers.forEach((trigger) => {
      const menu = menuFor(trigger);
      menu.addEventListener('toggle', (e) => {
        const open = e.newState === 'open';
        trigger.setAttribute('aria-expanded', String(open));
        if (open) {
          positionMenuFallback(trigger, menu);
        }
      });

      trigger.addEventListener('pointerenter', () => {
        const anyOpen = triggers.some((t) => isOpen(menuFor(t)));
        if (anyOpen && !isOpen(menu)) {
          triggers.forEach((t) => {
            const m = menuFor(t);
            if (isOpen(m)) m.hidePopover();
            t.tabIndex = t === trigger ? 0 : -1;
          });
          trigger.focus({ preventScroll: true, focusVisible: false });
          menu.showPopover();
        }
      });

      trigger.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const dir = e.key === 'ArrowRight' ? 1 : -1;
          const next = triggers[(triggers.indexOf(trigger) + dir + triggers.length) % triggers.length];
          triggers.forEach((t) => {
            const m = menuFor(t);
            if (isOpen(m)) m.hidePopover();
            t.tabIndex = t === next ? 0 : -1;
          });
          next.focus({ preventScroll: true });
          if (windowFocused) menuFor(next).showPopover();
        } else if (e.key === 'ArrowDown' || e.key === 'Home') {
          e.preventDefault();
          if (!isOpen(menu)) menu.showPopover();
          const first = menu.querySelector('button:not(:disabled)');
          first?.focus({ preventScroll: true });
        } else if (e.key === 'End') {
          e.preventDefault();
          if (!isOpen(menu)) menu.showPopover();
          const items = [...menu.querySelectorAll('button:not(:disabled)')];
          items.at(-1)?.focus({ preventScroll: true });
        }
      });
    });

    // Fallback arrow navigation inside menu lists when focusgroup isn't supported
    if (!('focusGroup' in HTMLElement.prototype)) {
      document.querySelectorAll('[focusgroup~="menu"]').forEach((group) => {
        group.setAttribute('role', 'menu');
        group.querySelectorAll('button:not([role])').forEach((b) => b.setAttribute('role', 'menuitem'));
        group.addEventListener(
          'keydown',
          (e) => {
            const items = [...group.querySelectorAll('button:not(:disabled)')];
            const idx = items.indexOf(document.activeElement);
            if (idx < 0) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
              e.preventDefault();
              e.stopImmediatePropagation();
              const next =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? items.length - 1
                    : (idx + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
              items[next].focus({ preventScroll: true });
            }
          },
          true
        );
      });
    }

    // Wire menu actions
    document.querySelectorAll('.os-menu-list [data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pop = btn.closest('[popover]');
        if (pop?.matches(':popover-open')) pop.hidePopover();
        this.audio?.playClick();
        const act = btn.dataset.action;
        if (act === 'open-macwrite') this.openMacWrite(0);
        if (act === 'about') this.openMacWrite(4);
        if (act === 'focus-search') this.focusSearch();
        if (act === 'sleep') this.onSleep?.();
        if (act === 'restart') this.onRestart?.();
        if (act === 'cleanup-windows') this.cleanUpWindows(true);
        if (act === 'show-all-windows') this.showAllWindows();
        if (act === 'next-theme') this.onThemeCycle?.();
        if (act === 'toggle-night') this.onNightToggle?.();
      });
    });
  }

  _focusWindow(win) {
    this.windows.forEach((w) => w.classList.remove('is-focused'));
    win.classList.add('is-focused');
    win.style.zIndex = String(++this.zCounter);
    this._saveWindowLayout();
  }

  _saveWindowLayout() {
    const layout = {};
    this.windows.forEach((w) => {
      const id = w.dataset.win;
      if (!id) return;
      layout[id] = {
        left: w.style.left,
        top: w.style.top,
        width: w.style.width,
        height: w.style.height,
        hidden: !!w.hidden,
        zIndex: w.style.zIndex || '',
      };
    });
    safeSave('ooo-win-layout', layout);
  }

  _restoreWindowLayout() {
    const layout = safeLoad('ooo-win-layout', null);
    if (!layout || typeof layout !== 'object') return false;
    let restored = 0;
    let maxZ = this.zCounter;
    this.windows.forEach((w) => {
      const d = layout[w.dataset.win];
      if (!d || !d.left || !d.top) return;
      w.style.left = d.left;
      w.style.top = d.top;
      if (d.width) w.style.width = d.width;
      if (d.height) w.style.height = d.height;
      w.hidden = !!d.hidden;
      if (d.zIndex) {
        w.style.zIndex = String(d.zIndex);
        maxZ = Math.max(maxZ, Number(d.zIndex) || 30);
      }
      const r = w.getBoundingClientRect();
      this._clampWindow(w, r.left, r.top);
      restored++;
    });
    this.zCounter = maxZ;
    return restored === this.windows.length;
  }

  _clampWindow(win, left, top) {
    const minTop = 42;
    // Keep the title bar reachable inside the CRT bezel while allowing free vertical dragging
    const maxLeft = Math.max(10, window.innerWidth - Math.min(win.offsetWidth, 140) - 10);
    const maxTop = Math.max(minTop, window.innerHeight - 46);
    win.style.left = `${Math.max(10 - Math.max(0, win.offsetWidth - 140), Math.min(left, maxLeft))}px`;
    win.style.top = `${Math.max(minTop, Math.min(top, maxTop))}px`;
  }

  _initWindowDragging() {
    this.windows.forEach((win) => {
      win.addEventListener('pointerdown', () => this._focusWindow(win));

      const closeBtn = win.querySelector('[data-close]');
      closeBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        win.hidden = true;
        this._saveWindowLayout();
        this.audio?.playWindowClose();
        this._announce(`Closed ${win.querySelector('.win-title-text')?.textContent || 'window'}`);
      });

      const handle = win.querySelector('[data-drag]');
      if (!handle) return;
      let ox = 0;
      let oy = 0;
      let moved = false;

      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        this._focusWindow(win);
        const r = win.getBoundingClientRect();
        ox = e.clientX - r.left;
        oy = e.clientY - r.top;
        moved = false;
        handle.setPointerCapture(e.pointerId);
      });

      handle.addEventListener('pointermove', (e) => {
        if (!handle.hasPointerCapture(e.pointerId)) return;
        moved = true;
        handle.classList.add('dragging');
        this._clampWindow(win, e.clientX - ox, e.clientY - oy);
      });

      handle.addEventListener('lostpointercapture', () => {
        handle.classList.remove('dragging');
        if (moved) {
          this._saveWindowLayout();
          this._announce(`Moved ${win.querySelector('.win-title-text')?.textContent || 'window'}`);
        }
      });

      handle.addEventListener('keydown', (e) => {
        const step = 18;
        const r = win.getBoundingClientRect();
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          this._clampWindow(win, r.left - step, r.top);
          this._announce('Moved left');
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          this._clampWindow(win, r.left + step, r.top);
          this._announce('Moved right');
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          this._clampWindow(win, r.left, r.top - step);
          this._announce('Moved up');
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          this._clampWindow(win, r.left, r.top + step);
          this._announce('Moved down');
        }
      });
    });

    window.addEventListener('resize', () => {
      this.windows.forEach((win) => {
        if (win.hidden) return;
        const r = win.getBoundingClientRect();
        this._clampWindow(win, r.left, r.top);
      });
    });
  }

  cleanUpWindows(playSound = true) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const pad = 18;
    const topStart = 50;
    const dockReserve = 92;
    const availH = Math.max(420, H - topStart - dockReserve);

    const wSearch = document.getElementById('win-search');
    const wInbox = document.getElementById('win-inbox');
    const wBookmarks = document.getElementById('win-bookmarks');
    const wNotes = document.getElementById('win-notes');

    this.windows.forEach((w) => (w.hidden = false));

    if (W >= 960) {
      const colGap = 18;
      const rowGap = 16;
      const leftW = Math.min(620, Math.round((W - pad * 2 - colGap) * 0.56));
      const rightW = Math.min(480, Math.round((W - pad * 2 - colGap) * 0.44));
      const startX = Math.max(pad, Math.round((W - (leftW + colGap + rightW)) / 2));

      const searchH = Math.round(availH * 0.57);
      const bmH = availH - searchH - rowGap;
      const inboxH = Math.round(availH * 0.53);
      const notesH = availH - inboxH - rowGap;

      Object.assign(wSearch.style, {
        left: `${startX}px`,
        top: `${topStart}px`,
        width: `${leftW}px`,
        height: `${searchH}px`,
      });
      Object.assign(wBookmarks.style, {
        left: `${startX}px`,
        top: `${topStart + searchH + rowGap}px`,
        width: `${leftW}px`,
        height: `${bmH}px`,
      });
      Object.assign(wInbox.style, {
        left: `${startX + leftW + colGap}px`,
        top: `${topStart}px`,
        width: `${rightW}px`,
        height: `${inboxH}px`,
      });
      Object.assign(wNotes.style, {
        left: `${startX + leftW + colGap}px`,
        top: `${topStart + inboxH + rowGap}px`,
        width: `${rightW}px`,
        height: `${notesH}px`,
      });
    } else {
      const ww = Math.min(W - 24, 520);
      const left = Math.max(12, Math.round((W - ww) / 2));
      this.windows.forEach((w, idx) => {
        Object.assign(w.style, {
          left: `${left}px`,
          top: `${topStart + idx * 36}px`,
          width: `${ww}px`,
          height: 'auto',
        });
      });
    }

    this._focusWindow(wSearch);
    this._saveWindowLayout();
    if (playSound) {
      this.audio?.playWindowOpen();
      this._announce('Cleaned up all windows');
    }
  }

  showAllWindows() {
    this.windows.forEach((w) => (w.hidden = false));
    this._focusWindow(document.getElementById('win-search'));
  }

  focusSearch() {
    const win = document.getElementById('win-search');
    win.hidden = false;
    this._focusWindow(win);
    document.getElementById('search-input')?.focus();
  }

  _initSearchBoard() {
    const form = document.getElementById('search-form');
    const input = document.getElementById('search-input');
    const status = document.getElementById('search-status');
    const engineBtns = [...document.querySelectorAll('.engine-btn')];

    engineBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.engine = btn.dataset.engine;
        engineBtns.forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        status.textContent = `Engine switched to ${ENGINES[this.engine].label}. Press Enter to search.`;
        this.audio?.playClick();
      });
    });

    input.addEventListener('keydown', (e) => {
      if (e.key.length === 1 || e.key === 'Backspace') {
        this.audio?.playKeyTick();
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (!q) {
        status.textContent = 'Type a search query first.';
        return;
      }
      const eng = ENGINES[this.engine];
      this.history.unshift({
        text: q,
        source: eng.label,
        query: q,
        engine: this.engine,
      });
      this.history = this.history.slice(0, 12);
      safeSave('ooo-history', this.history);
      this._renderInbox();
      status.textContent = `Searching ${eng.label} for "${q}"…`;
      this.audio?.playWindowOpen();
      window.open(eng.url(q), '_blank', 'noopener,noreferrer');
      input.value = '';
    });
  }

  _initInboxAndBookmarks() {
    this._renderInbox();
    this._renderBookmarks();

    document.getElementById('clear-history-btn')?.addEventListener('click', () => {
      this.history = [];
      safeSave('ooo-history', []);
      this._renderInbox();
      this.audio?.playWindowClose();
    });

    document.getElementById('add-bookmark-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const lbl = document.getElementById('bm-label');
      const url = document.getElementById('bm-url');
      if (!lbl.value.trim() || !url.value.trim()) return;
      this.bookmarks.push({ label: lbl.value.trim(), url: url.value.trim() });
      safeSave('ooo-bookmarks', this.bookmarks);
      lbl.value = '';
      url.value = '';
      this._renderBookmarks();
      this.audio?.playClick();
    });
  }

  _renderInbox() {
    const tbody = document.getElementById('inbox-tbody');
    const count = document.getElementById('inbox-count');
    if (!tbody) return;
    const rows = [...this.history, ...DEFAULT_INBOX];
    count.textContent = `${rows.length} items`;
    tbody.innerHTML = '';

    rows.forEach((row) => {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td');
      td1.textContent = row.text;
      const td2 = document.createElement('td');
      td2.textContent = row.source;
      tr.append(td1, td2);
      tr.addEventListener('click', () => {
        this.audio?.playClick();
        if (row.query) {
          const inp = document.getElementById('search-input');
          inp.value = row.query;
          this.focusSearch();
        } else {
          this.openMacWrite(0);
        }
      });
      tbody.appendChild(tr);
    });
  }

  _renderBookmarks() {
    const grid = document.getElementById('bookmarks-grid');
    if (!grid) return;
    grid.innerHTML = '';
    this.bookmarks.forEach((bm, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'bm-item';

      const a = document.createElement('a');
      a.className = 'bm-link';
      a.href = bm.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = bm.label;
      const arrow = document.createElement('span');
      arrow.textContent = '↗';
      a.appendChild(arrow);
      a.addEventListener('click', () => this.audio?.playClick());

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'bm-del-btn';
      del.title = `Delete ${bm.label}`;
      del.setAttribute('aria-label', `Delete bookmark ${bm.label}`);
      del.textContent = '×';
      del.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.bookmarks.splice(idx, 1);
        safeSave('ooo-bookmarks', this.bookmarks);
        this._renderBookmarks();
        this.audio?.playWindowClose();
      });

      wrap.appendChild(a);
      wrap.appendChild(del);
      grid.appendChild(wrap);
    });
  }

  _initMacWrite() {
    const fontSelect = document.getElementById('mw-font-select');
    document.getElementById('open-macwrite-btn')?.addEventListener('click', () => {
      this.audio?.playWindowOpen();
      this.openMacWrite(0);
    });
    document.getElementById('desk-peek-btn')?.addEventListener('click', () => this.onSleep?.());

    fontSelect.addEventListener('change', () => {
      this.mwEditor.classList.remove('font-geneva', 'font-courier', 'font-monaco');
      this.mwEditor.classList.add(`font-${fontSelect.value}`);
      this.audio?.playClick();
    });

    this.mwEditor.addEventListener('input', () => {
      this.sections[this.activeSectionIdx].body = this.mwEditor.value;
      safeSave('ooo-sections', this.sections);
    });

    this.mwEditor.addEventListener('keydown', (e) => {
      if (e.key.length === 1 || e.key === 'Backspace') this.audio?.playKeyTick();
    });

    this.mwDialog.addEventListener('close', () => {
      this.mwDialog.returnValue = '';
      this.audio?.playWindowClose();
    });

    this._renderMacWriteSidebar();
    this._selectSection(0);
  }

  _renderMacWriteSidebar() {
    this.mwSectionsList.innerHTML = '';
    this.sections.forEach((sec, idx) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = sec.title;
      if (idx === this.activeSectionIdx) btn.classList.add('is-active');
      btn.addEventListener('click', () => {
        this._selectSection(idx);
        this.audio?.playClick();
      });
      li.appendChild(btn);
      this.mwSectionsList.appendChild(li);
    });
  }

  _selectSection(idx) {
    this.activeSectionIdx = idx;
    const sec = this.sections[idx];
    this.mwEditor.value = sec.body;
    this.mwStatus.textContent = `Page 1 | Sec ${idx + 1} | ${idx + 1}/${this.sections.length}`;
    this._renderMacWriteSidebar();
  }

  openMacWrite(sectionIdx = 0) {
    this._selectSection(sectionIdx);
    if (!this.mwDialog.open) {
      this.mwDialog.showModal();
    }
  }

  _initDockAndBarButtons() {
    document.getElementById('os-theme-btn')?.addEventListener('click', () => this.onThemeCycle?.());
    document.getElementById('os-sleep-btn')?.addEventListener('click', () => this.onSleep?.());
    document.getElementById('os-restart-btn')?.addEventListener('click', () => this.onRestart?.());
    document.getElementById('os-mute-btn')?.addEventListener('click', () => this.onMuteToggle?.());

    const vol = document.getElementById('os-volume');
    const syncVol = () => {
      vol.style.setProperty('--attr-min', vol.min || 0);
      vol.style.setProperty('--attr-max', vol.max || 100);
      vol.style.setProperty('--control-value', vol.value);
    };
    syncVol();
    vol.addEventListener('input', () => {
      syncVol();
      this.onVolumeChange?.(Number(vol.value) / 100);
    });

    document.querySelectorAll('.os-dock [data-dock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = btn.dataset.dock;
        if (d === 'theme') return this.onThemeCycle?.();
        if (d === 'sleep') return this.onSleep?.();
        if (d === 'macwrite') {
          this.audio?.playWindowOpen();
          return this.openMacWrite(0);
        }
        if (d === 'trash') {
          this.history = [];
          safeSave('ooo-history', []);
          this._renderInbox();
          const st = document.getElementById('search-status');
          if (st) st.textContent = 'Search history cleared.';
          this.audio?.playWindowClose();
          this._announce('Cleared search history');
          return;
        }
        if (d === 'search') {
          this.focusSearch();
          this.audio?.playWindowOpen();
          return;
        }
        const win = document.getElementById(`win-${d}`);
        if (win) {
          win.hidden = false;
          this._focusWindow(win);
          this.audio?.playWindowOpen();
        }
      });
    });
  }

  _startClockAndBanner() {
    const clockEl = document.getElementById('os-clock');
    const updateClock = () => {
      if (!clockEl) return;
      const now = new Date();
      clockEl.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };
    updateClock();
    setInterval(updateClock, 15000);

    let last = performance.now();
    const anim = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.heroDino?.step(dt);
      if (this.dinoDialog?.open) {
        this.playDino?.step(dt);
      }
      requestAnimationFrame(anim);
    };
    requestAnimationFrame(anim);
  }
}
