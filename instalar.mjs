// Prepara el juego modificado a partir de TU copia del juego original (versión 0.2.18). No la modifica.
// Uso: node instalar.mjs [ruta de app_src, o de la carpeta donde está el juego]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SHA = 'c3b26996f363c6684ab18ea2fc0a5721e39c62d41d31d08d5fc2ff7c4b13a364';
const salir = (m) => { console.error('\n' + m); process.exit(1); };
let esbuild;
try { esbuild = await import('esbuild'); } catch { salir('Falta un paso: ejecuta antes "npm install" en esta carpeta.'); }

// ---- Encontrar app_src, el paquete del juego ----
const dentro = (d) => [d, path.join(d, 'app_src'), path.join(d, 'resources', 'app_src')].find((f) => fs.statSync(f, { throwIfNoEntry: false })?.isFile());
function buscar() {
  const bases = [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'), process.env.ProgramFiles, os.tmpdir()]; // el portátil se descomprime en la carpeta temporal mientras está abierto
  for (const b of bases) {
    if (!b) continue;
    let sub = []; try { sub = fs.readdirSync(b); } catch { /* no existe */ }
    for (const s of sub) { const f = path.join(b, s, 'resources', 'app_src'); if (fs.existsSync(f)) return f; }
  }
}
const destino = path.join(here, 'resources', 'app_src');
const origen = process.argv[2] ? dentro(path.resolve(process.argv[2])) : fs.existsSync(destino) ? destino : buscar();
if (!origen) salir('No encuentro el juego original. Instálalo con el archivo "setup", o abre el portátil y déjalo abierto, y repite. También puedes indicar la ruta: node instalar.mjs "C:\\ruta\\del\\juego"');
console.log('Juego original:', origen);

const huella = createHash('sha256');
for await (const c of fs.createReadStream(origen)) huella.update(c);
if (huella.digest('hex') !== SHA) salir('Este juego no es la versión 0.2.18 (v0.2.2g), la única compatible con esta modificación.');

// ---- Sacar el código y darle formato, para poder aplicarle los cambios ----
const fd = fs.openSync(origen, 'r'), head = Buffer.alloc(16); fs.readSync(fd, head, 0, 16, 0);
const json = Buffer.alloc(head.readUInt32LE(12)); fs.readSync(fd, json, 0, json.length, 16);
const base = 8 + head.readUInt32LE(4), dist = JSON.parse(json.toString('utf8')).files.dist.files, out = path.join(here, 'codigo-legible', 'dist');
const leer = (f) => { const b = Buffer.alloc(f.size); fs.readSync(fd, b, 0, f.size, base + Number(f.offset)); return b.toString('utf8'); };
fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), leer(dist['index.html']));
console.log('Preparando el código…');
for (const [name, f] of Object.entries(dist.assets.files)) if (name.endsWith('.js') && !f.files) {
  fs.writeFileSync(path.join(out, 'assets', name), esbuild.transformSync(leer(f), { loader: 'js', charset: 'utf8', minify: false, target: 'esnext', legalComments: 'inline', logLevel: 'silent' }).code);
}
fs.closeSync(fd);

// ---- Copiar el paquete (el servidor lo necesita para imágenes y sonidos) y aplicar los cambios ----
if (path.resolve(origen) !== destino) { console.log('Copiando imágenes y sonidos (660 MB)…'); fs.mkdirSync(path.dirname(destino), { recursive: true }); fs.copyFileSync(origen, destino); }
for (const s of ['aplicar-parche.mjs', 'aplicar-parche-cliente.mjs']) execFileSync(process.execPath, [path.join(here, 'multijugador', s)], { stdio: 'inherit' });
console.log('\nListo. Para jugar:\n  node multijugador/servidor.mjs\ny abre http://localhost:8787 en el navegador.');
