// Partidos en directo por HTTP, con dos mánagers: node probar-duelos-servidor.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const PORT = 18788, base = `http://127.0.0.1:${PORT}/api`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duelos-'));
let proc;
async function start() {
  proc = spawn(process.execPath, [path.join(import.meta.dirname, 'servidor.mjs'), '--puerto', PORT, '--datos', dir], { stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stderr.on('data', (d) => { if (!/Warning|trace-warnings/.test(d)) process.stderr.write(d); });
  await new Promise((ok, no) => { proc.stdout.on('data', (d) => /listo/.test(d) && ok()); proc.on('exit', no); });
}
async function crash() { proc.removeAllListeners('exit'); proc.kill('SIGKILL'); await new Promise((r) => proc.on('exit', r)); await start(); }
const call = async (who, method, url, data) => {
  const r = await fetch(base + url, { method, headers: { ...data ? { 'content-type': 'application/json' } : {}, ...who ? { authorization: 'Bearer ' + who.token } : {} }, body: data && JSON.stringify(data) });
  return { status: r.status, body: await r.json() };
};
const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const wait = async (fn, ms = 60000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; assert(Date.now() < end, 'tiempo agotado'); await new Promise((r) => setTimeout(r, 50)); } };
const test = (name) => console.log('ok  ' + name);
try {
  await start();
  assert.equal((await call(null, 'POST', '/rooms', { managerName: 'Ana', duelSeconds: 5 })).status, 400);
  const a = await ok(null, 'POST', '/rooms', { managerName: 'Ana', duelSeconds: 10, turnSeconds: 10 }), R = '/rooms/' + a.code;
  const b = await ok(null, 'POST', R + '/join', { managerName: 'Beto', clubId: (await ok(null, 'GET', R)).freeClubs[0].id }), both = [a, b];
  const st = async (p) => (await ok(p, 'GET', R + '/state')).state, room = () => ok(null, 'GET', R);
  // Responder que no; si esa carta no lo admite, que sí.
  const settle = async (p) => {
    for (const d of (await ok(p, 'GET', R + '/summary')).decisions) for (const accept of d.kind === 'registration' ? [true] : [false, true]) {
      const x = await call(p, 'POST', R + '/command', { command: { type: 'respondInbox', messageId: d.id, accept } });
      if (x.body.result?.ok) break;
      console.log('    carta', d.date, d.kind, accept ? 'sí' : 'no', '→', x.body.result?.reason ?? x.body.error);
    }
  };
  const duel = (p, action, more = {}) => call(p, 'POST', R + '/duel', { fixtureId: f.id, action, ...more });
  const good = async (...x) => { const r = await duel(...x); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
  const info = async () => (await room()).duels.find((d) => d.id === f.id);
  const side = (p) => f.homeClubId === p.clubId ? 'home' : 'away', order = async (p) => (await st(p)).live.setup[side(p)].entry;
  const ready = (p) => ok(p, 'POST', R + '/ready', { days: 1 });
  let f;
  // Avanza hasta el próximo día en que se cumpla "pick" y no queden decisiones.
  async function until(pick) {
    for (;;) {
      await wait(async () => !(await room()).running);
      for (const p of both) await settle(p);
      const s = await st(a), x = s.currentSeason.fixtures.find((y) => y.date === s.date && !y.result && y.competition === 'league' && pick(y));
      if (x) return f = x;
      const d = s.date; await call(a, 'POST', R + '/ready', { days: 1 }); await call(b, 'POST', R + '/ready', { days: 1 });
      await wait(async () => { const r = await room(); return !r.running && (r.date > d || r.players.some((p) => p.pending)); });
    }
  }
  const has = (y, p) => [y.homeClubId, y.awayClubId].includes(p.clubId), vs = (y) => both.every((p) => has(y, p)), solo = (y) => has(y, a) && !has(y, b);

  await until(solo);
  assert.equal((await duel(b, 'open')).status, 409); // el partido de otro
  assert.equal((await duel(a, 'trampa')).status, 400);
  assert.equal((await call(a, 'POST', R + '/duel', { fixtureId: { x: 1 }, action: 'open' })).status, 409);
  assert.equal((await duel(a, 'set', { after: 0, order: [] })).status, 409);
  await good(a, 'open'); assert.equal((await info()).sets, 1);
  for (const bad of [undefined, 'x', [], [1, 2], (await order(a)).slice(1), (await order(b).catch(() => ['x']))]) assert.equal((await duel(a, 'set', { after: 1, order: bad })).status, 409);
  assert.equal((await duel(a, 'set', { after: 9, order: await order(a) })).status, 409);
  const mon = (await order(a))[0], sale = await ok(a, 'POST', R + '/command', { command: { type: 'listForSale', uid: mon, askingPrice: 1000 } });
  assert.equal(sale.result.ok, false, 'no se vende a quien está jugando');
  test('contra la IA: empieza al momento y rechaza órdenes no válidas');
  await good(a, 'auto'); assert.equal((await info()).over, true);
  const r1 = (await st(b)).currentSeason.fixtures.find((x) => x.id === f.id).result; assert(r1.winnerClubId);
  const d1 = (await room()).date; await ready(a); await ready(b); await wait(async () => (await room()).date > d1);
  assert.deepEqual((await st(a)).currentSeason.fixtures.find((x) => x.id === f.id).result.sets, r1.sets);
  assert.deepEqual((await room()).duels, []);
  test('el resultado visto es el que registra el día');

  await until(vs);
  await good(a, 'open'); assert.equal((await info()).started, false);
  await good(a, 'leave'); assert.equal(await info(), undefined);
  await good(a, 'open'); await good(b, 'open'); assert.equal((await info()).sets, 1);
  test('entre dos: empieza cuando están los dos');
  await good(a, 'set', { after: 1, order: [...await order(a)].reverse() });
  let i = await info(); assert.equal(i.sets, 1); assert.equal(i.confirmed[side(a)], true); assert(i.deadline > Date.now());
  const rival = (await st(b)).live; assert(!JSON.stringify(rival.setup[side(a)].entry).includes(JSON.stringify([...rival.orders[0][side(a)]].reverse())), 'no se ve el orden confirmado del rival');
  const plan = [...await order(a)].reverse();
  await new Promise((r) => setTimeout(r, 1500)); await crash();
  i = await info(); assert.equal(i.sets, 1); assert.equal(i.confirmed[side(a)], true); assert(i.deadline > Date.now());
  test('el servidor se cae a mitad de partido y se sigue donde estaba');
  await wait(async () => (await info()).sets === 2, 15000);
  const v = await st(a), sets = v.live?.replay ?? v.replays[f.id].sets; assert.deepEqual(sets[1].order[side(a)], plan);
  const late = await duel(b, 'set', { after: 1, order: sets[0].order[side(b)] }); assert((await info()).over ? late.status === 409 : late.body.late === true);
  test('si el rival no decide a tiempo, el set se juega');
  const d2 = (await room()).date; if (!(await info()).over) { await ready(b); assert.equal((await info()).over, false); await good(a, 'auto'); }
  assert.equal((await info()).over, true); await ready(a); await ready(b); await wait(async () => (await room()).date > d2);

  await until(vs);
  await good(a, 'open'); await ready(b); assert.equal((await info()).sets, 1);
  test('si el rival dice "Listo" no hay que esperarle');
  if (!(await info()).over) { await good(a, 'set', { after: 1, order: await order(a) }); assert.equal((await info()).sets, 2); }
  const d3 = (await room()).date; assert((await room()).deadline > Date.now());
  await wait(async () => (await room()).date > d3, 30000);
  assert((await st(a)).currentSeason.fixtures.find((x) => x.id === f.id).result);
  test('si vence el plazo del día con un partido a medias, se termina solo');
  console.log('Todo correcto.');
} catch (e) { console.error('FALLO', e); process.exitCode = 1; } finally { proc?.removeAllListeners('exit'); proc?.kill(); setTimeout(() => fs.rmSync(dir, { recursive: true, force: true }), 500); }
