'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const portArg = process.argv.find(a => a.startsWith('--nequi-port='));
const port = portArg ? portArg.split('=')[1] : '4173';

contextBridge.exposeInMainWorld('nequiDesktop', {
  isDesktop: true,
  defaultServer: `http://127.0.0.1:${port}`,
  notify(title, body) {
    ipcRenderer.send('nequi:notify', { title: String(title || ''), body: String(body || '') });
  }
});
