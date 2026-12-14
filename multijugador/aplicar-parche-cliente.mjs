// Genera dos carpetas con los módulos del juego que hay que cambiar. No modifica los originales.
//   cliente/       la liga privada: juega contra el servidor.
//   cliente-solo/  título y modos para uno: el juego original, en español y con la tarjeta de la liga privada.
// Uso: node aplicar-parche-cliente.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { diccionario, activo, avisar, codigoNombres, codigoTextos, codigoUno, codigoPoner, frases } from './es/cargar.mjs';
import { traducir } from './es/simulador.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), src = path.join(here, '../codigo-legible/dist'), out = path.join(here, 'cliente'), solo_ = path.join(here, 'cliente-solo');
for (const d of [out, solo_]) fs.mkdirSync(d, { recursive: true });

const cambiados = [];
// Textos que en los modos para uno no pueden hablar de la sala.
const SIN_SALA = [
  ['¿Volver a la sala?', '¿Volver al título?'], ['Volver a la sala', 'Volver al título'],
  ['El progreso está guardado en el servidor.', 'Se perderá el progreso que no hayas guardado.'],
  ['El mercado mundial necesita una cuenta en línea y no está disponible en la liga compartida.', 'El mercado mundial necesita una cuenta en línea y aquí no está disponible.'],
  [' En una liga compartida, el día pasa cuando todos han pulsado.', ''],
  ['En una liga compartida, la partida la guarda el servidor: no tienes que guardar nada.', 'Usa [Guardar] antes de las decisiones importantes. Al cargar, fíjate en las fechas de los guardados manuales y automáticos.'],
  [' En una liga compartida, mira también si falta alguien por pulsar.', ''],
  ['El editor no hace falta para avanzar, y en una liga compartida no se puede usar.', 'El editor no hace falta para avanzar. Una carrera que lo ha usado tiene restricciones en las funciones en línea.'],
  ['Antes de tocar nada en el servidor, haz una copia de la carpeta de partidas.', 'Antes de intentar arreglar un problema, haz una copia aparte de la partida. No la borres ni la sobrescribas con una nueva.'],
];
const sinSala = (x) => SIN_SALA.reduce((y, [a, b]) => y.replaceAll(a, b), x);
const original = (name) => fs.readFileSync(path.join(src, 'assets', name), 'utf8');
function cambiar(t, reps) {
  for (const [a, b] of reps) { if (t.split(a).length !== 2) throw Error('texto no único: ' + a); t = t.replace(a, () => b); }
  return t;
}
function patch(name, fns, reps = [], extra = '', dichos = null) {
  cambiados.push(name);
  let t = original(name);
  // A los modos para uno solo les toca la traducción.
  const es = reps.filter((r) => r.es), fr = (x) => dichos && activo ? frases(dichos, x) : x;
  if (es.length || extra || dichos && activo) fs.writeFileSync(path.join(solo_, name), sinSala(extra) + fr(cambiar(t, es)));
  for (const [fn, code] of Object.entries(fns)) {
    const at = [...t.matchAll(new RegExp('^(?:async )?function ' + fn.replace(/\$/g, '\\$&') + '\\(', 'gm'))];
    if (at.length !== 1) throw Error(at.length + ' funciones ' + fn + ' en ' + name);
    const i = at[0].index, j = t.indexOf('\n}\n', i) + 2;
    t = t.slice(0, i) + code + t.slice(j);
  }
  fs.writeFileSync(path.join(out, name), extra + fr(cambiar(t, reps)));
}
const no = 'V("No disponible en una liga compartida.")';
patch('api-BbBSIGbG.js', {
  // Todas las órdenes las decide el servidor; la respuesta trae los cambios.
  Bp: 'function Bp(e2) { return globalThis.__liga.command(e2); }',
  Yp: 'function Yp(t2) { return Bp({ type: "setTactics", tactics: t2 }); }',
  Zp: 'function Zp(e2) { return Bp({ type: "setTypeCupRefusals", uids: e2 }); }',
  Gp: 'function Gp(e2) { return Bp({ type: "ligaLook", look: e2 }); }',
  qp: 'function qp(e2, t2) { return Bp({ type: "ligaDoublesMoves", uid: e2, moves: t2 }); }',
  Qp: 'function Qp(e2, t2, n2) { return Bp({ type: "ligaCupCoach", fixtureId: e2, entry: t2, lockOrder: n2 }); }',
  ch: 'function ch(e2, t2) { return Bp({ type: "ligaAbility", uid: e2, ability: t2 }); }',
  im: 'function im(e2) { q().ceremoniesSeen?.includes(e2) || Bp({ type: "ligaSeen", list: "ceremony", id: e2 }); }',
  rm: 'function rm(e2) { nm(e2) || Bp({ type: "ligaSeen", list: "cutscene", id: e2 }); }',
  // El servidor guarda: nada de copias locales.
  Q: 'function Q() { H && Y++; }',
  Cp: 'function Cp() { return Promise.resolve(); }',
  Fp: 'function Fp() { return Promise.resolve(); }',
  zp: 'async function zp() { return true; }',
  Ip: 'function Ip() { return false; }',
  Tm: 'async function Tm() {}',
  // Retirarse, ramas de la partida, editor y cargar otra partida: no en una liga compartida.
  Lm: `function Lm() { return ${no}; }`,
  Rm: `function Rm() { return ${no}; }`,
  Em: `async function Em() { return ${no}; }`,
  Dm: `async function Dm() { return ${no}; }`,
  Om: 'async function Om() { throw Error("No disponible en una liga compartida."); }',
  // Entre sets: el orden se guarda y viaja con la petición del siguiente set.
  lm: 'function lm(e2, t2) { return globalThis.__liga.plan(e2, t2); }',
  dp: 'function dp() { return { days: 0, playerMatches: 0, seasonEnded: false, blockedByInbox: false }; }',
  // Instalar el estado recibido. Vaciar siempre las cachés: los cambios no se han hecho aquí.
  zf: 'function zf(e2) { ni(); Z(); H = e2; Mi(Ut(e2)); Te(e2.clubs); Y++; }',
  // La repetición de la Copa de Tipos sirve para cualquier partido propio que haya guardado el simulador.
  mm: `function mm(e2) {
  let s2 = q(), f2 = s2.currentSeason?.fixtures.find((x) => x.id === e2), i2 = f2?.result && s2.replays?.[e2]?.sets;
  if (!i2?.length) throw Error(n("err.noTypeCupReplay"));
  let type = f2.competition === "type", me = s2.playerClubId, row = hs(s2, f2, f2.homeClubId), cup = type ? ad(s2).find((x) => x.id === e2) : null;
  let names = cup ? [cup.home, cup.away] : [hs(s2, f2, f2.awayClubId).opponent, row.opponent], coach = type ? it(s2, f2) : null;
  let team = (side, id, name) => { let order = i2[0]?.order[side] ?? [], mine = type ? Vl(s2, id) : id === me ? order : []; return { id, name, entry: order.flatMap((u) => s2.pokemon[u] ? [Ro(s2, s2.pokemon[u])] : []), mine: order.filter((u) => mine.includes(u)), mineInSquad: type ? mine.length : 0 }; };
  let h2 = i2.filter((x) => x.result.winner === "home").length;
  return { fixtureId: e2, fixture: cup ?? { ...row, home: names[0], away: names[1] }, competitionLabel: cup ? Qo("type") : row.competitionLabel, home: team("home", f2.homeClubId, names[0]), away: team("away", f2.awayClubId, names[1]), sets: i2, setsHome: h2, setsAway: i2.length - h2, winnerId: f2.result.winnerClubId, live: false, ...type ? coach?.status === "accepted" ? { coachSide: coach.teamId === f2.homeClubId ? "home" : "away" } : {} : me === f2.homeClubId ? { coachSide: "home" } : me === f2.awayClubId ? { coachSide: "away" } : {} };
}`,
}, [['function am(e2) {', 'globalThis.__ligaView = (x) => am(x);\nfunction am(e2) {']]);
// La pantalla de partido es la original; solo dice además qué partido y qué set pide.
// Partidos privados (amistosos): el servidor no los admite, así que se esconde el botón de Inicio.
patch('CareerDecisions-eL4L-fbn.js', {}, [['  if (!B || R?.ended ||', '  if (globalThis.__liga || !B || R?.ended ||']]);
patch('MatchFlow-uJbKI7IY.js', {}, [
  // El modo deportista abre una partida aparte: no tiene sentido en una liga compartida.
  ['  return (0, Y.jsxs)(Y.Fragment, { children: [(0, Y.jsxs)(`button`, { className: `lineup-career-launch`', '  if (globalThis.__liga) return null;\n  return (0, Y.jsxs)(Y.Fragment, { children: [(0, Y.jsxs)(`button`, { className: `lineup-career-launch`'],
  ['{ op: `finishLiveMatch` }', '{ op: `finishLiveMatch`, fixtureId: j2 }'],
  ['{ op: `liveSet`, start: t3 === null }', '{ op: `liveSet`, start: t3 === null, fixtureId: j2, after: t3 === null ? 0 : t3 - 1 }'],
  ['{ op: `continueDay`, opts: {} }', '{ op: `continueDay`, opts: {}, fixtureId: j2 }'],
]);
patch('gameActions-DqFtR_3d.js', {
  qo: 'function qo() { return null; }',
  $o: `async function $o(e2) {
  if (e2.op === "runJuniorLeague") return Tt({ type: "runJuniorLeague" });
  if (e2.op === "liveSet") return globalThis.__liga.playSet(e2);
  if (e2.op === "finishLiveMatch" || e2.op === "continueDay") return globalThis.__liga.finish(e2);
  throw Error("No disponible en una liga compartida.");
}`,
  Qo: 'function Qo() { return Go || Ft() || globalThis.__liga.busy; }',
  yc: 'async function yc() { globalThis.__liga.next(); }', // "Continuar" = estoy listo
  bc: 'function bc() { return false; }', // la pantalla de partido la abre __liga.next
});
// Liga cerrada: sin zonas de ascenso y descenso, y solo la división que juegan los mánagers.
patch('career-B0PISHtZ.js', {
  q7: 'function q7(e10) { return e10 === 1 || globalThis.__liga?.closed && e10 === 2 ? 0 : I.league.promoted; }',
  J7: 'function J7(e10) { return e10 === I.league.divisions || globalThis.__liga?.closed && e10 === 1 ? 0 : I.league.relegated; }',
}, [], '', 'aficion.txt'); // titulares y comentarios de la afición
// Preguntas y respuestas de las ruedas de prensa.
patch('managerLook-BLkZ6o5Q.js', {}, [], '', 'prensa.txt');
patch('views-B9UWA02_.js', {}, [
  ['{ promotion: t2 === 1 ? 0 :', '{ promotion: t2 === 1 || e2.closedLeague && t2 === 2 ? 0 :'],
  ['relegation: t2 === w.league.divisions ? 0 :', 'relegation: t2 === w.league.divisions || e2.closedLeague && t2 === 1 ? 0 :'],
]);
patch('League-BmqHUPzl.js', {}, [
  ['children: t2(`records.divisionPicker`) }), (0, G.jsx)(`div`, { className: `pills`, children: m.map(', 'children: !globalThis.__liga?.closed && t2(`records.divisionPicker`) }), (0, G.jsx)(`div`, { className: `pills`, children: (globalThis.__liga?.closed ? [] : m).map('],
  ['children: [(0, G.jsx)(`div`, { className: `pills`, children: m.map((e3) => (0, G.jsx)(`button`, { className: `pill${n2 === e3', 'children: [(0, G.jsx)(`div`, { className: `pills`, children: (globalThis.__liga?.closed ? [] : m).map((e3) => (0, G.jsx)(`button`, { className: `pill${n2 === e3'],
]);
// Español: los mismos textos que en el simulador. El diccionario va dentro de estos ficheros.
const dic = diccionario(), solo = (k) => ({ [k]: dic.nombres[k] }), cortos = Object.fromEntries(Object.entries(dic.nombres).filter(([k]) => !k.endsWith('Desc') && !['tutorial', 'ceremonia', 'guia'].includes(k)));
const es = (reps) => activo ? reps.map((r) => Object.assign(r, { es: true })) : [], miles = '.toLocaleString("es-ES", { useGrouping: "always" })';
patch('types-BkExEKCm.js', {}, es([['`English`', '`Español`']])); // el botón del idioma en Ajustes
patch('balance-CGudAa9T.js', {}, es([
  ['if (!(t2 < 0)) return Oe[e2.slice(0, t2)]?.[e2.slice(t2 + 1)];', 'if (!(t2 < 0)) return __con(e2, Oe[e2.slice(0, t2)]?.[e2.slice(t2 + 1)]);'],
  ['return Math.round(e2).toLocaleString(A[t2]);', 'return Math.round(e2)' + miles + ';'],
  ['let n2 = Math.round(e2).toLocaleString(`en-US`);', 'let n2 = Math.round(e2)' + miles + ';'],
  ['return r2 === `ko` ? e2 : Le(e2);', 'return e2;'],
]), activo ? codigoTextos(dic.es) : '');
patch('names-CSsp0_as.js', {}, es([
  ['return Pn(t2).cups[e3] ?? e3;', 'return __nom("cup", e3, t2) ?? Pn(t2).cups[e3] ?? e3;'],
  ['o2 = a2.leagues[String(e3)] ??', 'o2 = __nom("league", e3, i2) ?? a2.leagues[String(e3)] ??'],
  ['return t2 ? `${o2}${a2.academyLeagueSuffix}` : o2;', 'return t2 ? `${o2}${__nom("suffix", "academy", i2) ?? a2.academyLeagueSuffix}` : o2;'],
  ['return Pn(t2).typeCupTeams[String(e3)] ??', 'return __nom("team", e3, t2) ?? Pn(t2).typeCupTeams[String(e3)] ??'],
  ['.replace(/^Team\\s+/i, ``)', '.replace(/^(Team|Selección de)\\s+/i, ``)'],
  ['return (t2 === `ko` ? g : S).abilities[e3] ?? e3;', 'return __nom("ability", e3, t2) ?? (t2 === `ko` ? g : S).abilities[e3] ?? e3;'],
  ['return ((t2 === `ko` ? g : S).types[e3] ?? e3).trim();', 'return (__nom("type", e3, t2) ?? (t2 === `ko` ? g : S).types[e3] ?? e3).trim();'],
  ['return (t2 === `ko` ? g : S).natures[e3] ?? e3;', 'return __nom("nature", e3, t2) ?? (t2 === `ko` ? g : S).natures[e3] ?? e3;'],
  ['return Hn(e3, t2) ?? e3;', 'return __nom("move", e3, t2) ?? Hn(e3, t2) ?? e3;'],
  ['function Un(e3, t2 = r()) {', 'function Un(e3, t2 = r()) {\n  let __n = __nom("item", e3, t2);\n  if (__n) return __n;'],
  ['return i2 ? t2 === `ko` ? i2.nameKo : i2.nameEn : n(t2, `common.skillDriveOf`', 'return i2 && t2 === `ko` ? i2.nameKo : n(t2, `common.skillDriveOf`'],
  ['\nfunction gn(', '\nfunction gn(a, b) { let x = gn__en(a, b); return { ko: x.ko, en: __derbi(x.en) }; }\nfunction gn__en('],
  ['return r2 === void 0 ? void 0 : i(r2, n2.p, t2);', 'return r2 === void 0 ? void 0 : t2 === `ko` ? i(r2, n2.p, t2) : __uno(i(r2, n2.p, t2));'],
]), activo ? codigoNombres(cortos) + codigoUno : '', 'agentes.txt');
// Comentaristas del partido. La mayúscula tras punto también tiene que saltarse ¡, ¿ y «.
// Si a una frase le falta un dato (pasa con los ataques retardados, como Premonición), el juego enseñaba "{mon}": mejor callarse.
patch('pressViews-BDrKVFqL.js', {}, [['return { comments: A2, usedSignatures: [...c2] };', 'return { comments: A2.filter((c) => !/\\{\\w+(\\|\\w+)?\\}/.test(c.text)), usedSignatures: [...c2] };'], ...es([[`(["'“‘(]*)\\{([^{}]+)\\}/g, (e3, a3, o2, s2)`, `(["'“‘(¡¿«]*)\\{([^{}]+)\\}/g, (e3, a3, o2, s2)`]])], '', 'comentaristas.txt');
patch('MonDialogs-Dt78YcK7.js', {}, es([
  ['var ls = (e2) => Math.round(e2).toLocaleString(`en-US`)', 'var ls = (e2) => Math.round(e2)' + miles],
  ['  let r2 = (n2.rules015a ?', '  let x2 = (n2.rules015a && __nom("abilityDesc", e2 + ".rules015a", t2)) || __nom("abilityDesc", e2, t2);\n  if (x2) return x2;\n  let r2 = (n2.rules015a ?'],
  // Hay que cambiar los datos antes de que ye() y Oe() los envuelvan.
  ['var ss = ye({ version: 1, screens: JSON.parse(', 'var ss = ye({ version: 1, screens: ((x) => __poner(__TUTORIAL, x, (p, k) => { let m = /^(.+)\\.(\\d+)\\.(rules015\\.)?(title|body)$/.exec(k), s = p[m[1]]?.[m[2]]; return [(m[3] ? s?.rules015 : s)?.en, m[4]]; }))(JSON.parse('],
  ['`) }, o);\nfunction cs(', '`)) }, o);\nfunction cs('],
  ['var hs = Oe({', 'var hs = ((x) => Oe(__poner(__CEREMONIA, x, (r, k) => { let c = k.split("."), en = r.ceremonies[c[0]]?.en; return c[1] === "lines" ? [en?.lines, c[2]] : [en, c[1]]; })))({'],
]), activo ? codigoNombres(solo('abilityDesc')) + codigoPoner + `const __TUTORIAL = ${JSON.stringify(dic.nombres.tutorial)}, __CEREMONIA = ${JSON.stringify(dic.nombres.ceremonia)};\n` : '');
// Guía para empezar.
patch('BeginnerGuide-BU1aTnpA.js', {}, es([
  ['p = l({ chapters:', 'p = l(__poner(__GUIA, { chapters:'],
  [' }), m = (e2) => e2.replaceAll(', ' }, (g, k) => { let c = k.split("."), o = g[c.shift()][c.shift()]; if (c[0] === "plays") o = o.plays[c.splice(0, 2)[1]]; return c.length === 2 ? [o.en[c[0]], c[1]] : [o.en, c[0]]; })), m = (e2) => e2.replaceAll('],
]), activo ? codigoPoner + `const __GUIA = ${JSON.stringify(dic.nombres.guia)};\n` : '');
// Efectos de movimientos y objetos.
patch('skillDriveViews-ihfHZXss.js', {}, es([
  ['return t2 === `ko` ? ce(i2.shortDesc) ?? `` : z(i2.shortDesc);', 'let x2 = __nom("moveDesc", i2.id, t2);\n  return t2 === `ko` ? ce(i2.shortDesc) ?? `` : x2 ? le(x2) : z(i2.shortDesc);'],
]), activo ? codigoNombres(solo('moveDesc')) : '');
patch('itemText-CWBxhRrS.js', {}, es([['? x : v[n2] ?? x :', '? x : __nom("itemDesc", n2, t()) ?? v[n2] ?? x :']]), activo ? codigoNombres(solo('itemDesc')) : '');
patch('shopViews-Cl23DRzW.js', {}, es([
  ['name: r() === `ko` ? a2.nameKo : a2.nameEn, desc: r() === `ko` ? a2.desc : a2.descEn', 'name: __nom("item", a2.id, r()) ?? (r() === `ko` ? a2.nameKo : a2.nameEn), desc: __nom("itemDesc", a2.id, r()) ?? (r() === `ko` ? a2.desc : a2.descEn)'],
]), activo ? codigoNombres({ item: { 'youth-candy': dic.nombres.item['youth-candy'] }, itemDesc: { 'youth-candy': dic.nombres.itemDesc['youth-candy'] } }) : '');
// Nueva partida: tercera tarjeta, la liga privada. Sus botones llevan a la página de la sala.
const T = activo
  ? { titulo: 'Carrera de mánager privada', desc: 'Una liga con tus amigos: cada uno lleva un club y la IA, los demás.', crear: 'Crear una liga', unirse: 'Unirme con un código', seguir: 'Continuar una liga' }
  : { titulo: 'Private manager career', desc: 'A league with your friends: each runs a club and the AI runs the rest.', crear: 'Create a league', unirse: 'Join with a code', seguir: 'Continue a league' };
