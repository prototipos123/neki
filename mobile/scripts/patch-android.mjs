import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.resolve(__dirname, '..', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');

if (!fs.existsSync(manifestPath)) {
  console.log('[mobile/patch-android] AndroidManifest.xml aún no existe; omitiendo parche.');
  process.exit(0);
}

let xml = fs.readFileSync(manifestPath, 'utf8');

const permissions = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.REQUEST_INSTALL_PACKAGES'
];

for (const perm of permissions) {
  if (!xml.includes(perm)) {
    xml = xml.replace(
      '<application',
      `    <uses-permission android:name="${perm}" />\n    <application`
    );
  }
}

if (!xml.includes('android:usesCleartextTraffic')) {
  xml = xml.replace('<application', '<application android:usesCleartextTraffic="true"');
}

if (!xml.includes('android:screenOrientation')) {
  xml = xml.replace(
    'android:name=".MainActivity"',
    'android:name=".MainActivity"\n            android:screenOrientation="portrait"'
  );
}

// Excluir explícitamente pantallas de escritorio/tablet grande si se distribuye solo para teléfonos
if (!xml.includes('<supports-screens')) {
  xml = xml.replace(
    '<application',
    '    <supports-screens android:smallScreens="true" android:normalScreens="true" android:largeScreens="true" android:xlargeScreens="false" />\n    <application'
  );
}

if (!xml.includes('.AvisoReceiver')) {
  xml = xml.replace(
    '</application>',
    '        <receiver android:name=".AvisoReceiver" android:exported="false" />\n    </application>'
  );
}

if (!xml.includes('com.nequi.ryancastro.fileprovider')) {
  xml = xml.replace(
    '</application>',
    `        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="com.nequi.ryancastro.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/file_paths" />
        </provider>
    </application>`
  );
}

fs.writeFileSync(manifestPath, xml, 'utf8');

const resDir = path.resolve(__dirname, '..', 'android', 'app', 'src', 'main', 'res');
const iconsDir = path.resolve(__dirname, '..', 'icons');
if (fs.existsSync(iconsDir) && fs.existsSync(resDir)) {
  for (const folder of fs.readdirSync(iconsDir)) {
    const srcDir = path.join(iconsDir, folder);
    if (!fs.statSync(srcDir).isDirectory()) continue;
    const destDir = path.join(resDir, folder);
    fs.mkdirSync(destDir, { recursive: true });
    for (const file of fs.readdirSync(srcDir)) {
      fs.copyFileSync(path.join(srcDir, file), path.join(destDir, file));
    }
  }
  const valuesDir = path.join(resDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FFFFFF</color>
</resources>
`
  );
  console.log('[mobile/patch-android] Ícono del navegador aplicado al lanzador de Android.');
}

const activityPath = path.resolve(
  __dirname,
  '..',
  'android',
  'app',
  'src',
  'main',
  'java',
  'com',
  'nequi',
  'ryancastro',
  'MainActivity.java'
);
if (fs.existsSync(activityPath)) {
  fs.writeFileSync(
    activityPath,
    `package com.nequi.ryancastro;

import android.Manifest;
import android.os.Build;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AvisosNativosPlugin.class);
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissions(new String[]{ Manifest.permission.POST_NOTIFICATIONS }, 1001);
        }
    }
}
`
  );
  console.log('[mobile/patch-android] El celular pide permiso de notificaciones al abrir la app.');
}

function copyTree(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyTree(from, to);
    else fs.copyFileSync(from, to);
  }
}

const nativeDir = path.resolve(__dirname, '..', 'native');
const javaDir = path.resolve(__dirname, '..', 'android', 'app', 'src', 'main', 'java');
copyTree(path.join(nativeDir, 'java'), javaDir);
copyTree(path.join(nativeDir, 'res'), resDir);

const gradlePath = path.resolve(__dirname, '..', 'android', 'app', 'build.gradle');
if (fs.existsSync(gradlePath)) {
  let gradle = fs.readFileSync(gradlePath, 'utf8');
  const versionCode = Number(process.env.GITHUB_RUN_NUMBER || process.env.APP_VERSION_CODE || 1);
  const versionName = process.env.APP_VER || `1.0.${versionCode}`;
  const storeFile = path.resolve(__dirname, '..', 'signing', 'nequi-release.keystore').replace(/\\/g, '/');
  if (!gradle.includes('signingConfigs.nequi') && !gradle.includes('signingConfig signingConfigs.nequi')) {
    gradle = gradle.replace(
      /android\s*\{/,
      `android {
    signingConfigs {
        nequi {
            storeFile file(${JSON.stringify(storeFile)})
            storePassword "nequi-update-keystore"
            keyAlias "nequi"
            keyPassword "nequi-update-keystore"
        }
    }`
    );
    gradle = gradle.replace(
      /buildTypes\s*\{/,
      `buildTypes {
        debug {
            signingConfig signingConfigs.nequi
        }`
    );
  }
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);
  fs.writeFileSync(gradlePath, gradle, 'utf8');
  console.log(`[mobile/patch-android] APK firmado de forma estable, versionCode ${versionCode}.`);
}

console.log('[mobile/patch-android] AndroidManifest.xml actualizado para teléfono.');
