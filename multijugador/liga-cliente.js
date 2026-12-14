// Une la interfaz original del juego con el servidor de la liga.
const code = location.hash.slice(1);
let session = null;
try { session = JSON.parse(localStorage.salas ?? '{}')[code]; } catch { /* sin datos guardados */ }
if (!session) { location.replace('/sala'); throw Error('sin sala'); }
// Por http en la red local el navegador no ofrece randomUUID.
crypto.randomUUID ??= () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));

const base = `/api/rooms/${code}/`, headers = { 'content-type': 'application/json', authorization: 'Bearer ' + session.token };
let api = null, store = null, state = null, version = -1, status = null, syncing = false, watch = null;

function merge(t, p) {
  if (p.n !== undefined) t.length = p.n;
  for (const k of p.d ?? []) delete t[k];
  for (const k in p.c) merge(t[k], p.c[k]);
  for (const k in p.s) t[k] = p.s[k];
}
function install(r) {
  if (r.state) state = r.state;
  else if (!r.patch) return r.version === version;
  else if (r.base !== version) return false;
  else merge(state, r.patch);
  version = r.version; liga.closed = !!state.closedLeague;
  api.n(state);
  newResults();
  for (const w of [...waiting]) w();
  return true;
}
const toast = (t) => store.getState().showToast(t);
const redraw = () => store.setState({ rev: store.getState().rev + 1 });

// El juego espera el resultado en el acto, así que la petición es síncrona.
function command(cmd) {
  const x = new XMLHttpRequest();
  try {
    x.open('POST', base + 'command', false);
    for (const h in headers) x.setRequestHeader(h, headers[h]);
    x.send(JSON.stringify({ command: cmd, base: version }));
    const r = JSON.parse(x.responseText);
    if (x.status !== 200) return { ok: false, reason: r.error, msg: r.error };
    install(r);
    return r.result;
  } catch {
    const msg = 'No hay conexión con el servidor.';
    return { ok: false, reason: msg, msg };
  }
}
async function post(action, data) {
  const res = await fetch(base + action, { method: 'POST', headers, body: JSON.stringify(data) }), r = await res.json();
  if (!res.ok) throw Error(r.error);
  return r;
}
async function sync() {
  if (syncing) return;
  syncing = true;
  try {
    while (version < status.version) {
      const known = version, r = await post('sync', { base: known });
      if (version !== known) continue; // una orden propia llegó antes
      if (!install(r)) version = -1;
      else redraw();
    }
  } catch (e) { toast(e.message); } finally { syncing = false; }
}
// Un partido propio con resultado que aún no se ha visto: ofrecer la repetición.
let known = null;
function newResults() {
  const mine = (state.currentSeason?.fixtures ?? []).filter((f) => f.result && [f.homeClubId, f.awayClubId].includes(state.playerClubId) && f.competition !== 'academy').map((f) => f.id);
  if (known) for (const id of mine) if (!known.has(id) && state.replays?.[id]) watch = id;
  known ??= new Set();
  for (const id of mine) known.add(id);
}

