// Servidor de liga multijugador. Sin dependencias: solo Node.
// Uso: node servidor.mjs [--lan] [--puerto 8787] [--datos carpeta] [--juego ruta/app_src]
// Por defecto solo acepta conexiones de este equipo; --lan lo abre a la red local.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as sim from './sim.multi.mjs';
import { openGame } from './juego.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i < 0 ? def : process.argv[i + 1]; };
const PORT = Number(arg('puerto', 8787)), HOST = process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1';
const DATA = path.resolve(arg('datos', path.join(here, 'partidas')));
const GAME = openGame(path.resolve(arg('juego', path.join(here, '../resources/app_src'))), path.join(here, 'cliente'));
const SOLO = openGame(path.resolve(arg('juego', path.join(here, '../resources/app_src'))), path.join(here, 'cliente-solo'), true); // título y modos para uno
const DUEL_SECONDS = 300; // plazo normal para decidir entre sets cuando el rival ya ha decidido
const MAX_ROOMS = 20, MAX_BODY = 64 * 1024, MAX_STREAMS = 8, WAIT_MS = 25000, GONE_MS = 10000;
const PAGE = fs.readFileSync(path.join(here, 'sala.html'));
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Órdenes que un mánager puede enviar. Quedan fuera el editor, avanzar el día y los partidos en directo (van por "duel").
const COMMANDS = new Set(`setTactics setTeamSheet setTypeCupRefusals markInboxRead markAllInboxRead markMenuSeen addListingAlert
  removeListingAlert toggleWatch setWatchNote acceptCounter adviseRetirement agentSwitch answerPress applySquadPreset auctionAction
  bulkRenewContracts buyCandy buyEgg buyEvoStone buyItem buyKeyItem buyLegendCandy buyMemoryCandy buyMint buyShinyEgg
  buySignatureDrive buySkillDrive buySpecialCandy buyYouthCandy cancelListing cancelScoutMission changeListingPrice delegatePress
  discardEgg equipItem fireStaff hireStaff improveArrival juniorDraftPick listForSale loanIn loanOut managerTalk miracleTrade
  offerFee offerRenewal offerWage raiseBid releaseAtSeasonEnd releaseNow remodelStadium renameSquadPreset renewStaff respondInbox
  runJuniorLeague saveSquadPreset sellItem sellPromotionMint setCaptain setEvoOff setGimmickOn setNickname setNotForSale
  setPressByCoach setPressOff setRegistration setRegistrations setRole setTrainingCenter setTrainingFocus signFreeAgent signLegend
  signSponsors sisterApply sisterOffer skipPress startNegotiation startScoutMission topDamagePick upgradeStadium useCandy
  useEvoStone useFiveDrive useLegendCandy useMemoryCandy useMint useSkillDrive useSpecialCandy useYouthCandy withdrawArrival
  withdrawBid ligaLook ligaSeen ligaAbility ligaDoublesMoves ligaCupCoach`.split(/\s+/));

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const sha = (t) => createHash('sha256').update(t).digest();
const cleanName = (v) => {
  const n = typeof v === 'string' ? v.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim() : '';
  if (!n || [...n].length > 24) throw new Fail(400, 'El nombre debe tener entre 1 y 24 caracteres.');
  return n;
};

// ---- Salas ----
const rooms = new Map();
const file = (code) => path.join(DATA, code + '.json.gz');

