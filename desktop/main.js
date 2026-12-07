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
body{margin:0;height:100vh;display:grid;place-items:center;background:${BG};color:#e7e9ee;font:15px system-ui,"Segoe UI",sans-serif}
a{display:grid;place-items:center;width:56px;height:56px;border-radius:50%;background:#26774a;color:#fff}
svg{width:26px;height:26px}
</style></head><body><a href="${SITE}" title="Retry" aria-label="Retry">
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg></a></body></html>`);

// Window size and position, remembered between launches.
const stateFile = () => path.join(app.getPath('userData'), 'window.json');
function loadBounds() {
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return { width: 1100, height: 800 }; }
}
function saveBounds(win) {
  try {
    fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }));
  } catch { /* not worth failing over */ }
}

let win = null;

function createWindow() {
  const saved = loadBounds();
  win = new BrowserWindow({
    x: saved.x, y: saved.y, width: saved.width, height: saved.height,
    minWidth: 360, minHeight: 480,
    backgroundColor: BG,
    title: 'Assignment Tracker',
    icon: app.isPackaged ? path.join(process.resourcesPath, 'icon.png') : path.join(__dirname, '..', 'public', 'icons', 'icon-512.png'),
    show: false,
    webPreferences: { partition: 'persist:tracker', contextIsolation: true, sandbox: true },
  });
  if (saved.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', () => saveBounds(win));

  const wc = win.webContents;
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
  // F5 / Ctrl+R reload, since there is no menu bar to carry those shortcuts.
  wc.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r'))) {
      e.preventDefault();
      wc.loadURL(SITE);
    }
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
