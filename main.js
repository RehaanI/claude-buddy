const { app, BrowserWindow, ipcMain, screen, dialog, shell, desktopCapturer } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const { ask } = require('./agent');

const CRITTER = { width: 160, height: 128 };
const PANEL = { width: 440, height: 600 };

let critter, panel;
let state = 'idle'; // idle | cooking | asking | done | error
let sessionId = null;
let workDir;
let current = null; // token of the live run; events from older runs are ignored
let handle = null;
const pendingAsks = new Map(); // id -> resolve; several tool calls can be waiting at once
let nextAskId = 0;
let quitting = false;
const grants = new Set(); // approvals that last one chat (Chrome); cleared with the chat
let dragFrom = null;

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

const readSettings = () => { try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } };
const saveSettings = patch => fs.writeFileSync(settingsFile(), JSON.stringify({ ...readSettings(), ...patch }, null, 2));

function loadWorkDir() {
  try {
    const saved = readSettings().workDir;
    if (saved && fs.statSync(saved).isDirectory()) return saved;
  } catch { /* the folder is gone */ }
  const fallback = path.join(app.getPath('home'), 'ClaudeBuddy');
  fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

const toPanel = (channel, value) => panel.webContents.send(channel, value);

function setState(next) {
  state = next;
  critter.webContents.send('state', state);
  toPanel('state', state);
}

function halt() {
  current = null;
  for (const resolve of pendingAsks.values()) resolve(false);
  pendingAsks.clear();
  if (handle) { handle.stop(); handle = null; }
}

// Puts the critter at (x, y), kept on its screen, and the panel beside it. Near the bottom
// edge it snaps down and "docks", which is where it peeks over the taskbar.
function placeWindows(x, y) {
  const area = screen.getDisplayNearestPoint({ x: Math.round(x + CRITTER.width / 2), y: Math.round(y + CRITTER.height / 2) }).workArea;
  const clamp = (v, lo, hi) => Math.round(Math.min(Math.max(v, lo), hi));
  const bottom = area.y + area.height - CRITTER.height;
  x = clamp(x, area.x, area.x + area.width - CRITTER.width);
  y = clamp(y, area.y, bottom);
  const docked = bottom - y < 24;
  if (docked) y = bottom;
  critter.setBounds({ x, y, ...CRITTER });
  const above = y - 8 - PANEL.height;
  panel.setBounds({
    x: clamp(x, area.x, area.x + area.width - PANEL.width),
    y: above >= area.y ? above : clamp(y + CRITTER.height + 8, area.y, area.y + area.height - PANEL.height),
    ...PANEL,
  });
  critter.webContents.send('docked', docked);
}

function createWindows() {
  const area = screen.getPrimaryDisplay().workArea;
  const webPreferences = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false };
  const common = { frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, maximizable: false, fullscreenable: false };

  critter = new BrowserWindow({
    ...common, ...CRITTER, transparent: true, hasShadow: false,
    x: area.x + 16, y: area.y + area.height - CRITTER.height, // flush with the taskbar so it can peek over it
    webPreferences: { ...webPreferences, autoplayPolicy: 'no-user-gesture-required' },
  });
  critter.loadFile('critter.html');
  critter.webContents.once('did-finish-load', () => {
    const saved = readSettings().critter;
    placeWindows(saved?.x ?? area.x + 16, saved?.y ?? area.y + area.height);
  });

  panel = new BrowserWindow({
    ...common, ...PANEL, show: false, backgroundMaterial: 'acrylic', backgroundColor: '#00000000',
    x: area.x + 16, y: area.y + area.height - CRITTER.height - 8 - PANEL.height,
    webPreferences,
  });
  panel.loadFile('panel.html');

  // Answers contain web content: never navigate the panel, open real links in the browser.
  const openExternal = url => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); };
  panel.webContents.on('will-navigate', (e, url) => { e.preventDefault(); openExternal(url); });
  panel.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });

  // The critter walks out while the panel is open and ducks back down when it closes.
  panel.on('show', () => critter.webContents.send('panel', true));
  panel.on('hide', () => critter.webContents.send('panel', false));
  // Alt+F4 on the panel hides it; destroying it would break the critter.
  panel.on('close', e => { if (!quitting) { e.preventDefault(); panel.hide(); } });
  panel.on('closed', () => app.quit()); // never leave a critter with no panel behind it
  critter.on('closed', () => app.quit());
}

ipcMain.on('toggle', () => {
  if (panel.isVisible()) return panel.hide();
  panel.show();
  if (state === 'done' || state === 'error') setState('idle');
});
ipcMain.on('hide', () => panel.hide());
ipcMain.on('dragStart', () => { dragFrom = critter.getBounds(); });
ipcMain.on('drag', (_e, { dx, dy }) => { if (dragFrom) placeWindows(dragFrom.x + dx, dragFrom.y + dy); });
ipcMain.on('dragEnd', () => { dragFrom = null; const { x, y } = critter.getBounds(); saveSettings({ critter: { x, y } }); });
ipcMain.on('quit', () => app.quit());