function save(room) {
  clearTimeout(room.saveTimer); room.saveTimer = null;
  const meta = JSON.stringify({ format: 1, code: room.code, name: room.name, lang: room.lang, turnSeconds: room.turnSeconds, duelSeconds: room.duelSeconds, open: room.open, hostClubId: room.hostClubId, players: room.players });
  const tmp = file(room.code) + '.tmp';
  fs.writeFileSync(tmp, zlib.gzipSync(meta + '\n' + room.json, { level: 3 }));
  fs.renameSync(tmp, file(room.code)); // si se corta la luz a medias, queda la copia anterior
}
function load(code) {
  const raw = zlib.gunzipSync(fs.readFileSync(file(code))).toString('utf8'), cut = raw.indexOf('\n'), meta = JSON.parse(raw.slice(0, cut));
  if (meta.format !== 1) throw Error('formato desconocido');
  return runtime({ ...meta, json: raw.slice(cut + 1) });
}
function runtime(r) {
  return { duelSeconds: DUEL_SECONDS, ...r, state: JSON.parse(r.json), version: Date.now(), /* sigue creciendo tras un reinicio */ ready: new Map(), tick: Date.now(), streams: new Map(), recent: new Map(), views: new Map(), sent: new Map(), running: false, timer: null, deadline: null, clocks: new Map(), saveTimer: null, notice: null };
}
// El estado cambió: copia de seguridad en memoria, guardado aplazado y aviso a todos.
function commit(room, now = false) {
  room.json = JSON.stringify(room.state); room.version++; room.views.clear();
  if (now) save(room); else room.saveTimer ??= setTimeout(() => { try { save(room); } catch (e) { console.error('No se pudo guardar', room.code, e.message); } }, 1000);
  broadcast(room);
}
function rollback(room) { room.state = JSON.parse(room.json); sim.resetCaches(); }
// El simulador guarda la partida "cargada" y el idioma en variables globales: prepararlas antes de cada uso.
let current = null;
function use(room) { if (current !== room) { sim.resetCaches(); current = room; } sim.setLanguage(room.lang); return room.state; }

function status(room) {
  const s = use(room);
  return {
    code: room.code, name: room.name, version: room.version, date: s.date, season: s.season, open: room.open, closed: !!s.closedLeague, turnSeconds: room.turnSeconds, deadline: room.deadline, running: room.running, notice: room.notice, duelSeconds: room.duelSeconds,
    duels: sim.duels(s).map((d) => ({ ...d, deadline: room.clocks.get(d.id)?.deadline ?? null })),
    players: room.players.map((p) => ({ clubId: p.clubId, club: sim.clubName(p.clubId), manager: p.name, host: p.clubId === room.hostClubId, online: !!room.streams.get(p.clubId)?.size || room.recent.has(p.clubId), readyUntil: room.ready.get(p.clubId) ?? null, pending: sim.pending(s, p.clubId).length })),
  };
}
function broadcast(room) {
  room.tick++;
  if (![...room.streams.values()].some((set) => set.size)) return;
  const data = { tick: room.tick, status: status(room) };
  for (const set of room.streams.values()) for (const res of [...set]) { set.delete(res); send(res, 200, data); }
}
const freeClubs = (room) => {
  const s = use(room), division = s.clubs[room.hostClubId].division, taken = new Set(room.players.map((p) => p.clubId));
  return Object.values(s.clubs).filter((c) => c.division === division && !taken.has(c.id)).map((c) => ({ id: c.id, name: sim.clubName(c.id) })).sort((a, b) => a.name.localeCompare(b.name));
};
function addPlayer(room, clubId, name) {
  const token = randomBytes(32).toString('base64url');
  room.players.push({ clubId, name, tokenHash: sha(token).toString('hex') });
  return token;
}
// La IA pasa a llevar el club. Su clave deja de valer y el club queda libre para otra persona.
function removePlayer(room, p) {
  if (room.players.length < 2) throw new Fail(409, 'Eres el único mánager de la sala.');
  try { sim.removeManager(use(room), p.clubId); } catch (e) { rollback(room); console.error('No se pudo quitar', room.code, e); throw new Fail(500, 'No se pudo pasar el club a la IA.'); }
  room.players = room.players.filter((x) => x !== p);
  if (room.hostClubId === p.clubId) room.hostClubId = room.players[0].clubId;
  room.ready.delete(p.clubId); room.sent.delete(p.clubId);
  for (const res of room.streams.get(p.clubId) ?? []) send(res, 200, { removed: true });
  room.streams.delete(p.clubId); clearTimeout(room.recent.get(p.clubId)); room.recent.delete(p.clubId);
  updateClocks(room); updateTimer(room); commit(room, true); pump(room);
}
function newCode() {
  for (;;) { const c = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''); if (!rooms.has(c)) return c; }
}

