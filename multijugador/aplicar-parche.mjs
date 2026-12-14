// Genera sim.multi.mjs: el simulador con varios mánagers. No modifica el original.
// Uso: node aplicar-parche.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { diccionario, activo, avisar } from './es/cargar.mjs';
import { traducir } from './es/simulador.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const L = fs.readFileSync(path.join(here, '../codigo-legible/dist/assets/sim.worker-DwMk4K09.js'), 'utf8').split('\n');
const count = { listas: 0, comparaciones: 0, personales: 0 };
const START = 16000; // antes de esta línea solo hay librerías y datos

// 1. Bucles donde la IA recorre clubes: excluir a todos los humanos, sin cambiar de mánager.
const V = '([a-z][a-z0-9]*(?:\\.(?:id|sellerClubId|toClubId))?)';
const loops = /Object\.(keys|values)\((?:e19\.clubs|EY\(e19\))\)|=== e19\.playerClubId.*continue;|\.filter\(\(t1\d\) => t1\d !== e19\.playerClubId/;
for (let i = START; i < L.length; i++) {
  const o = L[i];
  if (!loops.test(o)) continue;
  L[i] = o.replace(new RegExp('(?<![.\\w])' + V + ' !== e19\\.playerClubId', 'g'), '!__hum(e19, $1)');
  if (/continue;/.test(o)) L[i] = L[i].replace(new RegExp('(?<![.\\w])' + V + ' === e19\\.playerClubId', 'g'), '__hum(e19, $1)');
  if (L[i] !== o) count.listas++;
}

// 2. Resto de comparaciones "¿es mi club?".
const atom = '(?:[\\w$]+\\((?:[^()]|\\([^()]*\\))*\\)|[\\w$]+)(?:\\[[^\\[\\]]*\\])*';
const cmp = new RegExp('(?<![\\w$\\])]|(?<!\\.\\.)\\.)(' + atom + '(?:\\??\\.[\\w$]+(?:\\[[^\\[\\]]*\\])*)*) (===|!==) e19\\.playerClubId(?![\\w$])', 'g');
for (let i = START; i < L.length; i++) L[i] = L[i].replace(cmp, (_, x, op) => (count.comparaciones++, (op === '!==' ? '!' : '') + '__is(e19, ' + x + ')'));
let t = L.join('\n');

// 3. Cambios puntuales. Cada texto debe aparecer exactamente una vez.
const rep = (a, b) => {
  const n = t.split(a).length - 1;
  if (n !== 1) throw Error(n + ' coincidencias: ' + a.slice(0, 90));
  t = t.replace(a, () => b);
};
rep('function Q(e19, t10) {', 'function Q__one(e19, t10) {');
rep('return e19.playerClubId === t10;', 'return __is(e19, t10);');
rep('return !!t10 && __is(e19, t10) && !e19.athlete;', 'return !!t10 && !e19.athlete && __human(e19, t10);');
// Alineaciones: usar la guardada de cada lado humano.
rep('u10 = __is(e19, o10) && !K6(e19, n10) || l10', 'u10 = __hum(e19, o10) && !K6(e19, n10) || l10');
rep('i10 = fG(e19, t10.homeClubId) ? `home` : fG(e19, t10.awayClubId) ? `away` : null, a10 = e19.athlete?.benchPitch', 'i10 = e19.athlete ? null : __side ?? (__hum(e19, t10.homeClubId) ? `home` : __hum(e19, t10.awayClubId) ? `away` : null), __me = i10 ? t10[i10 + `ClubId`] : e19.playerClubId, a10 = e19.athlete?.benchPitch');
rep('G(e19, e19.playerClubId)?.tactics : void 0, c10 = a10 ?', 'G(e19, __me)?.tactics : void 0, c10 = a10 ?');
rep('let i11 = W6(e19, e19.currentSeason, e19.playerClubId, r10), a11 = Y6(e19, e19.playerClubId, G6(s10, r10), r10).kept', 'let i11 = W6(e19, e19.currentSeason, __me, r10), a11 = Y6(e19, __me, G6(s10, r10), r10).kept');
// Duelo entre humanos: calcular cada alineación desde su propio lado.
rep('\nfunction lYe(e19, t10, n10) {', '\nfunction lYe(e19, t10, n10) {\n  const r = lYe__one(e19, t10, n10);\n  if (!e19.athlete && __hum(e19, t10.homeClubId) && __hum(e19, t10.awayClubId)) r.away = lYe__one(e19, { ...t10 }, n10, `away`).away;\n  return r;\n}\nfunction lYe__one(e19, t10, n10, __side) {');
// Negociaciones: entrar en el mánager que negocia antes de buscarla.
rep('if (n11?.negotiationId) {\n        let r11 = o$', 'if (n11?.negotiationId) {\n        fG(e19, n11.clubId);\n        let r11 = o$');
// Resultados del partido que afectan a cada lado.
t = t.replace(/(function s3e\(e19[\s\S]*?\n\})/, (f) => {
  const g = f.replace(/n12 !== c10 && c4/, '!__hum(e19, n12) && c4')
    .replace('let i11 = n9(e19, r11) === c10;\n        if (i11 || d10.loan?.hostClubId === c10) {', 'let i11 = __is(e19, n9(e19, r11));\n        if (i11 || __is(e19, d10.loan?.hostClubId)) {')
    .replace('n9(e19, r11) === c10)) {', '__is(e19, n9(e19, r11)))) {')
    .replace('t10.homeClubId !== c10 && t10.awayClubId !== c10 && delete', '!__hum(e19, t10.homeClubId) && !__hum(e19, t10.awayClubId) && delete');
  if (/ === c10| !== c10/.test(g)) throw Error('s3e: quedan comparaciones sin convertir');
  return g;
});
// Cartas de liquidación: una por mánager.
rep('let i10 = n10.find((t11) => __is(e19, t11.clubId));\n  return i10 && Q(e19, { kind: `finance`, title: N(`inbox.seasonSettlementTitle`', 'for (const i10 of __mine(e19, n10)) Q(e19, { kind: `finance`, title: N(`inbox.seasonSettlementTitle`');
rep('payload: { season: t10.season, ...i10.reward, cup: i10.cup } }), n10;', 'payload: { season: t10.season, ...i10.reward, cup: i10.cup } });\n  return n10;');
rep('let a10 = i10.find((t11) => __is(e19, t11.clubId));\n  return a10 && Q(e19, { kind: `finance`, title: N(`inbox.leagueSettlementTitle`', 'for (const a10 of __mine(e19, i10)) Q(e19, { kind: `finance`, title: N(`inbox.leagueSettlementTitle`');
rep('payload: { season: t10, leagueEnd: true, ...a10.reward, cup: a10.cup } }), i10;', 'payload: { season: t10, leagueEnd: true, ...a10.reward, cup: a10.cup } });\n  return i10;');
rep('let i10 = r10.find((t11) => __is(e19, t11.clubId));\n  if (i10) {\n    let n11 = RLe', 'for (const i10 of __mine(e19, r10)) {\n    let n11 = RLe');
// Rivalidades nuevas o terminadas: avisar al humano implicado.
rep('let o10 = e19.playerClubId;\n  if (n10 !== o10 && r10 !== o10) return;', 'let o10 = __is(e19, n10) ? n10 : __is(e19, r10) ? r10 : null;\n  if (!o10) return;');
rep('let o10 = e19.playerClubId;\n  if (n10.a !== o10 && n10.b !== o10) return;', 'let o10 = __is(e19, n10.a) ? n10.a : __is(e19, n10.b) ? n10.b : null;\n  if (!o10) return;');
// Un jugador que desaparece: limpiar buzones y listas de seguimiento de todos.
rep('for (let n11 of e19.inbox) n11.requiresAction && !n11.resolved && n11.payload?.uid === t10', 'for (let n11 of __messages(e19)) n11.requiresAction && !n11.resolved && n11.payload?.uid === t10');
rep('let i10 = e19.clubs[e19.playerClubId];\n  YZ(i10, t10), delete', 'for (const i10 of __humans(e19)) YZ(e19.clubs[i10], t10);\n  delete');
// Nivel de simulación: los partidos de cualquier humano van completos.
rep('return t10.homeClubId === n10 || t10.awayClubId === n10 ? r10 = `full`', 'return __hum(e19, t10.homeClubId) || __hum(e19, t10.awayClubId) ? r10 = `full`');
// Retirados: conservar el historial de cualquier humano.
t = t.replace(/(function y0e\(e19[\s\S]*?\n\})/, (f) => f.replace(/__is\(/g, '__hum('));
t = t.replace(/(function (?:H2e|qEe|JEe)\(e19[\s\S]*?\n\})/g, (f) => f.replace(/__is\(/g, '__hum('));

// Subastas: si ganó otro humano, entrar en su perspectiva antes de cobrar y entregar.
rep('i10.settled = true, t10.lots[n10] = i10;', 'if (typeof i10.winner === `string` && i10.winner.startsWith(`club:`)) __enter(e19, i10.winner.slice(5)), i10.winner = i10.leader = `player`;\n  i10.settled = true, t10.lots[n10] = i10;');

// En un duelo, el motor solo admite un "jugador" por cálculo: el rival entra como club normal.
rep('f10 = l10(o10 === `home` ? `away` : `home`);\n    u10 = FEe(', 'f10 = l10(o10 === `home` ? `away` : `home`);\n    f10.isPlayer && !e19.athlete && (f10 = { ...f10, isPlayer: false });\n    u10 = FEe(');

rep('else u10 = aJe(e19, t10, l10(`home`), l10(`away`), t10.tier, n10);', 'else {\n    const h = l10(`home`), v = l10(`away`);\n    u10 = aJe(e19, t10, i10 === `away` && !e19.athlete ? { ...h, isPlayer: false } : h, i10 === `home` && !e19.athlete ? { ...v, isPlayer: false } : v, t10.tier, n10);\n  }');

// La IA no puede elegir como club asociado el de ningún humano.
rep('if (n10 === t10 || __is(e19, n10)) return false;', 'if (n10 === t10 || __hum(e19, n10)) return false;');

// Inscripción y gestión automáticas: solo para clubes de la IA, también dentro de la orden de otro humano.
rep('for (let t11 of p10) !__is(e19, t11) && Y0(e19, t11);', 'for (let t11 of p10) !__hum(e19, t11) && Y0(e19, t11);');
rep(': !__is(e19, t10) && e19.clubs[t10] && J0(e19, t10);', ': !__hum(e19, t10) && e19.clubs[t10] && J0(e19, t10);');
rep('    if (q(e19, t11) || hG(e19, t11)) continue;', '    if (__hum(e19, t11) || hG(e19, t11)) continue;');
rep('    if (q(e19, t11)) continue;\n    let i10 = W(e19, t11);\n    if (i10.trainingCenter', '    if (__hum(e19, t11)) continue;\n    let i10 = W(e19, t11);\n    if (i10.trainingCenter');

// Liga juvenil y draft: cada humano elige en su turno; nadie elige por otro.
rep('if (r10 && __is(e19, a11)) return;', 'if (r10 && __hum(e19, a11) && !n10.auto?.includes(a11)) return;');
rep('if (i10 && !__is(e19, a11)) {', 'if (i10 && !__hum(e19, a11)) {');
rep('if (C5(e19)) return e19.junior;\n  let n10 = (e19', 'if (C5(e19)) return OQe__letter(e19, t10), e19.junior;\n  let n10 = (e19');
rep('let r11 = n11.clubIds.includes(e19.playerClubId);\n    S5(', 'let r11 = __anyHuman(e19, n11.clubIds);\n    S5(');
rep('let o10 = w5(e19);\n  return o10 && Q(e19, { kind: `offseason`', 'return OQe__letter(e19, t10), a10;\n}\nfunction OQe__letter(e19, t10) {\n  let a10 = e19.junior, r10 = a10.season, o10 = w5(e19);\n  return o10 && !o10.matches && Q(e19, { kind: `offseason`');
rep('if (n10.length === 0) S5(e19, i10, a10, false);', 'if (n10.length === 0) (a10.auto ??= []).push(o10), S5(e19, i10, a10, true);');
rep('return n10.home === r10 || n10.away === r10 ? i10 = `full` : t10.clubIds.includes(r10)', 'return __hum(e19, n10.home) || __hum(e19, n10.away) ? i10 = `full` : __anyHuman(e19, t10.clubIds)');
rep('if (f10 && (__is(e19, n10.home) || __is(e19, n10.away))) {', 'if (f10 && (__hum(e19, n10.home) || __hum(e19, n10.away))) {');
rep('t10.prizes = l10, t10.clubIds.includes(e19.playerClubId) && BQe(e19, t10, n10);', 't10.prizes = l10, __local(e19, t10.clubIds, () => BQe(e19, t10, n10));');
rep('T5(e19, n10, t10), E5(e19, `juniorLeague`);', 'if (!n10.matches && !y5(n10.trial)) {\n    (n10.trial.auto ??= []).push(e19.playerClubId), S5(e19, n10, n10.trial, true);\n    if (!y5(n10.trial)) return E5(e19, `juniorLeague`), { ok: true, rank: 0, prize: 0, waiting: true };\n  }\n  T5(e19, n10, t10), __local(e19, n10.clubIds, () => E5(e19, `juniorLeague`));');
rep('let r10 = w5(e19);\n  if (r10 && !r10.matches) return false;\n  let i10 = false;', 'if (n10.divisions.some((d) => !d.matches && __anyHuman(e19, d.clubIds))) return false;\n  let r10 = w5(e19), i10 = !!r10?.draft && !r10.signed;');
rep('let n11 = a10 === r10;\n    S5(e19, a10, a10.draft, n11), y5(a10.draft) ? HQe(e19, a10, t10) : n11 && (i10 = true);', 'S5(e19, a10, a10.draft, __anyHuman(e19, a10.clubIds)), y5(a10.draft) ? HQe(e19, a10, t10) : a10 === r10 && (i10 = true);');
t = t.replace(/(function HQe\(e19[\s\S]*?\n\})/, (f) => {
  const g = f.replace('let r10 = e19.playerClubId, i10 = [], a10 = [], o10', 'let i10 = [], a10 = [], o10')
    .replace('? s11.clubId === r10 && i10.push(s11.uid)', '? i10.push(s11)').replace('s11.clubId === r10 && a10.push(s11.uid)', 'a10.push(s11)')
    .replace('if (t10.clubIds.includes(r10)) {', '__local(e19, t10.clubIds, () => {\n    const mine = (l) => l.filter((x) => x.clubId === e19.playerClubId).map((x) => x.uid), won = mine(i10), wait = mine(a10);');
  const k = g.indexOf('const mine'), tail = g.slice(k).replace(/^(.*\n)([\s\S]*)$/, (_, h, r) => h + r.replace(/\bi10\b/g, 'won').replace(/\ba10\b/g, 'wait').replace(/\n  \}\n\}$/, '\n  });\n}'));
  if (k < 0 || /\br10\b.*===|=== r10/.test(g) || !tail.endsWith('});\n}')) throw Error('HQe no encaja');
  return g.slice(0, k) + tail;
});

// Concurso de daño: termina cuando han tirado todos los humanos de la división.
rep('if (b7(e19)) return e19.topDamage;', 'if (b7(e19)) return c0e__letter(e19, t10), e19.topDamage;');
rep('n11.clubIds.includes(e19.playerClubId) || S7(e19, n11, t10);\n  let s10 = x7(e19);\n  return s10 && Q(', '__anyHuman(e19, n11.clubIds) || S7(e19, n11, t10);\n  return c0e__letter(e19, t10), o10;\n}\nfunction c0e__letter(e19, t10) {\n  let o10 = e19.topDamage, i10 = o10.season, s10 = x7(e19);\n  return s10 && !s10.done && Q(');
rep('t10.eggs = s10), t10.clubIds.includes(e19.playerClubId) && u0e(e19, t10, n10);', 't10.eggs = s10), delete t10.skipped, __local(e19, t10.clubIds, () => u0e(e19, t10, n10));');
rep('if (r10.done) return { ok: false, error: N(`offseason.errContestDone`) };', 'if (r10.done || r10.shots.some((x) => x.clubId === e19.playerClubId)) return { ok: false, error: N(`offseason.errContestDone`) };');
rep('return r10.shots.push(s10), S7(e19, r10, n10), C7(e19), {', 'return r10.shots.push(s10), S7__try(e19, r10, n10), C7(e19), {');
t = t.split('(w7(e19, null).ok || (S7(e19, t10), C7(e19))').join('(w7(e19, null).ok || (S7__try(e19, t10, e19.date, true), C7(e19))');
rep('\nfunction S7(e19, t10, n10 = e19.date) {', '\nfunction S7__try(e19, t10, n10, skip) {\n  if (skip && !t10.shots.some((x) => x.clubId === e19.playerClubId) && !t10.skipped?.includes(e19.playerClubId)) (t10.skipped ??= []).push(e19.playerClubId);\n  __humans(e19).every((h) => !t10.clubIds.includes(h) || t10.skipped?.includes(h) || t10.shots.some((x) => x.clubId === h)) && S7(e19, t10, n10);\n}\nfunction S7(e19, t10, n10 = e19.date) {');

// Avisos semanales y del centro de entrenamiento: uno por mánager.
rep('let n11 = e19.clubs[e19.playerClubId];\n      if (n11 && n11.money < 0', 'for (const h of __humans(e19)) __as(e19, h, () => {\n      let n11 = e19.clubs[h];\n      if (n11 && n11.money < 0');
rep('r11 && HHe(e19, n11.id, r11);\n      }', 'r11 && HHe(e19, n11.id, r11);\n      }\n      }, 1);');
rep('xZe(e19, t10), OZe(e19, t10);\n  let n10 = e19.playerClubId;', 'xZe(e19, t10), OZe(e19, t10);\n  return __each(e19, () => jZe__letter(e19, t10));\n}\nfunction jZe__letter(e19, t10) {\n  let n10 = e19.playerClubId;');
// Cesiones al acabar la temporada: la decisión puede estar en cualquier buzón.
t = t.replace(/(function uQe\(e19[\s\S]*?\n\})/, (f) => f.split('e19.inbox.find(').join('[...__messages(e19)].find('));
rep('if (!$2(e19)) return;\n  let i10 = Q2();\n', 'if (!$2(e19)) return;\n  __world && (__is(e19, t10.homeClubId) || __is(e19, t10.awayClubId));\n  let i10 = Q2();\n');

// 3b. Partidos en directo. El original solo contempla un humano por partido: aquí puede haber uno en cada lado.
rep('if (l11.clubId === c10) {', 'if (l11.clubId === c10 || __keeps(e19, t10, n10, l11.clubId)) {');
rep('let r10 = zqe(t10, n10);\n  if (t10.disruptionTarget !== void 0)', 'let r10 = zqe(t10, n10), f = t10.focus?.[n10];\n  if (f !== void 0) return r10.find((x) => x === f);\n  if (t10.disruptionTarget !== void 0)');
rep('    Iqe(e19, t10.date, d10[ee2 === o10.home.clubId ? `home` : `away`].mons, n11);', '    Iqe(e19, t10.date, d10[ee2 === o10.home.clubId ? `home` : `away`].mons, n11);\n    for (const s of n8) o10[s].clubId !== ee2 && n10.competition !== "type" && __hum(e19, o10[s].clubId) && __as(e19, o10[s].clubId, () => Iqe(e19, t10.date, d10[s].mons, n11));');
rep('!e19.athlete && t10.sets[a10 - 1]?.winner === c10 && l10.some(n11) && (t10.substitutionLoss = true);\n  }', 'void 0;\n  }\n  for (const s of n8) {\n    const id = o10[s].clubId;\n    if (e19.athlete || !__hum(e19, id)) continue;\n    if (a10 > 0 && k10.winner !== s && t10.sets[a10 - 1]?.winner === s && (t10.ownBench?.[s] ?? []).some((u) => o10[s].entry.includes(u) && (b10[u] ?? 0) > 0)) t10.substitutionLoss = true, (t10.substitutionLossBy ??= []).includes(id) || t10.substitutionLossBy.push(id);\n    (t10.ownBench ??= {})[s] = [...o10[s].bench ?? []];\n  }');
rep('...e19.substitutionLoss ? { substitutionLoss: true } : {}', '...e19.substitutionLoss ? { substitutionLoss: true, substitutionLossBy: [...e19.substitutionLossBy ?? []] } : {}');
rep('if (!e19.athlete && r10.detail?.substitutionLoss && (a4(', 'for (const h of e19.athlete ? [] : r10.detail?.substitutionLossBy ?? []) __is(e19, h) && (a4(');
rep('body: N(`fans.substitutionLossBody`, { mood: -i10.substitutionLoss }) })), !rHe.has(t10.competition)) return;', 'body: N(`fans.substitutionLossBody`, { mood: -i10.substitutionLoss }) }));\n  if (!rHe.has(t10.competition)) return;\n  __world && (__is(e19, t10.homeClubId) || __is(e19, t10.awayClubId));');
// Los participantes de un partido jugado en directo siguen bloqueados hasta que el día lo registra.
rep('IJe(n10, i10, r10, e19), n10.live === i10 && delete n10.live,', 'IJe(n10, i10, r10, e19), yJe(n10, t11.matchId), n10.live === i10 && delete n10.live,');

// 4. Funciones personales: en el avance del mundo se ejecutan una vez por mánager.
const PERSONAL = 'P4 n2 t2 s5 R5e i4e E2e ACe IYe OYe iZ hUe hMe yBe mBe SBe r4e c7 iOe J2e C1e S1e rOe bMe UZe f3e a9 h3e RFe f8e v0e kPe__inbox jCe bNe h5 oQe eje eHe W0e G0e FYe BQ'.split(' ').filter((n) => !n.includes('__'));
for (const n of PERSONAL) {
  rep('\nfunction ' + n + '(', '\nfunction ' + n + '(...a) { return __world ? __each(a[0], () => ' + n + '__one(...a)) : ' + n + '__one(...a); }\nfunction ' + n + '__one(');
  count.personales++;
}
// Traspasos y ofertas tocan a dos clubes: siempre en modo mundo.
for (const n of ['f$', '_$', 'zQ', 'TPe', 'IQ', 'LQ', 'HQe', 'T5', 'S7']) rep('\nfunction ' + n + '(', '\nfunction ' + n + '(...a) { return __inWorld(a[0], () => ' + n + '__one(...a)); }\nfunction ' + n + '__one(');
rep('let u10 = J(s10);\n  return Q(e19, { kind: `transferOffer`, title: N(`inbox.transferOfferTitle`', 'let u10 = J(s10);\n  __is(e19, gG(e19, t10));\n  return Q(e19, { kind: `transferOffer`, title: N(`inbox.transferOfferTitle`');

// 5. Liga cerrada: de la 1.ª división no baja nadie y de la 2.ª no sube nadie. El resto sigue igual.
rep('return e19 === 1 ? 0 : A.league.promoted;', 'return e19 === 1 || __closed && e19 === 2 ? 0 : A.league.promoted;');
rep('return e19 === A.league.divisions ? 0 : A.league.relegated;', 'return e19 === A.league.divisions || __closed && e19 === 1 ? 0 : A.league.relegated;');
rep('(gq(), q9()), R9 = e19, sU(Ei(e19))', '(gq(), q9()), R9 = e19, __closed = !!e19.closedLeague, sU(Ei(e19))');
rep('return a10.forEach((e20, t11) => o10.set(e20,', 'return __wanted && a10.unshift(...a10.splice(a10.indexOf(__wanted), 1)), a10.forEach((e20, t11) => o10.set(e20,');

// Al crearla, nadie empieza con legendarios ni evoluciones finales (clubes, agentes libres y otras regiones), y los clubes no gastan más que el dinero inicial elegido.
rep('let o10 = bY(), s10 = e19.bool(Jke(t10))', 'if (__starter) return __starterPick(e19, t10, n10, r10, i10, a10);\n  let o10 = bY(), s10 = e19.bool(Jke(t10))');
rep('let n11 = vY(t10, r10.rarity, l10 < i10), u12 = d10', 'let n11 = vY(t10, r10.rarity, l10 < i10), u12 = __starter ? __starterPick(t10, r10, e19.caps, j, e19.present ?? new Map(), o10) : d10');
rep('for (let t11 of DIe(e19)) if (G(e19, t11)) for (let [r11, i11, o11]', 'for (let t11 of __starter ? [] : DIe(e19)) if (G(e19, t11)) for (let [r11, i11, o11]');
rep('return t11.types.includes(r10) && i10.canAdd(t11);\n  }, c10 = n10;', 'return t11.types.includes(r10) && i10.canAdd(t11) && !(__starter && (t11.isFinal || t11.legendKind || __males.has(t11.id)));\n  }, c10 = n10;');
rep('  let l10 = r10 === `impossible` && i10.rivalTeams', '  __starter && __starterDeal(c10);\n  let l10 = r10 === `impossible` && i10.rivalTeams');
rep('u10.evoRate >= A.evo.max && (u10 = vi(u10, s10))', 'u10.evoRate >= A.evo.max && (u10 = __starter && j(mi(u10).speciesId).isFinal ? { ...u10, evoRate: 0 } : vi(u10, s10))');
rep('let r10 = nt(A.rebalance015.startingMoneyByDivision, t10);', 'let r10 = nt(A.rebalance015.startingMoneyByDivision, t10);\n  if (__starter && __starter.money !== null) r10 = Math.min(r10, __starter.money);');

// 6. Español: cada texto se busca primero en es/*.txt; si no está, sale en inglés.
const dic = diccionario();
if (activo) {
  t = traducir(t, dic);
}
t = t.replace('import("./learnsets-', () => 'import("../codigo-legible/dist/assets/learnsets-');
t = t.replace('const $9 = self;', 'const $9 = globalThis.self ?? {};');
t += '\n' + fs.readFileSync(path.join(here, 'runtime-managers.js'), 'utf8');
fs.writeFileSync(path.join(here, 'sim.multi.mjs'), t);
console.log('sim.multi.mjs generado:', count);
avisar(dic);
