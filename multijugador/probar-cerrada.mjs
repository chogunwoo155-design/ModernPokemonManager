// Liga cerrada de 10 equipos durante varias temporadas: node probar-cerrada.mjs [temporadas] [club]
import assert from 'node:assert/strict';
import * as sim from './sim.multi.mjs';
const SEASONS = +process.argv[2] || 3, clubId = process.argv[3];
let s = sim.newClosedWorld({ seed: 'cerrada', managerName: 'Ana', ...clubId ? { clubId } : {} });
const top = () => Object.values(s.clubs).filter((c) => c.division === 1).map((c) => c.id).sort(), ids0 = top(), A = s.playerClubId;
if (clubId) assert.equal(A, clubId);
assert.equal(ids0.length, 10); assert(ids0.includes(A)); assert.deepEqual(sim.listManagers(s), [A]); assert.equal(s.clubs[A].isPlayer, true);
assert.equal(Object.values(s.clubs).filter((c) => c.isPlayer).length, 1); assert.equal(s.managerName, 'Ana');
assert(Object.values(s.pokemon).every(sim.stillEvolves), 'nadie empieza con legendarios ni evoluciones finales');
const B = ids0.find((x) => x !== A); sim.addManager(s, B, 'Beto');
const ovr = (id) => Math.round(s.clubs[id].registration.first.reduce((a, u) => a + (s.pokemon[u].ovr ?? 0), 0));
console.log('mánagers', A, B, '· dinero al empezar', ids0.map((x) => s.clubs[x].money).join(' '));
let season = s.season, d2 = Object.values(s.clubs).filter((c) => c.division === 2).map((c) => c.id).sort().join(), moved = false, days = 0, stuck = 0;
while (s.season < 1 + SEASONS) {
  const r = sim.advanceDay(s);
  if (r.days) { days++; stuck = 0; } else { assert(++stuck < 8, 'bloqueado ' + s.date); for (const id of sim.listManagers(s)) sim.resolveAbsent(s, id); }
  if (s.season === season) continue;
  season = s.season;
  assert.deepEqual(top(), ids0, 'los 10 equipos siguen');
  const h = s.history.at(-1), now2 = Object.values(s.clubs).filter((c) => c.division === 2).map((c) => c.id).sort().join();
  assert(!h.promoted.some((x) => ids0.includes(x)) && !h.relegated.some((x) => ids0.includes(x)));
  assert.equal(h.promoted.length, 8); assert.equal(h.relegated.length, 8); moved ||= now2 !== d2;
  s = JSON.parse(JSON.stringify(s)); sim.resetCaches();
  console.log('fin de temporada', h.season, s.date, '· clasificación', h.standings[1].map((x) => (x === A || x === B ? '*' : '') + x).join(' '), '· dinero', [A, B].map((x) => s.clubs[x].money).join(' '));
}
assert(moved, 'las demás divisiones sí se mueven');
console.log('Todo correcto:', days, 'días');