// ---- Avance del día ----
const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const isReady = (room, clubId) => (room.ready.get(clubId) ?? '') > room.state.date;
function stopTimer(room) { clearTimeout(room.timer); room.timer = null; room.deadline = null; }
function updateTimer(room) {
  const ready = room.players.filter((p) => isReady(room, p.clubId)).length;
  if (!room.turnSeconds || !ready || ready === room.players.length) return stopTimer(room);
  if (room.timer) return;
  startTimer(room, Date.now() + room.turnSeconds * 1000);
}
function startTimer(room, deadline) {
  clearTimeout(room.timer); room.deadline = deadline;
  room.timer = setTimeout(() => { stopTimer(room); pump(room, true); }, deadline - Date.now());
}
// ---- Partidos en directo ----
const away = (room) => new Set(room.players.filter((p) => isReady(room, p.clubId)).map((p) => p.clubId));
// Entre dos humanos: cuando uno ha confirmado el próximo set, el otro tiene un plazo. Si se acaba, juega con el orden que tenía.
function updateClocks(room) {
  const live = new Map(sim.duels(use(room)).filter((d) => d.started && !d.over && (d.confirmed.home || d.confirmed.away)).map((d) => [d.id, d]));
  for (const [id, c] of room.clocks) if (live.get(id)?.sets !== c.sets) { clearTimeout(c.timer); room.clocks.delete(id); }
  if (room.duelSeconds) for (const [id, d] of live) if (!room.clocks.has(id)) {
    const fire = () => {
      if (room.running) { room.clocks.get(id).timer = setTimeout(fire, 500); return; }
      duelStep(room, () => sim.duelTick(use(room), id, away(room), true));
    };
    room.clocks.set(id, { sets: d.sets, deadline: Date.now() + room.duelSeconds * 1000, timer: setTimeout(fire, room.duelSeconds * 1000) });
  }
}
function duelStep(room, fn) {
  try { fn(); } catch (e) { console.error('Error en un partido en directo', room.code, e); rollback(room); room.notice = 'Error al jugar el set; se ha recuperado el punto anterior.'; }
  updateClocks(room); commit(room);
}
// Quien dice "Listo" deja sus partidos a su entrenador, y nadie tiene que esperarle.
function leaveDuels(room, clubId) {
  const open = sim.duels(use(room)).filter((d) => !d.over && [d.home, d.away].includes(clubId));
  if (open.length) duelStep(room, () => { for (const d of open) sim.duel(use(room), clubId, { fixtureId: d.id, action: 'auto' }, away(room)); });
}

// Avanza mientras todos estén listos. Con force (se acabó el tiempo) avanza un día aunque falte alguien.
async function pump(room, force = false) {
  if (room.running) return;
  room.running = true; room.notice = null;
  try {
    while (force || room.players.every((p) => isReady(room, p.clubId))) {
      const s = use(room), before = new Map(room.players.map((p) => [p.clubId, new Set(sim.pending(s, p.clubId).map((m) => m.id))]));
      let r = sim.advanceDay(s);
      if (!r.days && force) {
        for (const p of room.players) if (!isReady(room, p.clubId)) sim.resolveAbsent(s, p.clubId);
        r = sim.advanceDay(s);
      }
      const advanced = r.days > 0;
      for (const p of room.players) {
        const now = sim.pending(s, p.clubId);
        // Una decisión nueva (o la que bloquea) cancela el "Listo" de ese mánager.
        if (advanced ? now.some((m) => !before.get(p.clubId).has(m.id)) : now.length) room.ready.delete(p.clubId);
      }
      if (!advanced && !r.waitingFor?.length) { room.ready.clear(); room.notice = 'El simulador no puede avanzar este día.'; }
      for (const [id, until] of room.ready) if (until <= s.date) room.ready.delete(id);
      updateClocks(room); commit(room, advanced);
      force = false;
      if (!advanced) break;
      await new Promise((ok) => setImmediate(ok)); // atender peticiones entre un día y otro
    }
  } catch (e) {
    console.error('Error al avanzar', room.code, e);
    rollback(room); room.ready.clear(); room.notice = 'Error al avanzar el día; se ha recuperado el día anterior.';
  } finally {
    room.running = false; updateTimer(room); broadcast(room);
  }
}

