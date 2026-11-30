// Valor Idle Helper: sobreposições nas telas do próprio jogo (estilo MetaTFT) + HUD fixo.
// Cada card do jogo traz o id do herói/item (data-id), então o selo sabe exatamente de quem é.
/* global VIH, VIH2, VIH3 */
var VIH_OV = (function () {
  'use strict';
  const D = VIH.D;
  const ROLE_PT = { tank: 'Tanque', dps: 'DPS', healer: 'Curandeiro', buffer: 'Buffer' };
  const TIER = { Kael: 'S', Raga: 'S', Elyon: 'S', Seraphine: 'S', Mirelle: 'S', Brax: 'A', Aeron: 'A', Isa: 'A', Thorum: 'B', Rey: 'B' };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pct = (p) => Math.round(p * 100) + '%';
  const sgn = (p, d = 1) => (p >= 0 ? '+' : '−') + Math.abs(p * 100).toFixed(d).replace('.', ',') + '%';
  const cls = (p) => (p >= 0.85 ? 'hi' : p >= 0.65 ? 'mid' : 'lo');
  const fmt = VIH.formatPower;

  // ---------- configurações (guardadas no navegador) ----------
  const CFG_KEY = 'vih-cfg';
  const DEF = { hud: true, heroes: true, items: true, pickers: true, market: true, forge: true, dung: true, guild: true, hudX: 12, hudY: 12 };
  let cfg = Object.assign({}, DEF);
  try { Object.assign(cfg, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); } catch (e) { /* padrão */ }
  const saveCfg = () => localStorage.setItem(CFG_KEY, JSON.stringify(cfg));

  let A = null, F = null, cache = null, ver = 0, movesMode = 'free';

  // pré-calcula tudo o que os selos usam, uma vez por análise
  function prepare(a) {
    A = a; ver++;
    try { F = VIH2.forge(a); } catch (e) { F = null; }
    const recHero = new Set(a.best ? a.best.team.map((h) => h.id) : []);
    const recItem = new Map(); // itemId -> nome do herói
    if (a.best) a.best.team.forEach((h, i) => VIH.SLOTS.forEach((sl) => { const id = a.best.asg[i][sl]; if (id) recItem.set(id, { hero: D.AGENTS[h.a].name, hid: h.id }); }));
    const curIds = new Set(a.save.party);
    const teamPow = a.cur.reduce((s, h) => s + a.heroInfo(h, h.eq).power, 0) || 1;
    const base = a.cur.length ? VIH.teamScore(a.cur, a.cur.map((h) => h.eq), a.itemMap) : 1;
    const refineRank = new Map(); if (F) F.refineAll.forEach((r, i) => refineRank.set(r.id, { rank: i + 1, r }));
    let dg = null, gd = null; try { dg = VIH3.dungeons(a); } catch (e) { /* sem masmorras */ } try { gd = VIH3.guild(a); } catch (e) { /* sem guild */ }
    const freeBest = new Map(); (a.free && a.free.asg || []).forEach((e, i) => VIH.SLOTS.forEach((sl) => { if (e[sl]) freeBest.set(a.cur[i].id + ':' + sl, e[sl]); }));
    cache = { recHero, recItem, curIds, teamPow, base, refineRank, dg, gd, freeBest };
  }

  // ---------- selo (chip) ----------
  function chip(host, html, title, extraCls) {
    let c = host.querySelector(':scope > .vih-ov');
    if (!c) {
      c = document.createElement('span'); c.className = 'vih-ov';
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      host.appendChild(c);
    }
    c.className = 'vih-ov ' + (extraCls || '');
    if (c.__html !== html) { c.innerHTML = html; c.__html = html; }
    c.title = title || '';
    host.dataset.vihVer = ver;
  }
  const done = (el) => +el.dataset.vihVer === ver && el.querySelector(':scope > .vih-ov');

  // ---------- heróis (equipe, lista de heróis, cards) ----------
  function heroBadge(el, id) {
    const h = A.heroMap.get(id); if (!h) return;
    const ag = D.AGENTS[h.a], role = ag.role, sp = VIH2.statPct(role, h.r, h.b), info = A.heroInfo(h, h.eq);
    const inTeam = cache.curIds.has(id), rec = cache.recHero.has(id);
    const mark = rec ? (inTeam ? '★' : '★↑') : inTeam ? '⇄' : '';
    const share = inTeam ? info.power / cache.teamPow : null;
    const lines = [`${ag.name} · ${ROLE_PT[role]} · Tier ${TIER[ag.name]}`, `Atributos de nascença: ${pct(sp)} do perfeito para ${ROLE_PT[role]} na melhor equipe`,
      `Poder ${fmt(info.power)}${share != null ? ` · ${pct(share)} do poder da equipe` : ''}`,
      rec && inTeam ? '★ Está na equipe recomendada' : rec ? '★↑ Recomendado: coloque na equipe' : inTeam ? '⇄ Recomendado trocar por outro herói' : 'Fora da equipe recomendada',
      `Habilidades ideais (${D.RAR[h.r].name}): ${VIH.metaSkills(ag.name, h.r).join(' + ')}`, `Conjunto ideal: ${VIH.metaSetText(ag.name, role, h.r)}`];
    chip(el, `<b class="${cls(sp)}">${pct(sp)}</b><i>${TIER[ag.name]}</i>${mark ? `<em class="${mark === '⇄' ? 'bad' : 'good'}">${mark}</em>` : ''}${share != null ? `<small>${pct(share)}</small>` : ''}`, lines.join('\n'), 'hero');
  }

  // ---------- itens (inventário) ----------
  function itemBadge(el, id) {
    const it = A.itemMap.get(id); if (!it) return;
    const q = VIH2.rateItem(it, null), rec = cache.recItem.get(id);
    const spare = F && F.spareIds.has(id);
    const lines = [`${VIH.itemName(it)} · ${D.RAR[it.r].name}`, `Rolagens: ${pct(q.quality)} do máximo da raridade · melhor para ${ROLE_PT[q.fits] || 'qualquer um'}`,
      rec ? `★ No equipamento recomendado: ${rec.hero}` : spare ? 'Sobrando: fora do equipamento recomendado (dá para vender ou combinar)' : ''];
    chip(el, `${rec ? `<em class="good">★ ${esc(rec.hero)}</em>` : ''}<b class="${cls(q.quality)}">${pct(q.quality)}</b>${!rec && spare ? '<small>sobra</small>' : ''}`, lines.filter(Boolean).join('\n'), 'item');
  }

  // ---------- seletor "equipar neste espaço": ganho para o herói ----------
  function equipDelta(itemId, heroId) {
    const it = A.itemMap.get(itemId), h = A.heroMap.get(heroId); if (!it || !h) return null;
    const idx = A.cur.findIndex((x) => x.id === heroId);
    if (idx >= 0) {
      const eqs = A.cur.map((x) => Object.assign({}, x.eq));
      const prevHolder = eqs.findIndex((e) => e[it.s] === itemId);
      if (prevHolder >= 0 && prevHolder !== idx) { if (eqs[idx][it.s]) eqs[prevHolder][it.s] = eqs[idx][it.s]; else delete eqs[prevHolder][it.s]; }
      eqs[idx][it.s] = itemId;
      const from = prevHolder >= 0 && prevHolder !== idx ? D.AGENTS[A.cur[prevHolder].a].name : null;
      return { d: VIH.teamScore(A.cur, eqs, A.itemMap) / cache.base - 1, team: true, from };
    }
    const a = A.heroInfo(h, h.eq).power, e2 = Object.assign({}, h.eq, { [it.s]: itemId });
    return { d: A.heroInfo(h, e2).power / a - 1, team: false };
  }
  function equipBadge(el) {
    const itemId = +el.dataset.id, heroId = +el.dataset.h; if (!itemId || !heroId) return;
    const r = equipDelta(itemId, heroId); if (!r) return;
    const rec = cache.recItem.get(itemId), recHere = rec && rec.hid === heroId;
    const it0 = A.itemMap.get(itemId), freeHere = it0 && cache.freeBest.get(heroId + ':' + it0.s) === itemId;
    chip(el, `${freeHere ? '<em class="good">✓ livre</em>' : ''}${recHere ? '<em class="good">★</em>' : ''}<b class="${r.d > 0.0005 ? 'hi' : r.d < -0.0005 ? 'lo' : 'mid'}">${sgn(r.d)}</b>`,
      `${r.team ? 'Mudança no placar da equipe' : 'Mudança no poder do herói'} se equipar este item: ${sgn(r.d, 2)}${r.from ? `\n(já conta que ${r.from} perde este item; ${r.from} recebe o item atual deste espaço)` : ''}${freeHere ? '\n✓ livre: melhor item para este espaço sem tirar de ninguém da equipe' : ''}${recHere ? '\n★ Item recomendado para este herói: o ganho completo vem junto com as outras trocas da aba Mudanças' : rec ? `\nRecomendado para ${rec.hero}` : ''}`, 'pick');
  }

  // ---------- seletor de troca na equipe ----------
  function swapBadge(el) {
    const hid = +el.dataset.id, slot = +el.dataset.slot, h = A.heroMap.get(hid); if (!h || isNaN(slot)) return;
    const team = A.save.party.map((id) => A.heroMap.get(id)); team[slot] = h;
    const t = team.filter(Boolean), ids = new Set(); if (t.some((x) => ids.has(x.id) || !ids.add(x.id))) return;
    const d = VIH.teamScore(t, t.map((x) => x.eq), A.itemMap) / cache.base - 1;
    chip(el, `${cache.recHero.has(hid) ? '<em class="good">★</em>' : ''}<b class="${d > 0.0005 ? 'hi' : d < -0.0005 ? 'lo' : 'mid'}">${sgn(d)}</b>`,
      `Placar da equipe com este herói no lugar (com o equipamento atual dele): ${sgn(d, 2)}${cache.recHero.has(hid) ? '\n★ Está na equipe recomendada' : ''}`, 'pick');
  }

  // ---------- Mercado ----------
  function marketBadge(el) {
    const c = VIH2.parseCard(el); if (!c) return;
    if (c.kind === 'hero') {
      const h = VIH2.rateHero(c, A), vs = h.vsYours == null ? 'novo para você' : sgn(h.vsYours, 0) + ' vs o seu melhor';
      chip(el, `<b class="${cls(h.statPct)}">${pct(h.statPct)}</b><i>${h.tier}</i>${h.inBest ? '<em class="good">★</em>' : ''}<small>${h.vsYours == null ? 'novo' : sgn(h.vsYours, 0)}</small>`,
        [`${h.name} · ${ROLE_PT[h.role]} · Tier ${h.tier}${h.inBest ? ' · ★ melhor equipe' : ''}`, `Atributos de nascença: ${pct(h.statPct)} do perfeito para a função`, `Valor meta (raridade × atributos × tier): ${pct(h.metaPct)}`, `Comparado com a sua cópia, no nível dela: ${vs}`].join('\n'), 'mk');
    } else {
      const i = VIH2.rateItem(c, A), g = i.forYou;
      chip(el, `<b class="${cls(i.quality)}">${pct(i.quality)}</b>${g && g.gain > 0.001 ? `<em class="good">${sgn(g.gain)}</em>` : ''}`,
        [`Rolagens: ${pct(i.quality)} do máximo da raridade · melhor para ${ROLE_PT[i.fits] || 'qualquer um'}`, g && g.gain > 0.001 ? `Para você: ${sgn(g.gain, 2)} no placar da equipe em ${g.hero}` : 'Não melhora a sua equipe atual'].join('\n'), 'mk');
    }
  }

  // ---------- Forja ----------
  function forgeBadge(el, id) {
    const it = A.itemMap.get(id); if (!it) return;
    const rr = cache.refineRank.get(id), ext = F && F.extract.find((x) => x.id === id), spare = F && F.spareIds.has(id), rec = cache.recItem.get(id);
    let html = '', t = [];
    if (rr && rr.rank <= 5) { html += `<em class="good">#${rr.rank}</em><small>${sgn(rr.r.gain, 2)}</small>`; t.push(`Prioridade de refino #${rr.rank}: ${sgn(rr.r.gain, 2)} na equipe por ${rr.r.frag} fragmentos (${Math.round(rr.r.p * 100)}% de chance)`); }
    if (ext) { html += '<em class="bad">extrair</em>'; t.push('Refinado mas fora do equipamento recomendado: extrair devolve metade dos fragmentos'); }
    if (!html && spare) { html += '<small>sobra</small>'; t.push('Sobrando: pode ir para Combinar'); }
    if (rec) t.push(`★ Equipamento recomendado de ${rec.hero}`);
    if (!html && rec) html = `<em class="good">★</em>`;
    if (html) chip(el, html, t.join('\n'), 'forge'); else { const c = el.querySelector(':scope > .vih-ov'); if (c) c.remove(); }
  }


  // ---------- Masmorras (cards da aba Masmorras) ----------
  function dungBadge(card, btn) {
    const i = +btn.dataset.i, r = cache.dg && cache.dg.rows[i]; if (!r) return;
    if (r.maxed) return chip(card, '<em class="good">✓ 10/10</em>', 'Masmorra completa', 'dung');
    const cl = r.p >= 0.7 ? 'hi' : r.p >= 0.35 ? 'mid' : 'lo';
    chip(card, `${r.rank === 1 ? '<em class="good">★ faça</em>' : ''}<b class="${cl}">${pct(r.p)}</b><small>${r.free ? 'grátis' : 'p/ 70%: ' + fmt(r.powNeed)}</small>`,
      [`${r.name} nível ${r.next}: chance estimada ${pct(r.p)} (equipe recomendada: ${pct(r.pRec)})`, `Recomendado ${fmt(r.rec)} · seu poder ${fmt(cache.dg.powCur)} · para ~70%: ${fmt(r.powNeed)}`,
        `Prêmio: ${r.chests.length} baús (${r.chests.filter((c) => c === 'Dourado').length} dourados) + ${fmt(r.gold)} ouro · dropa ${r.slotName}`, r.rank ? `Prioridade #${r.rank} hoje` : 'Sem boa chance hoje'].join('\n'), 'dung');
  }
  // ---------- Guild: equipe do Boss e envio de expedição ----------
  function gbtBadge(el) {
    const id = +el.dataset.id, g = cache.gd; if (!g || !g.bestBoss) return;
    const inBest = g.bestBoss.team.some((h) => h.id === id), h = A.heroMap.get(id); if (!h) return;
    chip(el, inBest ? '<em class="good">★</em>' : `<small>${fmt(A.heroInfo(h, h.eq).power)}</small>`, inBest ? `★ Na melhor equipe de dano do Boss da Guild (${g.bestBoss.shape})` : 'Fora da melhor equipe do Boss', 'guild');
  }
  function expBadge(el) {
    const id = +el.dataset.h, g = cache.gd, h = A.heroMap.get(id); if (!g || !h) return;
    const rec = g.recIds.has(id), c = g.sendCands.find((x) => x.id === id);
    chip(el, rec ? '<em class="bad">⚠ equipe</em>' : c && c.takesRecItems ? '<em class="bad">⚠ itens</em>' : '<em class="good">✓ banco</em>',
      rec ? 'Está na equipe recomendada: mandar enfraquece o mapa por 12 h' : c && c.takesRecItems ? 'Herói do banco, mas leva itens da equipe recomendada: tire os itens antes' : 'Herói do banco: bom para mandar', 'guild');
  }

  // ---------- varredura da página ----------
  function scan() {
    if (!A) return;
    const q = (s) => document.querySelectorAll(s);
    if (cfg.heroes) {
      q('[data-act="hero"][data-id], [data-act="agSel"][data-id]').forEach((el) => { if (!el.closest('#vih-root') && !done(el)) heroBadge(el, +el.dataset.id); });
    }
    if (cfg.items) q('button.icard[data-act="item"][data-id]').forEach((el) => { if (!done(el)) itemBadge(el, +el.dataset.id); });
    if (cfg.pickers) {
      q('[data-act="equipTo"][data-id][data-h]').forEach((el) => { if (!done(el)) equipBadge(el); });
      q('[data-act="pcSwapDo"][data-id][data-slot]').forEach((el) => { if (!done(el)) swapBadge(el); });
    }
    if (cfg.market) q('button.mkc').forEach((el) => { if (!done(el)) marketBadge(el); });
    if (cfg.forge) q('button.fg-ic[data-id]').forEach((el) => { if (!done(el)) forgeBadge(el, +el.dataset.id); });
    if (cfg.dung) q('[data-act="dungeon"][data-i]').forEach((btn) => { const card = btn.closest('.dcard') || btn; if (!done(card)) dungBadge(card, btn); });
    if (cfg.guild) { q('[data-act="gdBT"][data-id]').forEach((el) => { if (!done(el)) gbtBadge(el); }); q('[data-act="gdExpSend"][data-h]').forEach((el) => { if (!done(el)) expBadge(el); }); }
    // selos de tipos desligados somem
    q('.vih-ov').forEach((c) => {
      const off = (c.classList.contains('hero') && !cfg.heroes) || (c.classList.contains('item') && !cfg.items) || (c.classList.contains('pick') && !cfg.pickers) || (c.classList.contains('mk') && !cfg.market) || (c.classList.contains('forge') && !cfg.forge) || (c.classList.contains('dung') && !cfg.dung) || (c.classList.contains('guild') && !cfg.guild);
      if (off) c.remove();
    });
  }
  let t = 0;
  new MutationObserver((muts) => {
    if (muts.every((m) => (m.target.closest && m.target.closest('#vih-root, .vih-ov, #vih-hud')))) return;
    clearTimeout(t); t = setTimeout(scan, 200);
  }).observe(document.body, { childList: true, subtree: true });

  // ---------- HUD fixo ----------
  const hud = document.createElement('div'); hud.id = 'vih-hud';
  hud.innerHTML = '<span class="vih-hud-drag" title="Arraste para mover">⠿</span><b class="vih-hud-g">–</b><span class="vih-hud-p"></span><span class="vih-hud-n"></span><button class="vih-hud-open" title="Abrir o painel completo">Painel</button>';
  document.documentElement.appendChild(hud);
  function placeHud() { hud.style.left = cfg.hudX + 'px'; hud.style.top = cfg.hudY + 'px'; hud.hidden = !cfg.hud; }
  placeHud();
  hud.querySelector('.vih-hud-open').onclick = () => { const p = document.getElementById('vih-panel'); if (p) { p.hidden = false; window.dispatchEvent(new Event('vih-open')); } };
  (function drag() {
    const h = hud.querySelector('.vih-hud-drag'); let sx, sy, ox, oy, on = false;
    h.addEventListener('mousedown', (e) => { on = true; sx = e.clientX; sy = e.clientY; ox = cfg.hudX; oy = cfg.hudY; e.preventDefault(); });
    window.addEventListener('mousemove', (e) => { if (!on) return; cfg.hudX = Math.max(0, Math.min(innerWidth - 80, ox + e.clientX - sx)); cfg.hudY = Math.max(0, Math.min(innerHeight - 30, oy + e.clientY - sy)); placeHud(); });
    window.addEventListener('mouseup', () => { if (on) { on = false; saveCfg(); } });
  })();
  function updateHud() {
    if (!A) return;
    const g = hud.querySelector('.vih-hud-g'); g.textContent = A.grade; g.className = 'vih-hud-g vih-g' + A.grade;
    g.title = `Placar interno · ${pct(A.ratio)} da melhor build encontrada`;
    const preview = VIH.movePreview(A, movesMode);
    const power = hud.querySelector('.vih-hud-p');
    power.innerHTML = `Est. ${fmt(A.curPower)} → <b>${fmt(preview.power)}</b>`;
    power.title = `Poder estimado no modo ${preview.label} da aba Mudanças, após todas as trocas.`;
    const next = preview.moves[0];
    const n = hud.querySelector('.vih-hud-n');
    n.textContent = `${preview.label} · ${next ? next.text : 'Sem trocas'}`;
    n.title = preview.moves.slice(0, 12).map((m) => '• ' + m.text).join('\n') || 'Sem trocas neste modo';
  }

  return {
    update(a, mode) { prepare(a); movesMode = mode; updateHud(); document.querySelectorAll('[data-vih-ver]').forEach((el) => delete el.dataset.vihVer); scan(); },
    setMovesMode(mode) { movesMode = mode; updateHud(); },
    cfg, setCfg(k, v) { cfg[k] = v; saveCfg(); placeHud(); scan(); },
  };
})();
