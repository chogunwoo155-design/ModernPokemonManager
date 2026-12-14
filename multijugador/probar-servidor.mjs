// Prueba del servidor con tres clientes reales por HTTP. Uso: node probar-servidor.mjs [días]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const DAYS = +process.argv[2] || 30, PORT = 18787, base = `http://127.0.0.1:${PORT}/api`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liga-'));
let proc;
async function start() {
  proc = spawn(process.execPath, [path.join(import.meta.dirname, 'servidor.mjs'), '--puerto', PORT, '--datos', dir], { stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stderr.on('data', (d) => { if (!/Warning|trace-warnings/.test(d)) process.stderr.write(d); });
  await new Promise((ok, no) => { proc.stdout.on('data', (d) => /listo/.test(d) && ok()); proc.on('exit', no); });
  proc.on('exit', (c, s) => console.error('EL SERVIDOR SE CERRÓ', c, s));
}
const call = async (who, method, url, data, headers = {}) => {
  const r = await fetch(base + url, { method, headers: { ...data ? { 'content-type': 'application/json' } : {}, ...who ? { authorization: 'Bearer ' + who.token } : {}, ...headers }, body: data && JSON.stringify(data) });
  return { status: r.status, body: await r.json() };
};
const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const test = (name) => console.log('ok  ' + name);
const wait = async (fn, ms = 60000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; assert(Date.now() < end, 'tiempo agotado'); await new Promise((r) => setTimeout(r, 30)); } };
try {
  await start();
  const a = await ok(null, 'POST', '/rooms', { managerName: 'Ana', name: 'Prueba', turnSeconds: 10 }), R = '/rooms/' + a.code;
  const lobby = await ok(null, 'GET', R);
  assert.equal(lobby.freeClubs.length, 9);
  const b = await ok(null, 'POST', R + '/join', { managerName: 'Beto', clubId: lobby.freeClubs[0].id }), c = await ok(null, 'POST', R + '/join', { managerName: 'Caro', clubId: lobby.freeClubs[1].id });
  const all = [a, b, c];
  test('crear sala y entrar tres mánagers');

  assert.equal((await call(null, 'POST', R + '/join', { managerName: 'X', clubId: b.clubId })).status, 409);
  assert.equal((await call(null, 'GET', R + '/state')).status, 401);
  assert.equal((await call({ token: 'x'.repeat(43) }, 'GET', R + '/state')).status, 401);
  assert.equal((await call(b, 'POST', R + '/settings', { open: false })).status, 403);
  for (const type of ['continue', 'editorSetFunds', 'reorderBetweenSets', 'noexiste', '__proto__']) assert.equal((await call(a, 'POST', R + '/command', { command: { type, amount: 1e9 } })).status, 400, type);
  assert.equal((await call(a, 'POST', R + '/command', { command: { type: 'setNickname', uid: '__proto__', nickname: 'x' } })).status, 400);
  assert.equal((await call(a, 'POST', R + '/command', { x: 'y'.repeat(70000) })).status, 413);
  const v0 = (await ok(null, 'GET', R)).version;
  assert.equal((await call(a, 'POST', R + '/command', { command: { type: 'setRegistrations' } })).status, 400);
  assert.equal((await ok(null, 'GET', R)).version, v0);
  test('rechaza claves falsas, órdenes prohibidas y peticiones mal formadas');

  const st = async (p) => (await ok(p, 'GET', R + '/state')).state;
  for (const p of all) {
    const s = await st(p), entry = s.clubs[p.clubId].registration.first.slice(-6);
    const r = await ok(p, 'POST', R + '/command', { command: { type: 'setTactics', tactics: { entry, lockOrder: true } } });
    assert(r.result.ok, JSON.stringify(r)); p.entry = entry;
  }
  for (const p of all) {
    const s = await st(p);
    assert.equal(s.playerClubId, p.clubId); assert.deepEqual(s.clubs[p.clubId].tactics.entry, p.entry);
    assert.equal(s.managers, undefined);
    for (const q of all) if (q !== p) { assert.equal(s.clubs[q.clubId].tactics, undefined); assert(!JSON.stringify(s).includes(JSON.stringify(q.entry)), 'se filtra la alineación rival'); }
  }
  const mon = (await st(b)).clubs[b.clubId].roster[0], foreign = await ok(a, 'POST', R + '/command', { command: { type: 'releaseNow', uid: mon } });
  assert.equal(foreign.result.ok, false); assert((await st(b)).clubs[b.clubId].roster.includes(mon));
  test('cada mánager ve lo suyo, no la alineación rival, y no puede tocar otro club');

  // Copia del cliente: solo recibe cambios y debe coincidir siempre con el estado completo
  const merge = (t, p) => { if (p.n !== undefined) t.length = p.n; for (const k of p.d ?? []) delete t[k]; for (const k in p.c) merge(t[k], p.c[k]); for (const k in p.s) t[k] = p.s[k]; };
  const copy = { patches: 0, full: 0 };
  const take = (r) => { if (r.state) { copy.state = r.state; copy.full++; } else if (r.patch) { assert.equal(r.base, copy.version); merge(copy.state, r.patch); copy.patches++; } copy.version = r.version; };
  const same = async () => { take(await ok(a, 'POST', R + '/sync', { base: copy.version ?? -1 })); assert.deepEqual(copy.state, await st(a)); };
  await same();
  const own = copy.state.clubs[a.clubId].roster[0], order = async (command) => { const r = await ok(a, 'POST', R + '/command', { command, base: copy.version }); take(r); return r.result; };
  const moves = [...copy.state.pokemon[own].moves].reverse();
  assert((await order({ type: 'ligaDoublesMoves', uid: own, moves })).ok); assert.deepEqual(copy.state.clubs[a.clubId].tactics.doublesMoves[own], moves);
  assert((await order({ type: 'ligaSeen', list: 'cutscene', id: 'prueba' })).ok); assert.equal((await st(b)).storyFlags, undefined);
  for (const bad of [{ type: 'ligaDoublesMoves', uid: mon, moves }, { type: 'ligaAbility', uid: own, ability: 'nada' }, { type: 'ligaAbility', uid: mon, ability: 'static' }, { type: 'ligaLook', look: { gender: 'male', style: 'zz' } }, { type: 'ligaCupCoach', fixtureId: 'x', entry: [] }, { type: 'ligaSeen', list: 'x', id: 5 }]) assert.equal((await order(bad)).ok, false, bad.type);
  assert.equal((await call(a, 'POST', R + '/command', { command: { type: 'ligaOtra' } })).status, 400);
  await same(); assert.equal(copy.full, 1);
  test('los cambios parciales reproducen el estado, también con las órdenes nuevas');
  const page = await fetch(`http://127.0.0.1:${PORT}/juego/`);
  assert.equal(page.status, 200); assert(page.headers.get('content-security-policy').includes("connect-src 'self'"));
  for (const u of ['%2e%2e/package.json', '..%2f..%2felectron/main.cjs', 'assets', 'noexiste.js']) assert.equal((await fetch(`http://127.0.0.1:${PORT}/juego/${u}`)).status, 404, u);
  test('sirve el juego y nada fuera de su carpeta');
  const root = `http://127.0.0.1:${PORT}`, home = await fetch(root + '/', { redirect: 'manual' });
  assert.equal(home.status, 302); assert.equal(home.headers.get('location'), '/solo/');
  const title = await fetch(root + '/solo/'); assert.equal(title.status, 200); assert(title.headers.get('content-security-policy').includes("worker-src 'self'"));
  assert((await (await fetch(root + '/solo/assets/NewGamePanel-DEUb-yKn.js')).text()).includes('private-create'));
  assert((await (await fetch(root + '/sala')).text()).includes('Crear una liga'));
  for (const u of ['%2e%2e/package.json', '..%2f..%2felectron/main.cjs', 'assets', 'pack-sw.js']) assert.equal((await fetch(root + '/solo/' + u)).status, 404, u);
  test('el título del juego, con la tarjeta de la liga privada, y la sala');

  // Avisos en directo
  let seen = '', after = '', listening = true;
  (async () => { while (listening) { const r = await call(a, 'GET', R + '/wait?after=' + after).catch(() => null); if (r?.status !== 200) return; seen += JSON.stringify(r.body); after = r.body.tick; } })();
  const d0 = (await ok(null, 'GET', R)).date;
  await ok(a, 'POST', R + '/ready', { days: 1 }); await ok(b, 'POST', R + '/ready', { days: 1 });
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await ok(null, 'GET', R)).date, d0);
  const settle = async (p) => { for (const d of (await ok(p, 'GET', R + '/summary')).decisions) { const r = await call(p, 'POST', R + '/command', { command: { type: 'respondInbox', messageId: d.id, accept: d.kind === 'registration' } }); assert([200, 409].includes(r.status), JSON.stringify(r.body)); } };
  for (const p of all) await settle(p);
  for (const p of all) await ok(p, 'POST', R + '/ready', { days: 1 });
  await wait(async () => (await ok(null, 'GET', R)).date > d0);
  assert(seen.includes('"version"')); listening = false;
  assert((await ok(null, 'GET', R)).players.find((p) => p.clubId === a.clubId).online);
  test('el día solo avanza con los tres listos, y llega el aviso en directo');

  const t0 = Date.now(); let days = 0, stuck = 0, date = (await ok(null, 'GET', R)).date;
  while (days < DAYS) {
    const before = date;
    for (const p of all) { await settle(p); const r = await call(p, 'POST', R + '/ready', { days: 7 }); assert([200, 409].includes(r.status), JSON.stringify(r.body)); }
    const now = await wait(async () => { const s = await ok(null, 'GET', R); return !s.running && s; });
    stuck = now.date === before ? stuck + 1 : 0;
    if (stuck > 5) assert.fail(`parado el ${before}: ` + JSON.stringify([now.players, (await Promise.all(all.map((p) => ok(p, 'GET', R + '/summary')))).map((x) => x.decisions)]));
    date = now.date; days += (Date.parse(date) - Date.parse(before)) / 864e5;
    assert.equal(now.notice, null);
    await same();
  }
  assert.equal(copy.full, 1);
  test(`${days} días jugados, siempre con cambios parciales (${Math.round((Date.now() - t0) / days)} ms por día)`);

  // Mánager ausente: vence el plazo y el día avanza
  for (const p of all) await ok(p, 'POST', R + '/ready', { ready: false });
  const d1 = (await ok(null, 'GET', R)).date;
  await ok(a, 'POST', R + '/ready', { days: 1 });
  assert((await ok(null, 'GET', R)).deadline > Date.now());
  await wait(async () => (await ok(null, 'GET', R)).date > d1, 20000);
  test('al vencer el plazo avanza aunque falten dos mánagers');

  // Reinicio brusco: las partidas y las claves siguen valiendo
  await new Promise((r) => setTimeout(r, 1500));
  const s1 = JSON.stringify(await st(b));
   proc.removeAllListeners('exit'); proc.kill('SIGKILL'); await new Promise((r) => proc.on('exit', r)); await start();
  assert.equal(JSON.stringify(await st(b)), s1);
  test('tras matar y reiniciar el servidor, la partida sigue igual');
  // Quitar a un mánager, irse, y que otra persona coja el club
  for (const x of [a, b, c]) await ok(x, 'POST', R + '/ready', { ready: false });
  assert.equal((await call(b, 'POST', R + '/kick', { clubId: c.clubId })).status, 403);
  for (const clubId of [a.clubId, 'noexiste', undefined]) assert.equal((await call(a, 'POST', R + '/kick', { clubId })).status, 400);
  assert.equal((await call(null, 'POST', R + '/leave', {})).status, 401);
  for (const x of [a, b]) await settle(x);
  const d2 = (await ok(null, 'GET', R)).date;
  await ok(a, 'POST', R + '/ready', { days: 1 }); await ok(b, 'POST', R + '/ready', { days: 1 });
  // La última espera de quien sale recibe el aviso
  const cText = (async () => { for (let t = ''; ;) { const r = await call(c, 'GET', R + '/wait?after=' + t); if (r.status !== 200 || r.body.removed) return JSON.stringify(r.body); t = r.body.tick; } })();
  await new Promise((r) => setTimeout(r, 300));
  let left = await ok(a, 'POST', R + '/kick', { clubId: c.clubId });
  assert.equal(left.players.length, 2); assert((await cText).includes('"removed":true'));
  for (const [m, u, d] of [['GET', '/state'], ['GET', '/wait'], ['POST', '/ready', {}]]) assert.equal((await call(c, m, R + u, d)).status, 401);
  await wait(async () => { const s = await ok(null, 'GET', R); return !s.running && s.date > d2; });
  assert.equal((await st(a)).clubs[c.clubId].isPlayer, false);
  test('se quita a un mánager, su clave deja de valer y la liga sigue sin esperarle');
  await ok(a, 'POST', R + '/leave', {});
  left = await ok(null, 'GET', R); assert.equal(left.players.length, 1); assert.equal(left.players[0].clubId, b.clubId); assert(left.players[0].host);
  assert.equal((await call(b, 'POST', R + '/leave', {})).status, 409);
  const free = left.freeClubs.map((x) => x.id), again = free.includes(a.clubId) ? a.clubId : free[0];
  const n = await ok(null, 'POST', R + '/join', { managerName: 'Nuevo', clubId: again });
  proc.removeAllListeners('exit'); proc.kill('SIGKILL'); await new Promise((r) => proc.on('exit', r)); await start();
  assert.equal((await call(a, 'GET', R + '/state')).status, 401); assert.equal((await st(n)).playerClubId, again); assert.equal((await st(b)).playerClubId, b.clubId);
  test('quien creó la sala se va, otro la lleva, el club lo coge otra persona y sobrevive a un reinicio');
  // Liga cerrada: 10 equipos de la 1.ª, con el club elegido
  assert.equal((await call(null, 'POST', '/rooms', { managerName: 'Ana', closed: 'sí' })).status, 400);
  const k = await ok(null, 'POST', '/rooms', { managerName: 'Ana', clubId: 'pallet-fc', closed: true }), K = '/rooms/' + k.code, ks = await ok(null, 'GET', K);
  assert.equal((await call(null, 'POST', '/rooms', { managerName: 'Ana', closed: true, startMoney: 5 })).status, 400);
  assert.equal(k.clubId, 'pallet-fc'); assert(ks.closed); assert.equal(ks.freeClubs.length, 9); assert.equal(ks.players.length, 1);
  const k2 = await ok(null, 'POST', K + '/join', { managerName: 'Beto', clubId: ks.freeClubs[0].id }), kv = (await call(k2, 'GET', K + '/state')).body.state;
  assert.equal(kv.clubs[k2.clubId].money, 100000); assert.equal(kv.clubs[k.clubId].money, 100000);
  assert.equal(kv.clubs[k2.clubId].division, 1); assert.equal(kv.clubs[k.clubId].division, 1); assert(kv.closedLeague);
  test('liga cerrada de 10 equipos con el club elegido');
  assert(!fs.readdirSync(dir).some((f) => f.endsWith('.tmp')));
  console.log('Todo correcto.');
} catch (e) { console.error('FALLO', e); process.exitCode = 1; } finally { proc?.removeAllListeners('exit'); proc?.kill(); setTimeout(() => fs.rmSync(dir, { recursive: true, force: true }), 500); }
