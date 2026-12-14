// ---- Varios mánagers en un mismo mundo (se añade al final del simulador) ----
// El mánager "activo" vive en la raíz del estado, como en el juego original.
// Los demás esperan en state.managers[clubId] con sus propios datos.
const __FIELDS = ['inbox', 'managerName', 'managerLook', 'turnRoster', 'typeCupRefusals', 'sponsors', 'press', 'career', 'fanVotes', 'pokedex', 'sister', 'fans', 'live', 'perspectiveFixtureId', 'legendEvent', 'offseason', 'ceremoniesSeen', 'storyFlags'];
let __world = 0; // >0: se ejecuta código del mundo, que puede cambiar de mánager activo
function __humans(s) { return s.managers ? [...Object.keys(s.managers), s.playerClubId].sort() : [s.playerClubId]; }
function __hum(s, id) { return !!id && (id === s.playerClubId || !!s.managers?.[id]); }
function __enter(s, id) {
  if (s.playerClubId === id) return;
  const next = s.managers?.[id];
  if (!next) throw Error('mánager desconocido: ' + id);
  const prev = {};
  for (const k of __FIELDS) if (k in s) { prev[k] = s[k]; delete s[k]; }
  // Dos partes de datos personales son en realidad del mundo: se comparten.
  if (prev.press?.ai && next.press) next.press.ai = prev.press.ai;
  if (s.economy) { prev.negotiations = s.economy.negotiations; s.economy.negotiations = next.negotiations ?? []; }
  if (s.loans) { prev.loanOffers = s.loans.offers; s.loans.offers = next.loanOffers ?? []; }
  // Subastas: 'player' es siempre el mánager activo; los demás humanos figuran como 'club:<id>'.
  const auction = s.economy?.auction;
  if (auction) {
    const swap = (v) => v === 'player' ? 'club:' + s.playerClubId : v === 'club:' + id ? 'player' : v;
    for (const lot of auction.lots) { lot.leader = swap(lot.leader); if ('winner' in lot) lot.winner = swap(lot.winner); }
    auction.playerClubId = id;
  }
  delete s.managers[id];
  s.managers[s.playerClubId] = prev;
  for (const k of __FIELDS) if (k in next) s[k] = next[k];
  s.playerClubId = id;
}
// ¿Es X el club del mánager? En código del mundo vale cualquiera, y pasa a ser el activo.
function __is(s, id) {
  if (!id) return false;
  if (__world && s.managers?.[id]) __enter(s, id);
  return id === s.playerClubId;
}
function __human(s, id) { return __world ? __is(s, id) : __hum(s, id); }
function __as(s, id, fn, world = 0) {
  const back = s.playerClubId, w = __world;
  __world = world;
  try { __enter(s, id); return fn(); } finally { __enter(s, back); __world = w; }
}
function __inWorld(s, fn) { return s.managers ? __as(s, s.playerClubId, fn, 1) : fn(); }
// Ejecuta una función personal para cada mánager; devuelve el primer resultado "verdadero".
function __each(s, fn) {
  if (!s.managers) return fn();
  let first, out;
  for (const id of __humans(s)) { out = __as(s, id, fn); if (first === undefined && out && !(Array.isArray(out) && !out.length)) first = out; }
  return first ?? out;
}
// Ejecuta fn desde la perspectiva de cada humano que esté en la lista de clubes.
function __local(s, clubIds, fn) { for (const id of __humans(s)) if (clubIds.includes(id)) __as(s, id, fn); }
function __anyHuman(s, clubIds) { return clubIds.some((id) => __hum(s, id)); }
function* __mine(s, rows) { for (const r of rows) if (__is(s, r.clubId)) yield r; }
function* __messages(s) { yield* s.inbox; for (const m of Object.values(s.managers ?? {})) yield* m.inbox; }
const __NEWS = new Set(['inbox.legendJoinedAiTitle', 'inbox.legend015AgentJoinedTitle', 'inbox.legend015FreeMarketTitle', 'inbox.mythicalListingTitle', 'inbox.legendListingTitle', 'inbox.legendReleasedTitle', 'overseas.championTitle', 'inbox.auctionOpenTitle', 'inbox.windowOpenTitle', 'agent.debutWindowTitle', 'inbox.aiPointsDeducted', 'awards.letterTitle']);
function Q(s, m) {
  return __world && s.managers && __NEWS.has(m.title?.key) ? __each(s, () => Q__one(s, structuredClone(m))) : Q__one(s, m);
}
// API para el servidor
// El calendario se crea al empezar la temporada: los partidos de quien llega después estaban marcados como de la IA, sin repetición.
function __tiers(s) {
  const full = s.simTiers?.full ?? 'full', standard = s.simTiers?.standard ?? 'standard';
  for (const f of s.currentSeason?.fixtures ?? []) {
    if (f.result || f.competition === 'type' || s.duels?.[f.id]?.match) continue;
    if (__hum(s, f.homeClubId) || __hum(s, f.awayClubId)) f.tier = full; else if (f.tier === full) f.tier = standard;
  }
}
function addManager(s, clubId, name) {
  if (!s.clubs[clubId]) throw Error('club desconocido: ' + clubId);
  if (__hum(s, clubId)) throw Error('club ocupado: ' + clubId);
  (s.managers ??= {})[clubId] = { inbox: [], managerName: name, turnRoster: [...s.clubs[clubId].roster], ...s.managerLook ? { managerLook: structuredClone(s.managerLook) } : {}, ...s.press ? { press: { log: [], season: { season: s.season, count: 0 }, ...s.press.ai ? { ai: s.press.ai } : {} } } : {}, ...s.sister ? { sister: { offers: [] } } : {}, ...s.fans ? { fans: { reactions: [] } } : {} };
  s.clubs[clubId].isPlayer = true;
  // Convenios de club asociado que firmó la IA: ni este club los conserva ni otros lo tienen de socio.
  delete s.clubs[clubId].sister015;
  for (const c of Object.values(s.clubs)) if (c.sister015?.clubId === clubId) delete c.sister015;
  // Pujas que la IA abrió en nombre de este club antes de que llegara el humano.
  for (const b of s.economy?.bidRounds ?? []) if (b.stage === 'bidding') b.offers = b.offers.filter((o) => o.clubId !== clubId);
  __as(s, clubId, () => {
    const t = N('inbox.welcomeTitle', { manager: name }), b = N('inbox.welcomeBody', { club: P('club', clubId), top: P('league', '1') });
    Q(s, { eventId: 'welcome', kind: 'info', title: t, body: b });
    ACe(s, s.date); s.sister && ZMe(s, s.date);
  });
  __tiers(s);
  return s;
}
// Un mánager se va (o lo quitan): la IA lleva su club desde ahora, con la plantilla y el dinero que tenga.
const __OWN_CLUB = ['tactics', 'squadPresets', 'watchlist', 'watchNotes', 'listingAlerts', 'menuSeen', 'scoutMission', 'arrivals', 'worldMarket'];
function removeManager(s, clubId) {
  if (!__hum(s, clubId)) throw Error('no es un mánager: ' + clubId);
  const rest = __humans(s).filter((id) => id !== clubId);
  if (!rest.length) throw Error('es el último mánager');
  const w = __world;
  __world = 0; B9(true);
  try {
    b7e(s);
    if (s.playerClubId === clubId) __enter(s, rest[0]);
    // El propio juego sabe decidir por un club sin mánager: responde las cartas, completa la plantilla y la inscribe.
    __as(s, clubId, () => { for (const a of [...s.clubs[clubId].arrivals ?? []]) y8(s, a); O3e(s); if (s.sponsors?.meeting) Bze(s, true); });
    const mine = s.managers[clubId], club = s.clubs[clubId], e = s.economy;
    delete s.managers[clubId];
    if (!Object.keys(s.managers).length) delete s.managers;
    club.isPlayer = false;
    for (const k of __OWN_CLUB) delete club[k];
    for (const uid of club.roster) if (s.pokemon[uid]) for (const k of ['notForSale', 'evoOff', 'promise']) delete s.pokemon[uid][k];
    if (mine.sponsors) {
      for (const c of mine.sponsors.contracts) c.threshold ??= h0(s);
      _0((s.aiSponsors ??= {})[clubId] ??= { contracts: [], history: [] }, mine.sponsors);
    }
    if (e) {
      // Ofertas suyas o por los suyos, y las cartas de otros mánagers que hablaban de ellas.
      const gone = new Set((e.offers ?? []).filter((o) => o.fromClubId === clubId || s.pokemon[o.uid]?.contract?.clubId === clubId).map((o) => o.id));
      e.offers = (e.offers ?? []).filter((o) => !gone.has(o.id));
      for (const m of __messages(s)) if (T9(m) && gone.has(m.payload?.offerId)) { m.resolved = true; m.requiresAction = false; }
      for (const b of e.bidRounds ?? []) if (b.stage !== 'closed') b.offers = b.offers.filter((o) => o.clubId !== clubId);
      for (const lot of e.auction?.lots ?? []) {
        const tag = 'club:' + clubId;
        if (lot.leader === tag && !lot.settled) { lot.leader = null; delete lot.pending; }
        if (lot.winner === tag && !lot.settled) { lot.winner = null; lot.settled = true; }
      }
    }
    // Su partido en directo: ya no hay que esperarle.
    for (const [id, d] of Object.entries(s.duels ?? {})) {
      const f = s.currentSeason.fixtures.find((x) => x.id === id), side = f && __sideOf(f, clubId);
      if (!side) continue;
      for (const k of ['in', 'auto', 'next']) delete d[k][side];
      if (d.match ? !o8(d.match) : Object.keys(d.in).length) __advance(s, f, d, new Set());
      else if (!d.match && !Object.keys(d.auto).length) delete s.duels[id];
    }
  } finally { B9(false); __world = w; }
  return s;
}
function runCommand(s, clubId, cmd) {
  if (!__hum(s, clubId)) return { ok: false, reason: 'no es un mánager' };
  const back = s.playerClubId, w = __world;
  __world = 0; __enter(s, clubId); B9(true);
  const d = __current(s, clubId);
  try { b7e(s); if (d) s.live = d.match; return K7e(cmd); } finally { if (d) delete s.live; B9(false); __enter(s, back); __world = w; }
}
// Acciones de la interfaz original que no pasaban por una orden del simulador.
const __EXTRA = {
  ligaLook: (s, c) => C4e(s, c.look),
  ligaSeen(s, c) {
    if (typeof c.id !== 'string' || c.id.length > 200) return __no('err.unsupportedCommand');
    const list = c.list === 'ceremony' ? s.ceremoniesSeen ??= [] : (s.storyFlags ??= {}).cutscenesSeen ??= [];
    if (!list.includes(c.id)) { list.push(c.id); if (list.length > 2000) list.shift(); }
    return { ok: true };
  },
  ligaAbility(s, c) {
    const m = __own(s, c.uid), price = A.rewardItems.abilityCapsulePrice;
    const slots = m ? [0, 1, 'H', 'S'].filter((x) => j(B(m)).abilities[x] !== undefined).map((x) => [x, Nt(B(m), x)]).filter(([, a]) => !st(a)) : [];
    const slot = slots.find(([, a]) => a === c.ability);
    if (!slot || s.matchLocks?.[c.uid] || c.ability === oi(m) || new Set(slots.map(([, a]) => a)).size < 2) return __no('item.capsuleUnavailable');
    if (l3(s, s.playerClubId) < price) return __no('err.notEnoughMoney', { price: X(price) });
    Z(s, s.playerClubId, -price, 'shop', { itemId: 'abilitycapsule' });
    m.abilitySlot = slot[0];
    if (Zr(Xr(s))) m.ability = c.ability; else delete m.ability;
    return { ok: true };
  },
  ligaDoublesMoves(s, c) {
    const m = __own(s, c.uid), v = c.moves;
    if (!m || s.matchLocks?.[c.uid] || !Array.isArray(v) || v.length !== m.moves.length || new Set(v).size !== v.length) return __no('update017.doubleMovesInvalid');
    const can = new Set([...m.moves, ...ui(m)]);
    if (v.some((x) => !can.has(x))) return __no('update017.doubleMovesInvalid');
    const all = (s.clubs[s.playerClubId].tactics ??= { lockOrder: false }).doublesMoves ??= {};
    if (v.every((x, i) => x === m.moves[i])) delete all[c.uid]; else all[c.uid] = [...v];
    return { ok: true };
  },
  ligaCupCoach(s, c) {
    const coach = Wqe(s, s.currentSeason?.fixtures.find((f) => f.id === c.fixtureId));
    if (!coach || !Array.isArray(c.entry) || c.entry.length > 12) return __no('lobby.nextCupCoachUnavailable');
    const r = Y6(s, coach.teamId, c.entry, 'type');
    if (r.kept.length !== c.entry.length) return __no('lobby.nextCupCoachInvalid');
    coach.entry = r.kept; coach.lockOrder = c.lockOrder === true;
    return { ok: true };
  },
};
const __no = (key, params) => L9(N(key, params));
const __own = (s, uid) => typeof uid === 'string' && s.clubs[s.playerClubId].roster.includes(uid) ? s.pokemon[uid] : null;
function extraCommand(s, clubId, cmd) {
  if (!Object.hasOwn(__EXTRA, cmd.type)) return __no('err.unsupportedCommand');
  if (cmd.type !== 'ligaSeen' && __current(s, clubId)) return __no('err.listInMatch');
  return __as(s, clubId, () => {
    const r = __EXTRA[cmd.type](s, cmd);
    return r.ok ? r : typeof r.reason === 'string' ? r : L9(r.reason);
  });
}
function advanceDay(s) {
  const back = s.playerClubId;
  B9(true);
  const duels = s.duels;
  try {
    b7e(s); __tiers(s);
    // Los partidos en directo pasan a la simulación del día, que termina los que estén a medias.
    delete s.duels;
    for (const [id, d] of Object.entries(duels ?? {})) if (d.match) { for (const x of __SIDES) __apply(d, x); (s.preplayed ??= {})[id] = d.match; }
    const r = __inWorld(s, () => G9({}));
    if (!r.days && duels) { s.duels = duels; for (const id in duels) if (s.preplayed?.[id]) pYe(s, id); }
    r.waitingFor = __humans(s).filter((id) => (id === s.playerClubId ? s : s.managers[id]).inbox.some(T9)); return r; } finally { B9(false); __enter(s, back); __world = 0; }
}
// Estado que se puede enviar a un mánager: sin lo que los demás humanos mantienen en secreto.
const __SECRET = ['tactics', 'squadPresets', 'watchlist', 'watchNotes', 'listingAlerts', 'menuSeen', 'scoutMission', 'recentEntries'];
function managerView(s, clubId) {
  const rivals = new Set(__humans(s).filter((id) => id !== clubId));
  return __as(s, clubId, () => {
    const { managers, duels, ...rest } = s, v = structuredClone(rest), owner = (uid) => v.pokemon[uid]?.contract?.clubId;
    for (const id of rivals) {
      const c = v.clubs[id];
      for (const k of __SECRET) delete c[k];
      if (c.ledger) c.ledger = { ...c.ledger, entries: {}, items: [] };
    }
    for (const [id, d] of Object.entries(duels ?? {})) {
      if (!d.match) continue;
      const f = v.currentSeason?.fixtures.find((x) => x.id === id), side = __SIDES.find((x) => d.match.setup[x].clubId === clubId);
      if (o8(d.match)) {
        // Terminado: todos ven el resultado, aunque el día aún no lo haya registrado.
        if (f && !f.result) { f.result = structuredClone(LJe(d.match)); if (d.match.replay) (v.replays ??= {})[id] = { fixtureId: id, date: f.date, competition: f.competition, homeClubId: f.homeClubId, awayClubId: f.awayClubId, sets: structuredClone(d.match.replay) }; }
      } else if (side) {
        const { focus, ...m } = structuredClone(d.match);
        if (focus?.[side] !== undefined) m.disruptionTarget = focus[side];
        if (rivals.has(m.setup[side === 'home' ? 'away' : 'home'].clubId)) delete m.reveal;
        v.live = m;
      }
    }
    const e = v.economy;
    if (e) {
      e.offers = e.offers.filter((o) => o.fromClubId === clubId || owner(o.uid) === clubId);
      for (const r of e.bidRounds ?? []) {
        // Agente libre: oferta cerrada. Traspaso: la puja es pública, las condiciones no.
        if (r.kind === 'freeAgent') r.offers = r.offers.filter((o) => !rivals.has(o.clubId));
        else r.offers = r.offers.map((o) => rivals.has(o.clubId) ? { id: o.id, clubId: o.clubId, status: o.status, fee: o.fee, firstFee: o.firstFee, at: o.at } : o);
      }
      // Lo que cada pujador de la IA está dispuesto a pagar y el azar de la subasta.
      for (const lot of e.auction?.lots ?? []) { lot.rngState = lot.rngState.map(() => 0); for (const b of lot.bidders) b.v = 0; }
    }
    if (v.agents?.recommendations) v.agents.recommendations = v.agents.recommendations.filter((r) => !rivals.has(r.clubId));
    for (const f of v.currentSeason?.fixtures ?? []) if (f.reveal && !f.result && (rivals.has(f.homeClubId) || rivals.has(f.awayClubId))) delete f.reveal;
    return v;
  });
}
// ---- Partidos en directo ----
// state.duels[idPartido] = { in: {home, away}: está en la pantalla del partido, auto: lo lleva su entrenador,
//   next: {home, away}: orden confirmado para el próximo set, match: partido del simulador (o null si no ha empezado) }
const __SIDES = ['home', 'away'];
const __sideOf = (f, clubId) => f.homeClubId === clubId ? 'home' : f.awayClubId === clubId ? 'away' : null;
// Un humano conserva su orden entre sets salvo que haya dejado ese partido a su entrenador de cantera.
function __keeps(s, match, f, clubId) {
  return !s.athlete && f.competition !== 'type' && __hum(s, clubId) && !__as(s, clubId, () => K6(s, { id: match.matchId, competition: f.competition, homeClubId: match.setup.home.clubId, awayClubId: match.setup.away.clubId }));
}
function __current(s, clubId) {
  for (const d of Object.values(s.duels ?? {})) if (d.match && !o8(d.match) && __SIDES.some((x) => d.match.setup[x].clubId === clubId)) return d;
  return null;
}
// Pasa al partido lo que este lado había confirmado para el próximo set.
function __apply(d, side) {
  const o = d.next[side];
  if (!o) return;
  delete d.next[side];
  const t = d.match.setup[side];
  if (t.bench?.length) t.bench = REe(t.entry, t.bench, o.order);
  t.entry = o.order;
  if (o.lockOrder !== undefined) t.lockOrder = o.lockOrder;
  if (o.gimmickPolicy !== undefined) t.gimmickPolicy = o.gimmickPolicy;
  if (o.focus === '') { if (d.match.focus) delete d.match.focus[side]; } else if (o.focus !== undefined) (d.match.focus ??= {})[side] = o.focus;
}
function __order(s, d, side, c) {
  const t = d.match.setup[side], comp = d.match.setup.competition;
  if (!Array.isArray(c.order) || !c.order.every((u) => typeof u === 'string') || !LEe(s, t.clubId, comp, t.entry, t.bench ?? [], c.order)) return __no('err.betweenSetsOrderOnly');
  const p = c.gimmickPolicy, f = c.focus;
  if (p !== undefined && (!s.features?.gimmicks || !Q6(p))) return __no('err.gimmickPolicyUnavailable');
  if (f !== undefined && f !== null && f !== '' && !zqe(d.match, side).includes(f)) return __no('update017.focusInvalid');
  d.next[side] = { order: [...c.order], lockOrder: c.lockOrder === true, ...p !== undefined ? { gimmickPolicy: p } : {}, ...f !== undefined ? { focus: f } : {} };
  return { ok: true };
}
// Acción de un mánager en su partido de hoy. "away" son los mánagers que ya han dicho "Listo": no hay que esperarlos.
//   open: jugarlo en directo · leave: retirar la invitación · set: confirmar el próximo set · auto: lo termina el entrenador
function duel(s, clubId, c, away = new Set()) {
  const f = typeof c.fixtureId === 'string' && s.currentSeason?.fixtures.find((x) => x.id === c.fixtureId), side = f && __sideOf(f, clubId);
  if (!side || f.competition === 'type') return __no('err.noPlayerMatchToday');
  if (f.date !== s.date || f.result) return __no('err.noPlayerMatchToday');
  let d = s.duels?.[f.id];
  if (d?.match && o8(d.match)) return c.action === 'set' ? __no('err.matchOver') : { ok: true };
  const other = __current(s, clubId);
  if (other && other !== d) return __no('err.listInMatch');
  if (c.action === 'leave') {
    if (d && !d.match) { delete d.in[side]; delete d.auto[side]; if (!Object.keys(d.in).length && !Object.keys(d.auto).length) delete s.duels[f.id]; }
    else if (d) delete d.next[side];
    return { ok: true };
  }
  if (c.action === 'open' || c.action === 'auto') {
    d ??= (s.duels ??= {})[f.id] = { in: {}, auto: {}, next: {}, match: null };
    if (c.action === 'auto') { d.auto[side] = true; delete d.in[side]; } else { d.in[side] = true; delete d.auto[side]; }
  } else if (c.action === 'set') {
    if (!d?.match) return __no('err.noLiveMatch');
    // Llega tarde: ese set ya se jugó (se acabó el plazo). El cliente lo enseña y sigue.
    if (c.after !== d.match.sets.length) return Number.isInteger(c.after) && c.after < d.match.sets.length ? { ok: true, late: true } : __no('err.cannotProcess');
    const r = __order(s, d, side, c);
    if (!r.ok) return r;
    d.in[side] = true; delete d.auto[side];
  } else return __no('err.cannotProcess');
  return __advance(s, f, d, away);
}
// Juega todo lo que no dependa de una decisión pendiente. Con force (se acabó el plazo) juega el próximo set aunque falte alguien.
function __advance(s, f, d, away, force = false) {
  const back = s.playerClubId, human = __SIDES.filter((x) => __hum(s, f[x + 'ClubId'])), auto = (x) => !!d.auto[x] || !d.in[x] && away.has(f[x + 'ClubId']);
  B9(true);
  try {
    b7e(s); __tiers(s);
    __inWorld(s, () => {
      if (!d.match) {
        if (!human.every((x) => d.in[x] || auto(x))) return;
        r9(s); x3e(s, f);
        d.match = i8(s, f, W7(s, s.currentSeason, f, t9.selectEntry), f.reveal);
        c8(s, d.match, f);
      }
      while (!o8(d.match) && (force || human.every((x) => d.next[x] || auto(x)))) {
        force = false;
        for (const x of __SIDES) __apply(d, x);
        c8(s, d.match, f);
      }
      // Bloqueados hasta que el día registre el resultado: ni ventas ni objetos entre medias.
      if (o8(d.match)) vJe(s, f.id, [...new Set([...Object.keys(d.match.participants), ...__SIDES.flatMap((x) => [...d.match.setup[x].entry, ...d.match.setup[x].bench ?? []])])]);
    });
  } finally { B9(false); __enter(s, back); __world = 0; }
  return { ok: true };
}
// Se acabó el plazo para decidir, o alguien ha dicho "Listo": seguir con lo que haya.
function duelTick(s, id, away, force) {
  const d = s.duels?.[id], f = s.currentSeason?.fixtures.find((x) => x.id === id);
  if (d && f && !(d.match && o8(d.match))) __advance(s, f, d, away, force && !!d.match);
}
// Resumen público: quién está, a quién se espera y cómo va.
function duels(s) {
  return Object.entries(s.duels ?? {}).map(([id, d]) => {
    const f = s.currentSeason.fixtures.find((x) => x.id === id), over = !!d.match && o8(d.match), p = d.match ? a8(d.match) : null;
    return { id, home: f.homeClubId, away: f.awayClubId, in: { ...d.in }, auto: { ...d.auto }, confirmed: Object.fromEntries(__SIDES.map((x) => [x, !!d.next[x]])), started: !!d.match, over, sets: d.match?.sets.length ?? 0, score: p && [p.home, p.away] };
  });
}
function newWorld(opts, lang = 'en') { gq(); B9(true); try { Xte(lang); D7e(opts); return W9(); } finally { B9(false); } }
var __closed = false, __wanted = null, __starter = null;
// Los machos de estas dos especies no evolucionan nunca: fuera del reparto.
const __males = new Set(['combee', 'salandit']);
// Sorteo de especies de la liga cerrada: como el del juego, pero solo entre las que todavía pueden evolucionar.
function __starterPick(rng, profile, caps, look, present, team) {
  const pool = bY(), first = rng.bool(profile.middleStageShare) ? pool.stage2 : pool.stage1;
  for (const ids of [first, pool.stage1, pool.stage2]) {
    const all = ids.map(look).filter((x) => !__males.has(x.id) && caps.canAdd(x)), fit = team ? all.filter((x) => team.allows(x)) : all, list = fit.length ? fit : all;
    if (!list.length) continue;
    const pick = rng.weighted(list, list.map((x) => (team ? team.weight(x) : 1) / (1 + (present.get(x.id) ?? 0)) ** A.rebalance015.spawn.presentPenalty));
    caps.add(pick); team?.add(pick);
    return pick;
  }
  throw Error('liga cerrada: no quedan especies');
}
// Plantillas parejas: los Pokémon de los diez clubes se ordenan por fuerza y se reparten por tandas de diez;
// en cada tanda, el club que va más flojo se lleva el mejor (sin repetir línea evolutiva si se puede).
function __starterDeal(s) {
  const clubs = Object.values(s.clubs).filter((c) => c.division === 1).sort((a, b) => (a.id < b.id ? -1 : 1));
  const mons = clubs.flatMap((c) => c.roster.map((u) => s.pokemon[u])).sort((a, b) => OY(b) - OY(a) || (a.uid < b.uid ? -1 : 1));
  const teams = new Map(clubs.map((c) => [c, { sum: 0, list: [], roots: new Set() }]));
  while (mons.length) {
    const batch = mons.splice(0, clubs.length);
    for (const c of [...clubs].sort((a, b) => teams.get(a).sum - teams.get(b).sum)) {
      const team = teams.get(c), i = Math.max(0, batch.findIndex((p) => !team.roots.has(wt(B(p))))), [p] = batch.splice(i, 1);
      if (!p) continue;
      const from = p.contract.clubId;
      p.contract.clubId = c.id;
      if (p.clubLoyalty && from !== c.id && from in p.clubLoyalty) { p.clubLoyalty[c.id] = p.clubLoyalty[from]; delete p.clubLoyalty[from]; }
      team.sum += OY(p); team.list.push(p); team.roots.add(wt(B(p)));
    }
  }
  for (const c of clubs) { delete c.captain; W4e(c, teams.get(c).list, R(s.worldSeed, 'liga', 'reparto', c.id)); }
  XG(s);
}
// Liga cerrada: el juego crea siempre a su mánager en la última división con una plantilla de principiante.
// Aquí se crea con un club cualquiera, que pasa a la IA, y la persona recibe uno de la 1.ª como cualquier otro mánager.
// money: dinero inicial, igual para los diez clubes (y tope para las demás divisiones); null = el que da el juego.
function newClosedWorld({ clubId, managerName, money = 100000, ...opts }, lang = 'en') {
  const ids = Y7().map((c) => c.id), spare = ids.find((id) => id !== clubId);
  let s;
  __wanted = clubId ?? null; __starter = { money };
  try { s = newWorld({ ...opts, managerName: 'IA', clubId: spare }, lang); } finally { __wanted = null; __starter = null; }
  // Que nadie evolucione a su forma final en el primer partido.
  for (const p of Object.values(s.pokemon)) if (mi(p)) p.evoRate = Math.round(p.evoRate / 2);
  s.closedLeague = true;
  if (money !== null) for (const c of Object.values(s.clubs)) c.money = c.division === 1 ? money : Math.min(c.money, money);
  addManager(s, clubId ?? Object.values(s.clubs).filter((c) => c.division === 1).map((c) => c.id).sort()[R(s.worldSeed, 'liga', 'club').int(0, 9)], managerName);
  return removeManager(s, spare);
}
function resetCaches() { gq(); R9 = null; }
function setLanguage(lang) { Xte(lang); }
function text(msg) { return msg ? Xt(msg) : ''; }
function clubName(id) { return lne(Y(id)); }
function pending(s, clubId) { return (clubId === s.playerClubId ? s : s.managers[clubId]).inbox.filter(T9); }
// Mánager ausente: rechazar ofertas e inscribir al equipo como lo haría la IA.
function resolveAbsent(s, clubId) {
  const left = [];
  for (const { id } of pending(s, clubId)) {
    const m = pending(s, clubId).find((x) => x.id === id);
    if (!m) continue;
    const answer = (accept) => runCommand(s, clubId, { type: 'respondInbox', messageId: id, accept }).ok;
    if (m.kind === 'registration') {
      if (answer(true)) continue;
      const back = s.playerClubId; // sin mánager activo, la inscripción automática acepta el club
      s.playerClubId = '';
      const mine = s.managers?.[clubId];
      if (mine) delete s.managers[clubId];
      try { Y0(s, clubId); } finally { s.playerClubId = back; if (mine) s.managers[clubId] = mine; }
      if (answer(true)) continue;
    } else if (answer(false) || answer(true)) continue;
    if (pending(s, clubId).some((x) => x.id === id)) left.push(m.text?.title?.key ?? m.kind);
  }
  return left;
}
// ¿Puede evolucionar todavía y no es legendario?
const stillEvolves = (p) => hi(p) && !j(B(p)).legendKind;
export { stillEvolves, addManager, removeManager, runCommand, extraCommand, duel, duelTick, duels, advanceDay, managerView, newWorld, newClosedWorld, resetCaches, setLanguage, text, clubName, pending, resolveAbsent, __humans as listManagers, W2 as leagueTable, __as as asManager, b7e as load };
