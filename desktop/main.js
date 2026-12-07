// Windows app for the Assignment Tracker: a window on the live Netlify site, so it shares the site's list and gets
// every deploy from GitHub on its next load. The app itself updates from GitHub Releases (electron-updater).
// Sign-in is the site's own password form (the 401 page); its session cookie is kept in the persistent partition.
const { app, BrowserWindow, Menu, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('node:fs');
const path = require('node:path');

const SITE = 'https://asigntracker.netlify.app/';
const ORIGIN = new URL(SITE).origin;
const BG = '#13151a'; // the site's theme color, so the window never flashes white

const isSite = (url) => { try { return new URL(url).origin === ORIGIN; } catch { return false; } };

// Shown when the site cannot be reached. Retry is a plain link back to the site.
const OFFLINE = 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html><html><head><meta charset="utf-8">
<title>Assignment Tracker</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:${BG};color:#e7e9ee;font:15px system-ui,"Segoe UI",sans-serif}
a{display:grid;place-items:center;width:56px;height:56px;border-radius:50%;background:#26774a;color:#fff}
svg{width:26px;height:26px}
</style></head><body><a href="${SITE}" title="Retry" aria-label="Retry">
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg></a></body></html>`);

// Title bar: Windows' own minimize / maximize / close buttons, drawn over a strip in the page's background color.
// The strip is added to every page the window shows (the tracker, the password form, the offline page): it drags the
// window, a double-click maximizes it, and the page is pushed down below it.
// The Windows buttons do not zoom with the page, so --tb holds the bar's height in page pixels (BAR ÷ zoom) and the
// strip stays exactly as tall as the buttons at any zoom.
const BAR = 32;
const BAR_CSS = `
html { padding-top: var(--tb, ${BAR}px) !important; box-sizing: border-box; }
body { min-height: calc(100vh - var(--tb, ${BAR}px)) !important; }
.hd { top: var(--tb, ${BAR}px) !important; }
#__tb { position: fixed; top: 0; left: 0; right: 0; height: var(--tb, ${BAR}px); z-index: 2147483647; background: ${BG};
  display: flex; align-items: center; padding-left: calc(var(--tb, ${BAR}px) * 0.31); -webkit-app-region: drag; user-select: none; }
#__tb svg { width: calc(var(--tb, ${BAR}px) / 2); height: calc(var(--tb, ${BAR}px) / 2); display: block; }`;

// Ctrl + / Ctrl - / Ctrl 0 and Ctrl + mouse wheel zoom the page, in Chrome's steps.
const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
function stepZoom(current, dir) {
  const i = ZOOMS.findIndex((z) => z >= current - 0.001);
  const at = i < 0 ? ZOOMS.length - 1 : i;
  const exact = Math.abs(ZOOMS[at] - current) < 0.001;
  return ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, dir > 0 ? (exact ? at + 1 : at) : at - 1))];
}
// Same green check as the site's favicon (scripts/build.mjs).
const BAR_JS = `if (!document.getElementById('__tb')) {
  const d = document.createElement('div');
  d.id = '__tb';
  d.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="11" fill="none" stroke="#4cc38a" stroke-width="2.5"/><path d="M11.5 16.5l3.2 3.2 6-7" fill="none" stroke="#4cc38a" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  document.documentElement.appendChild(d);
}`;

// Window size, position and zoom, remembered between launches.
const stateFile = () => path.join(app.getPath('userData'), 'window.json');
function loadState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return { width: 1100, height: 800 }; }
}
function saveState(win, zoom) {
  try {
    fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized(), zoom }));
  } catch { /* not worth failing over */ }
}

let win = null;

function createWindow() {
  const saved = loadState();
  let zoom = ZOOMS.includes(saved.zoom) ? saved.zoom : 1;
  win = new BrowserWindow({
    x: saved.x, y: saved.y, width: saved.width, height: saved.height,
    minWidth: 360, minHeight: 480,
    backgroundColor: BG,
    title: 'Assignment Tracker',
    icon: app.isPackaged ? path.join(process.resourcesPath, 'icon.png') : path.join(__dirname, '..', 'public', 'icons', 'icon-512.png'),
    show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: BG, symbolColor: '#e7e9ee', height: BAR },
    webPreferences: { partition: 'persist:tracker', contextIsolation: true, sandbox: true },
  });
  if (saved.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', () => saveState(win, zoom));

  const wc = win.webContents;
  const fitBar = () => wc.executeJavaScript(
    `document.documentElement.style.setProperty('--tb', '${BAR / zoom}px')`).catch(() => {});
  const setZoom = (z) => { zoom = z; wc.setZoomFactor(z); fitBar(); };
  wc.on('dom-ready', () => {
    wc.setZoomFactor(zoom);
    wc.insertCSS(BAR_CSS).catch(() => {});
    wc.executeJavaScript(BAR_JS).catch(() => {});
    fitBar();
  });
  wc.on('zoom-changed', (_e, dir) => setZoom(stepZoom(zoom, dir === 'in' ? 1 : -1)));
  // Anything that leaves the site opens in the default browser.
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (isSite(url)) return;
    e.preventDefault();
    if (/^https?:/.test(url)) shell.openExternal(url);
  });
  // No connection (or Netlify down): show the retry page rather than a blank window.
  wc.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && isSite(url)) wc.loadURL(OFFLINE);
  });
  // F5 / Ctrl+R reload and Ctrl + / - / 0 zoom, since there is no menu bar to carry those shortcuts.
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const key = input.key.toLowerCase();
    let act = null;
    if (key === 'f5' || (input.control && key === 'r')) act = () => wc.loadURL(SITE);
    else if (input.control && (key === '=' || key === '+')) act = () => setZoom(stepZoom(zoom, 1));
    else if (input.control && (key === '-' || key === '_')) act = () => setZoom(stepZoom(zoom, -1));
    else if (input.control && key === '0') act = () => setZoom(1);
    if (!act) return;
    e.preventDefault();
    act();
  });

  win.loadURL(SITE);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createWindow();
    // A newer release on GitHub downloads in the background and installs when the app quits.
    if (app.isPackaged) autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  });

  app.on('window-all-closed', () => app.quit());
}