// ---- Partidos en directo, set a set ----
const waiting = new Set();
let planned = null;
const nameOf = (clubId) => status?.players.find((p) => p.clubId === clubId)?.manager;
const duelOf = (id) => status?.duels.find((d) => d.id === id);
const sideOf = (d) => d.home === state.playerClubId ? 'home' : 'away';
const rivalOf = (f) => nameOf(f.homeClubId === state.playerClubId ? f.awayClubId : f.homeClubId);
const fixture = (id) => state.currentSeason?.fixtures.find((f) => f.id === id);
// El partido tal como lo conoce este mánager: en juego (state.live) o ya terminado (resultado y repetición).
function match(id) {
  if (state.live?.matchId === id) return state.live;
  const f = fixture(id), r = f?.result, replay = state.replays?.[id]?.sets;
  const order = replay?.at(-1).order ?? r?.detail?.orders?.at(-1);
  if (!r || !order) return null; // sin repetición basta con el resultado
  const team = (side) => ({ clubId: f[side + 'ClubId'], entry: order[side], bench: [] });
  return { matchId: id, over: true, sets: r.sets, replay, setup: { home: team('home'), away: team('away'), setsToWin: Math.max(r.setsHome, r.setsAway) } };
}
async function duel(data) {
  const r = await post('duel', data);
  setStatus(r.status);
  return r;
}
// Espera a que se cumpla algo en el estado; si depende del rival, enseña un aviso que se puede cancelar.
function until(test, id, text, cancel) {
  if (test()) return Promise.resolve();
  return new Promise((ok, no) => {
    const box = document.createElement('div'), p = document.createElement('p'), clock = document.createElement('small');
    const b = button(cancel, async () => { b.disabled = true; try { await duel({ fixtureId: id, action: 'leave' }); } catch { /* ya no hay nada que cancelar */ } if (!test()) end(() => no(Error('Has dejado de esperar.'))); }, 'duel-cancel');
    const end = (fn) => { waiting.delete(check); clearInterval(tick); box.remove(); fn(); };
    const check = () => { if (test()) end(ok); };
    const draw_ = () => { const t = duelOf(id)?.deadline; clock.textContent = t ? `Le quedan ${Math.max(0, Math.ceil((t - Date.now()) / 1000))} s para decidir.` : ''; };
    const tick = setInterval(draw_, 500);
    box.id = 'liga-wait'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', text);
    p.textContent = text; box.append(p, clock, b); draw_(); waiting.add(check);
    document.body.append(box); b.focus();
  });
}
const alone = async (fn) => {
  if (liga.busy) throw Error('Un momento…');
  liga.busy = true;
  try { return await fn(); } finally { liga.busy = false; }
};
const playSet = ({ start, fixtureId: id, after }) => alone(async () => {
  const f = fixture(id), rival = f && rivalOf(f), done = () => (match(id)?.sets.length ?? 0) > after, was = match(id);
  if (was?.over && !done()) return { setNo: null, play: null };
  const r = await duel(start ? { fixtureId: id, action: 'open' } : { fixtureId: id, action: 'set', after, ...planned }).catch((e) => { if (done()) return { late: true }; throw e; });
  if (r.late) toast('Se acabó el plazo: este set se jugó con el orden anterior.');
  await until(done, id, start ? `Esperando a ${rival} para empezar el partido…` : `Esperando a que ${rival} decida su orden para el próximo set…`, start ? 'Dejar de esperar' : 'Cambiar mi orden');
  const m = match(id), n = after + 1;
  watch = watch === id ? null : watch;
  return { setNo: n, play: { set: m.sets[after], replay: m.replay?.[after] ?? null, view: globalThis.__ligaView({ ...m, sets: m.sets.slice(0, n), replay: m.replay?.slice(0, n) }) } };
});
// Saltar al resultado: el entrenador juega lo que falte. Entre dos humanos puede quedar a la espera del rival.
const finish = ({ fixtureId: id }) => alone(async () => {
  if (!match(id)?.over) {
    await duel({ fixtureId: id, action: 'auto' });
    if (duelOf(id)?.over) await until(() => match(id)?.over, id, 'Recibiendo el resultado…', 'Cerrar');
    else {
      store.getState().closeMatch();
      throw Error(`Tu entrenador se encarga del partido. Verás el resultado cuando ${rivalOf(fixture(id))} termine o acabe el día.`);
    }
  }
  if (watch === id) watch = null;
  draw();
  return { days: 1, playerMatches: 1, seasonEnded: false, blockedByInbox: false };
});
function plan(order, o = {}) {
  planned = { order: [...order], lockOrder: o.lockOrder === true, ...o.disruption === undefined ? {} : { focus: o.disruption }, ...o.gimmickPolicy === undefined ? {} : { gimmickPolicy: o.gimmickPolicy } };
  return { ok: true };
}
// Partido propio de hoy que aún puede jugar este mánager.
function today() {
  let p = null;
  try { p = api.ht(); } catch { /* sin partido */ }
  const d = p && duelOf(p.fixtureId);
  return p && !d?.auto[sideOf(d)] ? p : null;
}
// El rival ya ha confirmado su orden: enseñar cuánto queda para decidir.
const hurry = document.createElement('div');
hurry.id = 'liga-hurry'; hurry.setAttribute('role', 'status');
function drawHurry() {
  const d = status?.duels.find((x) => x.deadline && [x.home, x.away].includes(state.playerClubId) && !x.confirmed[sideOf(x)]);
  if (!d) return hurry.remove();
  hurry.textContent = `${nameOf(d[sideOf(d) === 'home' ? 'away' : 'home'])} ya ha decidido su orden. Te quedan ${Math.max(0, Math.ceil((d.deadline - Date.now()) / 1000))} s.`;
  if (!hurry.isConnected) document.body.append(hurry);
}
// El rival está en la pantalla del partido, esperando.
let invited = null;
function invitation() {
  const d = status?.duels.find((x) => !x.over && [x.home, x.away].includes(state.playerClubId) && x.in[sideOf(x) === 'home' ? 'away' : 'home'] && !x.in[sideOf(x)] && !x.auto[sideOf(x)]);
  if (!d) { invited = null; return null; }
  const who = nameOf(d[sideOf(d) === 'home' ? 'away' : 'home']);
  if (invited !== d.id) { invited = d.id; if (!store.getState().matchOpen) toast(`${who} te espera para jugar vuestro partido.`); }
  return { id: d.id, who };
}

