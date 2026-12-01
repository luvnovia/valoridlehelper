// Valor Idle Helper: painel sobreposto, recomendações e simulação sob demanda.
/* global VIH, VIH2, VIH3, VIH_SAVE, VIH_SIM_PANEL, VIH_LAYOUT */
(function () {
  'use strict';
  if (window.__vihLoaded) return; window.__vihLoaded = true;
  const D = VIH.D;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = VIH.formatPower;
  const ROLE_ICON = { tank: '🛡️', dps: '⚔️', healer: '✚', buffer: '✦', debuffer: '☣' };
  const ROLE_PT = VIH.ROLE_NAME;
  const TAB_NAME = { team: 'Sua equipe', moves: 'Mudanças', sim: 'Simulação', meta: 'Meta', dung: 'Masmorras', forge: 'Forja' };

  // ---------- DOM ----------
  const root = document.createElement('div'); root.id = 'vih-root';
  const launcherSource = typeof chrome !== 'undefined' && chrome.runtime?.getURL
    ? chrome.runtime.getURL('assets/helper-compass.png') : new URL('assets/helper-compass.png', document.currentScript.src).href;
  root.innerHTML = `
    <button id="vih-toggle" title="Abrir Valor Idle Helper · arraste para mover" aria-label="Valor Idle Helper" aria-controls="vih-panel" aria-expanded="false"><img draggable="false" alt="" src="${esc(launcherSource)}"></button>
    <aside id="vih-panel" hidden>
      <header tabindex="0" aria-label="Mover o painel" title="Arraste para mover o painel"><span class="vih-panel-grip" aria-hidden="true">⠿</span><b>Valor Idle Helper<small>v${esc(D.helper || "")}</small></b><span id="vih-grade"></span><button id="vih-refresh" title="Ler o save de novo">↻</button><button id="vih-close" title="Fechar">×</button></header>
      <nav><button data-tab="team" class="on">Sua equipe</button><button data-tab="moves">Mudanças</button><button data-tab="sim">Simulação</button><button data-tab="meta">Meta</button><button data-tab="roster">Heróis</button><button data-tab="store">Mercado</button><button data-tab="forge">Forja</button><button data-tab="dung">Masmorras</button><button data-tab="guild">Guild</button><button data-tab="cfg" title="Configurações">⚙ Ajustes</button></nav>
      <section id="vih-body"><p class="vih-muted">Abra o jogo e entre na sua conta; o helper lê o seu save sozinho.</p></section>
      <footer>
        <button type="button" data-vih-resize="left" aria-label="Redimensionar pelo canto esquerdo" title="Arraste para redimensionar. Use as setas para ajustar ou Home para restaurar."></button>
        As simulações usam uma cópia do save. Aplicar um plano exige confirmação.
        <button type="button" data-vih-resize="right" aria-label="Redimensionar pelo canto direito" title="Arraste para redimensionar. Use as setas para ajustar ou Home para restaurar."></button>
      </footer>
    </aside>`;
  document.documentElement.appendChild(root);
  const $ = (s) => root.querySelector(s);
  let tab = 'team', last = null, lastKey = '';
  let applyState = null; // Mudanças apply: { snap, plan, ctl } between "ask" and "go"
  let movesMode = localStorage.getItem('vih-moves-mode') === 'all' ? 'all' : 'free';
  const panel = $('#vih-panel');
  const toggle = $('#vih-toggle');
  const dragPanel = VIH_LAYOUT.movable(panel, panel.querySelector('header'), 'vih-panel-position');
  VIH_LAYOUT.resizable(panel, panel.querySelectorAll('[data-vih-resize]'), 'vih-panel-size', dragPanel);
  VIH_LAYOUT.movable(toggle, toggle, 'vih-launcher-position').restore();
  const simulation = VIH_SIM_PANEL.create({ hide: () => showPanel(false), refresh: () => refresh(true) });
  function showPanel(visible) {
    panel.hidden = !visible;
    toggle.setAttribute('aria-expanded', String(visible));
    if (visible) { refresh(true); dragPanel.restore(); }
  }
  toggle.onclick = () => showPanel(panel.hidden);
  $('#vih-close').onclick = () => showPanel(false);
  $('#vih-refresh').onclick = () => refresh(true);
  root.querySelectorAll('nav button').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; root.querySelectorAll('nav button').forEach((x) => x.classList.toggle('on', x === b)); render(); $('#vih-body').scrollTop = 0; }));

  function refresh(force) {
    // don't redraw under an open confirmation or a running apply (the save changes after every step)
    if (!force && tab === 'moves' && applyState) return;
    const snapshot = VIH_SAVE.read();
    if (!snapshot) { $('#vih-body').innerHTML = '<p class="vih-muted">Nenhum save encontrado ainda. Entre na conta e jogue alguns segundos.</p>'; return; }
    const s = snapshot.save;
    const key = `${snapshot.key}:${VIH_SAVE.signature(s)}`;
    if (!force && key === lastKey) return;
    lastKey = key;
    try { last = VIH.analyze(s); } catch (e) { $('#vih-body').innerHTML = `<p class="vih-bad">Não deu para analisar este save (${esc(e.message)}). O jogo pode ter sido atualizado.</p>`; return; }
    render(); if (window.VIH_OV) VIH_OV.update(last, movesMode);
  }

  // ---------- telas ----------
  function heroCard(h, eq, abilities = h.ab) {
    const i = last.heroInfo(h, eq);
    const sets = i.sets.filter((s) => s.n >= 2).map((s) => `<span class="vih-set ${s.tier ? 'on' : ''}">${esc(D.SETS[s.k].n)} ${s.n}/6</span>`).join('');
    const ag = D.AGENTS[h.a], sk = abilities.map((x) => ag.abil[x] && ag.abil[x].n).join(' + ');
    return `<div class="vih-hero" style="--rc:${i.rar.color}">
      <div class="vih-hn"><span>${ROLE_ICON[i.role]}</span><b>${esc(i.name)}</b><em>${esc(i.rar.name)} · Nv ${h.lv}</em><strong>${fmt(i.power)}</strong></div>
      <div class="vih-hs">Vida ${fmt(i.maxHp)} · DPS ${fmt(i.dps)} · Redução ${(i.dr * 100).toFixed(0)}% · Crítico ${(i.critC * 100).toFixed(0)}%${i.role === 'buffer' ? ` · Buff ×${i.supF.toFixed(2).replace('.', ',')}` : i.role === 'debuffer' ? ` · Contaminação ×${i.supF.toFixed(2).replace('.', ',')}` : ''}</div>
      <div class="vih-hk">${esc(sk)}</div>${sets ? `<div>${sets}</div>` : ''}</div>`;
  }

  // power now → after every swap of the selected mode, as two big figures
  function powerKpis(preview) {
    const delta = last.curPower ? Math.round((preview.power / last.curPower - 1) * 1000) / 10 : 0;
    const now = `<div class="vih-kpi"><small>Poder agora</small><b>${fmt(last.curPower)}</b></div>`;
    if (!preview.moves.length) return `<div class="vih-kpis">${now}<div class="vih-kpi"><small>${esc(preview.label)}</small><b class="vih-good">✓</b><em>sem trocas</em></div></div>`;
    return `<div class="vih-kpis">${now}<span class="vih-kpi-arrow">→</span><div class="vih-kpi up" title="Modo ${esc(preview.label)} da aba Mudanças"><small>Com as trocas</small><b>${fmt(preview.power)}</b>${delta ? `<em>${delta > 0 ? '+' : ''}${String(delta).replace('.', ',')}%</em>` : ''}</div></div>`;
  }

  // "O que fazer agora": short checklist; each line jumps to the tab that does it
  function todoList(a) {
    const KIND = { urgent: ['!', 'Primeiro'], gain: ['+', 'Ganho grátis'], tip: ['★', 'Dica'], info: ['i', 'Aviso'] };
    const steps = a.todo.slice();
    try { const d = VIH3.dungeons(a); if (d.avail && d.best) steps.push({ kind: 'info', text: `Entrada de masmorra livre hoje: ${d.best.name} nível ${d.best.next} (${Math.round(d.best.p * 100)}% de chance estimada).`, tab: 'dung' }); } catch (e) { /* sem masmorras */ }
    if (!steps.length) return '<div class="vih-todo vih-todo-ok"><b>Tudo certo ✓</b> Nada urgente para mudar. Veja a aba Simulação para escolher onde farmar.</div>';
    const btn = (s) => (s.action === 'skills' ? '<button data-vih-act="skills" title="Troca as habilidades no jogo pelos controles do próprio jogo, depois de confirmar">Aplicar ›</button>'
      : s.tab ? `<button data-vih-go="${s.tab}"${s.mode ? ` data-vih-go-mode="${s.mode}"` : ''}>${esc(TAB_NAME[s.tab] || 'Abrir')} ›</button>` : '');
    return `<div class="vih-todo"><h4>O que fazer agora</h4><ol>${steps.map((s) => `<li class="k-${s.kind}"><span class="vih-todo-k" title="${KIND[s.kind][1]}">${KIND[s.kind][0]}</span><div>${esc(s.text)}${s.detail ? `<small>${s.detail.map(esc).join('<br>')}</small>` : ''}<small data-vih-act-msg="${s.action || ''}"></small></div>${btn(s)}</li>`).join('')}</ol></div>`;
  }
  // "Aplicar" on the skills line: first click asks, second click switches the skills through the game's own controls
  // (apply-plan.js), on a plan that keeps the team and every item exactly as they are.
  let skillsArmed = false, applying = false;
  root.addEventListener('click', async (e) => {
    const b = e.target.closest?.('[data-vih-act="skills"]'); if (!b || applying) return;
    const msg = root.querySelector('[data-vih-act-msg="skills"]');
    const snap = VIH_SAVE.read(); if (!snap) { msg.textContent = 'Save não encontrado. Jogue alguns segundos e tente de novo.'; return; }
    const a = VIH.analyze(snap.save);
    if (!a.skillFix.length) { msg.textContent = 'As habilidades já estão certas ✓'; return; }
    if (!skillsArmed) { skillsArmed = true; b.textContent = 'Confirmar ›'; b.classList.add('vih-armed'); msg.textContent = `Clique de novo para trocar no jogo: ${a.skillFix.map((f) => `${f.hero} → ${f.names.join(' + ')}`).join(' · ')}. A equipe e os itens não mudam.`; return; }
    skillsArmed = false; applying = true; b.disabled = true;
    const config = VIH_SEARCH.configuration(a.cur);
    for (const f of a.skillFix) config.ab[f.id] = f.ab;
    const plan = { config, stage: snap.save.prog ? snap.save.prog.cur : 0, auto: !!(snap.save.prog && snap.save.prog.auto), scope: 'free' };
    try {
      const r = await VIH_APPLY.run(plan, { key: snap.key, signature: VIH_SAVE.signature(snap.save) }, false, new AbortController().signal, (t) => { msg.textContent = t; });
      msg.textContent = `Pronto: habilidades trocadas e confirmadas no save (${r.steps} passo(s)).`;
      setTimeout(() => refresh(true), 1500);
    } catch (err) { msg.textContent = err.message; }
    finally { applying = false; b.disabled = false; b.textContent = 'Aplicar ›'; b.classList.remove('vih-armed'); }
  });
  root.addEventListener('click', (e) => {
    const go = e.target.closest?.('[data-vih-go]'); if (!go) return;
    const mode = go.dataset.vihGoMode;
    if (mode && mode !== movesMode) { movesMode = mode; localStorage.setItem('vih-moves-mode', mode); window.VIH_OV?.setMovesMode(mode); }
    tab = go.dataset.vihGo; root.querySelectorAll('nav button').forEach((x) => x.classList.toggle('on', x.dataset.tab === tab)); render(); $('#vih-body').scrollTop = 0;
  });

  function viewTeam() {
    const a = last;
    const pct = Math.round(a.ratio * 100);
    const gradeTxt = { S: 'Ótima', A: 'Boa', B: 'Dá para melhorar', C: 'Fraca', D: 'Muito fraca' }[a.grade];
    const prog = a.save.prog;
    let h = `<div class="vih-sum"><div class="vih-big vih-g${a.grade}" title="Nota da equipe">${a.grade}</div><div class="vih-sum-txt">
      <b>${gradeTxt}</b><span>Sua equipe está em <b>${pct}%</b> do melhor que dá para montar com os seus heróis e itens.</span>
      ${powerKpis(VIH.movePreview(a, movesMode))}
      <small class="vih-muted">Fase ${prog ? prog.cur + 1 : '?'} · fronteira ${prog ? prog.max + 1 : '?'}${prog && prog.farm > 0 ? ' · <b class="vih-bad">treinando depois de perder para o chefe</b>' : ''}</small></div></div>`;
    h += todoList(a);
    if (a.future && a.future.length) h += `<h4>Upgrades futuros (subir de nível primeiro)</h4><ul class="vih-notes">${a.future.map((f) => `<li><b>${esc(f.hero)}</b> <span style="color:${D.RAR[f.r].color}">${D.RAR[f.r].name}</span> Nv ${f.lv}: reavalie perto do Nv ${f.needLv}+.</li>`).join('')}</ul><p class="vih-muted">No nível mediano da equipe, o Helper estima +${Math.round(a.future[0].gain * 100)}% no placar interno.</p>`;
    if (a.notes.length) h += `<details class="vih-more"><summary>Dicas por herói (${a.notes.length})</summary><p class="vih-muted">Referências por função e raridade. Veja as trocas para o seu inventário na aba Mudanças.</p><ul class="vih-notes">${a.notes.map((n) => `<li class="k-${n.kind}"><b>${esc(n.hero)}</b> ${esc(n.text)}</li>`).join('')}</ul></details>`;
    h += '<h4>Equipe atual</h4>' + a.cur.map((x) => heroCard(x, x.eq)).join('');
    return h;
  }

  root.addEventListener('click', (e) => {
    const mode = e.target.closest?.('[data-vih-mode]')?.dataset.vihMode;
    if (!mode || mode === movesMode) return;
    movesMode = mode;
    localStorage.setItem('vih-moves-mode', mode);
    window.VIH_OV?.setMovesMode(mode);
    render();
  });
  // ---------- aplicar as mudanças da aba Mudanças ----------
  // Turns the recommendation of the selected mode into a plan for apply-plan.js (the game's own controls, then a save check).
  // Locked/pinned items can't be moved by those controls: their slot keeps what it has and the reason is listed.
  function changesPlan(a, mode) {
    let config, scope;
    if (mode === 'all' && a.best) {
      config = VIH_SEARCH.configuration(a.best.team, a.best.asg);
      a.best.team.forEach((h, i) => { config.ab[h.id] = (a.best.skills[i] || h.ab).slice(); });
      scope = 'all';
    } else { config = VIH_SEARCH.configuration(a.cur, a.free.asg); scope = 'free'; }
    const skipped = [];
    for (const id of config.party) {
      const h = a.heroMap.get(id);
      for (const sl of VIH.SLOTS) {
        const want = config.eq[id][sl] || 0, cur = (h.eq && h.eq[sl]) || 0;
        if (want === cur) continue;
        const it = want && a.itemMap.get(want), old = cur && a.itemMap.get(cur);
        if (!((it && (it.lk || it.pn)) || (old && old.pn))) continue;
        skipped.push(`${D.AGENTS[h.a].name} · ${VIH.SLOT_NAME[sl]}: ${it ? VIH.itemName(it) : 'vazio'} (item com cadeado ou fixado; troque à mão se quiser)`);
        if (cur) config.eq[id][sl] = cur; else delete config.eq[id][sl];
      }
    }
    const plan = { config, stage: a.save.prog ? a.save.prog.cur : 0, auto: !!(a.save.prog && a.save.prog.auto), scope };
    return { plan, skipped, valid: VIH_SEARCH.preservesItems({ save: a.save, cur: a.cur, heroMap: a.heroMap, itemMap: a.itemMap }, config, scope) };
  }
  function applyBar(count) {
    if (!count) return '';
    return `<div class="vih-applybar"><button class="vih-apply-main" data-vih-apply="ask">Aplicar estas mudanças no jogo</button>
      <small>O Helper faz cada troca pelos controles do próprio jogo e confere no save. Antes, mostra a lista e pede confirmação.</small><div data-vih-apply-out></div></div>`;
  }
  root.addEventListener('click', async (e) => {
    const b = e.target.closest?.('[data-vih-apply]'); if (!b) return;
    const box = root.querySelector('[data-vih-apply-out]'); if (!box) return;
    const step = b.dataset.vihApply;
    if (step === 'cancel') { applyState = null; box.innerHTML = ''; return; }
    if (step === 'stop') { if (applyState && applyState.ctl) applyState.ctl.abort(new Error('Aplicação interrompida.')); return; }
    if (step === 'ask') {
      if (applyState && applyState.ctl) return; // already running
      const snap = VIH_SAVE.read(); if (!snap) { box.innerHTML = '<p class="vih-bad">Save não encontrado. Jogue alguns segundos e tente de novo.</p>'; return; }
      const a = VIH.analyze(snap.save), cp = changesPlan(a, movesMode);
      if (!cp.valid) { box.innerHTML = '<p class="vih-bad">Não dá para aplicar este plano automaticamente (algum item mudou de dono ou está fixado). Faça à mão pela lista acima.</p>'; return; }
      const list = VIH_APPLY.differences(snap.save, cp.plan, false);
      if (!list.length) { box.innerHTML = `<p class="vih-good">Nada para aplicar ✓</p>${cp.skipped.length ? `<p class="vih-muted">${cp.skipped.map(esc).join('<br>')}</p>` : ''}`; return; }
      applyState = { snap, plan: cp.plan };
      box.innerHTML = `<p><b>${list.length} passo(s) no jogo:</b></p><ol class="vih-moves">${list.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>
        ${cp.skipped.length ? `<p class="vih-warn">Fica de fora:<br>${cp.skipped.map(esc).join('<br>')}</p>` : ''}
        <p class="vih-muted">Não mexa no jogo até terminar (cada passo leva um instante). Dá para parar a qualquer momento.</p>
        <div class="vih-apply-btns"><button class="vih-apply-main" data-vih-apply="go">Confirmar e aplicar</button><button data-vih-apply="cancel">Cancelar</button></div>`;
      return;
    }
    if (step === 'go' && applyState && !applyState.ctl) {
      const st = applyState; st.ctl = new AbortController();
      box.innerHTML = '<p class="vih-apply-status" role="status">Aplicando…</p><div class="vih-apply-btns"><button data-vih-apply="stop">Parar</button></div>';
      const status = (t) => { const el = root.querySelector('.vih-apply-status'); if (el) el.textContent = t; };
      try {
        const r = await VIH_APPLY.run(st.plan, { key: st.snap.key, signature: VIH_SAVE.signature(st.snap.save) }, false, st.ctl.signal, status);
        const team = r.save.party.map((id) => r.save.heroes.find((h) => h.id === id)).filter(Boolean);
        const msg = `Pronto: ${r.steps} passo(s) aplicados e confirmados no save. Poder estimado agora ${fmt(VIH.teamPower(team, new Map(r.save.items.map((it) => [it.id, it]))))}.`;
        applyState = null; status(msg);
        setTimeout(() => { refresh(true); const out = root.querySelector('[data-vih-apply-out]'); if (out) out.innerHTML = `<p class="vih-good">${esc(msg)}</p>`; }, 1200);
      } catch (err) {
        applyState = null;
        box.innerHTML = `<p class="vih-bad">${esc(err.message)}</p><p class="vih-muted">O que já foi feito continua no jogo. Clique em ↻ para ver o que falta.</p>`;
      }
    }
  });

  function viewMoves() {
    if (applyState && !applyState.ctl) applyState = null; // a fresh view has no open confirmation
    const a = last, b = a.best;
    const sw = `<div class="vih-sw"><button data-vih-mode="free" class="${movesMode === 'free' ? 'on' : ''}">Só itens livres<small>sem tirar de ninguém da equipe</small></button><button data-vih-mode="all" class="${movesMode === 'all' ? 'on' : ''}">Reorganizar tudo<small>equipe, itens e habilidades</small></button></div>
      ${powerKpis(VIH.movePreview(a, movesMode))}`;
    if (movesMode === 'free') {
      const f = a.free;
      let h = sw + `<p class="vih-muted">Melhor item para cada herói da equipe usando só itens <b>soltos no inventário</b> ou de <b>heróis da reserva</b>, sem desequipar nenhum outro herói da equipe. Conjuntos contam.</p>`;
      if (!f.moves.length) return h + '<p class="vih-good">Cada herói já está com o melhor item livre em cada espaço ✓</p>';
      h += `<p class="vih-good"><b>${f.moves.length} troca(s) · ${f.gain >= 0 ? '+' : ''}${(f.gain * 100).toFixed(1).replace('.', ',')}% no placar interno</b>.</p>` + applyBar(f.moves.length);
      for (const ph of f.perHero) {
        const list = f.moves.filter((m) => m.heroId === ph.id); if (!list.length) continue;
        h += `<h4>${esc(ph.hero)} · poder ${fmt(ph.before)} → ${fmt(ph.after)}</h4><ol class="vih-moves">${list.map((m) => `<li>${esc(m.text.replace(ph.hero + ' · ', ''))}</li>`).join('')}</ol>`;
      }
      h += '<p class="vih-muted">Prefere fazer à mão? No jogo: aba Heróis → herói → toque no espaço → escolha o item (o selo ✓ livre marca o certo).</p>';
      return h;
    }
    if (!b) return sw + '<p>Sem recomendação.</p>';
    let h = sw + `<p class="vih-muted">Melhor opção encontrada: <b>${esc(b.shape)}</b>. Aplique com o botão abaixo ou faça à mão no jogo (aba Heróis → herói → espaço / habilidade).</p>`;
    if (!a.moves.length) return h + '<p class="vih-good">Nada para mudar: sua equipe já está igual à recomendação.</p>';
    h += applyBar(a.moves.length);
    const groups = { team: 'Trocas na equipe', skill: 'Habilidades', item: 'Equipamentos' };
    for (const g of ['team', 'skill', 'item']) {
      const list = a.moves.filter((m) => m.type === g); if (!list.length) continue;
      h += `<h4>${groups[g]} (${list.length})</h4><ol class="vih-moves">${list.map((m) => `<li>${esc(m.text)}</li>`).join('')}</ol>`;
    }
    h += '<h4>Prévia da equipe</h4>' + b.team.map((x, i) => heroCard(x, b.asg[i], b.skills[i])).join('');
    h += '<p class="vih-warn">Depois não aperte "Equipar melhores itens" nem "Montar melhor equipe" no jogo: eles ignoram os bônus de conjunto e desfazem tudo isso.</p>';
    return h;
  }

  function viewMeta() {
    const RN = D.RAR.map((r) => r.name), rc = (i) => `<span style="color:${D.RAR[i].color}">${esc(RN[i])}</span>`;
    const roleOf = (n) => (D.AGENTS.find((a) => a.name === n) || {}).role;
    const mine = last && last.cur && last.cur.length ? Math.round(last.cur.reduce((a, h) => a + h.r, 0) / last.cur.length) : 6;
    const perR = D.META_R.map((m, r) => {
      const rows = m.team.map((n) => { const c = m.cfg[n] || {}; const role = roleOf(n);
        return `<tr><td>${ROLE_ICON[role] || ''} <b>${esc(n)}</b></td><td>${esc((c.ab || VIH.metaSkills(n, r)).join(' + '))}</td><td>${esc(VIH.metaSetText(n, role, r))}</td></tr>`; }).join('');
      const alt = m.top.slice(1, 4).map((t) => esc(t.team.join(', '))).join('<br>');
      return `<details${r === mine ? ' open' : ''}><summary><b>${rc(r)}</b> · parede Nv80: ${esc(m.wall)} (fase ${m.stage})${m.gain ? ` · ajuste fino +${Math.round(m.gain * 100)}%` : ''}${r === mine ? ' · <i>sua raridade média</i>' : ''}</summary>
        <table class="vih-t"><tr><th>Herói</th><th>Habilidades</th><th>Conjunto</th></tr>${rows}</table>
        <p class="vih-muted">Próximas melhores equipes:<br>${alt}</p></details>`;
    }).join('');
    const up = D.UPG1.buffers.filter((x) => x.plusOne.length).map((x) => `<tr><td>${rc(x.base)} → ${rc(x.base + 1)}</td><td>${x.plusOne.slice(0, 3).map((p, i) => `${i ? '' : '<b>'}${esc(p.hero)} +${p.delta.toFixed(2)}${i ? '' : '</b>'}`).join(' · ')}</td></tr>`).join('');
    const NB = D.META_R[6].team, comp = ['Kael', 'Raga', 'Elyon', 'Seraphine', 'Mirelle'];
    const mix = D.MIX.map((x) => { const t = x.comps.buffers.top[0]; return `<tr><td>${x.budget}</td>${t.rs.map((r) => `<td>${rc(r)}</td>`).join('')}</tr>`; }).join('');
    const grid = (rows, colKey, rowKey, rowLbl, colLbl) => { const R = [...new Set(rows.map((x) => x[0]))];
      return `<table class="vih-t"><tr><th>${rowLbl} \ ${colLbl}</th>${RN.map((n, i) => `<th>${rc(i)}</th>`).join('')}</tr>${R.map((rv) => `<tr><td>${rowKey(rv)}</td>${[0, 1, 2, 3, 4, 5, 6].map((c) => { const v = rows.find((x) => x[0] === rv && x[1] === c); return `<td>${v ? v[2] : ''}</td>`; }).join('')}</tr>`).join('')}</table>`; };
    // computed from the data so it can't go stale after a re-tune
    const teams = D.META_R.map((m) => m.team);
    const core = teams[0].filter((n) => teams.every((t) => t.includes(n)));
    const byRole = (role) => [...new Set(teams.flatMap((t) => t.filter((n) => roleOf(n) === role)))];
    const patch = `<div class="vih-patch"><b>Patch de 30/11 (o que mudou no meta)</b><ul>
      <li><b>Raga</b> (Corte Divino 1,6→2,2, Lâmina Certeira 4,0→5,5, carga em 1 s) e <b>Rey</b> (Pulso do Vazio 1,4→2,0) ficaram mais fortes nessas habilidades, mas o melhor par do Raga continua sem elas (Lâmina Certeira + Rajada de Luz ficou logo atrás). A melhor equipe vence os mesmos chefes de antes do patch.</li>
      <li><b>Conjunto Rúnico</b>: o Eco agora repete habilidades com gesto ou carga. Nas simulações o efeito foi pequeno.</li>
      <li><b>Seraphine</b> (Superdiamante agora dá +15% de crítico e +20% de dano crítico): de Incomum a Épico o Superdiamante entrou no melhor par dela (ganho grande); de Lendário para cima Cristais Raros + Nevasca continua melhor. <b>Aeron</b> (Ventania 0,4→0,7): a Ventania continua fora do melhor par.</li>
      <li><b>Corrupt</b> (Supressor, novo): não entrou na melhor equipe de nenhuma raridade. Em Mítico e Supremo rendeu 50–65% do herói que ele substitui, em todas as vagas; em Épico chegou mais perto (a equipe com ele no lugar do Raga ficou em 2º, 2,11 contra 2,25). Tier C. Se usar (${rc(mine)}): <b>${esc(VIH.metaSkills('Corrupt', mine).join(' + '))}</b> e conjunto <b>${esc(VIH.metaSetText('Corrupt', 'debuffer', mine))}</b>.</li>
      <li><b>Conjunto Hidra</b> (novo): só cai do World Boss Hidra, peças com +20% de atributos e 6 peças com +18% de dano em chefes, +15% de dano crítico e 5% de roubo de vida. Não entra nas simulações abaixo.</li>
      <li>Habilidades e conjuntos de todos os heróis foram simulados de novo no código novo, nas 7 raridades (tabelas abaixo).</li>
      </ul></div>`;
    return `${patch}<h4>Melhor equipe por raridade (simulado após o patch: 7 raridades, Nv80, 12 lutas por teste)</h4>
      <p class="vih-muted">Em todas as raridades: <b>${esc(core.join(' + '))}</b>. Tanques usados: ${esc(byRole('tank').join(', '))}. DPS: ${esc(byRole('dps').join(', '))}. Amplificadores: ${esc(byRole('buffer').join(', '))}. Abra a sua raridade para ver habilidades e conjuntos.</p>
      ${perR}
      <h4>Onde gastar raridade primeiro <small class="vih-muted">(simulado antes do patch de 30/11)</small></h4>
      <p class="vih-muted">Melhor upgrade de +1 raridade, partindo de uma equipe toda na mesma raridade (ganho no placar do simulador):</p>
      <table class="vih-t"><tr><th>De → para</th><th>Melhor herói para subir</th></tr>${up}</table>
      <p class="vih-muted">Melhor mistura com um orçamento de passos de raridade (re-testada em chefes mais difíceis até separar):</p>
      <table class="vih-t"><tr><th>Passos</th>${comp.map((n) => `<th>${esc(n)}</th>`).join('')}</tr>${mix}</table>
      <ul class="vih-notes"><li><b>Ordem: DPS → tanque → Seraphine / curandeiro → Elyon.</b> Raridade no DPS vale mais que em qualquer outro.</li>
      <li>Nas misturas com poucos passos, a raridade do Elyon é a que menos importa: o buff dele bate no limite de Suporte (fator 2,5). Exceção: de Lendário para Mítico ele é o melhor upgrade único. Ele continua no time em todas as raridades.</li>
      <li>2 amplificadores ≥ 2 DPS quando comparados nas mesmas fases (orçamentos 10, 20 e 25).</li></ul>
      <h4>Raridade do herói × raridade do equipamento (fase máxima, Nv80)</h4>
      ${grid(D.M3, 1, (v) => 'Herói ' + rc(v), 'Herói', 'Equip.')}
      <p class="vih-muted">Equipamento conta tanto quanto (ou mais que) o herói: herói Comum com equipamento Supremo (449) passa herói Supremo com equipamento Comum (399).</p>
      <h4>Nível × raridade (fase máxima)</h4>
      ${grid(D.M4, 1, (v) => 'Nv' + v, 'Nível', 'Raridade')}
      <h4>Regras que o simulador provou</h4><ul class="vih-notes">
      <li>Chefe de mundo é corrida de dano: o chefe se enfurece depois de 75s (+20% de dano a cada 10s).</li>
      <li>Sempre exatamente 1 tanque e 1 curandeiro.</li>
      <li><b>Tanque: acessório de roubo de vida</b> ao empurrar chefes. No seu time, um Anel Lunar Épico com 6,2% de roubo de vida no Thorum levou a fase 329 de 0% para 75% de vitórias (redução de dano 6,8%: 50%).</li>
      <li>Farmando EXP, use anéis de EXP (somam para o time todo); troque para roubo de vida / redução de dano na hora de empurrar chefe.</li>
      <li>Suporte tem limite: fator de buff = mín(2,5; 1 + Suporte×(1+0,01×(nível−1))/200). Passou disso, Suporte extra não faz nada.</li>
      <li>Todas as raridades sobem de nível com a mesma EXP, e todo herói do time ganha EXP cheia por abate.</li>
      <li>Farme o chefe mais alto que você vence sempre: 70% de Baú Dourado a cada 15 min enquanto o poder ≤ 2× o recomendado.</li></ul>`;
  }

  function viewRoster() {
    const s = last.save, rows = s.heroes.slice().sort((x, y) => last.heroInfo(y, y.eq).power - last.heroInfo(x, x.eq).power);
    return `<p class="vih-muted">Todos os ${rows.length} heróis, do mais forte ao mais fraco (poder com o equipamento atual). ★ = na equipe recomendada.</p>
      <table class="vih-t"><tr><th></th><th>Herói</th><th>Raridade</th><th>Nv</th><th>Poder</th></tr>${rows.map((h) => {
        const i = last.heroInfo(h, h.eq), rec = last.best && last.best.team.includes(h);
        return `<tr class="${s.party.includes(h.id) ? 'inp' : ''}"><td>${rec ? '★' : ''}</td><td>${ROLE_ICON[i.role]} ${esc(i.name)}</td><td style="color:${i.rar.color}">${esc(i.rar.name)}</td><td>${h.lv}</td><td>${fmt(i.power)}</td></tr>`;
      }).join('')}</table>`;
  }

  // ---------- Mercado ----------
  const pctTxt = (p) => Math.round(p * 100) + '%';
  const pctCls = (p) => (p >= 0.85 ? 'hi' : p >= 0.65 ? 'mid' : 'lo');
  const dec = (v, n) => v.toFixed(n).replace('.', ',');
  function rateCard(c) {
    if (c.kind === 'hero') return { c, h: VIH2.rateHero(c, last) };
    return { c, i: VIH2.rateItem(c, last) };
  }
  function cardBadge(x) {
    if (x.h) {
      const h = x.h, vs = h.vsYours == null ? 'Você não tem esse herói' : (h.vsYours >= 0 ? '+' : '') + Math.round(h.vsYours * 100) + '% vs o seu melhor';
      return `<b class="${pctCls(h.statPct)}">${pctTxt(h.statPct)} atributos</b><span>Tier ${h.tier} · ${ROLE_PT[h.role]}${h.inBest ? ' · ★ melhor equipe' : ''}</span><span>Valor meta ${pctTxt(h.metaPct)} · ${vs}</span>`;
    }
    const i = x.i, g = i.forYou;
    return `<b class="${pctCls(i.quality)}">${pctTxt(i.quality)} das rolagens</b><span>Melhor para ${ROLE_PT[i.fits] || 'qualquer um'}</span><span>${g && g.gain > 0.001 ? `Para você: +${dec(g.gain * 100, 1)}% na equipe (${g.hero})` : 'Não melhora a sua equipe'}</span>`;
  }
  function viewStore() {
    const cards = [...document.querySelectorAll('button.mkc')].map((el) => { const c = VIH2.parseCard(el); return c ? { el, ...rateCard(c) } : null; }).filter(Boolean);
    let h = `<p class="vih-muted">Abra a aba <b>Mercado</b> do jogo: cada anúncio ganha um selo. <b>Atributos %</b> = o quanto os atributos de nascença do herói chegam perto do perfeito para a função dele na melhor equipe (Tanque: Defesa · DPS: Ataque, Crítico, Vel. de Ataque · Curandeiro/Amplificador: Suporte, Defesa · Supressor: Suporte, Ataque). <b>Valor meta</b> também conta a raridade (Supremo = 100%) e o tier do herói. <b>vs o seu melhor</b> compara no nível da sua cópia, sem equipamento.</p>`;
    if (!cards.length) return h + '<p>Nenhum anúncio do Mercado na tela agora.</p>';
    const heroes = cards.filter((x) => x.h).sort((a, b) => b.h.metaPct - a.h.metaPct);
    const items = cards.filter((x) => x.i).sort((a, b) => ((b.i.forYou || {}).gain || 0) - ((a.i.forYou || {}).gain || 0));
    const price = (el) => ((el.querySelector('.mkc-p') || {}).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 18);
    if (heroes.length) h += `<h4>Heróis na tela, maior valor meta primeiro</h4><table class="vih-t"><tr><th>Herói</th><th>Atrib.</th><th>Meta</th><th>vs o seu</th><th>Preço</th></tr>${heroes.map((x) => `<tr><td>${x.h.inBest ? '★ ' : ''}${esc(x.h.name)} <small style="color:${D.RAR[x.c.r].color}">${D.RAR[x.c.r].name} Nv${x.c.lv}</small></td><td class="${pctCls(x.h.statPct)}">${pctTxt(x.h.statPct)}</td><td>${pctTxt(x.h.metaPct)}</td><td>${x.h.vsYours == null ? 'novo' : (x.h.vsYours >= 0 ? '+' : '') + Math.round(x.h.vsYours * 100) + '%'}</td><td>${esc(price(x.el))}</td></tr>`).join('')}</table>`;
    if (items.length) h += `<h4>Itens na tela, maior melhoria primeiro</h4><table class="vih-t"><tr><th>Item</th><th>Rolagens</th><th>Para você</th><th>Preço</th></tr>${items.map((x) => `<tr><td>${esc(VIH.itemName(x.c))} <small style="color:${D.RAR[x.c.r].color}">${D.RAR[x.c.r].name}</small></td><td class="${pctCls(x.i.quality)}">${pctTxt(x.i.quality)}</td><td>${x.i.forYou && x.i.forYou.gain > 0.001 ? '+' + dec(x.i.forYou.gain * 100, 1) + '% · ' + esc(x.i.forYou.hero) : '-'}</td><td>${esc(price(x.el))}</td></tr>`).join('')}</table>`;
    return h;
  }

  // ---------- Forja ----------
  function viewForge() {
    const f = VIH2.forge(last);
    let h = `<p class="vih-muted">Fragmentos: <b>${f.frag}</b>. Eles só caem de chefes de mundo à sua altura (10%, de 8 a 12), então gaste onde rendem mais.</p>`;
    h += '<h4>Melhores refinos (ganho da equipe por fragmento)</h4>';
    h += f.refine.length ? `<table class="vih-t"><tr><th>Item</th><th>Passo</th><th>Equipe</th><th>Custo</th><th>Chance</th></tr>${f.refine.map((x) => `<tr><td>${esc(x.hero)} · ${esc(x.slot)}<br><small style="color:${D.RAR[x.r].color}">${esc(x.item)}</small></td><td>+${x.from}→+${x.from + 1}</td><td class="${x.gain > 0.01 ? 'hi' : 'mid'}">+${dec(x.gain * 100, 2)}%</td><td>${x.frag} frag.<br><small>${x.gold.toLocaleString('pt-BR')} ouro</small></td><td>${Math.round(x.p * 100)}%</td></tr>`).join('')}</table><p class="vih-muted">Do +1 ao +3 nunca falha. A partir do +4, se falhar o item volta 1 nível. No +6 ganha uma linha extra aleatória.</p>` : '<p>Nada para refinar.</p>';
    h += '<h4>Combinar (4 da mesma raridade → 1, chance de subir)</h4><p class="vih-muted">Só itens sobrando: fora do equipamento recomendado, sem cadeado e sem refino.</p>';
    h += `<table class="vih-t"><tr><th>Raridade</th><th>Sobrando</th><th>Combinações</th><th>Chance de subir</th><th>Subidas esperadas</th></tr>${f.combine.map((x) => `<tr><td style="color:${D.RAR[x.r].color}">${x.name}</td><td>${x.spare}</td><td>${x.fuses}</td><td>${x.p ? Math.round(x.p * 100) + '%' : 'impossível'}</td><td>${dec(x.expectedUps, 2)}</td></tr>`).join('')}</table>`;
    h += '<p class="vih-muted">Combinar é uma aposta com pouca chance (Comum 15% … Épico 6%; Lendário→Mítico não existe). Vender os itens fracos costuma valer mais, a não ser que você esteja atrás de peças de conjunto.</p>';
    if (f.extract.length) h += `<h4>Extrair (itens refinados que você não usa mais)</h4><ul class="vih-notes">${f.extract.map((x) => `<li>${esc(x.item)} (+${x.rf}): devolve metade dos fragmentos</li>`).join('')}</ul>`;
    h += `<h4>Peças de conjunto da equipe recomendada</h4><table class="vih-t"><tr><th>Herói</th><th>Conjunto alvo</th><th>Usando</th><th>Possui</th><th>Faltando → farmar em</th></tr>${f.sets.map((x) => `<tr><td>${esc(x.hero)}</td><td>${esc(x.set)}</td><td>${x.worn}/6</td><td>${x.owned}/6</td><td>${x.missing.map((m) => `${esc(m.slot)} <small>(${esc(m.dungeon || '?')})</small>`).join('<br>') || '✓ completo'}</td></tr>`).join('')}</table>`;
    return h;
  }



  // ---------- Masmorras ----------
  const pc = (p) => Math.round(p * 100) + '%';
  const clsP = (p) => (p >= 0.7 ? 'hi' : p >= 0.35 ? 'mid' : 'lo');
  function viewDung() {
    const d = VIH3.dungeons(last);
    let h = `<div class="vih-sum"><div class="vih-big ${d.avail ? 'vih-gA' : 'vih-gC'}" style="font-size:20px">${d.avail ? '✓' : '✗'}</div><div>
      <b>${d.avail ? 'Entrada do dia disponível.' : 'Entrada de hoje já usada.'}</b> O nível 1 de cada masmorra é grátis; depois, 1 entrada por dia, e ela só é gasta quando você vence o chefe.
      <br><small>Seu poder ${fmt(d.powCur)} · com a equipe recomendada ${fmt(d.powRec)}${d.unopened ? ` · ${d.unopened} baú(s) de masmorra para abrir` : ''}</small></div></div>`;
    if (d.best) h += `<p class="vih-good"><b>Faça agora: ${esc(d.best.name)} nível ${d.best.next}</b> (${pc(d.best.p)} de chance estimada${d.best.free ? ', grátis' : ''}). Dropa ${esc(d.best.slotName)}, ${d.best.chests.length} baús.</p>`;
    else h += '<p class="vih-warn">Nenhuma masmorra com boa chance hoje. Suba o poder até o valor da coluna "Poder p/ 70%".</p>';
    h += `<table class="vih-t"><tr><th>Masmorra (dropa)</th><th>Próx.</th><th>Recomendado</th><th>Chance agora</th><th>Com equipe recom.</th><th>Poder p/ 70%</th><th>Prêmio</th></tr>${d.rows.map((r) => r.maxed ? `<tr><td>${esc(r.name)}<br><small>${esc(r.slotName)}</small></td><td colspan="6">✓ completa (10/10)</td></tr>` :
      `<tr><td>${r.rank === 1 ? '★ ' : ''}${esc(r.name)}<br><small>${esc(r.slotName)} · ${esc(r.boss)}</small></td><td>Nv ${r.next}${r.free ? '<br><small>grátis</small>' : ''}</td><td>${fmt(r.rec)}</td><td class="${clsP(r.p)}">${pc(r.p)}</td><td class="${clsP(r.pRec)}">${pc(r.pRec)}</td><td>${fmt(r.powNeed)}</td><td>${r.chests.length} baús<br><small>${r.chests.filter((c) => c === 'Dourado').length} dourado(s) · ${fmt(r.gold)} ouro</small></td></tr>`).join('')}</table>`;
    h += `<h4>Como vencer as masmorras</h4><ul class="vih-notes">
      <li>O chefe ataca a <b>equipe toda</b> (colunas, ondas, raios, tempestades) e entra em <b>fúria a 50% da vida</b>. Limite de 2 minutos.</li>
      <li>Leve <b>curandeiro</b> e Defesa alta; o dano em área pune equipes sem cura.</li>
      <li>Prioridade = chance × quanto a sua equipe recomendada precisa de itens daquele espaço (peças de conjunto faltando, raridade baixa) × baús dourados.</li>
      <li>A chance é uma estimativa: curva calibrada no simulador com a sua conta (0,94× o recomendado venceu sempre; 0,72× ~1/3).</li></ul>`;
    return h;
  }

  // ---------- Guild ----------
  function viewGuild() {
    const g = VIH3.guild(last), D2 = D;
    const name = (h) => `${esc(D2.AGENTS[h.a].name)} <small style="color:${D2.RAR[h.r].color}">${D2.RAR[h.r].name} Nv${h.lv}</small>`;
    let h = '<h4>Boss da Guild (ranking semanal de dano)</h4>';
    if (g.bestBoss) {
      const same = g.gbt.length === 5 && g.bestBoss.team.every((x) => g.gbt.includes(x));
      h += `<p>Melhor equipe para dano agora (<b>${esc(g.bestBoss.shape)}</b>): ${g.bestBoss.team.map(name).join(', ')}.</p>
        <p class="${same || g.bossRatio >= 0.97 ? 'vih-good' : 'vih-warn'}">Sua equipe do Boss: ${g.gbt.map(name).join(', ') || '—'} → <b>${pc(g.bossRatio)}</b> do dano da melhor.${same ? ' ✓' : ''}</p>
        <ul class="vih-notes"><li>O Titã não morre: só conta o dano em ${D2.GD.BOSS_ACTS} ações. Curandeiro rende pouco; 2 amplificadores + 2 DPS costumam ganhar.</li>
        <li>Usa o equipamento atual de cada herói (os mesmos itens da equipe do mapa).</li>
        <li>Prêmios por posição na guild: ${D2.GD.BOSS_RW.map(([n, t]) => (n === 999 ? 'resto' : 'top ' + n) + ': ' + t).join(' · ')}.</li></ul>`;
    }
    h += '<h4>Expedições (12 h, 5 vagas por expedição, 1 por membro)</h4>';
    h += `<p class="vih-muted">Chance = 20% + 70% × (soma do poder dos 5 heróis ÷ exigido) + 3% por nível de Vigor. O herói e os itens dele ficam fora por 12 h: mande heróis do banco.</p>`;
    h += `<table class="vih-t"><tr><th>Expedição</th><th>Exigido</th><th>Seu melhor do banco</th><th>Se os 5 forem assim</th></tr>${g.exps.map((e) => `<tr><td>${e.tier === g.bestExp.tier ? '★ ' : ''}${esc(e.name)}</td><td>${fmt(e.req)}</td><td>${pc(e.share)} do exigido</td><td class="${clsP(e.ifFive)}">${pc(e.ifFive)}</td></tr>`).join('')}</table>`;
    h += `<p>Melhor para entrar: <b>${esc(g.bestExp.name)}</b>.</p>`;
    if (g.sendCands.length) h += `<p>Quem mandar (banco, mais forte primeiro):</p><ol class="vih-moves">${g.sendCands.map((c) => `<li>${esc(c.name)} <small style="color:${D2.RAR[c.r].color}">${D2.RAR[c.r].name} Nv${c.lv}</small> · ${fmt(c.p)}${c.takesRecItems ? ' <span class="vih-bad">⚠ leva itens da equipe recomendada: tire antes</span>' : ''}</li>`).join('')}</ol>`;
    if (g.inExp.length) h += `<p class="vih-muted">Em expedição agora: ${g.inExp.map(esc).join(', ')}.</p>`;
    h += `<h4>Missões diárias da guild</h4><ul class="vih-notes">${D2.GD.MISS.map(([, n, d, xp]) => `<li><b>${esc(n)}</b>: ${esc(d)} (+${xp} EXP da guild)</li>`).join('')}</ul>`;
    h += `<h4>Habilidades da guild (o que pedir para o líder)</h4><ul class="vih-notes">${D2.GD.SKILLS.map(([k, n, d, mx]) => `<li><b>${esc(n)}</b> (máx ${mx}): ${esc(d)}${k === 'fury' ? ' · prioridade se a guild disputa o ranking do Boss' : k === 'vigor' ? ' · prioridade para expedições altas' : ''}</li>`).join('')}</ul>`;
    return h;
  }

  // ---------- Configurações ----------
  function viewCfg() {
    const O = window.VIH_OV; if (!O) return '<p>Sobreposições indisponíveis.</p>';
    const opt = (k, t, d) => `<label class="vih-opt"><input type="checkbox" data-cfg="${k}" ${O.cfg[k] ? 'checked' : ''}><span><b>${t}</b><small>${d}</small></span></label>`;
    return `<h4>Sobreposições no jogo</h4>
      ${opt('hud', 'Barra fixa (HUD)', 'Nota do placar interno e prévia do modo selecionado em Mudanças. Arraste pelo ⠿.')}
      ${opt('heroes', 'Heróis', 'Na sua equipe e na aba Heróis: % dos atributos para a função, tier, ★ recomendado, ⇄ trocar, % do poder da equipe.')}
      ${opt('pickers', 'Seletores', 'Ao escolher item para um espaço ou herói para a equipe: quanto a equipe ganha ou perde.')}
      ${opt('items', 'Inventário', '★ + herói onde o item deve ir, % das rolagens, "sobra".')}
      ${opt('market', 'Mercado', '% dos atributos / rolagens, ★ meta, comparação com o seu herói e ganho para a sua equipe.')}
      ${opt('forge', 'Forja', 'Prioridade de refino (#1, #2…), "extrair" e "sobra".')}
      ${opt('dung', 'Masmorras', 'Em cada masmorra: chance estimada, ★ prioridade, poder para 70%.')}
      ${opt('guild', 'Guild', 'Boss: ★ nos heróis da melhor equipe de dano. Expedição: ✓ banco / ⚠ tira da equipe.')}
      <p class="vih-muted">Passe o mouse em qualquer selo para ver os detalhes. As escolhas ficam salvas neste navegador.</p>`;
  }
  root.addEventListener('change', (e) => { const k = e.target && e.target.dataset && e.target.dataset.cfg; if (k && window.VIH_OV) VIH_OV.setCfg(k, e.target.checked); });
  window.addEventListener('vih-open', () => showPanel(true));

  function render() {
    if (!last) return;
    $('#vih-grade').textContent = last.grade; $('#vih-grade').className = 'vih-g' + last.grade;
    panel.classList.toggle('vih-wide', tab === 'sim');
    if (tab === 'sim') {
      simulation.updateSelects(last.save);
      const body = $('#vih-body');
      if (simulation.node.parentNode !== body) body.replaceChildren(simulation.node);
      dragPanel.restore();
      return;
    }
    const V = { team: viewTeam, moves: viewMoves, store: viewStore, forge: viewForge, dung: viewDung, guild: viewGuild, meta: viewMeta, roster: viewRoster, cfg: viewCfg };
    $('#vih-body').innerHTML = V[tab]();
    dragPanel.restore();
  }

  setInterval(() => refresh(false), 15000);
  setTimeout(() => refresh(true), 3000);
})();
