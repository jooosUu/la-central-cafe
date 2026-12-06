// Graba escena.html (--corto: intro/outro de 3 s, --anuncio: anuncio de 13 s) cuadro por cuadro con Edge headless (Chrome DevTools Protocol) y arma el MP4 con ffmpeg.
//   node herramientas/reel/render.mjs [salida.mp4]
// No necesita dependencias: usa el WebSocket de Node y el Edge que ya trae Windows.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const PRUEBA = process.argv.includes('--prueba');
const CORTO = process.argv.includes('--corto');   // intro/outro de 3 s
const ANUNCIO = process.argv.includes('--anuncio'); // anuncio de 13 s con precios
const SALIDA = resolve(process.argv.slice(2).find(a => !a.startsWith('--')) || join(AQUI, '..', '..', 'redes', CORTO ? 'la-central-intro.mp4' : ANUNCIO ? 'la-central-anuncio.mp4' : 'la-central-cafe-a-parrilla.mp4'));
const FPS = 30, DURACION = CORTO ? 3 : ANUNCIO ? 13 : 10, W = 1080, H = 1920, PUERTO = 9333;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const perfil = mkdtempSync(join(tmpdir(), 'reel-edge-'));
const cuadros = mkdtempSync(join(tmpdir(), 'reel-cuadros-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PUERTO}`, `--user-data-dir=${perfil}`,
  '--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=1', '--no-first-run',
  `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });

const espera = ms => new Promise(r => setTimeout(r, ms));
let destino;
for (let i = 0; i < 50 && !destino; i++) {
  try { destino = (await (await fetch(`http://127.0.0.1:${PUERTO}/json`)).json()).find(d => d.type === 'page'); } catch { await espera(200); }
}
if (!destino) throw new Error('Edge no abrió el puerto de depuración');

const ws = new WebSocket(destino.webSocketDebuggerUrl);
await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
let id = 0; const pendientes = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pendientes.has(m.id)) { pendientes.get(m.id)(m); pendientes.delete(m.id); } };
const cdp = (method, params = {}) => new Promise((ok, mal) => {
  const n = ++id;
  const reloj = setTimeout(() => { pendientes.delete(n); mal(new Error(method + ': sin respuesta')); }, 15000);
  pendientes.set(n, m => { clearTimeout(reloj); m.error ? mal(new Error(method + ': ' + m.error.message)) : ok(m.result); });
  ws.send(JSON.stringify({ id: n, method, params }));
});
// si un cuadro se traba, se reintenta (hasta 3 veces)
const reintentar = async fn => { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (i >= 2) throw e; await espera(300); } } };
const evaluar = async expr => {
  const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

try {
  await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.enable');
  await cdp('Page.navigate', { url: pathToFileURL(join(AQUI, 'escena.html')).href + (CORTO ? '#corto' : ANUNCIO ? '#anuncio' : '') });
  for (let i = 0; i < 50; i++) { try { if (await evaluate()) break; } catch {} await espera(200); }
  async function evaluate() { return evaluar('window.listo'); }

  const tiempos = PRUEBA ? (ANUNCIO ? [1, 2.5, 3.9, 5.5, 7.5, 9.2, 10.5, 12.5] : CORTO ? [.2, .5, .9, 1.2, 1.5, 1.9, 2.3, 2.9] : [0.6, 2, 3.7, 4.1, 4.6, 5.2, 6.5, 9.5]) : Array.from({ length: FPS * DURACION }, (_, f) => f / FPS);
  const total = tiempos.length;
  for (let f = 0; f < total; f++) {
    const { data } = await reintentar(async () => {
      await evaluar(`cuadro(${tiempos[f]}); new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 120); })`);
      return cdp('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 } });
    });
    writeFileSync(join(cuadros, `c${String(f).padStart(4, '0')}.png`), Buffer.from(data, 'base64'));
    if (f % 30 === 0) process.stdout.write(`cuadro ${f}/${total}\n`);
  }
} finally {
  ws.close(); edge.kill();
}

if (PRUEBA) { console.log('prueba en', cuadros); process.exit(0); }
mkdirSync(dirname(SALIDA), { recursive: true });
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(cuadros, 'c%04d.png'),
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'slow', '-movflags', '+faststart', SALIDA], { stdio: 'inherit' });
console.log('listo:', SALIDA);
await espera(500);
try { rmSync(perfil, { recursive: true, force: true }); } catch {}
console.log('cuadros en', cuadros);
