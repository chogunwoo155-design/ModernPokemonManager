// Sirve los archivos del juego desde su paquete original (solo lectura) y, encima, los módulos adaptados de una carpeta (cliente/ o cliente-solo/).
import fs from 'node:fs';
import path from 'node:path';

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', webmanifest: 'application/manifest+json', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', png: 'image/png', gif: 'image/gif', jpg: 'image/jpeg', webp: 'image/webp', ico: 'image/x-icon', ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', woff2: 'font/woff2' };
// connect-src 'self': la partida compartida no habla con los servicios en línea del juego (cuenta, ranking, chat).
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// solo: los modos para uno ejecutan el simulador en el propio navegador, así que necesitan un worker.
export function openGame(archive, patchedDir, solo = false) {
  const csp = solo ? CSP.replace("worker-src 'none'", "worker-src 'self'") : CSP;
  let fd = null, base = 0, tree = null;
  try {
    fd = fs.openSync(archive, 'r');
    const head = Buffer.alloc(16); fs.readSync(fd, head, 0, 16, 0);
    const json = Buffer.alloc(head.readUInt32LE(12)); fs.readSync(fd, json, 0, json.length, 16);
    base = 8 + head.readUInt32LE(4); tree = JSON.parse(json.toString('utf8')).files.dist;
  } catch (e) { console.error('No se encuentra el paquete del juego; solo funcionará la página de sala.', e.message); }
  const patched = new Map(fs.existsSync(patchedDir) ? fs.readdirSync(patchedDir).map((f) => [['index.html', 'liga.js', 'solo.js'].includes(f) ? f : 'assets/' + f, fs.readFileSync(path.join(patchedDir, f))]) : []);
  const find = (p) => { let n = tree; for (const part of p.split('/')) { if (!n?.files || !Object.hasOwn(n.files, part)) return null; n = n.files[part]; } return n && !n.files && !n.unpacked && !n.link ? n : null; };
  const read = (f) => new Promise((ok, ko) => { if (!f.size) return ok(Buffer.alloc(0)); fs.read(fd, Buffer.alloc(f.size), 0, f.size, base + Number(f.offset), (e, n, b) => e || n !== f.size ? ko(e ?? Error('lectura incompleta')) : ok(b)); });
  return {
    ready: !!tree && patched.has('index.html'),
    async serve(url, res) {
      let p; try { p = decodeURIComponent(url) || 'index.html'; } catch { return false; }
      const own = patched.get(p), f = own ? null : tree && find(p), type = TYPES[p.split('.').pop()];
      if (!type || !own && !f || p === 'pack-sw.js') return false;
      const data = own ?? await read(f);
      res.writeHead(200, { 'content-type': type, 'content-length': data.length, 'cache-control': own ? 'no-cache' : 'private, max-age=86400', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...type.startsWith('text/html') ? { 'content-security-policy': csp } : {} });
      res.end(data);
      return true;
    },
  };
}