// ---- "Continuar": listo hasta el próximo partido propio (máximo 7 días) ----
const me = () => status?.players.find((p) => p.clubId === state.playerClubId);
const daysTo = (d) => Math.round((Date.parse(d) - Date.parse(state.date)) / 864e5);
async function ready(data) {
  try { setStatus(await post('ready', data)); } catch (e) { toast(e.message); }
}
function next() {
  if (me()?.readyUntil) return toast('Ya estás listo. Faltan: ' + (status.players.filter((p) => !p.readyUntil).map((p) => p.manager).join(', ') || 'nadie') + '.');
  const match_ = today();
  if (match_ && match_.fixture.competition !== 'academy') return store.setState({ matchOpen: true });
  const dates = (state.currentSeason?.fixtures ?? []).filter((f) => !f.result && f.competition !== 'academy' && f.date >= state.date && [f.homeClubId, f.awayClubId].includes(state.playerClubId)).map((f) => daysTo(f.date));
  return ready({ days: Math.max(1, Math.min(7, ...dates)) });
}
const liga = globalThis.__liga = { command, next, playSet, finish, plan, busy: false };

// ---- Barra de la sala ----
const bar = document.createElement('div');
bar.id = 'liga-bar';
const button = (text, fn, id) => { const b = document.createElement('button'); b.textContent = text; b.className = 'btn small'; b.dataset.liga = id; b.onclick = fn; return b; };
function draw() {
  if (!status || !state) return;
  drawHurry();
  const mine = me(), ready_ = status.players.filter((p) => p.readyUntil), span = document.createElement('span');
  const left = status.deadline ? Math.max(0, Math.ceil((status.deadline - Date.now()) / 1000)) : null;
  span.textContent = `Sala ${code} · ${status.running ? 'Avanzando…' : mine?.readyUntil ? `Listo hasta ${mine.readyUntil.slice(5)}, esperando (${ready_.length}/${status.players.length})` : `${ready_.length}/${status.players.length} listos`}${left === null ? '' : ` · ${left} s`}`;
  span.title = status.players.map((p) => `${p.manager} (${p.club}): ${p.readyUntil ? 'listo' : p.pending ? 'decidiendo' : 'jugando'}${p.online ? '' : ', desconectado'}`).join('\n');
  const parts = [span];
  if (mine?.readyUntil && !status.running) parts.push(button('No estoy listo', () => ready({ ready: false }), 'cancel'));
  const call = !status.running && invitation();
  if (call) parts.push(button(`Jugar contra ${call.who}`, openMatch, 'duel'));
  if (watch) parts.push(button('Ver mi partido', () => { const id = watch; watch = null; draw(); store.setState({ spectateId: id, matchOpen: false }); }, 'watch'));
  parts.push(button('Salir', () => location.assign('/sala'), 'exit'));
  bar.replaceChildren(...parts);
}
function setStatus(s) {
  if (status && s.notice && s.notice !== status.notice) toast(s.notice);
  status = s; draw();
  if (s.version > version) sync().then(draw);
}
function openMatch() {
  if (today()) return store.setState({ matchOpen: true, spectateId: null });
  store.getState().openClubTab('tactics');
  toast('Hoy no tienes ningún partido por jugar. Prepara aquí tu alineación.');
}
// Quitado de la liga: la página de sala lo explica y olvida la clave.
function removed() { location.assign('/sala#fuera-' + code); }
async function listen() {
  for (let after = ''; ;) {
    try {
      const res = await fetch(base + 'wait?after=' + after, { headers, signal: AbortSignal.timeout(40000) });
      if (res.status === 401) return removed();
      if (!res.ok) throw Error('sin avisos');
      const r = await res.json();
      if (r.removed) return removed();
      after = r.tick; setStatus(r.status);
      continue;
    } catch { /* se reintenta */ }
    if (bar.firstChild) bar.firstChild.textContent = `Sala ${code} · Conexión perdida; reintentando…`;
    await new Promise((ok) => setTimeout(ok, 2000));
  }
}

