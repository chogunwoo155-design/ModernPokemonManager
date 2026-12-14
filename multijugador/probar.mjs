// Prueba: varios mánagers en un mundo. Uso: node probar.mjs [días] [nº de mánagers] [mezcla]
// Con "mezcla", los mánagers añadidos van a divisiones distintas. La segunda pasada guarda y recarga cada 20 días.
import { createHash } from 'node:crypto';
const days = +process.argv[2] || 60, total = +process.argv[3] || 2;
let last;
globalThis.self = { postMessage: (m) => (last = m) };
const sim = await import('./sim.multi.mjs');
const hash = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 12);
async function world() {
  last = null;
  self.onmessage({ data: { id: 1, state: null, lang: 'en', req: { op: 'newGame', opts: { seed: 'prueba', managerName: 'M1', difficulty: 'normal' } } } });
  while (!last) await new Promise((r) => setTimeout(r, 2));
  if (!last.ok) throw Error(last.error);
  const s = last.state, free = Object.values(s.clubs).filter((c) => c.division === 6 && c.id !== s.playerClubId);
  for (let i = 1; i < total; i++) sim.addManager(s, (process.argv[4] ? Object.values(s.clubs).find((c) => c.division === i) : free[i - 1]).id, 'M' + (i + 1));
  return s;
}
const box = (s, id) => (id === s.playerClubId ? s : s.managers[id]).inbox;
// Draft juvenil: elegir a mano cuando toca, o esperar si le toca a otro humano.
function draftTurn(s, id, m, picks) {
  const kind = { juniorLeague: 'trial', draft: 'draft' }[m.payload.offseason], div = s.junior?.divisions.find((d) => d.clubIds.includes(id)), dr = div?.[kind];
  if (!dr) return;
  for (let k = 0; k < 20 && dr.order[dr.picks.length] === id; k++) {
    const used = new Set(dr.picks.map((p) => p.uid)), uid = div.pool.find((u) => !used.has(u));
    const r = sim.runCommand(s, id, { type: 'juniorDraftPick', kind, uids: [uid] });
    picks.push(`${s.date} ${id} ${kind} ${uid} ${r.ok ? 'ok' : r.reason}`);
    if (!r.ok) return;
  }
}
function run(s, log) {
  const picks = [];
  const ids = sim.listManagers(s), main = s.playerClubId, errors = [], changes = [], lineup = { ok: 0, of: 0 }, cmdErr = {};
  for (const id of ids) sim.runCommand(s, id, { type: 'setTactics', tactics: { entry: s.clubs[id].registration.first.slice(-6), lockOrder: true } });
  let d = 0, stuck = 0;
  while (d < days && s.season < 3) {
    if (!log && d % 20 === 19) s = JSON.parse(JSON.stringify(s)); // como guardar en disco y volver a cargar
    const date = s.date, before = Object.fromEntries(ids.map((id) => [id, { r: [...s.clubs[id].roster], e: s.clubs[id].tactics?.entry?.slice() ?? [], n: box(s, id).length }]));
    const ok = Object.fromEntries(ids.map((id) => [id, before[id].e.filter((u) => s.pokemon[u] && !s.pokemon[u].injury && !s.pokemon[u].sulk && s.clubs[id].registration.first.includes(u))]));
    const r = sim.advanceDay(s);
    if (s.playerClubId !== main) errors.push('perspectiva no restaurada');
    if (!r.days) {
      let n = 0;
      for (const id of ids) for (const m of [...box(s, id)]) if (m.requiresAction && !m.resolved) {
        if (m.kind === 'offseason') { draftTurn(s, id, m, picks); if (m.resolved) { n++; continue; } }
        const a = sim.runCommand(s, id, { type: 'respondInbox', messageId: m.id, accept: false }); n++;
        if (!a.ok) { cmdErr[m.kind + ': ' + a.reason] = (cmdErr[m.kind + ': ' + a.reason] || 0) + 1; m.resolved = true; }
      }
      if (!n && ++stuck > 3) { errors.push('bloqueado ' + s.date); break; }
      continue;
    }
    stuck = 0; d++;
    for (const id of ids) {
      const now = s.clubs[id].roster, add = now.filter((u) => !before[id].r.includes(u)), out = before[id].r.filter((u) => !now.includes(u));
      if (add.length || out.length) changes.push(`${date} ${id} +${add.length} -${out.length} (${box(s, id).slice(before[id].n).map((m) => m.text?.title?.key).join(', ') || 'SIN AVISO'})`);
    }
    for (const f of s.currentSeason?.fixtures ?? []) if (f.date === date && f.competition === 'league' && f.result) for (const side of ['home', 'away']) {
      const id = f[side + 'ClubId']; if (!ids.includes(id)) continue;
      const used = new Set((f.result.detail?.orders ?? []).flatMap((o) => o[side]));
      lineup.of += ok[id].length; lineup.ok += ok[id].filter((u) => used.has(u)).length;
    }
  }
  if (log) {
    console.log('días', d, 'fecha', s.date, 'temporada', s.season, 'errores', errors.length ? errors : 'ninguno');
    console.log('titulares disponibles que jugaron', lineup.ok + '/' + lineup.of);
    console.log('cambios de plantilla:\n  ' + (changes.join('\n  ') || 'ninguno'));
    console.log('órdenes rechazadas', cmdErr);
    console.log('draft:\n  ' + picks.join('\n  '));
    for (const d of s.junior?.divisions ?? []) for (const id of ids) if (d.clubIds.includes(id)) console.log('  quedó', id, JSON.stringify(d.draft?.picks.filter((p) => p.clubId === id).map((p) => p.uid)), 'firmado', !!d.signed);
    for (const id of ids) { const c = {}; for (const m of box(s, id)) { const k = m.text?.title?.key; c[k] = (c[k] || 0) + 1; } console.log(id, 'división', s.clubs[id].division, 'mensajes', box(s, id).length, JSON.stringify(c)); }
    // Fugas: mensajes que hablan de un Pokémon que nunca fue del club
    for (const id of ids) { const bad = box(s, id).filter((m) => ['injury', 'sulk', 'evolution', 'contract', 'wageDemand'].includes(m.kind) && m.payload?.uid && s.pokemon[m.payload.uid] && s.pokemon[m.payload.uid].contract?.clubId !== id && !(s.pokemon[m.payload.uid].history ?? []).some((h) => h.clubId === id) && s.pokemon[m.payload.uid].loan?.hostClubId !== id); console.log('  mensajes ajenos en', id + ':', bad.length, bad.slice(0, 3).map((m) => m.text.title.key + ' ' + m.date)); }
  }
  return hash(s);
}
const a = run(await world(), true);
console.log('determinista', a === run(await world(), false));
