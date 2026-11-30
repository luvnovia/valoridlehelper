// Valor Idle Helper: recommendation engine.
// Re-implements the game's public stat formulas (v0.9.0) and uses rules measured with the fight simulator.
// Pure functions over a save object: never touches the game.
/* global VI_DATA */
var VIH = (function () {
  'use strict';
  const D = VI_DATA;
  const SLOTS = ['arma', 'habilidade', 'mouse', 'mousepad', 'teclado', 'idolo'];
  const SLOT_NAME = { arma: 'Arma', habilidade: 'Capacete', mouse: 'Peitoral', mousepad: 'Calça', teclado: 'Bota', idolo: 'Acessório' };
  const STATS = ['atk', 'def', 'as', 'ms', 'crit', 'sup'];
  // game names since the 2026-11-30 patch: "Buffer" became "Amplificador"; new role "Supressor" (Corrupt)
  const ROLE_NAME = { tank: 'Tanque', dps: 'DPS', healer: 'Curandeiro', buffer: 'Amplificador', debuffer: 'Supressor' };
  const SUPPORT_ROLES = new Set(['healer', 'buffer', 'debuffer']); // roles whose Suporte counts in the game's power formula
  const SET_FLAT = { extraHits: 1, setEcho: 1, setCounter: 1, setStun: 1 };

  // item family lookup: internal name -> family, display name
  const FAM = {}, DISP = {}, NAMES_BY_SLOT = {};
  for (const f in D.ITEM_FAMILIES) for (const s in D.ITEM_FAMILIES[f]) {
    const [nm, , disp] = D.ITEM_FAMILIES[f][s];
    FAM[nm] = f; DISP[nm] = disp; (NAMES_BY_SLOT[s] = NAMES_BY_SLOT[s] || []).push(nm);
  }
  const itemName = (it) => (DISP[it.nm] || it.nm || SLOT_NAME[it.s]) + (rfLv(it) ? ' +' + rfLv(it) : '');
  const setKeyOf = (it) => (it && it.nm && NAMES_BY_SLOT[it.s] && NAMES_BY_SLOT[it.s].includes(it.nm) ? FAM[it.nm] || '' : '');
  const formatPower = (n) => (n >= 1000 ? (n / 1000).toFixed(2).replace('.', ',') + 'K' : Math.round(n).toString());

  // ---- game formulas ----
  function rfLv(it) { const v = it && it.rf; return Number.isInteger(v) && v > 0 ? Math.min(9, v) : 0; }
  const rfBon = (it) => D.RF_BON[rfLv(it)];
  function setScale(rs) {
    const S = D.SET_SCALE, a = rs.reduce((x, r) => x + r, 0) / rs.length, i = Math.floor(a), f = a - i;
    return i >= S.length - 1 ? S[S.length - 1] : Math.round((S[i] + (S[i + 1] - S[i]) * f) * 1000) / 1000;
  }
  function setsOfItems(items) {
    const by = {};
    for (const it of items) { const k = setKeyOf(it); if (k) (by[k] = by[k] || []).push(it.r); }
    const out = [];
    for (const k in by) {
      const rs = by[k].sort((a, b) => b - a), n = rs.length, tier = [6, 4, 2].find((t) => n >= t && D.SETS[k].t[t]) || 0;
      out.push({ k, n, tier, sc: tier ? setScale(rs.slice(0, tier)) : 0 });
    }
    return out;
  }
  function heroRaw(h, eq, itemMap) {
    const raw = {}; STATS.forEach((k, i) => (raw[k] = h.b[i]));
    const mods = { abilPow: 0, cdr: 0, extraHits: 0, buffDur: 0 }, worn = [];
    for (const sl of SLOTS) {
      const it = eq[sl] && itemMap.get(eq[sl]); if (!it) continue;
      worn.push(it); const bon = rfBon(it);
      if (it.st) for (const k in it.st) raw[k] += Math.round(it.st[k] * (1 + bon));
      if (it.md) for (const k in it.md) mods[k] = (mods[k] || 0) + (k === 'extraHits' ? it.md[k] : it.md[k] * (1 + bon / 2));
      if (it.idl) for (const e of it.idl) mods[e.k] = (mods[e.k] || 0) + e.v * (1 + bon / 2);
      if (it.x && rfLv(it) >= 6) { if (it.x.t === 'st') raw[it.x.k] += it.x.v; else mods[it.x.k] = (mods[it.x.k] || 0) + it.x.v; }
    }
    for (const s of setsOfItems(worn)) {
      if (!s.tier) continue;
      const T = D.SETS[s.k].t[s.tier];
      for (const k in T.st || {}) raw[k] += Math.round(T.st[k] * s.sc);
      for (const part of [T.md, T.fx]) for (const m in part || {}) mods[m] = (mods[m] || 0) + (SET_FLAT[m] ? part[m] : Math.round(part[m] * s.sc * 1000) / 1000);
    }
    mods.cdr = Math.min(0.5, mods.cdr);
    return { raw, mods, sets: setsOfItems(worn) };
  }
  function calc(h, eq, itemMap) {
    const ag = D.AGENTS[h.a], role = D.ROLES[ag.role], rm = D.RAR[h.r].mult, L = h.lv;
    const { raw, mods, sets } = heroRaw(h, eq, itemMap);
    const G = Math.pow(1.025, L - 1), lin = 1 + 0.01 * (L - 1);
    const effCrit = raw.crit * lin;
    const dmgHit = raw.atk * G * rm * role.dmg;
    const interval = Math.max(0.22, role.int / (1 + (raw.as * lin) / 120));
    const critC = Math.min(0.75, effCrit / (effCrit + 180));
    const critD = 1.5 + Math.min(2.5, effCrit / 400) + (mods.critDmg || 0);
    const defLin = raw.def * lin, dr = Math.min(0.5, defLin / (defLin + 250));
    const maxHp = (80 + 2.4 * raw.def) * G * rm * role.hp;
    const supP = raw.sup * G * rm, supF = Math.min(2.5, 1 + (raw.sup * lin) / 200);
    const dps = (dmgHit / interval) * (1 + critC * (critD - 1));
    const power = dps * 2 + maxHp * 0.2 + (SUPPORT_ROLES.has(ag.role) ? supP * 1.5 : 0);
    return { power, dps, maxHp, dr, critC, critD, supP, supF, mods, sets, raw };
  }

  function teamPower(team, itemMap, gear = team.map((hero) => hero.eq)) {
    return team.reduce((sum, hero, i) => sum + calc(hero, gear[i], itemMap).power, 0);
  }

  function movePreview(analysis, mode) {
    return mode === 'all'
      ? { label: 'Reorganizar tudo', power: analysis.recPower, moves: analysis.moves }
      : { label: 'Só itens livres', power: analysis.free.power, moves: analysis.free.moves };
  }

  // ---- how much each effect is worth, per role (calibrated against the fight simulator) ----
  const MODW = {
    tank: { dmgRed: 1.6, dodge: 1.2, thorns: 0.25, lifesteal: 2.2, killHeal: 1.5, shieldPow: 0.3, setBastion: 0.5, abilPow: 0.2, cdr: 0.3, buffDur: 0.3, xpGain: 0.3, moveSpd: 0.2, setStun: 0.1 },
    dps: { bossDmg: 0.6, abilPow: 0.45, cdr: 0.4, extraHits: 0.06, buffDur: 0.3, lifesteal: 0.4, dodge: 0.3, dmgRed: 0.3, killHeal: 0.5, setBurn: 0.12, setExec: 0.15, setEcho: 0.1, setCounter: 0.05, xpGain: 0.3, moveSpd: 0.2, setStun: 0.1 },
    healer: { healPow: 0.8, shieldPow: 0.5, abilPow: 0.8, cdr: 0.7, buffDur: 0.3, dmgRed: 0.4, dodge: 0.4, xpGain: 0.3, moveSpd: 0.2, setBless: 1.0, setEcho: 0.15, killHeal: 0.3 },
    buffer: { buffDur: 0.8, cdr: 0.8, abilPow: 0.2, shieldPow: 0.4, healPow: 0.2, dmgRed: 0.4, dodge: 0.4, xpGain: 0.3, moveSpd: 0.2, setBless: 0.6, killHeal: 0.3 },
    // Supressor: debuff size scales with abilPow, duration with buffDur (game code, 2026-11-30)
    debuffer: { abilPow: 0.6, buffDur: 0.4, cdr: 0.4, bossDmg: 0.4, dmgRed: 0.4, dodge: 0.4, lifesteal: 0.3, killHeal: 0.3, xpGain: 0.3, moveSpd: 0.2, setBastion: 0.3, setEcho: 0.1 },
  };
  const ROLE_W = { tank: 1.4, dps: 1, healer: 1.1, buffer: 1, debuffer: 0.8 };
  // hero strength vs others of the same role at equal rarity/level. 2026-11-30 patch (sim/corrupt-meta.js, sim/meta-patch.js):
  // the Raga buff widened the gap to Aeron/Rey; Corrupt scored 50-65% of the hero he replaced in every slot.
  const META_MULT = { Kael: 1.0, Brax: 0.93, Thorum: 0.9, Raga: 1.0, Aeron: 0.88, Rey: 0.86, Elyon: 1.0, Seraphine: 1.0, Mirelle: 1.0, Isa: 0.92, Corrupt: 0.6 };
  const META_SET = { tank: 'bastiao', dps: 'runico', healer: 'sagrado', buffer: 'sagrado', debuffer: 'bastiao' };
  const known = (h) => !!(h && D.AGENTS[h.a]); // heroes added by a game update the data file does not know yet
  // Per-rarity meta from the 7-rarity sweep: tuned skills/set for the hero's own rarity, falling back to the skill ranking
  // for that rarity, then to the Supremo tuning.
  const metaCfg = (name, r) => (D.META_R && D.META_R[r] && D.META_R[r].cfg[name]) || null;
  function metaSkills(name, r) { const c = metaCfg(name, r); return (c && c.ab) || (D.SKILLS_R && D.SKILLS_R[r] && D.SKILLS_R[r][name]) || D.META_SKILLS[name] || []; }
  function metaSet(name, role, r) { const c = metaCfg(name, r); const k = c && c.set ? c.set.split(' ')[0] : null; return k && D.SETS[k] ? k : META_SET[role]; }
  function metaSetText(name, role, r) { const c = metaCfg(name, r); if (!c || !c.set) return D.SETS[META_SET[role]].n + ' ×6';
    return c.set.split(' + ').map((p) => { const [k, n] = p.split(' '); return (D.SETS[k] ? D.SETS[k].n : k) + ' ×' + n; }).join(' + '); }
  const RING_NAME = { lifesteal: 'roubo de vida', dmgRed: 'redução de dano', dodge: 'esquiva', bossDmg: 'dano em chefes', critDmg: 'dano crítico', healPow: 'poder de cura', shieldPow: 'poder de escudo', xpGain: 'EXP' };
  const RING_FOR = { tank: ['lifesteal', 'dmgRed', 'dodge'], dps: ['bossDmg', 'critDmg'], healer: ['healPow', 'shieldPow'], buffer: ['shieldPow', 'xpGain', 'healPow'], debuffer: ['bossDmg', 'critDmg'] };

  // split a hero's worth into damage (boosted by team buffs) and toughness/support (not boosted)
  function heroParts(h, eq, itemMap) {
    const c = calc(h, eq, itemMap), role = D.AGENTS[h.a].role, W = MODW[role];
    let m = 0; for (const k in c.mods) if (k !== 'critDmg') m += (W[k] || 0) * (c.mods[k] || 0);
    const k = (1 + m) * ROLE_W[role] * (META_MULT[D.AGENTS[h.a].name] || 1);
    const sup = SUPPORT_ROLES.has(role) ? c.supP * 1.5 : 0;
    return { dmg: c.dps * 2 * k, tough: (c.maxHp * 0.2 + sup) * k };
  }
  // team damage multiplier from buffers: skill strength by rarity x buff factor. At Supremo with capped Support a buffer
  // is worth ~+60% team damage; a Common one ~+17%, less than a second DPS (simulator finding).
  function buffMult(heroes, eqs, itemMap) {
    let m = 1;
    // rarity curve fitted to the simulator: Common buffers barely help, Supremo ones dominate
    heroes.forEach((h, i) => { if (D.AGENTS[h.a].role === 'buffer') { const c = calc(h, eqs[i], itemMap); const rs = D.ABIL_RSCALE[h.r]; m *= 1 + 0.7 * Math.pow((rs - 0.45) / 0.55, 1.5) * (c.supF / 2.5); } });
    // Supressor: Decomposição (+18% damage taken on the biggest enemy, ~60% uptime) is far weaker than a buffer's party buff
    heroes.forEach((h, i) => { if (D.AGENTS[h.a].role === 'debuffer') { const c = calc(h, eqs[i], itemMap); const rs = D.ABIL_RSCALE[h.r]; m *= 1 + 0.15 * rs * (1 + (c.mods.abilPow || 0)); } });
    return m;
  }
  function teamScore(heroes, eqs, itemMap) {
    const roles = heroes.map((h) => D.AGENTS[h.a].role);
    let dmg = 0, tough = 0;
    heroes.forEach((h, i) => { const p = heroParts(h, eqs[i], itemMap); dmg += p.dmg; tough += p.tough; });
    let s = dmg * buffMult(heroes, eqs, itemMap) + tough;
    if (!roles.includes('tank')) s *= 0.3;     // simulator: no tank = collapse
    if (!roles.includes('healer')) s *= 0.75;  // simulator: no healer loses on hard bosses
    if (roles.filter((r) => r === 'tank').length > 1) s *= 0.7;
    return s;
  }

  // ---- gear optimizer: local search over all your items, set bonuses included ----
  function optimizeGear(heroes, items, itemMap, start) {
    const asg = heroes.map((h) => (start === 'cur' ? Object.assign({}, h.eq) : {}));
    const ids = new Set(heroes.map((h) => h.id));
    const seen = new Set(); for (const a of asg) for (const sl of SLOTS) { if (a[sl] && (seen.has(a[sl]) || !itemMap.has(a[sl]))) delete a[sl]; else if (a[sl]) seen.add(a[sl]); }
    const owner = new Map(); asg.forEach((a, i) => { for (const sl of SLOTS) if (a[sl]) owner.set(a[sl], i); });
    const total = () => teamScore(heroes, asg, itemMap);
    let best = total(), improved = true, rounds = 0;
    const bySlot = {}; for (const it of items) (bySlot[it.s] = bySlot[it.s] || []).push(it);
    while (improved && rounds++ < 12) {
      improved = false;
      for (let i = 0; i < heroes.length; i++) for (const sl of SLOTS) for (const it of bySlot[sl] || []) {
        const cur = asg[i][sl]; if (it.id === cur) continue;
        const o = owner.get(it.id), saveO = o !== undefined ? asg[o][sl] : null;
        asg[i][sl] = it.id; if (o !== undefined) { if (cur) asg[o][sl] = cur; else delete asg[o][sl]; }
        const t = total();
        if (t > best * 1.0005) { best = t; improved = true; owner.set(it.id, i); if (cur) { if (o !== undefined) owner.set(cur, o); else owner.delete(cur); } }
        else { if (cur) asg[i][sl] = cur; else delete asg[i][sl]; if (o !== undefined) { if (saveO) asg[o][sl] = saveO; else delete asg[o][sl]; } }
      }
    }
    void ids;
    return { asg, score: best };
  }
  function bestGear(heroes, items, itemMap) {
    const a = optimizeGear(heroes, items, itemMap, 'cur'), b = optimizeGear(heroes, items, itemMap, 'empty');
    return a.score >= b.score ? a : b;
  }

  // ---- team selection: best copy per agent, then the strongest valid shape ----
  // minLv: heroes below it are not picked (simulator, 2026-11-27: a Legendary Elyon at Nv1 in a Nv69 team made it MUCH
  // weaker in every slot; it only paid off near the team's level — low-level heroes die instantly and their buffs vanish)
  function pickTeams(save, itemMap, minLv = 0) {
    const byAgent = {};
    for (const h of save.heroes) {
      if (h.lv < minLv) continue;
      const v = calc(h, {}, itemMap).power * (META_MULT[D.AGENTS[h.a].name] || 1);
      if (!byAgent[h.a] || v > byAgent[h.a].v) byAgent[h.a] = { h, v };
    }
    const pool = Object.values(byAgent).sort((x, y) => y.v - x.v);
    const ofRole = (r) => pool.filter((x) => D.AGENTS[x.h.a].role === r).map((x) => x.h);
    const shapes = { '1 tanque · 1 DPS · 2 buffers · 1 curandeiro': { tank: 1, dps: 1, buffer: 2, healer: 1 }, '1 tanque · 2 DPS · 1 buffer · 1 curandeiro': { tank: 1, dps: 2, buffer: 1, healer: 1 } };
    const out = [];
    for (const name in shapes) {
      const team = []; let ok = true;
      for (const role of ['tank', 'dps', 'buffer', 'healer']) { const c = ofRole(role).slice(0, shapes[name][role]); if (c.length < shapes[name][role]) ok = false; team.push(...c); }
      if (ok) out.push({ shape: name, team });
    }
    return out;
  }

  // ---- full analysis for the helper panel ----
  function analyze(rawSave) {
    // a game update can add heroes this data file does not know: leave them out instead of breaking the whole panel
    const unknownHeroes = rawSave.heroes.filter((h) => !known(h)).length;
    const save = unknownHeroes ? Object.assign({}, rawSave, { heroes: rawSave.heroes.filter(known) }) : rawSave;
    const itemMap = new Map(save.items.map((it) => [it.id, it]));
    const heroMap = new Map(save.heroes.map((h) => [h.id, h]));
    const cur = save.party.map((id) => heroMap.get(id)).filter(Boolean);
    const curEq = cur.map((h) => Object.assign({}, h.eq));
    const curScore = cur.length ? teamScore(cur, curEq, itemMap) : 0;
    const curPower = teamPower(cur, itemMap, curEq);

    // candidates: current team re-geared, plus the best team of each shape from your roster
    const lvs = cur.map((h) => h.lv).sort((a, b) => a - b), medLv = lvs.length ? lvs[Math.floor(lvs.length / 2)] : 0;
    const minLv = Math.floor(medLv * 0.85); // só recomenda quem está perto do nível da equipe
    const cands = [{ shape: 'Sua equipe atual', team: cur }].concat(pickTeams(save, itemMap, minLv));
    // futuro: heróis de raridade melhor mas nível baixo que viram upgrade quando subirem (todos no nível médio da equipe)
    const future = [];
    if (medLv > 5) {
      const lifted = Object.assign({}, save, { heroes: save.heroes.map((h) => (h.lv < minLv ? Object.assign({}, h, { lv: medLv, _real: h.lv }) : h)) });
      let fb = null;
      for (const c of pickTeams(lifted, itemMap)) { if (!c.team.some((h) => h._real != null)) continue; const s = bestGear(c.team, save.items, itemMap).score; if (!fb || s > fb.s) fb = { c, s }; }
      const curS = bestGear(cur, save.items, itemMap).score;
      if (fb) for (const h of fb.c.team) if (h._real != null && !save.party.includes(h.id) && fb.s > curS * 1.03) future.push({ hero: D.AGENTS[h.a].name, r: h.r, lv: h._real, needLv: minLv, gain: fb.s / curS - 1 });
    }
    let best = null;
    for (const c of cands) {
      if (!c.team.length) continue;
      const g = bestGear(c.team, save.items, itemMap);
      const r = { ...c, asg: g.asg, score: g.score };
      if (!best || r.score > best.score) best = r;
      c.score = g.score;
    }
    const recPower = best ? teamPower(best.team, itemMap, best.asg) : 0;

    // advice for the current team
    const notes = [];
    cur.forEach((h) => {
      const ag = D.AGENTS[h.a], meta = metaSkills(ag.name, h.r);
      const curSk = h.ab.map((i) => ag.abil[i] && ag.abil[i].n);
      const missing = meta.filter((n) => !curSk.includes(n));
      if (missing.length) notes.push({ hero: ag.name, kind: 'skill', text: `Habilidades: use ${meta.join(' + ')} (agora ${curSk.join(' + ')}).` });
      const empty = SLOTS.filter((sl) => !h.eq[sl] || !itemMap.get(h.eq[sl]));
      if (empty.length) notes.push({ hero: ag.name, kind: 'gear', text: `Espaço${empty.length > 1 ? 's' : ''} vazio${empty.length > 1 ? 's' : ''}: ${empty.map((s) => SLOT_NAME[s]).join(', ')}.` });
      const sets = calc(h, h.eq, itemMap).sets, want = metaSet(ag.name, ag.role, h.r), have = sets.find((s) => s.k === want);
      if (!have || have.tier < 4) notes.push({ hero: ag.name, kind: 'set', text: `Busque ${metaSetText(ag.name, ag.role, h.r)} (${D.RAR[h.r].name}; ${have ? have.n : 0}/6 de ${D.SETS[want].n} agora).` });
      const ring = h.eq.idolo && itemMap.get(h.eq.idolo);
      if (ring && ring.idl && !ring.idl.some((e) => RING_FOR[ag.role].includes(e.k))) notes.push({ hero: ag.name, kind: 'ring', text: `Acessório: ${RING_FOR[ag.role].map((k) => RING_NAME[k]).join(' ou ')} combina mais com ${ROLE_NAME[ag.role]}.` });
    });
    const roles = cur.map((h) => D.AGENTS[h.a].role);
    if (!roles.includes('healer')) notes.unshift({ hero: 'Equipe', kind: 'team', text: 'Sem curandeiro: no simulador, equipes sem cura perdem nos chefes difíceis.' });
    if (!roles.includes('tank')) notes.unshift({ hero: 'Equipe', kind: 'team', text: 'Sem tanque: no simulador, todas as equipes sem tanque desmoronaram.' });

    // concrete moves current -> recommended
    const moves = [];
    if (best) {
      best.skills = best.team.map((hero) => {
        const agent = D.AGENTS[hero.a];
        const meta = metaSkills(agent.name, hero.r).map((name) => agent.abil.findIndex((ability) => ability.n === name));
        return meta.length === 2 && meta.every((index) => index >= 0) && meta.some((index) => !hero.ab.includes(index)) ? meta : hero.ab;
      });
      const swapsIn = best.team.filter((h) => !save.party.includes(h.id));
      const swapsOut = cur.filter((h) => !best.team.includes(h));
      swapsIn.forEach((h, i) => moves.push({ type: 'team', text: `Coloque ${D.AGENTS[h.a].name} (${D.RAR[h.r].name} Nv${h.lv}) na equipe${swapsOut[i] ? ' no lugar de ' + D.AGENTS[swapsOut[i].a].name + ' (' + D.RAR[swapsOut[i].r].name + ')' : ''}.` }));
      best.team.forEach((h, i) => {
        const ag = D.AGENTS[h.a];
        for (const sl of SLOTS) {
          const want = best.asg[i][sl];
          if ((h.eq[sl] || 0) === (want || 0)) continue;
          const it = itemMap.get(want), from = it?.eq ? heroMap.get(it.eq) : null;
          const target = it ? `${itemName(it)} (${D.RAR[it.r].name})` : 'deixar vazio';
          moves.push({ type: 'item', hero: ag.name, text: `${ag.name} · ${SLOT_NAME[sl]}: ${target}${from && from.id !== h.id ? ' (tirar de ' + D.AGENTS[from.a].name + ')' : ''}` });
        }
        if (best.skills[i] !== h.ab) moves.push({ type: 'skill', hero: ag.name, text: `${ag.name} habilidades: ${best.skills[i].map((index) => ag.abil[index].n).join(' + ')}` });
      });
    }
    const ratio = best && best.score ? curScore / best.score : 1;
    const grade = ratio >= 0.97 ? 'S' : ratio >= 0.9 ? 'A' : ratio >= 0.8 ? 'B' : ratio >= 0.65 ? 'C' : 'D';
    const free = freeUpgrades(cur, save, itemMap, heroMap);
    // skill pairs to switch in the current team (indices, ready for the apply-plan code)
    const skillFix = cur.map((h) => {
      const ag = D.AGENTS[h.a], idx = metaSkills(ag.name, h.r).map((n) => ag.abil.findIndex((x) => x.n === n));
      return idx.length === 2 && idx.every((i) => i >= 0) && !idx.every((i) => h.ab.includes(i)) ? { id: h.id, hero: ag.name, ab: idx, names: idx.map((i) => ag.abil[i].n) } : null;
    }).filter(Boolean);
    const todo = nextSteps(save, cur, skillFix, moves, free, unknownHeroes);
    return {
      grade, ratio, curPower, recPower, cur, best, cands, notes, moves, free, future, medLv, minLv, itemMap, heroMap, todo, unknownHeroes, save, skillFix,
      heroInfo: (h, eq) => { const c = calc(h, eq, itemMap); return { ...c, name: D.AGENTS[h.a].name, role: D.AGENTS[h.a].role, rar: D.RAR[h.r] }; },
    };
  }

  // ---- "O que fazer agora": the few actions that matter most, in plain words, each pointing to the tab that does it ----
  // kind: urgent (fix first) · gain (free power) · tip (farming advice) · info
  function nextSteps(save, cur, skillFix, moves, free, unknownHeroes) {
    const out = [];
    const pct = (x) => (x * 100).toFixed(1).replace('.', ',') + '%';
    if (unknownHeroes) out.push({ kind: 'urgent', text: `O jogo tem ${unknownHeroes} herói(s) novo(s) que esta versão do Helper não conhece. Baixe a versão nova do Helper.`, tab: null });
    const roles = cur.map((h) => D.AGENTS[h.a].role);
    if (!roles.includes('tank')) out.push({ kind: 'urgent', text: 'Coloque um tanque na equipe: sem tanque, todas as equipes do simulador desmoronaram.', tab: 'moves', mode: 'all' });
    if (!roles.includes('healer')) out.push({ kind: 'urgent', text: 'Coloque um curandeiro na equipe: sem cura, a equipe perde nos chefes difíceis.', tab: 'moves', mode: 'all' });
    if (skillFix.length) out.push({ kind: 'gain', action: 'skills', text: `Troque as habilidades de ${skillFix.map((f) => f.hero).join(', ')} (o melhor par para a raridade de cada um, simulado no patch atual).`,
      detail: skillFix.map((f) => { const h = cur.find((x) => x.id === f.id), ag = D.AGENTS[h.a]; return `${f.hero}: ${f.names.join(' + ')} (agora ${h.ab.map((i) => ag.abil[i] && ag.abil[i].n).join(' + ')})`; }), tab: null });
    if (free.moves.length) out.push({ kind: 'gain', text: `${free.moves.length} troca(s) de item sem tirar nada de ninguém da equipe (${free.gain >= 0 ? '+' : ''}${pct(free.gain)} no placar).`, tab: 'moves', mode: 'free' });
    const swaps = moves.filter((m) => m.type === 'team');
    if (swaps.length) out.push({ kind: 'gain', text: swaps.map((m) => m.text).join(' '), tab: 'moves', mode: 'all' });
    // only where the simulated meta for that rarity does not use him
    const weakSup = cur.find((h) => D.AGENTS[h.a].role === 'debuffer' && !((D.META_R && D.META_R[h.r] && D.META_R[h.r].team) || []).includes(D.AGENTS[h.a].name));
    if (weakSup) out.push({ kind: 'tip', text: `${D.AGENTS[weakSup.a].name} (Supressor) não entra na melhor equipe ${D.RAR[weakSup.r].name} do simulador: em Mítico e Supremo ele rendeu 50–65% do herói que substitui. Um Amplificador (Elyon/Seraphine) ou um DPS rende mais.`, tab: 'meta' });
    const prog = save.prog || {};
    if (prog.farm > 0 && prog.auto) out.push({ kind: 'tip', text: `A equipe perdeu para o chefe da fase ${prog.max + 1} e está treinando antes de tentar de novo. Se ela não passar, desligue "Avançar sozinho" e farme o chefe mais alto que você vence: cada vitória rola Baú Dourado (70%, 1 a cada 15 min) e Vermelho (10%, 1 a cada 2 h), e fragmentos de refino. Empacado num chefe, você não ganha nada disso.`, tab: 'sim' });
    const ch = save.chests || {};
    const good = ['vermelho', 'dourado', 'azul'].filter((k) => ch[k] > 0).map((k) => `${ch[k]} ${{ vermelho: 'vermelho(s)', dourado: 'dourado(s)', azul: 'azul(is)' }[k]}`);
    if (good.length) out.push({ kind: 'info', text: `Baús esperando: ${good.join(', ')}. Abra na aba Baús do jogo.`, tab: null });
    return out;
  }

  // ---- "só itens livres": melhor item para cada herói SEM tirar de ninguém da equipe ----
  // Cada herói da equipe atual só pode usar: os próprios itens, itens soltos no inventário e itens de heróis da reserva.
  // Vai herói por herói (DPS, tanque, curandeiro, buffer, como o jogo), espaço por espaço, várias voltas (conjuntos contam).
  function freeUpgrades(cur, save, itemMap, heroMap) {
    if (!cur.length) return { moves: [], gain: 0, power: 0, perHero: [], asg: [] };
    const partyIds = new Set(cur.map((h) => h.id));
    const eqs = cur.map((h) => Object.assign({}, h.eq));
    const taken = new Set(); eqs.forEach((e) => SLOTS.forEach((sl) => e[sl] && taken.add(e[sl])));
    const usable = (it, i) => it.eq === 0 || !it.eq || !partyIds.has(it.eq) || it.eq === cur[i].id;
    const base = teamScore(cur, eqs, itemMap);
    let best = base;
    const pri = ['dps', 'tank', 'healer', 'buffer', 'debuffer'];
    const order = cur.map((h, i) => i).sort((a, b) => pri.indexOf(D.AGENTS[cur[a].a].role) - pri.indexOf(D.AGENTS[cur[b].a].role));
    const bySlot = {}; for (const it of save.items) (bySlot[it.s] = bySlot[it.s] || []).push(it);
    for (let round = 0; round < 3; round++) {
      let changed = false;
      for (const i of order) for (const sl of SLOTS) for (const it of bySlot[sl] || []) {
        const curId = eqs[i][sl]; if (it.id === curId || !usable(it, i) || taken.has(it.id)) continue;
        eqs[i][sl] = it.id;
        const t = teamScore(cur, eqs, itemMap);
        if (t > best * 1.0005) { best = t; changed = true; taken.add(it.id); if (curId) taken.delete(curId); }
        else if (curId) eqs[i][sl] = curId; else delete eqs[i][sl];
      }
      if (!changed) break;
    }
    const moves = [], perHero = [];
    cur.forEach((h, i) => {
      const ag = D.AGENTS[h.a]; let n = 0;
      for (const sl of SLOTS) {
        const want = eqs[i][sl]; if (!want || h.eq[sl] === want) continue;
        const it = itemMap.get(want), from = it.eq ? heroMap.get(it.eq) : null; n++;
        moves.push({ type: 'item', hero: ag.name, heroId: h.id, slot: sl, itemId: want,
          text: `${ag.name} · ${SLOT_NAME[sl]}: ${itemName(it)} (${D.RAR[it.r].name})${from ? ' (da reserva: ' + D.AGENTS[from.a].name + ')' : ' (inventário)'}` });
      }
      const before = calc(h, h.eq, itemMap).power, after = calc(h, eqs[i], itemMap).power;
      perHero.push({ hero: ag.name, id: h.id, changes: n, before, after });
    });
    return { moves, gain: base ? best / base - 1 : 0, power: perHero.reduce((sum, hero) => sum + hero.after, 0), perHero, asg: eqs };
  }

  return { analyze, calc, teamPower, teamScore, movePreview, formatPower, heroParts, buffMult, META_MULT, itemName, SLOTS, SLOT_NAME, ROLE_NAME, META_SET, RING_FOR, RING_NAME, metaSkills, metaSet, metaSetText, known, D };
})();