// ---- Vistas ----
function view(room, clubId) {
  let v = room.views.get(clubId);
  if (!v) room.views.set(clubId, v = zlib.gzipSync(JSON.stringify({ version: room.version, state: sim.managerView(use(room), clubId) }), { level: 1 }));
  return v;
}
// Cambios entre la última vista enviada a este mánager y la actual. Si el cliente no tenía esa vista, va entera.
function delta(room, clubId, base) {
  const prev = room.sent.get(clubId);
  if (prev?.version === room.version && base === room.version) return { version: room.version };
  const next = prev?.version === room.version ? prev.view : sim.managerView(use(room), clubId);
  room.sent.set(clubId, { version: room.version, view: next });
  return prev && prev.version === base ? { version: room.version, base, patch: diff(prev.view, next) ?? {} } : { version: room.version, state: next };
}
const isObj = (v) => v !== null && typeof v === 'object';
// s: valores nuevos, c: cambios dentro de un valor, d: claves borradas, n: longitud de la lista.
function diff(a, b) {
  const out = {}, list = Array.isArray(b);
  for (const k in b) {
    const x = a[k], y = b[k];
    if (x === y || y === undefined && !list) { if (y === undefined && x !== undefined) (out.d ??= []).push(k); continue; }
    if (isObj(x) && isObj(y) && Array.isArray(x) === Array.isArray(y)) { const d = diff(x, y); if (d) (out.c ??= {})[k] = d; } else (out.s ??= {})[k] = y;
  }
  if (list) { if (a.length !== b.length) out.n = b.length; } else for (const k in a) if (a[k] !== undefined && !(k in b)) (out.d ??= []).push(k);
  for (const _ in out) return out;
  return null;
}
function summary(room, clubId) {
  const s = use(room), club = s.clubs[clubId], league = s.currentSeason?.leagues.find((l) => !l.academy && l.clubIds.includes(clubId));
  const fixtures = (s.currentSeason?.fixtures ?? []).filter((f) => f.homeClubId === clubId || f.awayClubId === clubId);
  const game = (f) => ({ date: f.date, competition: f.competition, home: sim.clubName(f.homeClubId), away: sim.clubName(f.awayClubId), ...f.result ? { score: f.result.setsHome + '-' + f.result.setsAway } : {} });
  return {
    ...status(room),
    me: { clubId, club: sim.clubName(clubId), division: club.division, money: club.money },
    table: league ? sim.leagueTable(league, s.currentSeason.fixtures).map((r, i) => ({ pos: i + 1, clubId: r.clubId, club: sim.clubName(r.clubId), points: r.points, human: room.players.some((p) => p.clubId === r.clubId) })) : [],
    last: fixtures.filter((f) => f.result).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5).map(game),
    next: fixtures.filter((f) => !f.result).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 5).map(game),
    decisions: sim.pending(s, clubId).map((m) => ({ id: m.id, date: m.date, kind: m.kind, title: sim.text(m.text?.title) || m.title, body: sim.text(m.text?.body) || m.body })),
  };
}

// ---- HTTP ----
async function body(req) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw new Fail(415, 'Se esperaba JSON.');
  const parts = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > MAX_BODY) throw new Fail(413, 'Petición demasiado grande.'); parts.push(c); }
  let v;
  try {
    v = JSON.parse(Buffer.concat(parts).toString('utf8'), (k, x) => { if (BAD.has(k) || BAD.has(x)) throw Error('clave'); return x; });
  } catch { throw new Fail(400, 'JSON no válido.'); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Fail(400, 'JSON no válido.');
  return v;
}
// El simulador busca por clave en objetos normales: estos nombres devolverían cosas que no son datos.
const BAD = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);
function auth(room, req) {
  const token = /^Bearer (\S{20,100})$/.exec(req.headers.authorization ?? '')?.[1], hash = sha(token ?? '');
  const p = token && room.players.find((x) => timingSafeEqual(Buffer.from(x.tokenHash, 'hex'), hash));
  if (!p) throw new Fail(401, 'Clave de mánager no válida.');
  return p;
}
const idle = (room) => { if (room.running) throw new Fail(409, 'El día está avanzando; espera un momento.'); };

