# Out of Office — 3D Retro Mac Desk

An interactive **3D golden-hour office desk** paired with a **classic Macintosh CRT Desktop OS**, packaged as both a Vite web app and a **Manifest V3 New Tab extension** for Chrome and Brave.

![3D Desk View](screenshots/desk-view.png)

## Features

- **3D Desk View (Default Start Screen):**
  - Golden-hour sunset lighting with angled window-blind shadows, warm ambient falloff, and grounded contact shadows
  - Retro Macintosh CRT with a live `nsakura` cherry-blossom screensaver, sticky notes, and a custom 3D mechanical keyboard (dark switch plate, cream alphas, grey modifiers, red `Esc` key)
  - Interactive rotatable desk lamp (drag to rotate, click to toggle on/off) with bright incandescent glow and bounce light
  - Smaller spinning Earth globe on a gleaming golden-brass meridian stand with rotational inertia
  - Interactive A-frame flip desk calendar (`DEC 31`) that advances to the next day on click
  - Vintage leather suitcase, sunglasses, yellow pencil, terracotta snake plant, ceramic pencil mug on a coaster, passport, and softly blurred background wall (corkboard, portrait prints, wall clock)
  - **Night Mode (`N`)** toggle switching to moody lamp + CRT glow
- **CRT TV Turn-On / Turn-Off Shutter (`Z`):** Classic horizontal phosphor line collapse/expand when switching between the 3D desk and the OS.
- **Old-TV Static Loading Screen:** Pixelated snow + rolling sync bar (`CH 03`) on initial load before revealing the 3D desk.
- **Classic Mac CRT Desktop OS:**
  - Draggable/focusable striped-title-bar windows with saved layout (`localStorage`)
  - **8 CRT Phosphor Themes (`T`)** synced across both the OS UI and 3D CRT monitor
  - **Search Board** with a live theme-matched **auto-playing Chrome Dino Runner** — click the banner to open the full playable game modal (`Space`/`↑` jump, `↓` duck, persisted `HI` score)
  - **Inbox / History** and **Next Step / Bookmarks** (with hover `×` delete button)
  - **MacWrite-style document editor modal**
  - **Web Audio API** synthesized mechanical keyboard clicks, volume slider clicks, CRT hum, and lamp switch sounds

![Classic Mac CRT OS View](screenshots/os-view.png)

## Local Development

```bash
npm install
npm run dev
```

To build for production / the browser extension:

```bash
npm run build
```

## Load as a Brave / Chrome New Tab Extension

1. Run `npm run build` (creates `dist/` with `manifest.json`, icons, models, and Draco WASM decoders).
2. Open `brave://extensions` (or `chrome://extensions`).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select `dist/`.
5. Open a **New Tab** to launch directly into the 3D desk view with no local server needed.