// Saves a picture of the main screen without the buddy's own windows in it.
// shortcut: main display only; capture the display under the cursor if a second monitor matters.
async function captureScreen() {
  const display = screen.getPrimaryDisplay();
  const windows = [critter, panel];
  windows.forEach(w => w.setContentProtection(true)); // hides them from the capture
  try {
    await new Promise(r => setTimeout(r, 150)); // let the protection reach the compositor
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: display.size.width * display.scaleFactor, height: display.size.height * display.scaleFactor },
    });
    const source = sources.find(s => s.display_id === String(display.id)) ?? sources[0];
    const file = path.join(app.getPath('userData'), 'screen.png');
    fs.writeFileSync(file, source.thumbnail.toPNG());
    return file;
  } finally {
    windows.forEach(w => w.setContentProtection(false)); // keep the buddy recordable
  }
}

ipcMain.on('send', async (_e, prompt) => {
  if (state === 'cooking' || state === 'asking' || !String(prompt).trim()) return;
  const token = current = {};
  fs.mkdirSync(workDir, { recursive: true }); // in case the folder was deleted since startup
  setState('cooking');
  const shot = await captureScreen().catch(() => null);
  if (current !== token) return; // stopped while capturing
  const note = shot ? `\n\n[Claude Buddy note: a screenshot of the user's screen, taken as they sent this message, is saved at ${shot}. If the message refers to anything on their screen, Read that file first. Otherwise ignore it and do not mention it. When asked to build a new project, give it its own subfolder of ${workDir}.]` : '';
  handle = ask({
    prompt: String(prompt) + note, sessionId, cwd: workDir, grants,
    onEvent: ev => {
      if (current !== token) return;
      if (ev.type === 'text') return toPanel('text', ev.text);
      if (ev.type === 'tool') return toPanel('tool', ev.line);
      sessionId = ev.sessionId ?? sessionId;
      current = handle = null;
      if (ev.isError) { toPanel('error', ev.result); return setState('error'); }
      setState(panel.isVisible() ? 'idle' : 'done');
    },
    onAsk: line => new Promise(resolve => {
      if (current !== token) return resolve(false);
      const id = ++nextAskId;
      pendingAsks.set(id, resolve);
      toPanel('ask', { id, line });
      setState('asking');
    }),
  });
});

ipcMain.on('answer', (_e, { id, allow }) => {
  const resolve = pendingAsks.get(id);
  if (!resolve) return;
  pendingAsks.delete(id);
  resolve(allow === true);
  if (pendingAsks.size === 0) setState('cooking');
});

// Dictation: the panel records a 16 kHz mono WAV; whisper.cpp turns it into text, all on this PC.
// Paths come from settings.json: { "whisper": { "cli": "...whisper-cli.exe", "model": "...ggml-*.bin" } }
ipcMain.handle('transcribe', async (_e, wav) => {
  const { cli, model } = readSettings().whisper ?? {};
  if (!cli || !model) throw new Error(`Whisper is not set up. Add "whisper": { "cli", "model" } to ${settingsFile()}`);
  const file = path.join(app.getPath('userData'), 'dictation.wav');
  fs.writeFileSync(file, Buffer.from(wav));
  try {
    const stdout = await new Promise((resolve, reject) =>
      execFile(cli, ['-m', model, '-f', file, '-nt', '-np'], { windowsHide: true }, (err, out) => err ? reject(err) : resolve(out)));
    return stdout.replace(/\[[A-Z_ ]+\]|\([a-z ]+\)/g, ' ').replace(/\s+/g, ' ').trim(); // drop [BLANK_AUDIO], (music) etc.
  } finally {
    fs.rmSync(file, { force: true });
  }
});

ipcMain.on('stop', () => {
  if (state !== 'cooking' && state !== 'asking') return;
  halt();
  toPanel('tool', 'Stopped');
  setState('idle');
});

ipcMain.on('newChat', () => { halt(); sessionId = null; grants.clear(); setState('idle'); });

ipcMain.handle('folder', () => workDir);
ipcMain.handle('pickFolder', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(panel, { defaultPath: workDir, properties: ['openDirectory', 'createDirectory'] });
  if (canceled || !filePaths[0] || filePaths[0] === workDir) return workDir;
  halt();
  workDir = filePaths[0];
  sessionId = null; // Claude sessions belong to a folder
  grants.clear();
  saveSettings({ workDir });
  setState('idle');
  return workDir;
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.whenReady().then(() => {
    // Start with Windows. Turn it off under Task Manager > Startup apps.
    app.setLoginItemSettings({ openAtLogin: true, path: process.execPath, args: [app.getAppPath()] });
    workDir = loadWorkDir();
    createWindows();
  });
  app.on('before-quit', () => { quitting = true; halt(); });
  app.on('window-all-closed', () => app.quit());
}