const routes = {
  'POST create': async (_, req) => {
    const b = await body(req);
    if (rooms.size >= MAX_ROOMS) throw new Fail(429, `Ya hay ${MAX_ROOMS} salas en este servidor.`);
    const managerName = cleanName(b.managerName), name = b.name ? cleanName(b.name) : 'Liga de ' + managerName, lang = b.lang === 'ko' ? 'ko' : 'en';
    const turnSeconds = b.turnSeconds === undefined ? 0 : b.turnSeconds;
    if (!Number.isInteger(turnSeconds) || turnSeconds && (turnSeconds < 10 || turnSeconds > 7 * 86400)) throw new Fail(400, 'El plazo debe ser 0 (sin plazo) o entre 10 segundos y 7 días.');
    const duelSeconds = b.duelSeconds === undefined ? DUEL_SECONDS : b.duelSeconds;
    if (!Number.isInteger(duelSeconds) || duelSeconds && (duelSeconds < 10 || duelSeconds > 3600)) throw new Fail(400, 'El plazo entre sets debe ser 0 (sin plazo) o entre 10 segundos y 1 hora.');
    if (b.clubId !== undefined && !clubs.some((c) => c.id === b.clubId)) throw new Fail(400, 'Ese club no existe.');
    const difficulty = ['normal', 'hard', 'veryHard'].includes(b.difficulty) ? b.difficulty : 'normal';
    current = null;
    if (b.closed !== undefined && typeof b.closed !== 'boolean') throw new Fail(400, 'Formato de liga no válido.');
    if (b.startMoney !== undefined && ![0, 100000, 250000].includes(b.startMoney)) throw new Fail(400, 'Dinero inicial no válido.');
    const state = (b.closed ? sim.newClosedWorld : sim.newWorld)({ seed: randomBytes(12).toString('hex'), managerName, difficulty, ...b.closed ? { money: b.startMoney === 0 ? null : b.startMoney ?? 100000 } : {}, ...b.clubId ? { clubId: b.clubId } : {} }, lang);
    const room = runtime({ code: newCode(), name, lang, turnSeconds, duelSeconds, open: true, hostClubId: state.playerClubId, players: [], json: JSON.stringify(state) });
    const token = addPlayer(room, room.hostClubId, managerName);
    rooms.set(room.code, room); save(room);
    return { code: room.code, token, clubId: room.hostClubId };
  },
  'POST duel': async (room, req) => {
    const p = auth(room, req), b = await body(req), s = use(room); idle(room);
    if (!['open', 'leave', 'set', 'auto'].includes(b.action)) throw new Fail(400, 'Acción no permitida.');
    if ((b.action === 'open' || b.action === 'auto') && sim.pending(s, p.clubId).length) throw new Fail(409, 'Tienes decisiones pendientes. Respóndelas antes de jugar.');
    if (b.action === 'open' || b.action === 'set') room.ready.delete(p.clubId); // vuelve a estar jugando
    let r;
    try { r = sim.duel(s, p.clubId, b, away(room)); } catch (e) { rollback(room); console.error('Duelo fallido', b.action, e); throw new Fail(500, 'No se pudo jugar el set.'); }
    if (!r.ok) throw new Fail(409, r.reason);
    // Jugando un partido nadie se queda sin día a mitad de set.
    if (room.timer) startTimer(room, Math.max(room.deadline, Date.now() + (room.duelSeconds || DUEL_SECONDS) * 1000));
    updateClocks(room); updateTimer(room); commit(room);
    return { late: r.late === true, version: room.version, status: status(room) };
  },
  'GET clubs': () => ({ clubs }),
  'GET room': (room) => ({ ...status(room), freeClubs: room.open ? freeClubs(room) : [] }),
  'POST join': async (room, req) => {
    const b = await body(req); idle(room);
    if (!room.open) throw new Fail(403, 'La sala está cerrada.');
    const name = cleanName(b.managerName);
    if (!freeClubs(room).some((c) => c.id === b.clubId)) throw new Fail(409, 'Ese club no está libre.');
    try { sim.addManager(use(room), b.clubId, name); } catch (e) { rollback(room); throw e; }
    const token = addPlayer(room, b.clubId, name);
    commit(room, true);
    return { code: room.code, token, clubId: b.clubId };
  },
  'POST settings': async (room, req) => {
    const p = auth(room, req), b = await body(req);
    if (p.clubId !== room.hostClubId) throw new Fail(403, 'Solo quien creó la sala puede cambiarla.');
    if (typeof b.open !== 'boolean') throw new Fail(400, 'Falta "open".');
    room.open = b.open; commit(room, true);
    return status(room);
  },
  'POST leave': async (room, req) => {
    const p = auth(room, req); await body(req); idle(room);
    removePlayer(room, p);
    return { left: true };
  },
  'POST kick': async (room, req) => {
    const p = auth(room, req), b = await body(req); idle(room);
    if (p.clubId !== room.hostClubId) throw new Fail(403, 'Solo quien lleva la sala puede quitar a un mánager.');
    const q = room.players.find((x) => x.clubId === b.clubId);
    if (!q || q === p) throw new Fail(400, 'Ese mánager no está en la sala.');
    removePlayer(room, q);
    return status(room);
  },
  'GET state': (room, req, res) => {
    const z = view(room, auth(room, req).clubId);
    res.writeHead(200, { ...HEADERS, 'content-type': 'application/json; charset=utf-8', 'content-encoding': 'gzip', 'content-length': z.length }); res.end(z);
  },
  'GET summary': (room, req) => summary(room, auth(room, req).clubId),
  'POST command': async (room, req) => {
    const p = auth(room, req), b = await body(req), cmd = b.command; idle(room);
    if (!cmd || typeof cmd !== 'object' || !COMMANDS.has(cmd.type)) throw new Fail(400, 'Orden no permitida.');
    let r;
    try { r = (cmd.type.startsWith('liga') ? sim.extraCommand : sim.runCommand)(use(room), p.clubId, cmd); } catch (e) { rollback(room); console.error('Orden fallida', cmd.type, e.message); throw new Fail(400, 'La orden no es válida.'); }
    // "raw" es una excepción capturada dentro del simulador: puede haber dejado cambios a medias.
    if (!r.ok && r.msg?.raw !== undefined) { rollback(room); throw new Fail(400, 'La orden no es válida.'); }
    const out = JSON.stringify(r);
    commit(room);
    return { result: JSON.parse(out), ...Number.isInteger(b.base) ? delta(room, p.clubId, b.base) : { version: room.version } };
  },
  'POST sync': async (room, req) => {
    const p = auth(room, req), b = await body(req);
    return delta(room, p.clubId, b.base);
  },
  'POST ready': async (room, req) => {
    const p = auth(room, req), b = await body(req), days = b.days === undefined ? 1 : b.days;
    if (b.ready === false) room.ready.delete(p.clubId);
    else {
      if (!Number.isInteger(days) || days < 1 || days > 7) throw new Fail(400, 'Se puede estar listo para entre 1 y 7 días.');
      if (!room.running && sim.pending(use(room), p.clubId).length) throw new Fail(409, 'Tienes decisiones pendientes. Respóndelas antes de seguir.');
      room.ready.set(p.clubId, addDays(room.state.date, days));
      if (!room.running) leaveDuels(room, p.clubId);
    }
    updateTimer(room); broadcast(room); pump(room);
    return status(room);
  },
  // Espera larga: responde en cuanto algo cambia, o a los 25 s. Pasa por cualquier túnel o proxy, al contrario que una respuesta abierta.
  'GET wait': (room, req, res) => {
    const p = auth(room, req), id = p.clubId, isNew = !room.streams.get(id)?.size && !room.recent.has(id);
    const set = room.streams.get(id) ?? new Set();
    if (set.size >= MAX_STREAMS) throw new Fail(429, 'Demasiadas conexiones abiertas.');
    room.streams.set(id, set);
    // Entre una espera y la siguiente sigue contando como conectado.
    clearTimeout(room.recent.get(id));
    room.recent.set(id, 0);
    const answer = () => { set.delete(res); if (!res.headersSent) send(res, 200, { tick: room.tick, status: status(room) }); };
    const timer = setTimeout(answer, WAIT_MS);
    res.on('close', () => {
      clearTimeout(timer); set.delete(res);
      if (room.streams.get(id) !== set || set.size) return;
      clearTimeout(room.recent.get(id));
      room.recent.set(id, setTimeout(() => { room.recent.delete(id); broadcast(room); }, GONE_MS));
    });
    if (isNew) broadcast(room);
    if (req.after !== String(room.tick)) answer(); else set.add(res);
  },
};
const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
const send = (res, code, data) => {
  let out = Buffer.from(JSON.stringify(data)); const big = out.length > 4096;
  if (big) out = zlib.gzipSync(out, { level: 1 });
  res.writeHead(code, { ...HEADERS, 'content-type': 'application/json; charset=utf-8', ...big ? { 'content-encoding': 'gzip' } : {} }); res.end(out);
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x').pathname;
    if (req.method === 'GET' && url === '/' && SOLO.ready) { res.writeHead(302, { ...HEADERS, location: '/solo/' }); return res.end(); }
    if (req.method === 'GET' && (url === '/' || url === '/sala')) {
      res.writeHead(200, { ...HEADERS, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
      return res.end(PAGE);
    }
    if (req.method === 'GET' && url.startsWith('/solo/')) { if (await SOLO.serve(url.slice(6), res)) return; throw new Fail(404, 'No existe.'); }
    if (req.method === 'GET' && url.startsWith('/juego/')) { if (await GAME.serve(url.slice(7), res)) return; throw new Fail(404, 'No existe.'); }
    const m = /^\/api\/(?:(clubs)|rooms(?:\/([A-Z2-9]{6})(?:\/([a-z]+))?)?)$/.exec(url);
    const action = m && (m[1] ?? m[3] ?? (m[2] ? 'room' : 'create')), route = m && routes[`${req.method} ${action}`];
    if (!route || ['room', 'create', 'clubs'].includes(m[3])) throw new Fail(404, 'No existe.');
    const room = m[2] ? rooms.get(m[2]) : null;
    req.after = new URL(req.url, 'http://x').searchParams.get('after');
    if (m[2] && !room) throw new Fail(404, 'No hay ninguna sala con ese código.');
    const out = await route(room, req, res);
    if (out !== undefined && !res.headersSent) send(res, 200, out);
  } catch (e) {
    if (!(e instanceof Fail)) console.error(e);
    if (!res.headersSent) send(res, e.status ?? 500, { error: e instanceof Fail ? e.message : 'Error interno.' }); else res.end();
  }
});

