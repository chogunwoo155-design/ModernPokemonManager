// Pone el español en el código del simulador. Lo usan la liga (sim.multi.mjs) y los modos para uno (cliente-solo/).
import { codigoNombres, codigoTextos, codigoUno, frases } from './cargar.mjs';
export function traducir(t, dic) {
  const rep = (a, b) => { const n = t.split(a).length - 1; if (n !== 1) throw Error(n + ' coincidencias: ' + a.slice(0, 90)); t = t.replace(a, () => b); };
  rep('if (!(t10 < 0)) return zte[e19.slice(0, t10)]?.[e19.slice(t10 + 1)];', 'if (!(t10 < 0)) return __con(e19, zte[e19.slice(0, t10)]?.[e19.slice(t10 + 1)]);');
  rep('return r10 === `ko` ? e19 : une(e19);', 'return e19;');
  rep('return Math.round(e19).toLocaleString(ene[t10]);', 'return Math.round(e19).toLocaleString("es-ES", { useGrouping: "always" });');
  rep('let n10 = Math.round(e19).toLocaleString(`en-US`);\n  return t10 === `ko`', 'let n10 = Math.round(e19).toLocaleString("es-ES", { useGrouping: "always" });\n  return t10 === `ko`');
  rep('return YW(t10).cups[e19] ?? e19;', 'return __nom("cup", e19, t10) ?? YW(t10).cups[e19] ?? e19;');
  rep('i10 = r10.leagues[String(e19)] ??', 'i10 = __nom("league", e19, n10) ?? r10.leagues[String(e19)] ??');
  rep('return t10 ? `${i10}${r10.academyLeagueSuffix}` : i10;', 'return t10 ? `${i10}${__nom("suffix", "academy", n10) ?? r10.academyLeagueSuffix}` : i10;');
  rep('return YW(t10).typeCupTeams[String(e19)] ??', 'return __nom("team", e19, t10) ?? YW(t10).typeCupTeams[String(e19)] ??');
  rep('.replace(/^Team\\s+/i, ``)', '.replace(/^(Team|Selección de)\\s+/i, ``)');
  rep('return (t10 === `ko` ? Bt : Vt).abilities[e19] ?? e19;', 'return __nom("ability", e19, t10) ?? (t10 === `ko` ? Bt : Vt).abilities[e19] ?? e19;');
  rep('return ((t10 === `ko` ? Bt : Vt).types[e19] ?? e19).trim();', 'return (__nom("type", e19, t10) ?? (t10 === `ko` ? Bt : Vt).types[e19] ?? e19).trim();');
  rep('return (t10 === `ko` ? Bt : Vt).natures[e19] ?? e19;', 'return __nom("nature", e19, t10) ?? (t10 === `ko` ? Bt : Vt).natures[e19] ?? e19;');
  rep('return dCe(e19, t10) ?? e19;', 'return __nom("move", e19, t10) ?? dCe(e19, t10) ?? e19;');
  rep('function oG(e19, t10 = qt()) {', 'function oG(e19, t10 = qt()) {\n  let __n = __nom("item", e19, t10);\n  if (__n) return __n;');
  rep('return n10 ? t10 === `ko` ? n10.nameKo : n10.nameEn : Yt(t10, `common.skillDriveOf`', 'return n10 && t10 === `ko` ? n10.nameKo : Yt(t10, `common.skillDriveOf`');
  rep('\nfunction PW(', '\nfunction PW(a, b) { let x = PW__en(a, b); return { ko: x.ko, en: __derbi(x.en) }; }\nfunction PW__en(');
  t += codigoTextos(dic.es) + codigoNombres(Object.fromEntries(Object.entries(dic.nombres).filter(([k]) => !k.endsWith('Desc') && !['tutorial', 'ceremonia', 'guia'].includes(k)))) + codigoUno;
  rep('return r10 === void 0 ? void 0 : Jt(r10, n10.p, t10);', 'return r10 === void 0 ? void 0 : t10 === `ko` ? Jt(r10, n10.p, t10) : __uno(Jt(r10, n10.p, t10));');
  return frases('agentes.txt', t);
}
