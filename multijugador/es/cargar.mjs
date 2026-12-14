// Lee los diccionarios es/*.txt y los comprueba contra los textos ingleses del juego.
// Formato: [sección] y luego "id: texto". \n = salto de línea. Plurales: "uno || varios". # = comentario.
// Uso suelto: node es/cargar.mjs   → dice cuánto hay traducido y qué falla.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));

export function cargar() {
  const textos = {}, nombres = {}, fallos = [];
  for (const f of fs.readdirSync(here).filter((f) => f.endsWith('.txt')).sort()) {
    let ns = null;
    fs.readFileSync(path.join(here, f), 'utf8').split(/\r?\n/).forEach((l, i) => {
      const at = `${f}:${i + 1}`, s = /^\[([\w.]+)\]\s*$/.exec(l), e = /^([\w.-]+): ?(.*)$/.exec(l);
      if (!l.trim() || l.startsWith('#')) return;
      if (s) { ns = s[1]; return; }
      if (!e || !ns) { fallos.push(`${at} línea que no entiendo: ${l.slice(0, 60)}`); return; }
      const v = e[2].replace(/\\n/g, '\n'), n = /^nombres\.(\w+)$/.exec(ns);
      const to = n ? (nombres[n[1]] ??= {}) : textos, key = n ? e[1] : `${ns}.${e[1]}`;
      if (key in to) fallos.push(`${at} repetido: ${key}`);
      to[key] = v;
    });
  }
  return { textos, nombres, fallos };
}

// Saca del propio juego el catálogo original { "sección.id": texto | {one, other} }.
export function original() {
  const t = fs.readFileSync(path.join(here, '../../codigo-legible/dist/assets/sim.worker-DwMk4K09.js'), 'utf8');
  const a = t.indexOf('function M(e19) {\n  return e19;\n}\nvar ate = M('), z = t.indexOf('\nconst zte = {'), b = z + 1 + t.slice(z + 1).search(/\n(?:const|let|var|function|class) /);
  if (a < 0 || z < a || b <= z) throw Error('No encuentro el catálogo de textos del juego');
  const cat = new Function(t.slice(a, b) + ';\nreturn zte;')(), out = {};
  for (const [ns, o] of Object.entries(cat)) for (const [id, v] of Object.entries(o)) if (v?.en !== undefined) out[`${ns}.${id}`] = v.en;
  return out;
}

const vars = (s) => [...new Set([...s.matchAll(/\{(\w+)(?:\|[^{}]*)?\}/g)].map((m) => m[1]))].sort().join();
const filtros = (s) => [...new Set([...s.matchAll(/\{(\w+\|(?:num|money))[^{}]*\}/g)].map((m) => m[1]))].sort().join();

// Devuelve el diccionario listo para el juego. Un texto mal escrito se queda en inglés y se avisa.
export function diccionario() {
  const { textos, nombres, fallos } = cargar(), en = original(), es = {};
  for (const [k, v] of Object.entries(textos)) {
    const o = en[k];
    if (o === undefined) { fallos.push(`no existe en el juego: ${k}`); continue; }
    const plural = typeof o !== 'string', p = v.split(' || ');
    if (p.length !== (plural ? 2 : 1)) { fallos.push(`${plural ? 'falta' : 'sobra'} el plural: ${k}`); continue; }
    const pares = plural ? [[o.one, p[0]], [o.other, p[1]]] : [[o, v]];
    const mal = pares.find(([a, b]) => (vars(a) !== vars(b) && !(plural && a === o.one && vars(a.replace('{count}', '')) === vars(b))) || filtros(a) !== filtros(b));
    if (mal) { fallos.push(`variables distintas: ${k} (${vars(mal[0])} / ${vars(mal[1])})`); continue; }
    es[k] = plural ? { one: p[0], other: p[1] } : v;
  }
  return { es, nombres, fallos, total: Object.keys(en).length, en };
}

