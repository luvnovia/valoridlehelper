/* global VIH */
var VIH_SEARCH = (function () {
  'use strict';
  const { SLOTS, D } = VIH;
  // Reino Valor (0-999) and Reino Invertido (1000+, update of 2026-12-01: Eclipse, Abismo; Ruína, Caos, Vazio later)
  const stagesLabel = ['Normal', 'Difícil', 'Pesadelo', 'Tormenta', 'Inferno', 'Eclipse', 'Abismo', 'Ruína', 'Caos', 'Vazio'];
  const MAX_STAGE = 1999;
  // world bosses: phase 10 everywhere, and also phase 5 in the Reino Invertido
  const isBoss = (stage) => stage % 10 === 9 || (stage >= 1000 && stage % 10 === 4);

  function stageName(stage) {
    return `${stagesLabel[Math.floor(stage / 200)] || 'Campanha'} · Mundo ${Math.floor(stage % 200 / 10) + 1} · Fase ${stage % 10 + 1}`;
  }

  function configuration(team, gear = team.map((hero) => hero.eq)) {
    const party = team.map((hero) => hero.id);
    return { party, eq: Object.fromEntries(party.map((id, index) => [id, { ...gear[index] }])), ab: Object.fromEntries(team.map((hero) => [hero.id, hero.ab.slice()])) };
  }

  function compare(left, right, goal) {
    if (goal === 'push') return left.wins / left.seeds - right.wins / right.seeds || left.score - right.score;
    return left[goal] - right[goal];
  }

  function totals(current, candidate) {
    const swaps = candidate.party.filter((id) => !current.party.includes(id)).length;
    const edits = candidate.party.reduce((sum, id) => sum + SLOTS.filter((slot) => candidate.eq[id]?.[slot] !== current.eq[id]?.[slot]).length + Number(candidate.ab[id].join() !== current.ab[id]?.join()), 0);
    return swaps * 3 + edits;
  }

  function optionsFor(ctx, id, slot, scope) {
    return ctx.save.items.filter((item) => item.s === slot && !item.pn && !item.lk &&
      (scope === 'all' || !ctx.cur.some((hero) => hero.id !== id && hero.eq?.[slot] === item.id)));
  }

  function replaceItem(ctx, config, id, slot, item, scope) {
    const previous = config.eq[id][slot];
    if (previous === item.id || ctx.itemMap.get(previous)?.pn) return null;
    const donor = config.party.find((other) => other !== id && config.eq[other][slot] === item.id);
    if (donor && scope !== 'all') return null;
    const eq = { ...config.eq, [id]: { ...config.eq[id], [slot]: item.id } };
    if (donor) {
      eq[donor] = { ...eq[donor] };
      if (previous) eq[donor][slot] = previous; else delete eq[donor][slot];
    }
    return { ...config, eq };
  }

  function preservesItems(ctx, config, scope) {
    const chosen = new Set();
    if (scope !== 'all' && (config.party.length !== ctx.cur.length || !ctx.cur.every((hero) => config.party.includes(hero.id)))) return false;
    if (!config.party.length || config.party.length > 5 || config.party.some((id) => !ctx.heroMap.has(id))) return false;
    if (new Set(config.party.map((id) => ctx.heroMap.get(id).a)).size !== config.party.length) return false;
    for (const id of config.party) for (const slot of SLOTS) {
      const hero = ctx.heroMap.get(id);
      const previous = hero.eq?.[slot];
      const next = config.eq[id][slot];
      if (ctx.itemMap.get(previous)?.pn && previous !== next) return false;
      if (!next || next === previous) {
        if (next && chosen.has(next)) return false;
        if (next) chosen.add(next);
        continue;
      }
      if (chosen.has(next) || !optionsFor(ctx, id, slot, scope).some((item) => item.id === next)) return false;
      chosen.add(next);
    }
    return true;
  }

  function replacements(ctx, config) {
    const role = (hero) => D.AGENTS[hero.a].role;
    const active = config.party.map((id) => ctx.heroMap.get(id));
    const agents = new Set(active.map((hero) => hero.a));
    const bench = ctx.save.heroes.filter((hero) => !config.party.includes(hero.id));
    const power = (hero) => VIH.calc(hero, hero.eq, ctx.itemMap).power;
    return active.flatMap((out) => {
      const best = new Map();
      for (const hero of bench) {
        if (agents.has(hero.a) && hero.a !== out.a) continue;
        const group = role(hero);
        if (!best.has(group) || power(hero) > power(best.get(group))) best.set(group, hero);
      }
      return [...best.values()].map((hero) => ({ out, hero }));
    });
  }

  function compositions(ctx, current) {
    if (current.party.length !== 5) return [];
    const roles = ['tank', 'dps', 'healer', 'buffer'];
    const power = (hero) => VIH.calc(hero, {}, ctx.itemMap).power;
    const pool = roles.map((role) => ctx.save.heroes.filter((hero) => D.AGENTS[hero.a].role === role).map((hero) => ({ hero, power: power(hero) })).sort((a, b) => b.power - a.power).slice(0, 4));
    function combinations(rows, count) {
      if (!count) return [[]];
      return rows.flatMap((row, index) => combinations(rows.slice(index + 1), count - 1).map((rest) => [row, ...rest]));
    }
    const templates = [[1, 1, 1, 2], [1, 2, 1, 1], [1, 3, 1, 0], [1, 3, 0, 1], [1, 2, 0, 2], [2, 2, 1, 0], [2, 1, 1, 1], [0, 3, 1, 1], [1, 2, 2, 0]];
    const available = new Map();
    for (const template of templates) {
      const groups = template.reduce((teams, count, index) => teams.flatMap((team) => combinations(pool[index], count).map((group) => team.concat(group))), [[]]);
      for (const group of groups) {
        if (new Set(group.map(({ hero }) => hero.a)).size !== 5) continue;
        const team = group.map(({ hero }) => hero);
        const key = team.map((hero) => hero.id).sort((a, b) => a - b).join();
        available.set(key, { team, power: group.reduce((sum, row) => sum + row.power, 0) });
      }
    }
    const baseline = ctx.cur;
    const roleOf = (hero) => D.AGENTS[hero.a].role;
    return [...available.values()].sort((a, b) => b.power - a.power).slice(0, 7).map(({ team }) => {
      const ids = new Set(team.map((hero) => hero.id));
      const outgoing = baseline.filter((hero) => !ids.has(hero.id));
      const equipment = team.map((hero) => {
        if (current.party.includes(hero.id)) return hero.eq;
        const match = outgoing.findIndex((donor) => roleOf(donor) === roleOf(hero));
        return outgoing.splice(Math.max(0, match), 1)[0]?.eq || hero.eq;
      });
      return configuration(team, equipment);
    });
  }

  function swapHero(base, out, hero, level) {
    const eq = { ...base.eq, [hero.id]: { ...base.eq[out.id] } };
    const ab = { ...base.ab, [hero.id]: hero.ab.slice() };
    if (out.id !== hero.id) {
      delete eq[out.id];
      delete ab[out.id];
    }
    return { party: base.party.map((id) => id === out.id ? hero.id : id), eq, ab, lv: level ? { [hero.id]: level } : undefined };
  }

  function outfit(ctx, config, id, scope) {
    const hero = ctx.heroMap.get(id);
    const gear = config.eq[id];
    const value = (eq) => VIH.calc(hero, eq, ctx.itemMap).power;
    const current = value(gear);
    const candidates = [];
    for (const family of Object.values(D.ITEM_FAMILIES)) {
      const pieces = SLOTS.map((slot) => {
        const options = optionsFor(ctx, id, slot, scope).filter((item) => family[slot].includes(item.nm));
        const ranked = options.map((item) => ({ item, value: value({ ...gear, [slot]: item.id }) })).sort((a, b) => b.value - a.value);
        return ranked[0];
      }).filter(Boolean).sort((a, b) => b.value - a.value);
      for (const count of [2, 4, 6]) {
        if (pieces.length < count) continue;
        let next = config;
        for (const { item } of pieces.slice(0, count)) next = replaceItem(ctx, next, id, item.s, item, scope) || next;
        if (next !== config) candidates.push({ config: next, count, gain: value(next.eq[id]) / Math.max(1, current) });
      }
    }
    const ranked = candidates.sort((a, b) => b.gain - a.gain);
    return [...new Set([ranked[0], ranked.find((entry) => entry.count === 4), ranked.find((entry) => entry.count === 6)].filter(Boolean))].map((entry) => entry.config);
  }

  async function execute(engine, ctx, options, progress) {
    const goal = options.goal === 'chests' ? 'chestValue' : options.goal;
    const max = ctx.save.prog?.max;
    const currentStage = ctx.save.prog?.cur;
    const base = configuration(ctx.cur);
    if (!base.party.length || !Number.isInteger(max) || max < 0 || max > MAX_STAGE) throw new Error('O save precisa ter uma equipe e uma fase liberada.');
    const target = Number.isInteger(options.stage) ? options.stage : max;
    if (target < 0 || target > max) throw new Error('Escolha uma fase liberada.');
    const cache = new Map();
    function evaluate(config, stage, seeds = 2, offset = 0, mute) {
      const input = { config, stage, seeds, offset, mute };
      const key = JSON.stringify(input);
      if (!cache.has(key)) cache.set(key, engine.evaluate(input));
      return cache.get(key);
    }
    async function analyze(config, stage, count) {
      const battle = await evaluate(config, stage, count, 40);
      const buffs = [];
      for (const id of config.party) {
        if (D.AGENTS[ctx.heroMap.get(id).a].role !== 'buffer') continue;
        progress('Medindo os buffs da equipe…');
        const without = await evaluate(config, stage, count, 40, id);
        const allyDps = (row) => row.roster.filter((hero) => hero.id !== id).reduce((sum, hero) => sum + hero.dmg, 0) / row.time;
        buffs.push({ id, gain: allyDps(battle) - allyDps(without), without: without.wins });
      }
      return { battle, buffs };
    }
    if (options.mode === 'analysis') return analyze(options.config || base, target, options.seeds);
    if (options.mode === 'compare') {
      const a = ctx.heroMap.get(options.heroA), b = ctx.heroMap.get(options.heroB);
      if (!a || !b || a.id === b.id) throw new Error('Escolha dois heróis diferentes.');
      const out = ctx.cur.find((h) => h.id === a.id || h.id === b.id) || ctx.cur.find((h) => h.a === a.a || h.a === b.a)
        || ctx.cur.find((h) => D.AGENTS[h.a].role === D.AGENTS[a.a].role) || ctx.cur.at(-1);
      if (base.party.some((id) => id !== out.id && [a.a, b.a].includes(ctx.heroMap.get(id).a))) throw new Error('Escolha heróis que possam ocupar a mesma vaga sem duplicar personagens.');
      const level = Math.max(a.lv, b.lv);
      const rows = [];
      for (const hero of [a, b]) {
        progress('Comparando heróis com os mesmos itens…');
        const config = swapHero(base, out, hero, level);
        if (a.a === b.a) config.ab[hero.id] = a.ab.slice();
        rows.push({ id: hero.id, ...await evaluate(config, target, options.seeds, 40) });
      }
      return { rows, level, out: out.id };
    }

    const stages = [...new Set([target, currentStage, ...Array.from({ length: 16 }, (_, index) => max - index), ...Array.from({ length: max + 1 }, (_, index) => index).filter(isBoss)])].filter((stage) => Number.isInteger(stage) && stage >= 0 && stage <= max);
    async function scan(config) {
      const rows = [];
      for (const stage of stages) {
        progress(`Testando fases · ${rows.length + 1}/${stages.length}`);
        rows.push(await evaluate(config, stage));
      }
      return rows;
    }
    const maps = options.mode === 'maps' || options.mode === 'strategy' || goal !== 'push' ? await scan(base) : [];
    if (options.mode === 'maps') return { maps, currentStage };
    const focus = goal === 'push' ? target : maps.slice().sort((a, b) => compare(b, a, goal))[0].stage;
    const scope = options.scope;
    const proposals = [base, configuration(ctx.cur, ctx.free.asg || undefined)];
    if (scope === 'all') {
      if (ctx.best) proposals.push(configuration(ctx.best.team, ctx.best.asg));
      proposals.push(...compositions(ctx, base));
      for (const { out, hero } of replacements(ctx, base).sort((a, b) => b.hero.lv - a.hero.lv).slice(0, 7)) {
        const cfg = swapHero(base, out, hero);
        proposals.push(cfg);
      }
    }
    const shortlist = [];
    async function rank(configs, count = 2, offset = 0) {
      const rows = [];
      for (const config of new Map(configs.map((entry) => [JSON.stringify(entry), entry])).values()) {
        if (!preservesItems(ctx, config, scope)) continue;
        rows.push({ config, result: await evaluate(config, focus, count, offset) });
      }
      return rows.sort((a, b) => compare(b.result, a.result, goal) || totals(base, a.config) - totals(base, b.config));
    }
    progress('Testando equipamentos e composições…');
    const first = await rank(proposals);
    if (!first.length) throw new Error('Nenhuma configuração válida para esta equipe. Confira o save e os itens fixados.');
    let best = first[0].config;
    for (const id of best.party) {
      progress(`Testando conjuntos e habilidades de ${D.AGENTS[ctx.heroMap.get(id).a].name}…`);
      const hero = ctx.heroMap.get(id);
      const meta = D.AGENTS[hero.a];
      const candidates = [best, ...outfit(ctx, best, id, scope)];
      const count = meta.abil.length;
      for (let first = 0; first < count; first++) for (let second = first + 1; second < count; second++) {
        if (best.ab[id].includes(first) && best.ab[id].includes(second)) continue;
        candidates.push({ ...best, ab: { ...best.ab, [id]: [first, second] } });
      }
      for (const slot of ['idolo', 'habilidade']) {
        const sorted = optionsFor(ctx, id, slot, scope).map((item) => ({ item, power: VIH.calc(hero, { ...best.eq[id], [slot]: item.id }, ctx.itemMap).power })).sort((a, b) => b.power - a.power);
        const rings = slot === 'idolo' ? [...new Map(sorted.flatMap((row) => (row.item.idl || []).map((mod) => [mod.k, row.item])).reverse()).values()] : [];
        for (const item of [...sorted.slice(0, 3).map((row) => row.item), ...rings]) {
          const option = replaceItem(ctx, best, id, slot, item, scope);
          if (option) candidates.push(option);
        }
      }
      const leaders = (await rank(candidates)).slice(0, 4);
      const combined = [];
      for (const gear of leaders) for (const skills of leaders) combined.push({ ...gear.config, ab: skills.config.ab });
      const next = (await rank([best, ...combined], 4))[0];
      best = next.config;
      shortlist.push(best);
    }
    progress('Validando o plano com novas sementes…');
    const validated = await rank([base, best, ...shortlist.slice(-2)], 12, 18);
    let chosen = validated[0];
    let finalStage = focus;
    let optimizedMaps = totals(base, chosen.config) ? [] : maps;
    if (goal !== 'push') {
      if (!optimizedMaps.length) optimizedMaps = await scan(chosen.config);
      const candidates = [...new Set([focus, ...optimizedMaps.slice().sort((a, b) => compare(b, a, goal)).slice(0, 3).map((row) => row.stage)])];
      const settings = [base, chosen.config];
      const checked = [];
      for (const config of settings) for (const stage of candidates) checked.push({ config, result: await evaluate(config, stage, 12, 18) });
      chosen = checked.sort((a, b) => compare(b.result, a.result, goal) || totals(base, a.config) - totals(base, b.config))[0];
      finalStage = chosen.result.stage;
    }
    const baseline = await evaluate(base, finalStage, 12, 18);
    const recommended = { config: chosen.config, stage: finalStage, auto: goal === 'push' };
    const plan = totals(base, chosen.config) > 0 || finalStage !== currentStage || Boolean(ctx.save.prog?.auto) !== recommended.auto ? recommended : null;
    if (options.mode !== 'strategy') return { ...chosen, baseline, plan, focus: finalStage };

    optimizedMaps = totals(base, chosen.config) ? await scan(chosen.config) : maps;
    const roles = [];
    for (const { out, hero } of replacements(ctx, chosen.config).filter(({ out, hero }) => D.AGENTS[out.a].role !== D.AGENTS[hero.a].role).slice(0, 8)) {
      progress('Comparando alternativas do banco…');
      const now = await evaluate(swapHero(chosen.config, out, hero), finalStage, 4, 40);
      const equal = await evaluate(swapHero(chosen.config, out, hero, out.lv), finalStage, 4, 40);
      roles.push({ out: out.id, in: hero.id, now, equal });
    }
    return { ...chosen, baseline, plan, maps: optimizedMaps, roles, focus: finalStage };
  }

  return { execute, configuration, stageName, compare, preservesItems, isBoss, MAX_STAGE };
})();