// ---- Arranque ----
const css = document.createElement('style');
css.textContent = `#liga-bar{position:fixed;right:14px;bottom:8px;z-index:900;display:flex;gap:8px;align-items:center;padding:4px 10px;border-radius:8px;background:#101019e6;color:#fff;font-size:12px;box-shadow:0 2px 8px #0008;white-space:nowrap}
@media(max-width:767px){#liga-bar{right:4px;bottom:72px}}
body:has(.match-screen) #liga-bar{display:none}
#liga-wait{position:fixed;inset:0;z-index:2000;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;background:#05050ccc;color:#fff;text-align:center;padding:24px}
#liga-hurry{position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:1500;padding:6px 14px;border-radius:8px;background:#8a4a10;color:#fff;font-size:13px;box-shadow:0 2px 8px #0008;pointer-events:none}
#liga-wait p{font-size:18px;margin:0}
#workspace-content{padding-bottom:48px}
.prematch>.first-match-note{flex:none}
[data-testid=chat-button],[data-testid=chat-window],[data-testid=quick-save],[data-testid=quick-save-header]{display:none!important}`;
document.head.append(css);
try {
  const first = await post('sync', { base: -1 });
  // Una copia sin adaptar de estas pantallas podía seguir en la caché del navegador.
  await Promise.all(/*CAMBIADOS*/[].map((f) => fetch(`./assets/${f}`, { cache: 'reload' })));
  // El juego pone "en" al cargar y el navegador ofrecería traducir la página.
  const root = document.documentElement, lang = document.querySelector('script[data-idioma]').dataset.idioma;
  const fixLang = () => { if (root.lang !== lang) root.lang = lang; };
  fixLang();
  new MutationObserver(fixLang).observe(root, { attributes: true, attributeFilter: ['lang'] });
  await import('./assets/index-Cdx623fP.js');
  [api, { t: store }] = await Promise.all([import('./assets/api-BbBSIGbG.js'), import('./assets/store-E-3A0IUe.js')]);
  await import('./assets/gameActions-DqFtR_3d.js');
  install(first);
  const none = async () => toast('No disponible en una liga compartida.');
  store.setState({ phase: 'game', briefing: false, page: 'lobby', openMatch, toTitle: () => location.assign('/sala'), startNewGame: none, loadGame: none, continueLatest: none, rev: store.getState().rev + 1 });
  document.body.append(bar);
  setInterval(() => { if (status?.deadline) draw(); else if (hurry.isConnected) drawHurry(); }, 1000);
  listen();
} catch (e) {
  console.error(e);
  const p = document.createElement('p'), a = document.createElement('a');
  p.textContent = 'No se pudo abrir la liga: ' + e.message + ' '; a.href = '/sala'; a.textContent = 'Volver a la sala'; p.append(a); document.body.append(p);
}
addEventListener('hashchange', () => location.reload());
