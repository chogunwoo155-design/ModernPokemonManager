// Un mánager se va y la IA lleva su club: node probar-salida.mjs [días entre cambios]
import assert from 'node:assert/strict';
import * as sim from './sim.multi.mjs';
const EVERY = +process.argv[2] || 23;
let s = sim.newWorld({ seed: 'salida', managerName: 'Ana', difficulty: 'normal' });
const first = s.playerClubId, div = s.clubs[first].division, B = Object.values(s.clubs).find((c) => c.division === div && c.id !== first).id;
sim.addManager(s, B, 'Beto');
const day = () => { for (let i = 0; i < 6; i++) { const r = sim.advanceDay(s); if (r.days) return; for (const id of sim.listManagers(s)) sim.resolveAbsent(s, id); } throw Error('bloqueado ' + s.date + ' ' + JSON.stringify(sim.listManagers(s).map((id) => sim.pending(s, id).map((m) => m.text?.title?.key)))); };
const traces = (id) => { const hit = []; (function w(o, p) { if (o && typeof o === 'object') for (const k in o) { if (o[k] === 'club:' + id) hit.push(p + '.' + k); w(o[k], p + '.' + k); } })(s.economy?.auction, 'subasta'); return hit; };
let changes = 0, days = 0;
for (; days < 230; days++) {
  day();
  if (days % EVERY !== EVERY - 1) continue;
  // Alternar: se va uno (a veces el de la raíz) y entra alguien en ese mismo club.
  const ids = sim.listManagers(s), out = ids[changes % ids.length], stay = ids.find((x) => x !== out), before = { roster: [...s.clubs[out].roster], money: s.clubs[out].money };
  sim.removeManager(s, out);
  assert.deepEqual(sim.listManagers(s), [stay]); assert.equal(s.playerClubId, stay); assert.equal(s.managers, undefined);
  assert.equal(s.clubs[out].isPlayer, false); assert.equal(s.clubs[out].tactics, undefined); assert.deepEqual(traces(out), []);
  assert.ok(before.roster.filter((u) => !s.clubs[out].roster.includes(u)).length <= 1, 'conserva la plantilla');
  assert.throws(() => sim.removeManager(s, stay)); assert.throws(() => sim.removeManager(s, out));
  s = JSON.parse(JSON.stringify(s)); sim.resetCaches(); // guardar y cargar
  for (let i = 0; i < 12; i++, days++) day();
  const c = s.clubs[out]; assert.ok(c.roster.length >= 12 && c.registration.first.length >= 6, out + ' ' + c.roster.length);
  const played = s.currentSeason?.fixtures.filter((f) => f.result && [f.homeClubId, f.awayClubId].includes(out)).length;
  console.log(s.date, out, 'con la IA 12 días · plantilla', before.roster.length, '→', c.roster.length, '· dinero', before.money, '→', c.money, '· partidos', played);
  if (s.clubs[out].division) sim.addManager(s, out, 'Nuevo' + ++changes);
  assert.equal(sim.listManagers(s).length, 2);
}

// Momentos delicados: cada uno parte del mismo mundo, se va uno de los dos y la liga debe seguir 15 días.
const clone = (x) => JSON.parse(JSON.stringify(x));
const seen = {};
s = sim.newWorld({ seed: 'momentos', managerName: 'Ana', difficulty: 'normal' }); sim.resetCaches();
sim.addManager(s, Object.values(s.clubs).find((c) => c.division === s.clubs[s.playerClubId].division && c.id !== s.playerClubId).id, 'Beto');
const ids = sim.listManagers(s);
function leave(name, prepare = () => true) {
  if ((seen[name] ?? 0) >= 2) return;
  const start = s;
  for (const out of ids) {
    s = clone(start); sim.resetCaches();
    if (prepare(out) === false) continue;
    sim.removeManager(s, out); assert.deepEqual(traces(out), [], name);
    for (let i = 0; i < 15; i++) day();
    seen[name] = (seen[name] ?? 0) + 1;
  }
  s = start; sim.resetCaches();
}
for (let i = 0; i < 270; i++) {
  sim.advanceDay(s);
  for (const kind of new Set(ids.flatMap((id) => sim.pending(s, id).map((m) => m.kind + (m.payload?.offseason ? ':' + m.payload.offseason : ''))))) leave('carta ' + kind);
  const lot = s.economy.auction?.lots.findIndex((l) => !l.closed) ?? -1;
  if (lot >= 0) leave('va ganando la subasta', (out) => {
    const l = () => s.economy.auction.lots[lot], tag = out === s.playerClubId ? 'player' : 'club:' + out;
    for (let k = 0; k < 40 && !l().closed && l().leader !== tag; k++) if (!sim.runCommand(s, out, { type: 'auctionAction', lotIndex: lot, action: 'bid' }).ok) break;
    return l().leader === tag && !l().settled;
  });
  for (const id of ids) sim.resolveAbsent(s, id);
  const f = s.currentSeason?.fixtures.find((x) => x.date === s.date && !x.result && x.competition === 'league' && ids.includes(x.homeClubId) && ids.includes(x.awayClubId));
  if (f && !ids.some((id) => sim.pending(s, id).length)) {
    const open = (id) => sim.duel(s, id, { fixtureId: f.id, action: 'open' }).ok;
    leave('rival esperando', (out) => open(ids.find((x) => x !== out)));
    leave('a mitad del duelo', () => ids.every(open));
  }
}
console.log(seen);
assert.ok(seen['va ganando la subasta'] && seen['rival esperando'] && seen['a mitad del duelo']);
console.log('Todo correcto:', { changes, days, fecha: s.date });
