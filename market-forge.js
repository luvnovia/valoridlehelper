// Valor Idle Helper: Store (Market) ratings and Forge advice. Uses VIH (engine.js) and VI_DATA.
/* global VIH, VI_DATA */
var VIH2 = (function () {
  'use strict';
  const D = VI_DATA, SLOTS = VIH.SLOTS;
  const STATS = ['atk', 'def', 'as', 'ms', 'crit', 'sup'];
  const SHORT_PT = { ATQ: 'atk', DEF: 'def', VAT: 'as', VMO: 'ms', CRT: 'crit', SUP: 'sup' };
  const STAT_PT = { 'Ataque': 'atk', 'Defesa': 'def', 'Vel. de Ataque': 'as', 'Vel. de Movimento': 'ms', 'Crítico': 'crit', 'Suporte': 'sup' };
  const SLOT_PT = { 'Arma': 'arma', 'Capacete': 'habilidade', 'Peitoral': 'mouse', 'Calça': 'mousepad', 'Bota': 'teclado', 'Acessório': 'idolo' };
  // the game renamed "Buffer" to "Amplificador" and added "Supressor" on 2026-11-30; both spellings are accepted
  const ROLE_PT = { 'Tanque': 'tank', 'DPS': 'dps', 'Curandeiro': 'healer', 'Buffer': 'buffer', 'Amplificador': 'buffer', 'Supressor': 'debuffer' };
  // what makes a hero's birth stats good FOR THE META, per role (fight-simulator priorities)
  const META_W = {
    tank: { def: 3, as: 0.6, atk: 0.4, crit: 0.3, ms: 0.3, sup: 0.2 },
    dps: { atk: 3, crit: 1.5, as: 1.4, def: 0.5, ms: 0.3, sup: 0 },
    healer: { sup: 3, def: 1.2, as: 0.4, ms: 0.3, crit: 0.2, atk: 0.1 },
    buffer: { sup: 3, def: 1.0, as: 0.5, atk: 0.3, ms: 0.3, crit: 0.2 },
    // Corrupt: Suporte powers his Contaminação stacks, Ataque his damage-over-time and Colapso; he is fragile (Defesa)
    debuffer: { sup: 3, atk: 1.2, def: 1.0, as: 0.6, crit: 0.4, ms: 0.3 },
  };
  const BEST = ['Kael', 'Raga', 'Elyon', 'Seraphine', 'Mirelle'];
  // tiers after the 2026-11-30 patch (sim/meta-patch.js, sim/corrupt-meta.js)
  const TIER = { Kael: 'S', Raga: 'S', Elyon: 'S', Seraphine: 'S', Mirelle: 'S', Brax: 'A', Aeron: 'A', Isa: 'A', Thorum: 'B', Rey: 'B', Corrupt: 'C' };
  const TIER_MULT = { S: 1, A: 0.93, B: 0.9, C: 0.75 };
  const AGENT_BY_NAME = Object.fromEntries(D.AGENTS.map((a, i) => [a.name, i]));
  const NM_BY_DISP = {};
  for (const f in D.ITEM_FAMILIES) for (const s in D.ITEM_FAMILIES[f]) { const [nm, , disp] = D.ITEM_FAMILIES[f][s]; NM_BY_DISP[disp] = { nm, s, fam: f }; }
  const num = (t) => parseFloat(String(t).replace(/\./g, '').replace(',', '.'));
  const pctNum = (t) => num(t) / 100;

  // ---------- hero rating ----------
  function statPct(role, r, b) {
    const W = META_W[role], cap = D.RAR[r].cap; let s = 0, w = 0;
    STATS.forEach((k, i) => { s += W[k] * Math.min(1, b[i] / cap); w += W[k]; });
    return s / w;
  }
  // a: agent index, r: rarity, lv, b: 6 stats. ctx: last analysis (your save)
  function rateHero(h, ctx) {
    const ag = D.AGENTS[h.a], role = ag.role;
    const sp = statPct(role, h.r, h.b);
    const raw = VIH.calc(Object.assign({ eq: {} }, h), {}, new Map());
    const out = { name: ag.name, role, tier: TIER[ag.name], inBest: BEST.includes(ag.name), statPct: sp, power: raw.power };
    // overall meta value: stats quality x rarity (x3 = Supremo) x hero tier
    out.metaPct = sp * (D.RAR[h.r].mult / 3) * (TIER_MULT[out.tier] || 0.9);
    if (ctx) {
      const mine = ctx.save.heroes.filter((x) => x.a === h.a);
      if (mine.length) {
        // compare at the SAME level as your best copy, no gear: rarity + rolls only
        const best = mine.reduce((p, x) => (VIH.calc(x, {}, new Map()).power > VIH.calc(p, {}, new Map()).power ? x : p));
        const theirs = VIH.calc(Object.assign({}, h, { lv: best.lv, eq: {} }), {}, new Map()).power;
        const yours = VIH.calc(best, {}, new Map()).power;
        out.vsYours = theirs / yours - 1; out.yourBest = { r: best.r, lv: best.lv, statPct: statPct(role, best.r, best.b) };
      } else out.vsYours = null;
    }
    return out;
  }

  // ---------- item rating ----------
  function itemQuality(it) {
    const R = D.RAR[it.r];
    if (it.st) {
      const vals = Object.values(it.st), max = R.lines[1] * R.imax;
      const sum = vals.reduce((a, v) => a + v, 0);
      let bestRole = 'dps', bestFit = -1;
      for (const role in META_W) { const W = META_W[role]; const f = Object.entries(it.st).reduce((a, [k, v]) => a + v * W[k], 0); if (f > bestFit) { bestFit = f; bestRole = role; } }
      return { pct: sum / max, fits: bestRole };
    }
    if (it.md) {
      const ks = Object.keys(it.md), n = D.ABIL_MOD_COUNT[it.r];
      const q = (ks.reduce((a, k) => a + Math.min(1, it.md[k] / (D.ABIL_MOD_VALS[k][it.r] * (k === 'extraHits' ? 1 : 1.15))), 0) / ks.length) * Math.min(1, ks.length / n);
      const fits = it.md.buffDur && !it.md.extraHits ? 'buffer' : it.md.extraHits ? 'dps' : it.md.abilPow ? 'healer' : 'buffer';
      return { pct: q, fits };
    }
    if (it.idl) {
      const e = it.idl[0], max = D.IDOL_BASE[e.k] * D.IDOL_SCALE[it.r] * 1.15;
      const fits = Object.keys(VIH.RING_FOR).find((role) => VIH.RING_FOR[role].includes(e.k)) || 'any';
      return { pct: e.v / max, fits };
    }
    return { pct: 0, fits: 'any' };
  }
  // best single swap of this item into your current team: team score gain
  function itemGainForYou(it, ctx) {
    if (!ctx || !ctx.cur.length) return null;
    const fake = Object.assign({ id: -1 }, it), map = new Map(ctx.itemMap); map.set(-1, fake);
    const eqs = ctx.cur.map((h) => Object.assign({}, h.eq));
    const base = VIH.teamScore(ctx.cur, eqs, ctx.itemMap);
    let best = { gain: 0, hero: null };
    ctx.cur.forEach((h, i) => {
      const e2 = eqs.map((e) => Object.assign({}, e)); e2[i][it.s] = -1;
      const g = VIH.teamScore(ctx.cur, e2, map) / base - 1;
      if (g > best.gain) best = { gain: g, hero: D.AGENTS[h.a].name };
    });
    return best;
  }
  function rateItem(it, ctx) {
    const q = itemQuality(it);
    return { quality: q.pct, fits: q.fits, forYou: itemGainForYou(it, ctx) };
  }

  // ---------- parse a Market card from the page ----------
  function parseCard(el) {
    const rm = /\br(\d)\b/.exec(el.className); if (!rm) return null;
    const r = +rm[1];
    const name = (el.querySelector('.mkc-n b') || {}).textContent || '';
    const sub = ((el.querySelector('.mkc-n small') || {}).textContent || '').trim();
    const bEls = el.querySelectorAll('.mkc-b i');
    if (bEls.length === 6 && AGENT_BY_NAME[name.trim()] != null) {
      const b = [0, 0, 0, 0, 0, 0];
      bEls.forEach((i) => { const [k, v] = i.textContent.trim().split(/\s+/); if (SHORT_PT[k]) b[STATS.indexOf(SHORT_PT[k])] = +v; });
      const lv = +((/Nv\s*(\d+)/.exec(sub) || [])[1] || 1);
      return { kind: 'hero', a: AGENT_BY_NAME[name.trim()], r, lv, b };
    }
    const meta = NM_BY_DISP[name.trim()];
    const slot = meta ? meta.s : SLOT_PT[sub];
    if (!slot) return null;
    const lines = ((el.querySelector('.mkc-l') || {}).innerHTML || '').split(/<br\s*\/?>/i).map((x) => x.replace(/<[^>]+>/g, '').trim()).filter(Boolean);
    const it = { kind: 'item', s: slot, r, nm: meta ? meta.nm : '' };
    for (const ln of lines) {
      let m;
      if ((m = /^\+(\d+)\s+(.+)$/.exec(ln)) && STAT_PT[m[2]]) { (it.st = it.st || {})[STAT_PT[m[2]]] = +m[1]; continue; }
      if ((m = /([\d.,]+)%\s+Poder das habilidades/.exec(ln))) { (it.md = it.md || {}).abilPow = pctNum(m[1]); continue; }
      if ((m = /([\d.,]+)%\s+Recarga das habilidades/.exec(ln))) { (it.md = it.md || {}).cdr = pctNum(m[1]); continue; }
      if ((m = /\+(\d+)\s+Golpes\/alvos extras/.exec(ln))) { (it.md = it.md || {}).extraHits = +m[1]; continue; }
      if ((m = /([\d.,]+)%\s+Duração de efeitos/.exec(ln))) { (it.md = it.md || {}).buffDur = pctNum(m[1]); continue; }
      for (const k in D.IDOLS) {
        const re = new RegExp('^' + D.IDOLS[k].replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\\{v\\}', '([\\d.,]+)%') + '$');
        if ((m = re.exec(ln))) { (it.idl = it.idl || []).push({ k, v: pctNum(m[1]) }); break; }
      }
    }
    return it;
  }

  // ---------- forge advice ----------
  function forge(ctx) {
    const save = ctx.save, frag = save.frag || 0, map = ctx.itemMap;
    const team = ctx.best ? ctx.best.team : ctx.cur, asg = ctx.best ? ctx.best.asg : ctx.cur.map((h) => h.eq);
    const base = VIH.teamScore(team, asg, map);
    // 1) refine: gain per fragment for every item in the recommended gear
    const refine = [];
    team.forEach((h, i) => {
      for (const sl of SLOTS) {
        const id = asg[i][sl], it = id && map.get(id); if (!it) continue;
        const lv = it.rf || 0; if (lv >= D.RF.MAX) continue;
        const up = Object.assign({}, it, { rf: lv + 1 }), m2 = new Map(map); m2.set(id, up);
        const gain = VIH.teamScore(team, asg, m2) / base - 1;
        const fr = D.RF.FRAG[lv], gold = Math.round(D.RF.GOLDR[it.r] * D.RF.GOLD[lv]), p = D.RF.P[lv];
        refine.push({ id, hero: D.AGENTS[h.a].name, slot: VIH.SLOT_NAME[sl], item: VIH.itemName(it), r: it.r, from: lv, gain, frag: fr, gold, p, perFrag: (gain * p) / fr });
      }
    });
    refine.sort((a, b) => b.perFrag - a.perFrag);
    // 2) combine: spare items (not in the recommended gear, not locked) by rarity
    const used = new Set(); asg.forEach((a) => SLOTS.forEach((sl) => a[sl] && used.add(a[sl])));
    const spare = save.items.filter((it) => !used.has(it.id) && !it.lk && !(it.rf > 0));
    const combine = D.RAR.map((R, r) => {
      const n = spare.filter((it) => it.r === r).length, fuses = Math.floor(n / 4), p = D.FUSE_P[r];
      return { r, name: R.name, spare: n, fuses, p, expectedUps: fuses * p };
    }).filter((x) => x.spare > 0);
    // 3) extract: refined items you no longer use give back half their fragments
    const extract = save.items.filter((it) => it.rf > 0 && !used.has(it.id)).map((it) => ({ id: it.id, item: VIH.itemName(it), r: it.r, rf: it.rf, back: Math.floor((it.rfF || 0) * D.RF.REFUND) }));
    // 4) set progress for the recommended team
    const sets = team.map((h, i) => {
      const role = D.AGENTS[h.a].role, fam = VIH.META_SET[role], want = D.ITEM_FAMILIES[fam];
      const owned = SLOTS.map((sl) => { const nm = want[sl][0]; const best = save.items.filter((it) => it.s === sl && it.nm === nm).sort((a, b) => b.r - a.r)[0]; return { sl, have: best ? best.r : -1, worn: asg[i][sl] && map.get(asg[i][sl]) && map.get(asg[i][sl]).nm === nm }; });
      const missing = owned.filter((o) => o.have < 0).map((o) => ({ slot: VIH.SLOT_NAME[o.sl], dungeon: (D.DUNGEONS.find((d) => d.slot === o.sl) || {}).name }));
      return { hero: D.AGENTS[h.a].name, set: D.SETS[fam].n, worn: owned.filter((o) => o.worn).length, owned: owned.filter((o) => o.have >= 0).length, missing };
    });
    return { frag, refine: refine.slice(0, 8), refineAll: refine, combine, extract, sets, spareIds: new Set(spare.map((it) => it.id)), usedIds: used };
  }

  return { rateHero, rateItem, parseCard, forge, statPct, META_W, ROLE_PT, TIER };
})();
