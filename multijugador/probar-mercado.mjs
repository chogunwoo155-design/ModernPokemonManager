// Prueba: subasta y traspaso entre dos humanos. Uso: node probar-mercado.mjs
let last;
globalThis.self = { postMessage: (m) => (last = m) };
const sim = await import('./sim.multi.mjs');
self.onmessage({ data: { id: 1, state: null, lang: 'en', req: { op: 'newGame', opts: { seed: 'mercado', managerName: 'M1', difficulty: 'normal' } } } });
while (!last) await new Promise((r) => setTimeout(r, 2));
const s = last.state, A = s.playerClubId, B = Object.values(s.clubs).find((c) => c.division === 6 && c.id !== A).id;
sim.addManager(s, B, 'M2');
s.clubs[A].money = s.clubs[B].money = 5e6;
const box = (id) => (id === s.playerClubId ? s : s.managers[id]).inbox;
const cmd = (id, c) => { const r = sim.runCommand(s, id, c); console.log(id === A ? 'A' : 'B', c.type, JSON.stringify(r).slice(0, 260)); return r; };
const day = () => { const r = sim.advanceDay(s); if (!r.days) for (const id of [A, B]) for (const m of [...box(id)]) if (m.requiresAction && !m.resolved && !m.payload?.offerId && !sim.runCommand(s, id, { type: 'respondInbox', messageId: m.id, accept: false }).ok) m.resolved = true; return r; };
console.log('== subasta');
cmd(A, { type: 'auctionAction', lotIndex: 0, action: 'bid' });
for (let i = 0; i < 25 && !s.economy.auction.lots[0].closed; i++) { const r = sim.runCommand(s, i % 2 ? A : B, { type: 'auctionAction', lotIndex: 0, action: 'bid' }); if (!r.ok) break; }
const lot = s.economy.auction.lots[0];
console.log('lote', lot.itemId, 'líder', lot.leader, 'ganador', lot.winner, 'precio', lot.price ?? lot.bid);
const inv = (id) => s.clubs[id].inventory.items[lot.itemId] ?? 0, i0 = [inv(A), inv(B)], m0 = [s.clubs[A].money, s.clubs[B].money];
for (let i = 0; i < 12 && !s.economy.auction.lots[0].settled; i++) day();
console.log('objeto A,B', i0, '->', [inv(A), inv(B)], 'cartas de victoria A,B', [A, B].map((id) => box(id).filter((m) => m.text?.title?.key === 'inbox.auctionWonTitle').length));
console.log('== traspaso de A a B');
const uid = s.clubs[A].roster.find((u) => !s.pokemon[u].loan && u !== s.clubs[A].captain);
cmd(A, { type: 'listForSale', uid, askingPrice: 200000 });
let l = s.economy.listings.find((x) => x.uid === uid && x.status === 'open');
console.log('en venta', !!l, 'vendedor', l?.sellerClubId === A ? 'A' : l?.sellerClubId);
if (l) {
  const n = cmd(B, { type: 'startNegotiation', listingId: l.id }).data?.negotiation;
  if (n) { const f = cmd(B, { type: 'offerFee', negotiationId: n.id, fee: Math.max(l.askingPrice, 200000) }); cmd(B, { type: 'offerWage', negotiationId: n.id, wage: Math.round((s.pokemon[uid].contract.wage || 500) * 4), seasons: 2 }); }
  for (let i = 0; i < 14; i++) { for (const m of [...box(A)]) if (m.payload?.offerId && m.payload.uid === uid && !m.resolved) { const o = s.economy.offers.find((x) => x.id === m.payload.offerId); console.log(s.date, 'A recibe oferta de', o?.fromClubId === B ? 'B' : o?.fromClubId, o?.fee); if (o?.fromClubId === B) cmd(A, { type: 'respondInbox', messageId: m.id, accept: true }); else sim.runCommand(s, A, { type: 'respondInbox', messageId: m.id, accept: false }); } day(); }
  const c = s.pokemon[uid].contract?.clubId;
  console.log(s.date, 'ahora pertenece a', c === A ? 'A' : c === B ? 'B' : c, '| ronda', JSON.stringify(s.economy.bidRounds.filter((b) => b.uid === uid)).slice(0, 400));
}
