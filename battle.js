/* global VIH_SAVE */
// The frame only runs campaign battles on an in-memory snapshot.
var VIH_BATTLE = (function () {
  'use strict';

  function prepareEnvironment() {
    const noOp = () => {};
    const stubs = {
      FEET_Y: 101, GROUND_Y: 86, LANE_H: 112, STEP: 0.05, UI: { preview: null, filters: {}, sel: null }, XPM: { acc: 0 },
      ENEMY_ART: {}, chwAdd: noOp, tel: noOp, bpAdd: noOp, toast: noOp, hudFeed: noOp, uiDirty: noOp, boostMul: () => 1, vipOn: () => false,
      refreshAllCalcs() {
        if (!B) return;
        for (const unit of B.heroes) {
          const fraction = unit.hp / unit.c.maxHp;
          unit.c = heroCalc(unit.h);
          if (!unit.dead) unit.hp = fraction * unit.c.maxHp;
        }
        B.pm = partyMods(B.heroes);
      },
    };
    for (const [key, value] of Object.entries(stubs)) if (!(key in globalThis)) globalThis[key] = value;
  }

  // Serialized into the isolated frame after the public game bundles load.
  function startBattleFrame(channel) {
    const send = (message) => parent.postMessage({ channel, ...message }, '*');
    let snapshot;

    function random(seed) {
      return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
      };
    }

    function prepare(config, stage) {
      S = newState();
      if (S.tut2) S.tut2.done = 1;
      S.play = 1e6;
      S.cd = { branco: 0, azul: 0, dourado: 0, vermelho: 0 };
      S.prog.cur = stage;
      S.prog.max = Math.max(stage, snapshot.prog.max || 0);
      S.prog.auto = false;
      S.party = config.party.concat(Array(5).fill(null)).slice(0, 5);
      S.items = snapshot.items.map((item) => ({ ...item, eq: 0 }));
      S.heroes = snapshot.heroes.filter((hero) => config.party.includes(hero.id)).map((hero) => ({
        ...hero, lv: config.lv?.[hero.id] || hero.lv, xp: 0, txp: 0,
        ab: (config.ab[hero.id] || hero.ab).slice(), eq: { ...config.eq[hero.id] },
      }));
      rebuildMaps();
      for (const hero of S.heroes) for (const id of Object.values(hero.eq)) {
        const item = itemMap.get(id);
        if (item) item.eq = hero.id;
      }
    }

    // phase 10 is a world boss everywhere; phase 5 too in the Reino Invertido (game's invStage)
    const bossStage = (stage) => stage % 10 === 9 || (stage % 10 === 4 && typeof invStage === 'function' && invStage(stage));

    function trial(config, stage, seed, mute) {
      prepare(config, stage);
      const roll = Math.random;
      const originalBuff = typeof addBuff === 'function' ? addBuff : null;
      Math.random = random(seed * 7919);
      try {
        if (mute && originalBuff) addBuff = function (target, key, effects, duration) {
          const owner = typeof FX_OWN === 'undefined' ? null : FX_OWN;
          if (owner?.id === mute && target !== owner && effects) {
            effects = Object.fromEntries(Object.entries(effects).map(([name, value]) => [name, typeof value === 'number' ? 0 : value]));
          }
          return originalBuff(target, key, effects, duration);
        };
        const xp = RATE.xp, gold = S.gold;
        const worthy = typeof CAL !== 'undefined' && partyPower() <= 2 * CAL.refPow[stage];
        startBattle('campaign');
        const battle = B;
        for (let steps = 0; !battle.result && steps < 12000; steps++) battleTick0(1 / 30);
        const won = battle.result === 'win';
        const boss = battle.enemies.find((enemy) => enemy.kind === 'boss');
        const hp = won && bossStage(stage) ? 1 : boss ? Math.min(1, Math.max(0, 1 - boss.hp / boss.maxHp)) : 0;
        const bossTime = battle.bossStart ? battle.time - battle.bossStart : 150;
        const progress = bossStage(stage) ? hp : Math.min(0.99, (battle.qi || 0) / Math.max(1, battle.queue.length));
        const score = won ? 1 + 0.5 * Math.min(1, Math.max(0, (150 - bossTime) / 120)) : progress;
        return {
          won, hp, score, worthy, time: battle.time + (won ? 1.4 : 2.4), xp: RATE.xp - xp, gold: S.gold - gold,
          kills: battle.kills || 0, minis: S.stats.minis || 0, bosses: S.stats.bosses || 0,
          roster: battle.heroes.map((hero) => ({ id: hero.h.id, dmg: hero.rp?.dmg || 0, heal: hero.rp?.heal || 0, shield: hero.rp?.shield || 0, deaths: hero.rp?.deaths || Number(hero.dead) })),
        };
      } finally {
        Math.random = roll;
        if (mute && originalBuff) addBuff = originalBuff;
        B = null;
      }
    }

    function evaluate({ config, stage, seeds, offset = 0, mute }) {
      const rows = [];
      for (let seed = 1; seed <= seeds; seed++) rows.push(trial(config, stage, seed + offset, mute));
      const avg = (key) => rows.reduce((sum, row) => sum + Number(row[key]), 0) / seeds;
      const time = avg('time'), scale = 3600 / time;
      const cooldown = (count, seconds, chance = 1) => count > 0 ? 3600 / (seconds + time / (count * chance)) : 0;
      const bosses = avg('bosses');
      const chests = [cooldown(avg('kills'), 60), cooldown(avg('minis') + bosses, 480), 0, 0];
      if (bossStage(stage) && rows[0].worthy) {
        chests[2] = cooldown(bosses, 900, 0.7);
        chests[3] = cooldown(bosses, 7200, 0.1);
      }
      const values = [23, 135, 1015, 1640];
      const roster = config.party.map((id) => Object.fromEntries(['dmg', 'heal', 'shield', 'deaths'].map((key) => [key, rows.reduce((sum, row) => sum + (row.roster.find((hero) => hero.id === id)?.[key] || 0), 0) / seeds]).concat([['id', id]])));
      return {
        stage, seeds, wins: rows.filter((row) => row.won).length, hp: avg('hp'), score: avg('score'), time,
        xp: avg('xp') * scale, gold: avg('gold') * scale, chests, chestValue: chests.reduce((sum, count, index) => sum + count * values[index], 0), roster,
      };
    }

    try {
      if (typeof newState !== 'function' || typeof startBattle !== 'function' || typeof battleTick0 !== 'function' || !CAL.refPow) throw new Error('arquivos públicos incompletos');
      void B;
    } catch (error) {
      send({ ready: false, error: `Os arquivos públicos do motor não iniciaram (${error.message}). Recarregue o jogo.` });
      return;
    }
    addEventListener('message', (event) => {
      if (event.source !== parent || event.data?.channel !== channel) return;
      const { id, operation, input } = event.data;
      try {
        if (operation === 'snapshot') { snapshot = input; send({ id, data: true }); }
        if (operation === 'evaluate' && snapshot) send({ id, data: evaluate(input) });
      } catch (error) {
        send({ id, error: `Motor de batalha: ${error.message}` });
      }
    });
    send({ ready: true });
  }

  const bundleNames = ['00_util', '04e_enemyrt', '04j_boostart', '05b_world'];

  function scripts(resources, origin = 'https://valoridle.com.br') {
    const picked = new Map();
    for (const resource of resources) {
      let url;
      try { url = new URL(resource); } catch { continue; }
      if (url.origin !== origin || url.search || url.hash) continue;
      const match = /^\/a\/(?:c\d+_)?(00_util|04e_enemyrt|04j_boostart|05b_world)\.[a-f0-9]{10}\.js$/.exec(url.pathname);
      if (match) picked.set(match[1], url.href);
    }
    if (bundleNames.some((name) => name !== '04j_boostart' && !picked.has(name))) throw new Error('Abra o jogo e aguarde o carregamento do motor atual antes de simular.');
    return bundleNames.map((name) => picked.get(name)).filter(Boolean);
  }

  async function open(save, signal) {
    const resources = performance.getEntriesByType('resource').map((resource) => resource.name);
    const urls = scripts(resources.concat(Array.from(document.scripts, (script) => script.src)));
    const channel = crypto.randomUUID();
    const nonce = crypto.randomUUID();
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.referrerPolicy = 'no-referrer';
    frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}' https://valoridle.com.br/a/; connect-src 'none'">
      <script nonce="${nonce}">(${prepareEnvironment})();</script>
      ${urls.map((url) => `<script src="${url}"></script>`).join('')}
      <script nonce="${nonce}">(${startBattleFrame})(${JSON.stringify(channel)});</script>`;

    let id = 0;
    const pending = new Map();
    function settle(key, error, data) {
      const job = pending.get(key);
      if (!job) return;
      clearTimeout(job.timer);
      pending.delete(key);
      if (error) job.reject(error); else job.resolve(data);
    }
    const abort = () => close(new DOMException('Simulação interrompida.', 'AbortError'));
    function close(error = new Error('Motor encerrado.')) {
      window.removeEventListener('message', receive);
      signal?.removeEventListener('abort', abort);
      frame.remove();
      for (const key of pending.keys()) settle(key, error);
    }
    function receive(event) {
      if (event.source !== frame.contentWindow || event.data?.channel !== channel) return;
      const { ready, id: reply, data, error } = event.data;
      settle(ready === undefined ? reply : 0, error ? new Error(error) : null, data);
    }
    function wait(key) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => settle(key, new Error('Tempo limite ao executar o motor de batalha.')), 30000);
        pending.set(key, { resolve, reject, timer });
      });
    }
    async function send(operation, input) {
      signal?.throwIfAborted();
      const key = ++id;
      const result = wait(key);
      frame.contentWindow.postMessage({ channel, id: key, operation, input }, '*');
      return result;
    }

    signal?.throwIfAborted();
    signal?.addEventListener('abort', abort, { once: true });
    window.addEventListener('message', receive);
    try {
      const ready = wait(0);
      document.body.append(frame);
      await ready;
      await send('snapshot', VIH_SAVE.forBattle(save));
      return { evaluate: (input) => send('evaluate', input), close };
    } catch (error) {
      close(error);
      throw error;
    }
  }

  return { open, scripts };
})();
