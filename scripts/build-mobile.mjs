#!/usr/bin/env node
/**
 * Build an 100% offline-capable mobile web bundle in dist-mobile/ for Capacitor Android.
 * - Rebuilds index.html from src/ via python3 build.py
 * - Copies static game assets (atlas/, icons/, manifest.webmanifest, privacy-policy.html)
 * - Copies Three.js + addons and PixiJS from node_modules/ into dist-mobile/vendor/
 * - Rewrites the importmap in dist-mobile/index.html to local ./vendor/ paths
 * - Downloads Pixelify Sans & Chakra Petch woff2 fonts into dist-mobile/vendor/fonts/
 *   and rewrites Google Fonts links to a local fonts.css (falling back cleanly if offline)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist-mobile');
const VENDOR = path.join(DIST, 'vendor');

const GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Pixelify+Sans:wght@500;700&family=Chakra+Petch:wght@400;500;600;700&display=swap';

function copyFileEnsure(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

async function bundleFonts() {
  const fontsDir = path.join(VENDOR, 'fonts');
  fs.mkdirSync(fontsDir, { recursive: true });
  const cssOutPath = path.join(fontsDir, 'fonts.css');

  try {
    // Request woff2 CSS by sending a modern Chromium User-Agent
    const res = await fetch(GOOGLE_FONTS_URL, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let css = await res.text();

    const urlRegex = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g;
    const urls = [...new Set([...css.matchAll(urlRegex)].map((m) => m[1]))];
    if (urls.length === 0) throw new Error('No font URLs found in Google Fonts CSS');

    let downloaded = 0;
    for (let i = 0; i < urls.length; i++) {
      const fontUrl = urls[i];
      const extMatch = fontUrl.match(/\.(woff2|woff|ttf)(?:$|\?)/i);
      const ext = extMatch ? extMatch[1].toLowerCase() : 'woff2';
      const fileName = `font-${String(i).padStart(2, '0')}.${ext}`;
      const fontRes = await fetch(fontUrl, { signal: AbortSignal.timeout(15000) });
      if (!fontRes.ok) throw new Error(`Failed to fetch ${fontUrl}: HTTP ${fontRes.status}`);
      const buf = Buffer.from(await fontRes.arrayBuffer());
      fs.writeFileSync(path.join(fontsDir, fileName), buf);
      css = css.replaceAll(fontUrl, `./${fileName}`);
      downloaded++;
    }

    fs.writeFileSync(cssOutPath, css, 'utf8');
    console.log(`[build-mobile] Bundled ${downloaded} local font files into vendor/fonts/`);
    return true;
  } catch (err) {
    console.warn(`[build-mobile] Could not fetch Google Fonts (${err.message}); using system font fallback.`);
    fs.writeFileSync(
      cssOutPath,
      '/* Offline fallback: Pixelify Sans / Chakra Petch unavailable at build time */\n',
      'utf8'
    );
    return false;
  }
}

async function main() {
  console.log('[build-mobile] Running python3 build.py...');
  execFileSync('python3', ['build.py'], { cwd: ROOT, stdio: 'inherit' });

  // Clean and recreate dist-mobile/
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  // Copy static assets
  copyDirRecursive(path.join(ROOT, 'atlas'), path.join(DIST, 'atlas'));
  copyDirRecursive(path.join(ROOT, 'icons'), path.join(DIST, 'icons'));

  for (const optionalFile of [
    'manifest.webmanifest',
    'privacy-policy.html',
    'art/aaa_key_art.webp',
    'art/aaa_emblem.webp',
  ]) {
    const src = path.join(ROOT, optionalFile);
    if (fs.existsSync(src)) {
      copyFileEnsure(src, path.join(DIST, optionalFile));
    }
  }

  // Bundle Three.js core + required addons from node_modules
  const threeFiles = [
    ['three/build/three.module.js', 'three/build/three.module.js'],
    ['three/build/three.core.js', 'three/build/three.core.js', true], // optional (Three >= 0.171)
    ['three/examples/jsm/postprocessing/UnrealBloomPass.js', 'three/examples/jsm/postprocessing/UnrealBloomPass.js'],
    ['three/examples/jsm/postprocessing/Pass.js', 'three/examples/jsm/postprocessing/Pass.js'],
    ['three/examples/jsm/shaders/LuminosityHighPassShader.js', 'three/examples/jsm/shaders/LuminosityHighPassShader.js'],
    ['three/examples/jsm/shaders/CopyShader.js', 'three/examples/jsm/shaders/CopyShader.js'],
    ['three/examples/jsm/geometries/RoundedBoxGeometry.js', 'three/examples/jsm/geometries/RoundedBoxGeometry.js'],
  ];

  for (const [relSrc, relDest, optional] of threeFiles) {
    const src = path.join(ROOT, 'node_modules', relSrc);
    if (!fs.existsSync(src)) {
      if (optional) continue;
      throw new Error(`Missing required vendor file: ${src}`);
    }
    copyFileEnsure(src, path.join(VENDOR, relDest));
  }

  // Bundle PixiJS from node_modules
  const pixiSrc = path.join(ROOT, 'node_modules', 'pixi.js', 'dist', 'pixi.min.mjs');
  if (!fs.existsSync(pixiSrc)) {
    throw new Error(`Missing required vendor file: ${pixiSrc}`);
  }
  copyFileEnsure(pixiSrc, path.join(VENDOR, 'pixi', 'pixi.min.mjs'));

  // Bundle Google Fonts locally (with graceful offline fallback)
  await bundleFonts();

  // Rewrite dist-mobile/index.html for 100% offline execution
  let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  // 1. Replace external Google Fonts preconnect + stylesheet links with local vendor/fonts/fonts.css
  html = html.replace(/<link\s+rel="preconnect"\s+href="https:\/\/fonts\.googleapis\.com"[^>]*>\s*/gi, '');
  html = html.replace(/<link\s+rel="preconnect"\s+href="https:\/\/fonts\.gstatic\.com"[^>]*>\s*/gi, '');
  html = html.replace(
    /<link\s+rel="stylesheet"\s+href="https:\/\/fonts\.googleapis\.com\/css2[^"]*"[^>]*>/i,
    '<link rel="stylesheet" href="./vendor/fonts/fonts.css">'
  );

  // 2. Rewrite <script type="importmap"> to local ./vendor/ paths
  const localImportMap = JSON.stringify({
    imports: {
      three: './vendor/three/build/three.module.js',
      'three/addons/': './vendor/three/examples/jsm/',
      'pixi.js': './vendor/pixi/pixi.min.mjs',
    },
  });

  const importMapRe = /<script\s+type="importmap">[\s\S]*?<\/script>/i;
  if (!importMapRe.test(html)) {
    throw new Error('Could not find <script type="importmap"> in index.html');
  }
  html = html.replace(importMapRe, `<script type="importmap">${localImportMap}</script>`);

  // Verify zero remaining CDN references in HTML head/importmap
  if (html.includes('cdn.jsdelivr.net') || html.includes('fonts.googleapis.com')) {
    console.warn('[build-mobile] Warning: external CDN URL still present in dist-mobile/index.html');
  }

  fs.writeFileSync(path.join(DIST, 'index.html'), html, 'utf8');
  console.log('[build-mobile] Built offline mobile bundle in dist-mobile/ successfully.');
}

main().catch((err) => {
  console.error('[build-mobile] Build failed:', err);
  process.exit(1);
});
