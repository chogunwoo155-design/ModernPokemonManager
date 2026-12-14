// Comprueba los partidos en directo en el simulador: node probar-duelos.mjs
import assert from 'node:assert/strict';
import * as sim from './sim.multi.mjs';
const clone = (x) => JSON.parse(JSON.stringify(x));
let s = sim.newWorld({ seed: 'duelos', managerName: 'Ana', difficulty: 'normal' });
const A = s.playerClubId, B = Object.values(s.clubs).find((c) => c.division === s.clubs[A].division && c.id !== A).id;
sim.addManager(s, B, 'Beto');
const swap = (x) => { s = clone(x); sim.resetCaches(); return s; };
const mine = (id) => s.currentSeason.fixtures.filter((f) => f.date === s.date && !f.result && f.competition === 'league' && [f.homeClubId, f.awayClubId].includes(id));
function day() {
  for (let i = 0; i < 5; i++) { const r = sim.advanceDay(s); if (r.days) return; for (const id of [A, B]) sim.resolveAbsent(s, id); }
  throw Error('día bloqueado ' + s.date);
}
const order = (id) => { const l = sim.managerView(s, id).live; return l.setup[l.setup.home.clubId === id ? 'home' : 'away'].entry; };
const act = (id, f, action, more = {}, away) => { const r = sim.duel(s, id, { fixtureId: f.id, action, ...more }, away); assert.ok(r.ok, JSON.stringify(r)); return r; };
const info = (f) => sim.duels(s).find((d) => d.id === f.id);
const result = (f) => s.currentSeason.fixtures.find((x) => x.id === f.id).result;
const core = (r) => clone({ sets: r.sets, winner: r.winnerClubId, orders: r.detail.orders, participants: r.detail.participants });

// 0. Quien llega con el calendario ya hecho también puede ver sus partidos: en directo y al avanzar el día.
{
  const all = s.currentSeason.fixtures.filter((f) => !f.result && [f.homeClubId, f.awayClubId].includes(B));
  assert.ok(all.length && all.every((f) => f.tier === 'full'), 'partidos completos para el que se une');
  const back = clone(s);
  for (const live of [true, false]) {
    swap(back);
    while (!mine(B)[0]) day();
    const f = mine(B)[0];
    if (live) { act(B, f, 'open', {}, new Set([A])); act(B, f, 'auto', {}, new Set([A])); } else day();
    assert.ok(sim.managerView(s, B).replays?.[f.id]?.sets.length, 'repetición del que se une');
  }
  swap(back);
}

let solo = 0, both = 0, changed = 0, partial = 0;
for (let n = 0; n < 120 && (solo < 4 || both < 2); n++) {
  const f = mine(A)[0];
  if (!f) { day(); continue; }
  const rival = f.homeClubId === A ? f.awayClubId : f.homeClubId, start = clone(s), human = rival === B;
  day();
  const plain = core(result(f));
  // 1. En directo sin cambiar nada = lo mismo que al avanzar el día.
  swap(start);
  act(A, f, 'open');
  if (human) {
    assert.ok(!info(f).started, 'no empieza sin el rival');
    act(B, f, 'open');
  }
  assert.equal(info(f).sets, 1);
  assert.ok(Object.keys(s.matchLocks ?? {}).length, 'participantes bloqueados');
  let k = 1;
  while (!info(f).over) {
    act(A, f, 'set', { after: k, order: order(A), lockOrder: sim.managerView(s, A).live.setup[f.homeClubId === A ? 'home' : 'away'].lockOrder });
    if (human) {
      assert.equal(info(f).sets, k, 'espera al rival');
      assert.ok(!JSON.stringify(sim.managerView(s, B).live).includes('"next"'));
      act(B, f, 'set', { after: k, order: order(B), lockOrder: sim.managerView(s, B).live.setup[f.homeClubId === B ? 'home' : 'away'].lockOrder });
    }
    assert.equal(info(f).sets, ++k);
  }
  const seen = sim.managerView(s, A);
  assert.ok(seen.currentSeason.fixtures.find((x) => x.id === f.id).result && seen.replays[f.id] && !seen.live);
  assert.ok(Object.keys(s.matchLocks).length, 'siguen bloqueados hasta cerrar el día');
  const early = core(seen.currentSeason.fixtures.find((x) => x.id === f.id).result);
  day();
  assert.deepEqual(core(result(f)), early, 'el día registra el resultado visto');
  assert.ok(!s.duels && !s.preplayed && !Object.keys(s.matchLocks ?? {}).length, 'todo limpio');
  assert.deepEqual(early, plain, 'mismo partido que sin jugarlo en directo');
  // 2. Cambiando el orden, el siguiente set sale con ese orden.
  swap(start);
  act(A, f, 'open'); if (human) act(B, f, 'open');
  const turned = [...order(A)].reverse();
  assert.ok(!sim.duel(s, A, { fixtureId: f.id, action: 'set', after: 1, order: turned.slice(1) }).ok, 'orden incompleto rechazado');
  act(A, f, 'set', { after: 1, order: turned });
  if (human) { sim.duelTick(s, f.id, new Set(), true); assert.equal(info(f).sets, 2, 'el plazo juega el set'); }
  const replay = info(f).over ? sim.managerView(s, A).replays[f.id].sets : sim.managerView(s, A).live.replay;
  assert.deepEqual(replay[1].order[f.homeClubId === A ? 'home' : 'away'], turned); changed++;
  // 3. A medias: el día termina el partido. / El entrenador lo acaba.
  if (!info(f).over) { partial++; if (solo % 2) act(A, f, 'auto', {}, new Set([B])); day(); assert.ok(result(f).winnerClubId); assert.ok(!s.duels && !s.preplayed && !Object.keys(s.matchLocks ?? {}).length); }
  else day();
  if (human) {
    // 4. El rival ya está listo: no hay que esperarlo.
    swap(start); act(A, f, 'open', {}, new Set([B])); assert.equal(info(f).sets, 1);
    act(A, f, 'set', { after: 1, order: order(A) }, new Set([B])); assert.equal(info(f).sets, 2);
    swap(start); act(A, f, 'auto'); assert.ok(!info(f).started); act(B, f, 'auto'); assert.ok(info(f).over);
    both++;
    swap(start); day();
  } else solo++;
  console.log(f.date, human ? 'Ana–Beto' : 'Ana–IA', plain.sets.map((x) => x.winner[0]).join(''), 'ok');
}
assert.ok(solo && both, `solo ${solo}, entre dos ${both}`);
console.log({ solo, both, changed, partial });
