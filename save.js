// Reads a game snapshot without changing its storage.
var VIH_SAVE = (function () {
  'use strict';

  function read() {
    let latest = null;
    for (const key of Object.keys(localStorage)) {
      if (!/^valor-idle-save-v1(?::[^:]+)?$/.test(key)) continue;
      try {
        const save = JSON.parse(localStorage.getItem(key));
        if (!Array.isArray(save?.heroes) || !Array.isArray(save.items) || !Array.isArray(save.party)) continue;
        const time = Number(save.savedAt) || Number(save.lastSeen) || 0;
        if (!latest || time > latest.time) latest = { key, time, save };
      } catch { /* The other account or a later save may still be valid. */ }
    }
    return latest;
  }

  function signature(save) {
    return JSON.stringify([
      save.party, save.prog?.max,
      save.heroes.map(({ id, a, r, b, lv, ab, eq }) => [id, a, r, b, lv, ab, eq]),
      save.items.map(({ id, s, r, nm, eq, st, md, idl, rf, x, uq, lk, pn }) => [id, s, r, nm, eq, st, md, idl, rf, x, uq, lk, pn]),
    ]);
  }

  function forBattle(save) {
    const heroes = save.heroes.map(({ id, a, r, b, lv, ab, eq }) => ({ id, a, r, b, lv, ab, eq }));
    const items = save.items.map(({ id, s, r, nm, eq, st, md, idl, rf, x, uq }) => ({ id, s, r, nm, eq, st, md, idl, rf, x, uq }));
    return { heroes, items, party: save.party, prog: { cur: save.prog?.cur, max: save.prog?.max } };
  }

  return { read, signature, forBattle };
})();
