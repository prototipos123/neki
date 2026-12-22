'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, Notification, ipcMain, shell } = require('electron');

let localServer = null;
let serverPort = 4173;

function resolveBundleDir() {
  const packaged = path.join(__dirname, 'app-bundle');
  if (fs.existsSync(path.join(packaged, 'panel.html'))) return packaged;
  return path.resolve(__dirname, '..');
}

async function startEmbeddedServer(bundleDir) {
  const serverModulePath = path.join(bundleDir, 'avisos', 'server.mjs');
  if (!fs.existsSync(serverModulePath)) {
    console.warn('[desktop] No se encontró avisos/server.mjs, se abrirá el panel en modo cliente remoto.');
    return null;
  }

  const { startServer } = await import(pathToFileURL(serverModulePath).href);
  const dataDir = path.join(app.getPath('userData'), 'datos-panel');
  fs.mkdirSync(dataDir, { recursive: true });

  const env = {
    ...process.env,
    HOST: '0.0.0.0',
    PORT: String(process.env.NEQUI_DESKTOP_PORT || 4173),
    DB_PATH: path.join(dataDir, 'panel.sqlite'),
    ROOT_DIR: bundleDir,
    PANEL_PASSWORD: process.env.PANEL_PASSWORD || '1090274993'
  };

  try {
    localServer = await startServer(env);
  } catch (err) {
    if (err && err.code === 'EADDRINUSE') {
      localServer = await startServer({ ...env, PORT: '0' });
    } else {
      throw err;
    }
  }
  const addr = localServer.server.address();
  serverPort = typeof addr === 'object' && addr ? addr.port : 4173;
  console.log(`[desktop] Servidor local iniciado en http://127.0.0.1:${serverPort}`);
  return localServer;
}

function resolveAppIcon() {
  const candidates = [
    path.join(__dirname, 'build', 'icon.png'),
    path.join(__dirname, 'app-bundle', 'favicon-64.png'),
    path.resolve(__dirname, '..', 'favicon-64.png')
  ];
  return candidates.find(candidate => fs.existsSync(candidate));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 980,
    minHeight: 680,
    backgroundColor: '#0d0414',
    title: 'Nequi · Panel de Control y Vista Previa (Computador)',
    icon: resolveAppIcon(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: [`--nequi-port=${serverPort}`]
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  const panelUrl = `http://127.0.0.1:${serverPort}/panel`;
  win.loadURL(panelUrl);
}

ipcMain.on('nequi:notify', (_ev, payload) => {
  try {
      if (Notification.isSupported()) {
        new Notification({
          title: (payload && payload.title) || 'Panel Nequi',
          body: (payload && payload.body) || '',
          icon: resolveAppIcon()
        }).show();
    }
  } catch {}
});

app.whenReady().then(async () => {
  const bundleDir = resolveBundleDir();
  try {
    await startEmbeddedServer(bundleDir);
  } catch (err) {
    console.error('[desktop] Error iniciando servidor local:', err);
  }
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', async () => {
  if (localServer) {
    try { await localServer.close(); } catch {}
    localServer = null;
  }
  if (process.platform !== 'darwin') app.quit();
});