const KO = { titulo: '비공개 감독 커리어', desc: '친구들과 함께하는 리그: 각자 클럽을 맡고 나머지는 AI가 운영합니다.', crear: '리그 만들기', unirse: '코드로 참가', seguir: '리그 이어하기' };
const casilla = 'onClick: () => x2(S2 === `athlete` ? `athlete` : `club`), "data-testid": `new-game-next`, children: e2(S2 === `athlete` ? `athlete.nextPickType` : `title.ngNext`) })';
fs.writeFileSync(path.join(solo_, 'NewGamePanel-DEUb-yKn.js'), cambiar(original('NewGamePanel-DEUb-yKn.js'), [
  ['children: [`manager`, `athlete`].map((t3) => (0, q.jsxs)(`button`, { type: `button`, role: `radio`', 'children: [`manager`, `athlete`, `private`].map((t3) => (0, q.jsxs)(`button`, { type: `button`, role: `radio`'],
  ['whiteSpace: `normal`, padding: `8px 10px` }, onClick: () => ie2(t3)', 'whiteSpace: `normal`, padding: `8px 10px`, ...t3 === `private` ? { gridColumn: `1 / -1` } : {} }, onClick: () => ie2(t3)'],
  ['children: e2(t3 === `manager` ? `athlete.careerManager` : `athlete.careerAthlete`) })', 'children: t3 === `private` ? __priv().titulo : e2(t3 === `manager` ? `athlete.careerManager` : `athlete.careerAthlete`) })'],
  ['children: e2(t3 === `manager` ? `athlete.careerManagerDesc` : `athlete.careerAthleteDesc`) })', 'children: t3 === `private` ? __priv().desc : e2(t3 === `manager` ? `athlete.careerManagerDesc` : `athlete.careerAthleteDesc`) })'],
  ['Ae(e3) && f2.trim() && x2(S2 ===', 'Ae(e3) && f2.trim() && (S2 === `private` ? __sala(`new`, f2) : x2(S2 ==='],
  ['`athlete` ? `athlete` : `club`);\n  } }), S2 ===', '`athlete` ? `athlete` : `club`));\n  } }), S2 ==='],
  ['(0, q.jsx)(`button`, { className: `btn primary`, disabled: !f2.trim(), ' + casilla, 'S2 === `private` ? (0, q.jsxs)(q.Fragment, { children: [__salas() && (0, q.jsx)(`button`, { className: `btn primary`, onClick: () => __sala(`mine`, f2), "data-testid": `private-continue`, children: __priv().seguir }), (0, q.jsx)(`button`, { className: __salas() ? `btn` : `btn primary`, disabled: !f2.trim(), onClick: () => __sala(`new`, f2), "data-testid": `private-create`, children: __priv().crear }), (0, q.jsx)(`button`, { className: `btn`, disabled: !f2.trim(), onClick: () => __sala(`enter`, f2), "data-testid": `private-join`, children: __priv().unirse })] }) : (0, q.jsx)(`button`, { className: `btn primary`, disabled: !f2.trim(), ' + casilla],
]) + `
const __T = ${JSON.stringify(T)}, __KO = ${JSON.stringify(KO)};
function __priv() { return document.documentElement.lang === "ko" ? __KO : __T; }
function __salas() { try { return Object.keys(JSON.parse(localStorage.salas || "{}")).length > 0; } catch { return false; } }
function __sala(donde, nombre) { try { sessionStorage.nombreLiga = nombre.trim(); } catch { } location.assign("/sala#" + donde); }
`);
// Introducción del título.
if (activo) {
  let t = original('index-Cdx623fP.js');
  for (const l of fs.readFileSync(path.join(here, 'es/frases/intro.txt'), 'utf8').split(/\r?\n/)) {
    const [en, txt] = l.split(' => ');
    if (!txt) continue;
    if (!t.includes('`' + en + '`')) console.log('AVISO, frases/intro.txt: no está en el juego:', en);
    t = t.replaceAll('`' + en + '`', () => JSON.stringify(txt));
  }
  fs.writeFileSync(path.join(solo_, 'index-Cdx623fP.js'), t);
}
// El simulador de los modos para uno, en español.
if (activo) fs.writeFileSync(path.join(solo_, 'sim.worker-DwMk4K09.js'), sinSala(traducir(original('sim.worker-DwMk4K09.js'), dic)));
const html = fs.readFileSync(path.join(src, 'index.html'), 'utf8'), tag = '<script type="module" crossorigin src="./assets/index-Cdx623fP.js"></script>';
if (!html.includes(tag)) throw Error('index.html ha cambiado');
fs.writeFileSync(path.join(out, 'index.html'), html.replace('<html lang="en">', activo ? '<html lang="es">' : '<html lang="en">').replace(tag, `<script type="module" src="./liga.js" data-idioma="${activo ? 'es' : 'en'}"></script>`).replace(/ *<link rel="modulepreload".*\n/g, ''));
fs.writeFileSync(path.join(solo_, 'index.html'), html.replace('<html lang="en">', activo ? '<html lang="es">' : '<html lang="en">').replace(tag, (activo ? '<script src="./solo.js"></script>\n    ' : '') + tag));
// El juego pone "en" al cargar y el navegador ofrecería traducir la página.
fs.writeFileSync(path.join(solo_, 'solo.js'), `{
  const root = document.documentElement, fix = () => { if (root.lang === 'en') root.lang = 'es'; };
  fix(); new MutationObserver(fix).observe(root, { attributes: true, attributeFilter: ['lang'] });
}\n`);
// El navegador tiene que volver a pedir los ficheros cambiados aunque guarde copia de los originales.
const liga = fs.readFileSync(path.join(here, 'liga-cliente.js'), 'utf8');
if (!liga.includes('/*CAMBIADOS*/[]')) throw Error('liga-cliente.js ha cambiado');
fs.writeFileSync(path.join(out, 'liga.js'), liga.replace('/*CAMBIADOS*/[]', () => JSON.stringify(cambiados)));
console.log('Cliente generado en', out, 'y', solo_);
avisar(dic);
