(() => {
  "use strict";

  const ENGINES = {
    duckduckgo: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
    google: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
    brave: (q) => `https://search.brave.com/search?q=${encodeURIComponent(q)}`,
    youtube: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`
  };

  const CRT_THEMES = [
    "crt-theme-classic",
    "crt-theme-cobalt",
    "crt-theme-green",
    "crt-theme-amber",
    "crt-theme-mono",
    "crt-theme-teal"
  ];

  const KEYS = {
    engine: "retro-desk-engine",
    theme: "retro-desk-theme",
    scheme: "retro-desk-scheme",
    volume: "retro-desk-volume",
    recent: "retro-desk-recent",
    notes: "retro-desk-notes",
    notesFont: "retro-desk-notes-font"
  };

  const body = document.body;
  const searchForm = document.getElementById("search-form");
  const searchInput = document.getElementById("search-input");
  const typedTextEl = document.getElementById("crt-typed-text");
  const typeDisplayEl = document.getElementById("crt-type-display");
  const recentListEl = document.getElementById("recent-list");
  const engineBtns = Array.from(document.querySelectorAll(".engine-pill"));
  const windows = Array.from(document.querySelectorAll(".mac-window"));

  const deskViewport = document.getElementById("desk-viewport");
  const deskCrtWake = document.getElementById("desk-crt-wake");
  const deskBtnWake = document.getElementById("desk-btn-wake");
  const deskBtnTheme = document.getElementById("desk-btn-theme");
  const deskBtnNight = document.getElementById("desk-btn-night");
  const deskBtnMute = document.getElementById("desk-btn-mute");
  const deskVolSlider = document.getElementById("desk-vol-slider");
  const lampToggle = document.getElementById("lamp-toggle");

  const osBtnTheme = document.getElementById("os-btn-theme");
  const osBtnMute = document.getElementById("os-btn-mute");
  const osVolSlider = document.getElementById("os-vol-slider");
  const osBtnRestart = document.getElementById("os-btn-restart");
  const osBtnSleep = document.getElementById("os-btn-sleep");
  const dockSleep = document.getElementById("dock-sleep");
  const osClock = document.getElementById("os-clock");

  const bootBarFill = document.getElementById("boot-bar-fill");
  const notesPad = document.getElementById("notes-pad");
  const notesFont = document.getElementById("notes-font");

  let activeEngine = safeGet(KEYS.engine) || "duckduckgo";
  let themeIndex = Number(safeGet(KEYS.theme) || 0) % CRT_THEMES.length;
  let volume = Number(safeGet(KEYS.volume) ?? 45);
  let muted = volume === 0;
  let audioCtx = null;

  function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
  function safeSet(k, v) { try { localStorage.setItem(k, String(v)); } catch {} }

  function drawDitherCanvas() {
    const canvas = document.getElementById("desk-dither-bg");
    if (!canvas) return;
    const w = 160, h = 120;
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    const bayer = [[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ny = y / h;
        const hill = 0.62 + 0.08 * Math.sin(x * 0.045) + 0.04 * Math.cos(x * 0.11);
        const cloud =
          Math.exp(-Math.pow((x - 42) / 22, 2) - Math.pow((y - 24) / 7, 2)) +
          Math.exp(-Math.pow((x - 118) / 26, 2) - Math.pow((y - 20) / 8, 2));
        let intensity = 0.18 + ny * 0.35 + (ny > hill ? 0.25 : 0) + cloud * 0.35;
        if (intensity > (bayer[y % 4][x % 4] + 0.5) / 16) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  function ensureAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  }

  function playKeyClick() {
    if (muted || volume <= 0) return;
    ensureAudio();
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(230 + Math.random() * 80, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.035);
    gain.gain.setValueAtTime((volume / 100) * 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start(now); osc.stop(now + 0.045);
  }

  function playChime(ascending = true) {
    if (muted || volume <= 0) return;
    ensureAudio();
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const notes = ascending ? [330, 440, 660] : [440, 330];
    notes.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      gain.gain.setValueAtTime((volume / 100) * 0.09, now + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.14);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(now + i * 0.06); osc.stop(now + i * 0.06 + 0.15);
    });
  }

  function setMode(mode) {
    const isOS = mode === "os";
    body.setAttribute("data-mode", isOS ? "os" : "desk");
    deskViewport.setAttribute("aria-hidden", String(isOS));
    playChime(isOS);
    if (isOS) {
      requestAnimationFrame(() => searchInput.focus());
    } else {
      searchInput.blur();
    }
  }

  function isOSMode() {
    return body.getAttribute("data-mode") === "os";
  }

  function runBootSequence() {
    if (!isOSMode()) setMode("os");
    body.setAttribute("data-booting", "true");
    bootBarFill.style.width = "0%";
    requestAnimationFrame(() => { bootBarFill.style.width = "100%"; });
    playChime(true);
    setTimeout(() => {
      body.setAttribute("data-booting", "false");
      searchInput.focus();
    }, 1050);
  }

  function applyTheme(idx) {
    themeIndex = (idx + CRT_THEMES.length) % CRT_THEMES.length;
    CRT_THEMES.forEach((t) => body.classList.remove(t));
    body.classList.add(CRT_THEMES[themeIndex]);
    safeSet(KEYS.theme, themeIndex);
  }

  function getRenderedScheme() {
    return document.querySelector('meta[name="color-scheme"]').content === "dark" ? "dark" : "light";
  }

  function syncNightUI() {
    const isDark = getRenderedScheme() === "dark";
    deskBtnNight.setAttribute("aria-pressed", String(isDark));
    const thumb = deskBtnNight.querySelector(".switch-thumb");
    if (thumb) thumb.textContent = isDark ? "🌙" : "☀";
  }

  function toggleNight() {
    const target = getRenderedScheme() === "dark" ? "light" : "dark";
    document.querySelector('meta[name="color-scheme"]').content = target;
    safeSet(KEYS.scheme, target);
    syncNightUI();
  }

  function syncVolumeUI() {
    const val = String(muted ? 0 : volume);
    deskVolSlider.value = val;
    osVolSlider.value = val;
    const icon = muted || volume === 0 ? "🔇" : volume < 50 ? "🔉" : "🔊";
    document.querySelectorAll(".vol-icon-text").forEach((el) => { el.textContent = icon; });
  }

  function syncTypedDisplay() {
    const val = searchInput.value;
    typedTextEl.textContent = val;
    typeDisplayEl.classList.toggle("is-empty", val.length === 0);
  }

  function setEngine(engine) {
    if (!ENGINES[engine]) return;
    activeEngine = engine;
    safeSet(KEYS.engine, engine);
    engineBtns.forEach((b) => b.classList.toggle("is-active", b.dataset.engine === engine));
  }

  function cycleEngine() {
    const list = Object.keys(ENGINES);
    setEngine(list[(list.indexOf(activeEngine) + 1) % list.length]);
  }

  function loadRecent() {
    try { return JSON.parse(safeGet(KEYS.recent) || "[]"); } catch { return []; }
  }

  function saveRecent(query) {
    const list = loadRecent().filter((item) => item !== query);
    list.unshift(query);
    safeSet(KEYS.recent, JSON.stringify(list.slice(0, 8)));
    renderRecent();
  }

  function renderRecent() {
    const list = loadRecent();
    recentListEl.innerHTML = "";
    if (!list.length) {
      const li = document.createElement("li");
      li.className = "recent-empty";
      li.textContent = "No recent searches yet.";
      recentListEl.appendChild(li);
      return;
    }
    list.forEach((item) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "recent-row-btn";
      btn.innerHTML = `<span>${escapeHtml(item)}</span><span>↵</span>`;
      btn.addEventListener("click", () => {
        searchInput.value = item;
        syncTypedDisplay();
        executeSearch(item);
      });
      li.appendChild(btn);
      recentListEl.appendChild(li);
    });
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function looksLikeUrl(text) {
    if (/^https?:\/\//i.test(text)) return true;
    if (/^localhost(:\d+)?(\/.*)?$/i.test(text)) return true;
    return /^[^\s]+\.[a-z]{2,}(\/.*)?$/i.test(text);
  }

  function executeSearch(rawQuery) {
    const query = rawQuery.trim();
    if (!query) return;
    saveRecent(query);
    if (looksLikeUrl(query)) {
      window.location.href = /^https?:\/\//i.test(query) ? query : `https://${query}`;
      return;
    }
    window.location.href = (ENGINES[activeEngine] || ENGINES.duckduckgo)(query);
  }

  function focusWindow(winEl) {
    windows.forEach((w) => w.classList.remove("is-focused"));
    winEl.classList.remove("is-closed");
    winEl.classList.add("is-focused");
  }

  function updateClock() {
    const now = new Date();
    osClock.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  // --- Event Bindings ---
  deskCrtWake.addEventListener("click", () => setMode("os"));
  deskBtnWake.addEventListener("click", () => setMode("os"));
  osBtnSleep.addEventListener("click", () => setMode("desk"));
  dockSleep.addEventListener("click", () => setMode("desk"));
  osBtnRestart.addEventListener("click", runBootSequence);

  deskBtnTheme.addEventListener("click", () => { applyTheme(themeIndex + 1); playKeyClick(); });
  osBtnTheme.addEventListener("click", () => { applyTheme(themeIndex + 1); playKeyClick(); });
  deskBtnNight.addEventListener("click", () => { toggleNight(); playKeyClick(); });

  lampToggle.addEventListener("click", () => {
    const isOn = body.getAttribute("data-lamp") !== "off";
    body.setAttribute("data-lamp", isOn ? "off" : "on");
    playKeyClick();
  });

  [deskBtnMute, osBtnMute].forEach((b) => b.addEventListener("click", () => { muted = !muted; syncVolumeUI(); }));
  [deskVolSlider, osVolSlider].forEach((s) => s.addEventListener("input", (e) => {
    volume = Number(e.target.value);
    muted = volume === 0;
    safeSet(KEYS.volume, volume);
    syncVolumeUI();
  }));

  document.getElementById("os-prompt-box").addEventListener("click", () => searchInput.focus());

  searchInput.addEventListener("input", () => { syncTypedDisplay(); playKeyClick(); });
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (event.isComposing || event.keyCode === 229) return;
      searchForm.requestSubmit();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      cycleEngine();
      playKeyClick();
      return;
    }
    if (event.key === "Escape") {
      if (searchInput.value) {
        searchInput.value = "";
        syncTypedDisplay();
      } else {
        setMode("desk");
      }
    }
  });

  searchForm.addEventListener("submit", (e) => { e.preventDefault(); executeSearch(searchInput.value); });

  engineBtns.forEach((btn) => btn.addEventListener("click", () => {
    setEngine(btn.dataset.engine);
    searchInput.focus();
    playKeyClick();
  }));

  // Menu dropdowns & Window controls
  document.querySelectorAll(".menu-trigger").forEach((trigger) => {
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const parent = trigger.closest(".menu-item");
      const wasOpen = parent.classList.contains("is-open");
      document.querySelectorAll(".menu-item").forEach((m) => m.classList.remove("is-open"));
      if (!wasOpen) parent.classList.add("is-open");
    });
  });

  document.addEventListener("click", () => {
    document.querySelectorAll(".menu-item").forEach((m) => m.classList.remove("is-open"));
  });

  document.querySelectorAll(".menu-dropdown button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const act = btn.dataset.action;
      if (act === "focus-search") { focusWindow(document.getElementById("win-search")); searchInput.focus(); }
      if (act === "open-all" || act === "tile-windows") windows.forEach((w) => w.classList.remove("is-closed"));
      if (act === "clear-recent") { safeSet(KEYS.recent, "[]"); renderRecent(); }
      if (act === "cycle-theme") applyTheme(themeIndex + 1);
    });
  });

  document.querySelectorAll(".mac-close").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      document.getElementById(btn.dataset.close).classList.add("is-closed");
    });
  });

  document.querySelectorAll(".dock-icon[data-open]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const win = document.getElementById(btn.dataset.open);
      focusWindow(win);
      if (win.id === "win-search") searchInput.focus();
    });
  });

  windows.forEach((w) => w.addEventListener("mousedown", () => focusWindow(w)));

  // Notes Pad persistence
  notesPad.value = safeGet(KEYS.notes) || "";
  if (safeGet(KEYS.notesFont) === "mono") {
    notesFont.value = "mono";
    notesPad.classList.add("is-mono");
  }
  notesPad.addEventListener("input", () => { safeSet(KEYS.notes, notesPad.value); playKeyClick(); });
  notesFont.addEventListener("change", () => {
    const isMono = notesFont.value === "mono";
    notesPad.classList.toggle("is-mono", isMono);
    safeSet(KEYS.notesFont, notesFont.value);
  });

  // Global keyboard shortcuts & type-anywhere
  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey) return;
    const target = event.target;
    const isNotes = target === notesPad;
    const isInput = target === searchInput || isNotes || target === deskVolSlider || target === osVolSlider;

    if (event.altKey) {
      const k = event.key.toLowerCase();
      if (k === "z") { event.preventDefault(); setMode(isOSMode() ? "desk" : "os"); }
      if (k === "t") { event.preventDefault(); applyTheme(themeIndex + 1); }
      if (k === "n") { event.preventDefault(); toggleNight(); }
      if (k === "r") { event.preventDefault(); runBootSequence(); }
      return;
    }

    if (!isOSMode()) {
      const k = event.key.toLowerCase();
      if (k === "z") { event.preventDefault(); setMode("os"); return; }
      if (k === "t") { event.preventDefault(); applyTheme(themeIndex + 1); return; }
      if (k === "n") { event.preventDefault(); toggleNight(); return; }
      if (event.key.length === 1) {
        setMode("os");
        searchInput.focus();
      }
      return;
    }

    // In OS mode, typing anywhere outside Notes focuses the Search Board
    if (!isInput && event.key.length === 1) {
      focusWindow(document.getElementById("win-search"));
      searchInput.focus();
    }
  });

  // --- Init ---
  drawDitherCanvas();
  setEngine(activeEngine);
  applyTheme(themeIndex);
  syncNightUI();
  syncVolumeUI();
  syncTypedDisplay();
  renderRecent();
  updateClock();
  setInterval(updateClock, 10000);
})();
