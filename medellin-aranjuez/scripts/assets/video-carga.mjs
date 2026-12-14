// Video de la pantalla de carga: graba el fondo del menú principal (las cinco
// tomas de MENU_SHOTS con la ciudad viva) cuadro por cuadro y lo deja en
// public/carga/menu.webm (VP9), public/carga/menu.mp4 (H.264, para Safari
// viejo), public/carga/menu.webp (el primer cuadro, se ve mientras baja el
// video) y public/carga/menu.json (cortes y tomas, para el nombre del lugar
// y el fundido de cada corte).
//
// Reproducible: `npm run build && node scripts/assets/video-carga.mjs`.
// Necesita Chromium de Playwright (PW_CHROMIUM o `npx playwright install
// chromium`) y ffmpeg. Se dibuja por software (SwiftShader) salvo con
// PW_GPU=1; como cada cuadro avanza un tiempo fijo, el video sale fluido
// aunque dibujar cada cuadro tome segundos.
//
// Opciones (variables de entorno): CARGA_FPS (24), CARGA_ANCHO x CARGA_ALTO
// (1280×720), CARGA_SEGUNDOS (la vuelta completa: 5 tomas × 11 s).

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist');
const CACHE = path.join(ROOT, '.cache/carga');
const FRAMES = path.join(CACHE, 'cuadros');
const OUT = path.join(ROOT, 'public/carga');

const FPS = Number(process.env.CARGA_FPS ?? 24);
const ANCHO = Number(process.env.CARGA_ANCHO ?? 1280);
const ALTO = Number(process.env.CARGA_ALTO ?? 720);
const TOMA = 11; // segundos por toma (Game.updateMenuCamera)
const TOMAS = 5; // MENU_SHOTS.length
const SEGUNDOS = Number(process.env.CARGA_SEGUNDOS ?? TOMA * TOMAS);
const N = Math.round(SEGUNDOS * FPS);

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };

function servidor() {
  const srv = http.createServer((q, s) => {
    let u = decodeURIComponent(q.url.split('?')[0]);
    if (u.endsWith('/')) u += 'index.html';
    const f = path.join(DIST, u);
    if (!f.startsWith(DIST) || !fs.existsSync(f) || !fs.statSync(f).isFile()) {
      s.statusCode = 404;
      return s.end();
    }
    s.setHeader('content-type', TIPOS[path.extname(f)] ?? 'application/octet-stream');
    s.end(fs.readFileSync(f));
  });
  return new Promise((res) => srv.listen(0, () => res(srv)));
}

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' });
}

async function grabar() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('Falta dist/: corre `npm run build` primero.');
  const { chromium } = await import('@playwright/test');
  const gpu = process.env.PW_GPU === '1';
  const browser = await chromium.launch({
    executablePath: process.env.PW_CHROMIUM || undefined,
    args: gpu ? ['--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const srv = await servidor();
  try {
    const page = await browser.newPage({ viewport: { width: ANCHO, height: ALTO }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.error('página:', e.message));
    // Sin service worker: cada corrida baja el build tal cual.
    await page.route('**/sw.js', (r) => r.fulfill({ status: 404, body: '' }));
    await page.goto(`http://localhost:${srv.address().port}/?quality=alta`);
    console.log('Cargando la ciudad…');
    await page.waitForFunction(() => window.__gameInstance?.state === 'menu', null, { timeout: 30 * 60 * 1000, polling: 1000 });
    // El bucle del juego se para y los cuadros se dibujan a mano: cada uno
    // avanza exactamente 1/FPS s (la resolución y la calidad quedan fijas).
    await page.evaluate(() => {
      const g = window.__gameInstance;
      cancelAnimationFrame(g.raf);
      g._loop = () => {};
      g._adaptResolution = () => {};
      g._watchQuality = () => {};
      g.renderer.setPixelRatio(1);
      g.onResize?.();
      g.menuT = 0;
      g._menuShot = -1;
      g.last = 0;
      window.__t = 0;
      window.__lienzo = g.renderer.domElement;
    });
    fs.rmSync(FRAMES, { recursive: true, force: true });
    fs.mkdirSync(FRAMES, { recursive: true });
    const paso = 1000 / FPS;
    const t0 = Date.now();
    for (let i = 0; i < N; i++) {
      const url = await page.evaluate((ms) => {
        const g = window.__gameInstance;
        window.__t += ms;
        g.frame(window.__t);
        return window.__lienzo.toDataURL('image/png');
      }, paso);
      fs.writeFileSync(path.join(FRAMES, `${String(i).padStart(5, '0')}.png`), Buffer.from(url.split(',')[1], 'base64'));
      if (i % FPS === 0) {
        const s = (Date.now() - t0) / 1000;
        console.log(`cuadro ${i}/${N} · ${s.toFixed(0)} s · ${((s / (i + 1)) * (N - i - 1) / 60).toFixed(1)} min restantes`);
      }
    }
    const tam = await page.evaluate(() => [window.__lienzo.width, window.__lienzo.height]);
    console.log('lienzo', tam.join('×'));
  } finally {
    await browser.close();
    srv.close();
  }
}

function codificar() {
  fs.mkdirSync(OUT, { recursive: true });
  const entrada = ['-framerate', String(FPS), '-i', path.join(FRAMES, '%05d.png')];
  const escala = ['-vf', `scale=${ANCHO}:${ALTO}:flags=lanczos,format=yuv420p`];
  // VP9 en dos pasadas (~0,7 Mb/s): Chrome, Firefox, Edge, Safari 14.1+.
  const log = path.join(CACHE, 'vp9');
  const vp9 = ['-c:v', 'libvpx-vp9', '-b:v', '700k', '-row-mt', '1', '-tile-columns', '2', '-g', String(FPS * 4), '-an', '-passlogfile', log];
  ffmpeg([...entrada, ...escala, ...vp9, '-pass', '1', '-deadline', 'good', '-cpu-used', '4', '-f', 'webm', '/dev/null']);
  ffmpeg([...entrada, ...escala, ...vp9, '-pass', '2', '-deadline', 'good', '-cpu-used', '1', path.join(OUT, 'menu.webm')]);
  // H.264 para los Safari sin VP9.
  ffmpeg([...entrada, ...escala, '-c:v', 'libx264', '-preset', 'slow', '-crf', '28', '-maxrate', '1000k', '-bufsize', '2000k', '-g', String(FPS * 4), '-movflags', '+faststart', '-an', path.join(OUT, 'menu.mp4')]);
  // Primer cuadro: se ve apenas abre la página, mientras baja el video.
  ffmpeg(['-i', path.join(FRAMES, '00000.png'), '-vf', `scale=${ANCHO}:${ALTO}`, '-quality', '78', path.join(OUT, 'menu.webp')]);
  const cortes = Array.from({ length: Math.floor(SEGUNDOS / TOMA) + 1 }, (_, i) => i * TOMA);
  const tomas = cortes.slice(0, -1).map((_, i) => i % TOMAS);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(OUT, 'menu.json'), `${JSON.stringify({ version: pkg.version, fps: FPS, ancho: ANCHO, alto: ALTO, cortes, tomas })}\n`);
  for (const f of ['menu.webm', 'menu.mp4', 'menu.webp', 'menu.json']) console.log(f, `${(fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0)} KB`);
}

if (!process.argv.includes('--solo-codificar')) await grabar();
codificar();