fs.mkdirSync(DATA, { recursive: true });
for (const f of fs.readdirSync(DATA)) {
  const code = /^([A-Z2-9]{6})\.json\.gz$/.exec(f)?.[1];
  if (code) try { rooms.set(code, load(code)); updateClocks(rooms.get(code)); } catch (e) { console.error('No se pudo abrir la partida', f, e.message); }
}
const clubs = Object.keys(sim.newWorld({ seed: 'lista', managerName: 'x' }).clubs).map((id) => ({ id, name: sim.clubName(id) })).sort((a, b) => a.name.localeCompare(b.name));

function close() {
  for (const r of rooms.values()) if (r.saveTimer) try { save(r); } catch (e) { console.error('No se pudo guardar', r.code, e.message); }
  process.exit(0);
}
process.on('SIGINT', close); process.on('SIGTERM', close);
// Con 5 s (valor normal) Node puede cerrar una conexión justo cuando llega una petición, al terminar un día largo.
server.keepAliveTimeout = 120000;
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `El puerto ${PORT} está ocupado. Prueba con --puerto ${PORT + 1}` : e.message); process.exit(1); });
server.listen(PORT, HOST, () => console.log(`Servidor listo en http://localhost:${PORT}${HOST === '0.0.0.0' ? ' (abierto a la red local)' : ''}\nPartidas guardadas: ${rooms.size} en ${DATA}`));