// Sin español: node aplicar-parche.mjs --en  y  node aplicar-parche-cliente.mjs --en
export const activo = !process.argv.includes('--en');
export function avisar({ es, total, fallos }) {
  for (const f of fallos) console.log('AVISO, se queda en inglés:', f);
  console.log(activo ? `Español: ${Object.keys(es).length} de ${total} textos; el resto, en inglés.` : 'Sin traducir (--en).');
}
// Frases sueltas (es/frases/*.txt): "frase inglesa => frase española". Cambia los textos en inglés de un fichero del juego.
export function frases(file, t) {
  const dic = new Map(), usadas = new Set(), dir = path.join(here, 'frases', file);
  fs.readFileSync(dir, 'utf8').split(/\r?\n/).forEach((l, i) => {
    if (!l.trim() || l.startsWith('#')) return;
    const [a, b, otro] = l.split(' => '), filtro = (s) => [...s.matchAll(/\{(\w+\|money)\}/g)].map((m) => m[1]).sort().join();
    if (!b || otro !== undefined) console.log(`AVISO, frases/${file}:${i + 1} línea que no entiendo: ${l.slice(0, 60)}`);
    else if (vars(a) !== vars(b) || filtro(a) !== filtro(b)) console.log(`AVISO, frases/${file}:${i + 1} variables distintas: ${l.slice(0, 60)}`);
    else dic.set(a, b);
  });
  t = t.replace(/\ben: (`(?:[^`\\$]|\\.)*`)/g, (todo, lit) => {
    const en = (0, eval)(lit), es = dic.get(en);
    if (es === undefined) return todo;
    usadas.add(en);
    return 'en: ' + JSON.stringify(es);
  });
  // Los mismos textos, cuando el juego los trae dentro de JSON.parse(`…`).
  const cambia = (o) => { for (const k in o) { if (k === 'en' && dic.has(o[k])) { usadas.add(o[k]); o[k] = dic.get(o[k]); } else if (o[k] && typeof o[k] === 'object') cambia(o[k]); } };
  t = t.replace(/JSON\.parse\((`(?:[^`\\$]|\\.)*`)\)/g, (todo, lit) => {
    const antes = usadas.size, o = JSON.parse((0, eval)(lit));
    cambia(o);
    return usadas.size === antes ? todo : `JSON.parse(${JSON.stringify(JSON.stringify(o))})`;
  });
  for (const a of dic.keys()) if (!usadas.has(a)) console.log(`AVISO, frases/${file}: no está en el juego: ${a.slice(0, 60)}`);
  return t;
}
// Las frases de los agentes dicen siempre "{years} temporadas" y "{days} días": arregla el singular.
export const codigoUno = `\nfunction __uno(x) { return typeof x === "string" ? x.replace(/\\blas 1 temporadas\\b/g, "la temporada").replace(/\\b1 buenas temporadas\\b/g, "1 buena temporada").replace(/\\b1 temporadas\\b/g, "1 temporada").replace(/\\b1 días\\b/g, "1 día") : x; }\n`;
// Pone los textos de [nombres.tutorial], [nombres.ceremonia] y [nombres.guia] en los datos del juego: "a.0.b.c" → raíz.a[0].b.c, siempre en la parte inglesa.
export const codigoPoner = `\nfunction __poner(textos, raiz, buscar) {
  for (const [k, v] of Object.entries(textos)) {
    const p = buscar(raiz, k);
    if (p && typeof p[0]?.[p[1]] === "string") p[0][p[1]] = v; else console.warn("texto que ya no existe:", k);
  }
  return raiz;
}\n`;
// Función que busca un nombre traducido: __nom("type", id) ?? el nombre inglés.
export const codigoNombres = (nombres) => `\nconst __ES_N = ${JSON.stringify(nombres)};
function __nom(s, id, l) { return l === "ko" ? void 0 : __ES_N[s]?.[id]; }
const __DERBIS = { Hometown: "Derbi de los Orígenes", "Father–Son": "Derbi de Padre e Hijo", Thunder: "Derbi del Trueno", Fighting: "Derbi de la Lucha", Ice: "Derbi del Hielo", Ghost: "Derbi de los Fantasmas", Rock: "Derbi de la Roca", Harbour: "Derbi de los Puertos", "Department Store": "Derbi de los Grandes Almacenes", Broadcast: "Derbi de las Ondas", Corporate: "Derbi de las Empresas", Volcano: "Derbi de los Volcanes", Dragon: "Derbi del Dragón", Lighthouse: "Derbi de los Faros", Flower: "Derbi de las Flores", "Water City": "Derbi del Agua" };
function __derbi(x) {
  const m = typeof x === "string" && x.endsWith(" Derby") ? x.slice(0, -6) : null;
  if (!m) return x;
  const k = Object.keys(__DERBIS).find((k) => m === k || m.endsWith(" " + k));
  return k ? __DERBIS[k] + (m === k ? "" : " " + m.slice(0, -k.length - 1)) : "Derbi " + m;
}\n`;
export const codigoTextos = (es) => `\nconst __ES = ${JSON.stringify(es)};
function __con(k, r) { let x = r && __ES[k]; return x ? { en: x, ko: r.ko } : r; }\n`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { es, en, fallos, total } = diccionario(), n = {}, h = {};
  for (const k of Object.keys(en)) { const s = k.split('.')[0]; n[s] = (n[s] ?? 0) + 1; if (k in es) h[s] = (h[s] ?? 0) + 1; }
  for (const f of fallos) console.log('FALLO', f);
  if (process.argv.includes('--falta')) for (const k of Object.keys(en)) { if (!(k in es) && h[k.split('.')[0]]) console.log('falta', k, '|', typeof en[k] === 'string' ? en[k] : en[k].other); }
  console.log(Object.keys(n).map((s) => `${s} ${h[s] ?? 0}/${n[s]}`).join(' · '));
  console.log(`Traducidos ${Object.keys(es).length} de ${total} textos. Fallos: ${fallos.length}`);
}
