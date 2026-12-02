const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

// Resolve userdata folder adjacent to portable game root for transparent saves & logs
function getUserDataRoot() {
  const portableRoot = process.env.BEZDARI_ROOT || path.dirname(process.execPath);
  return path.join(portableRoot, 'userdata');
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

let mainWindow = null;

function createGameWindow() {
  Menu.setApplicationMenu(null);

  const iconPath = path.join(__dirname, 'bezdari.ico');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 860,
    minWidth: 960,
    minHeight: 600,
    title: 'Bezdari RPG',
    backgroundColor: '#090b10',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  const indexHtml = path.join(__dirname, '..', 'dist', 'index.html');
  mainWindow.loadFile(indexHtml);
}

ipcMain.handle('bezdari:quit', () => {
  app.quit();
});

ipcMain.handle('bezdari:set-fullscreen', (_event, enabled) => {
  if (!mainWindow) return false;
  mainWindow.setFullScreen(Boolean(enabled));
  return mainWindow.isFullScreen();
});

ipcMain.handle('bezdari:load-settings', () => {
  try {
    const file = path.join(getUserDataRoot(), 'settings.json');
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  } catch {
    // Return null so renderer falls back to clean defaults
  }
  return null;
});

ipcMain.handle('bezdari:save-settings', (_event, data) => {
  try {
    const dir = getUserDataRoot();
    ensureDir(dir);
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(data, null, 2), 'utf8');
  } catch {
    // Non-fatal write error
  }
});

ipcMain.handle('bezdari:load-character', () => {
  try {
    const file = path.join(getUserDataRoot(), 'saves', 'character_main.json');
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  } catch {
    // Return null if save file is missing or malformed
  }
  return null;
});

ipcMain.handle('bezdari:save-character', (_event, snapshot) => {
  try {
    const savesDir = path.join(getUserDataRoot(), 'saves');
    ensureDir(savesDir);
    fs.writeFileSync(
      path.join(savesDir, 'character_main.json'),
      JSON.stringify(snapshot, null, 2),
      'utf8'
    );
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
});

ipcMain.handle('bezdari:delete-character', () => {
  try {
    const file = path.join(getUserDataRoot(), 'saves', 'character_main.json');
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
});

ipcMain.on('bezdari:append-log', (_event, line) => {
  try {
    const logDir = path.join(getUserDataRoot(), 'logs');
    ensureDir(logDir);
    fs.appendFileSync(path.join(logDir, 'bezdari.log'), line + '\n', 'utf8');
  } catch {
    // Ignore logging IO errors
  }
});

app.whenReady().then(() => {
  createGameWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});
