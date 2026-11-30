// Valor Idle Helper: Masmorras e Guild.
// Regras lidas do código do jogo (v0.9.0); chance de vitória estimada pela curva calibrada no simulador.
/* global VIH, VIH2, VI_DATA */
var VIH3 = (function () {
  'use strict';
  const D = VI_DATA, SLOTS = VIH.SLOTS;
  const DUN_NAMES = { arma: ['Arsenal Subterrâneo', 'Rei das Mil Lâminas'], mouse: ['Forja das Couraças', 'Forjador Neon'], teclado: ['Trilha dos Andarilhos', 'Errante da Nevasca'],
    mousepad: ['Tecelagem Antiga', 'Tecelã das Marés'], habilidade: ['Salão dos Elmos', 'Guardião dos Elmos'], idolo: ['Cripta dos Anéis', 'Lich dos Anéis'] };
  const dayKey = (t = new Date()) => t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  const goldMob = (s) => 1 + s * 0.08;
  // poder / recomendado -> chance. Calibrado no simulador com a sua conta: 0,94x ganhou sempre, 0,72x ~1/3, <0,65x quase nunca.
  // Masmorras pedem um pouco mais (chefe com dano em área, fúria a 50% de vida, limite de 2 min).
  const chance = (ratio, shift = 0) => 1 / (1 + Math.exp(-(ratio - 0.74 - shift) / 0.045));
  const teamPower = (team, eqs) => team.reduce((a, h, i) => a + VIH.calc(h, eqs ? eqs[i] : h.eq, VIHmap()).power, 0);
  let MAP = null; const VIHmap = () => MAP;

  // ---------- Masmorras ----------
  function dungeons(ctx) {
    MAP = ctx.itemMap;
    const save = ctx.save, dung = save.dung || { lv: {}, day: '' };
    const avail = dung.day !== dayKey();
    const team = ctx.best ? ctx.best.team : ctx.cur, eqs = ctx.best ? ctx.best.asg : ctx.cur.map((h) => h.eq);
    const powCur = teamPower(ctx.cur), powRec = teamPower(team, eqs);
    const forge = VIH2.forge(ctx);
    // quanto a equipe recomendada precisa de itens daquele espaço: peças de conjunto faltando + raridade média baixa
    const need = {};
    for (const sl of SLOTS) {
      const missing = forge.sets.reduce((a, s) => a + (s.missing.some((m) => m.slot === VIH.SLOT_NAME[sl]) ? 1 : 0), 0);
      const rs = team.map((h, i) => { const it = eqs[i][sl] && ctx.itemMap.get(eqs[i][sl]); return it ? it.r : -1; });
      const avgR = rs.reduce((a, r) => a + Math.max(0, r), 0) / rs.length;
      need[sl] = { missing, avgR, score: missing * 1.5 + (6 - avgR) / 2 };
    }
    const rows = D.DUNGEONS.map((d, i) => {
      const lv = (dung.lv && dung.lv[d.slot]) || 0, next = lv + 1, maxed = lv >= 10;
      const stage = maxed ? null : D.DUNGEON_STAGE[next - 1], rec = maxed ? 0 : D.REF_POW[stage];
      const ratio = maxed ? 0 : powCur / rec, ratioRec = maxed ? 0 : powRec / rec;
      const p = maxed ? 0 : chance(ratio, 0.04), pRec = maxed ? 0 : chance(ratioRec, 0.04);
      const free = lv === 0, can = !maxed && (free || avail);
      const chests = maxed ? [] : Array.from({ length: next + 1 }, (_, k) => (next <= 3 ? 'Azul' : next <= 6 ? (k % 2 ? 'Dourado' : 'Azul') : 'Dourado'));
      const gold = maxed ? 0 : Math.round(goldMob(save.prog ? save.prog.max : 0) * 60 * next);
      // poder para ~70% de chance (inverso da curva)
      const powNeed = maxed ? 0 : Math.round(rec * (0.74 + 0.04 + 0.045 * Math.log(0.7 / 0.3)));
      const prio = maxed || !can || (p < 0.15 && !free) ? -1 : p * (1 + need[d.slot].score) * (1 + chests.filter((c) => c === 'Dourado').length * 0.5) + (free ? 5 : 0);
      return { i, slot: d.slot, name: DUN_NAMES[d.slot][0], boss: DUN_NAMES[d.slot][1], slotName: VIH.SLOT_NAME[d.slot], lv, next, maxed, stage, rec, ratio, ratioRec, p, pRec, free, can, chests, gold, need: need[d.slot], prio, powNeed };
    });
    const order = rows.filter((r) => r.prio >= 0).sort((a, b) => b.prio - a.prio);
    order.forEach((r, k) => (r.rank = k + 1));
    return { avail, powCur, powRec, rows, best: order[0] || null, unopened: (save.dchests || []).length };
  }

  // ---------- Guild ----------
  function bossScore(team, itemMap) {
    // Boss da Guild: só conta o dano em 90 ações; sobreviver ajuda pouco (o Titã não morre)
    let dmg = 0, tough = 0;
    team.forEach((h) => { const p = VIH.heroParts(h, h.eq, itemMap); dmg += p.dmg; tough += p.tough; });
    return dmg * VIH.buffMult(team, team.map((h) => h.eq), itemMap) + tough * 0.15;
  }
  function guild(ctx) {
    MAP = ctx.itemMap;
    const save = ctx.save, free = save.heroes.filter((h) => !h.ex && VIH.known(h));
    // melhor cópia de cada herói (fora de expedição), do jeito que você está equipado hoje
    const byAgent = {};
    for (const h of free) { const v = VIH.calc(h, h.eq, ctx.itemMap).power * (VIH.META_MULT[D.AGENTS[h.a].name] || 1); if (!byAgent[h.a] || v > byAgent[h.a].v) byAgent[h.a] = { h, v }; }
    const pool = Object.values(byAgent).map((x) => x.h);
    const ofRole = (r) => pool.filter((h) => D.AGENTS[h.a].role === r).sort((a, b) => VIH.calc(b, b.eq, ctx.itemMap).power - VIH.calc(a, a.eq, ctx.itemMap).power);
    const shapes = [[1, 2, 2, 0], [1, 1, 2, 1], [1, 2, 1, 1], [0, 3, 2, 0], [1, 3, 1, 0], [0, 2, 2, 1]];
    let bestBoss = null;
    for (const sh of shapes) {
      const t = []; let ok = true;
      ['tank', 'dps', 'buffer', 'healer'].forEach((r, k) => { const c = ofRole(r).slice(0, sh[k]); if (c.length < sh[k]) ok = false; t.push(...c); });
      if (!ok || t.length !== 5) continue;
      const sc = bossScore(t, ctx.itemMap);
      if (!bestBoss || sc > bestBoss.score) bestBoss = { team: t, score: sc, shape: `${sh[0]} tanque · ${sh[1]} DPS · ${sh[2]} amplificador${sh[2] !== 1 ? 'es' : ''} · ${sh[3]} curandeiro` };
    }
    const gbtIds = (save.gbt && save.gbt.length ? save.gbt : save.party).filter(Boolean);
    const gbt = gbtIds.map((id) => ctx.heroMap.get(id)).filter((h) => h && !h.ex);
    const curScore = gbt.length ? bossScore(gbt, ctx.itemMap) : 0;

    // Expedições: 5 vagas por expedição (uma por membro), chance = 20% + 70% x (soma do poder ÷ exigido) + 3% por nível de Vigor
    const recIds = new Set(ctx.best ? ctx.best.team.map((h) => h.id) : save.party);
    const bench = free.filter((h) => !recIds.has(h.id)).map((h) => ({ h, p: VIH.calc(h, h.eq, ctx.itemMap).power, items: SLOTS.filter((sl) => h.eq[sl]).length }))
      .sort((a, b) => b.p - a.p);
    const top = bench[0];
    const usedByRec = new Set(); if (ctx.best) ctx.best.asg.forEach((a) => SLOTS.forEach((sl) => a[sl] && usedByRec.add(a[sl])));
    const exps = D.EXP_T.map(([st, name], tier) => {
      const req = D.REF_POW[st];
      const share = top ? top.p / req : 0;
      const ifFive = top ? Math.min(0.95, Math.max(0.05, 0.2 + 0.7 * ((top.p * 5) / req))) : 0;
      return { tier, name, stage: st, req, share, ifFive };
    });
    const bestExp = exps.filter((e) => e.ifFive >= 0.7).pop() || exps[0];
    const inExp = save.heroes.filter((h) => h.ex).map((h) => D.AGENTS[h.a].name + ' (' + D.RAR[h.r].name + ')');
    const sendCands = bench.slice(0, 5).map((x) => ({ name: D.AGENTS[x.h.a].name, id: x.h.id, r: x.h.r, lv: x.h.lv, p: x.p, takesRecItems: SLOTS.some((sl) => x.h.eq[sl] && usedByRec.has(x.h.eq[sl])) }));
    return { bestBoss, gbt, curScore, bossRatio: bestBoss && bestBoss.score ? curScore / bestBoss.score : 1, exps, bestExp, inExp, sendCands, recIds };
  }

  return { dungeons, guild, chance, dayKey };
})();
