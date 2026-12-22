import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const rootDir = path.resolve(desktopDir, '..');
const bundleDir = path.join(desktopDir, 'app-bundle');

const WEB_FILES = [
  'index.html',
  'panel.html',
  'panel.js',
  'enlace-internet.js',
  'acceso-remoto.js',
  'actualizaciones.js',
  'avisos-sistema.js',
  'notificaciones.js',
  'conexion-pruebas.js',
  'sw.js',
  'manifest.webmanifest',
  'version.json',
  'receipt-city.webp',
  'favicon-64.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png'
];

fs.rmSync(bundleDir, { recursive: true, force: true });
fs.mkdirSync(path.join(bundleDir, 'avisos'), { recursive: true });

let copied = 0;
for (const rel of WEB_FILES) {
  const src = path.join(rootDir, rel);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(bundleDir, rel));
    copied++;
  }
}

const serverSrc = path.join(rootDir, 'avisos', 'server.mjs');
if (fs.existsSync(serverSrc)) {
  fs.copyFileSync(serverSrc, path.join(bundleDir, 'avisos', 'server.mjs'));
  copied++;
}

console.log(`[desktop/prepare-assets] ${copied} archivos empaquetados en ${bundleDir}.`);
