import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, '..');
const rootDir = path.resolve(mobileDir, '..');
const wwwDir = path.join(mobileDir, 'www');

// Solo archivos de la aplicación para teléfono (excluye explícitamente panel.html, panel.js y herramientas de computador)
const PHONE_FILES = [
  'index.html',
  'binance.html',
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

fs.rmSync(wwwDir, { recursive: true, force: true });
fs.mkdirSync(wwwDir, { recursive: true });

let copied = 0;
for (const rel of PHONE_FILES) {
  const src = path.join(rootDir, rel);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(wwwDir, rel));
    copied++;
  }
}
const demoDir = path.join(rootDir, 'demo');
if (fs.existsSync(demoDir)) {
  fs.mkdirSync(path.join(wwwDir, 'demo'), { recursive: true });
  for (const name of fs.readdirSync(demoDir)) {
    if (name.endsWith('.test.mjs')) continue;
    fs.copyFileSync(path.join(demoDir, name), path.join(wwwDir, 'demo', name));
    copied++;
  }
}

console.log(`[mobile/sync-web] ${copied} archivos de teléfono copiados a ${wwwDir} (sin panel de computador).`);
