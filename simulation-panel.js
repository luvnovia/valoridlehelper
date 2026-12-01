/* global VIH, VIH2, VIH3, VIH_SAVE, VIH_BATTLE, VIH_SEARCH, VIH_APPLY */
var VIH_SIM_PANEL = (function () {
  'use strict';
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const fmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
  const number = (value) => fmt.format(value);
  const formatPower = VIH.formatPower;
  const label = (stage) => escapeHtml(VIH_SEARCH.stageName(stage));
  const wins = (row) => `${row.wins}/${row.seeds}`;
  const goals = [['xp', 'Experiência'], ['gold', 'Ouro'], ['chests', 'Baús'], ['push', 'Passar de fase']];
  const table = (headers, rows) => `<div class="vih-table-scroll"><table class="vih-t"><thead><tr>${headers.map((header) => `<th>${header}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

  function create({ hide, refresh }) {
    const node = document.createElement('div');
    node.className = 'vih-simulation';
    node.innerHTML = `<div class="vih-sim-intro"><h4>Simulação de campanha</h4>
      <p class="vih-muted">Compare o rendimento e teste builds em uma cópia do save atual.</p></div>
      <div class="vih-sim-form">
        <label>Objetivo<select data-sim-field="goal">${goals.map(([id, text]) => `<option value="${id}">${text}</option>`).join('')}</select></label>
        <label>Equipamento<select data-sim-field="scope"><option value="free">Só itens livres · equipe atual</option><option value="all">Reorganizar equipe e itens</option></select></label>
        <label>Fase para avanço ou análise<select data-sim-field="stage"></select></label>
        <label>Rodadas de análise<select data-sim-field="seeds"><option value="4">4 · rápida</option><option value="12">12 · detalhada</option></select></label>
      </div>
      <div class="vih-sim-actions"><button data-sim-run="maps">Mapear fases</button><button data-sim-run="optimize" class="vih-sim-primary">Otimizar</button><button data-sim-run="strategy">Estratégia</button><button data-sim-run="analysis">Analisar luta</button></div>
      <details class="vih-sim-compare"><summary>Comparar dois heróis</summary><p class="vih-muted">Mesma vaga, mesmos itens e nível igualado no simulador.</p>
        <div class="vih-sim-form"><label>Primeiro herói<select data-sim-field="heroA"></select></label><label>Segundo herói<select data-sim-field="heroB"></select></label></div>
        <button data-sim-run="compare">Simular comparação</button>
      </details>
      <div class="vih-sim-tools"><label><input type="checkbox" data-sim-field="optimized"> Analisar o último plano</label><button data-sim-back hidden>Voltar ao plano</button><button data-sim-copy>Copiar save</button></div>
      <div class="vih-sim-status"><span role="status" aria-live="polite"></span><button data-sim-stop hidden>Parar simulação</button></div>
      <div class="vih-sim-result"></div>`;

    const one = (selector) => node.querySelector(selector);
    const field = (name) => one(`[data-sim-field="${name}"]`);
    const output = one('.vih-sim-result');
    const status = one('[role="status"]');
    const stop = one('[data-sim-stop]');
    const back = one('[data-sim-back]');
    let model = null;
    let selectedPlan = null;
    let request = null;

    function updateSelects(save) {
      if (request || !save) return;
      const select = field('stage');
      const max = save.prog?.max;
      if (!Number.isInteger(max) || max < 0 || max > VIH_SEARCH.MAX_STAGE) return;
      if (String(max) !== select.dataset.frontier) {
        select.replaceChildren(...Array.from({ length: max + 1 }, (_, index) => {
          const stage = max - index;
          return new Option(`${VIH_SEARCH.stageName(stage)}${stage === max ? ' · fronteira' : ''}`, stage);
        }));
        select.dataset.frontier = max;
      }
      const idKey = save.heroes.map((hero) => [hero.id, hero.lv]).join('|');
      if (field('heroA').dataset.heroes === idKey) return;
      const names = save.heroes.filter((hero) => VIH.D.AGENTS[hero.a]);
      for (const [name, index] of [['heroA', 0], ['heroB', 1]]) {
        const list = field(name), previous = +list.value;
        list.replaceChildren(...names.map((hero) => new Option(`${VIH.D.AGENTS[hero.a].name} · ${VIH.D.RAR[hero.r].name} · Nv ${hero.lv}`, hero.id)));
        if (names.some((hero) => hero.id === previous)) list.value = previous;
        else list.selectedIndex = Math.min(index, names.length - 1);
      }
      field('heroA').dataset.heroes = idKey;
    }

    function heroName(id) {
      const hero = model.heroMap.get(id);
      return escapeHtml(VIH.D.AGENTS[hero.a].name);
    }

    function planPower(config) {
      return VIH.teamPower(config.party.map((id) => model.heroMap.get(id)), model.itemMap, config.party.map((id) => config.eq[id]));
    }

    function metrics(battle) {
      return [wins(battle), `${number(battle.xp)} XP`, `${number(battle.gold)} ouro`, `${number(battle.time)} s`, VIH_SEARCH.isBoss(battle.stage) ? `${number(battle.hp * 100)}%` : '—'];
    }

    function mapView(maps, current) {
      if (!maps.length) return '';
      const rows = [['xp', 'Mais XP'], ['gold', 'Mais ouro'], ['chestValue', 'Melhores baús']].map(([key, name]) => {
        const best = maps.slice().sort((a, b) => b[key] - a[key])[0];
        const payout = key === 'chestValue' ? `${number(best.chests[2])} dourados · ${number(best.chests[3])} vermelhos/h` : `${number(best[key])}/h`;
        return [name, label(best.stage), wins(best), payout];
      });
      if (current !== undefined) {
        const playing = maps.find((row) => row.stage === current);
        if (playing) rows.push(['Fase atual', label(current), wins(playing), `${number(playing.xp)} XP/h`]);
      }
      return `<h4>Melhores fases testadas</h4>${table(['Objetivo', 'Fase', 'Vitórias', 'Estimativa'], rows)}
        <details><summary>Ver as ${maps.length} fases avaliadas</summary>${table(['Fase', 'Vitórias', 'XP/h', 'Ouro/h', 'Dourados/h'], maps.slice().sort((a, b) => b.xp - a.xp).map((row) => [label(row.stage), wins(row), number(row.xp), number(row.gold), number(row.chests[2])]))}</details>`;
    }

    function strategyView(result) {
      const ctx = { ...model, best: { team: result.config.party.map((id) => model.heroMap.get(id)), asg: result.config.party.map((id) => result.config.eq[id]) } };
      const forge = VIH2.forge(ctx);
      const dungeons = VIH3.dungeons(ctx).rows.filter((row) => row.can && !row.maxed).sort((a, b) => b.prio - a.prio).slice(0, 2);
      const refinements = forge.refine.filter((row) => row.frag <= forge.frag && row.gold <= (ctx.save.gold || 0)).slice(0, 2);
      const stock = Object.values(ctx.save.chests || {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
      const combinations = forge.combine.reduce((sum, record) => sum + record.fuses, 0);
      const roles = result.roles.map((row) => [`${heroName(row.out)} → ${heroName(row.in)}`, wins(row.now), wins(row.equal), number(row.equal.xp)]);
      return `${mapView(result.maps)}<h4>Prioridades da conta</h4><ul class="vih-notes">
        ${dungeons.map((row) => `<li>${escapeHtml(row.name)} · Nv ${row.next} · chance estimada de ${number(row.pRec * 100)}%</li>`).join('')}
        ${refinements.map((row) => `<li>Refino ${escapeHtml(row.item)} +${row.from + 1} · ${row.frag} fragmentos · ${number(row.p * 100)}% de sucesso</li>`).join('')}
        ${model.future.slice(0, 2).map((row) => `<li>Reavaliar ${escapeHtml(row.hero)} perto do Nv ${row.needLv}</li>`).join('')}
        <li>${stock} baú(s) guardado(s) · ${ctx.save.items.length} item(ns) · ${combinations} combinação(ões) sugerida(s) na Forja</li>
      </ul>${roles.length ? `<h4>Trocas de função na fase testada</h4>${table(['Troca', 'Hoje', 'Mesmo nível', 'XP/h no mesmo nível'], roles)}` : ''}`;
    }

    function showPlan(plan) {
      selectedPlan = plan;
      const changes = VIH_APPLY.differences(model.save, plan, false);
      return `<div data-sim-plan><h4>Plano de mudanças</h4>${changes.length ? `<ol class="vih-moves">${changes.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ol>` : '<p>O equipamento e a equipe já correspondem ao plano.</p>'}
        <label class="vih-sim-stage"><input type="checkbox" data-sim-move-stage checked> Ir para ${label(plan.stage)} · avanço automático ${plan.auto ? 'ligado' : 'desligado'}</label>
        <div class="vih-sim-actions"><button class="vih-sim-primary" data-sim-review>Revisar aplicação</button></div><div data-sim-confirmation></div></div>`;
    }

    function renderResult(result, mode, goal) {
      if (mode === 'maps') return mapView(result.maps, result.currentStage);
      if (mode === 'compare') return `<h4>Comparação no Nv ${result.level} · ${label(result.rows[0].stage)}</h4>${table(['Herói', 'Vitórias', 'XP/h', 'Ouro/h', 'Tempo', 'HP do chefe retirado'], result.rows.map((row) => [heroName(row.id), ...metrics(row)]))}`;
      if (mode === 'analysis') {
        const battle = result.battle;
        const roster = battle.roster.map((hero) => [heroName(hero.id), number(hero.dmg), number(hero.heal), number(hero.shield), number(hero.deaths)]);
        const buffs = result.buffs.map((entry) => [heroName(entry.id), number(entry.gain), `${entry.without}/${battle.seeds}`]);
        return `<h4>${label(battle.stage)} · ${wins(battle)} vitórias</h4>${table(['Herói', 'Dano', 'Cura', 'Escudo', 'Mortes'], roster)}
          ${buffs.length ? `<h4>Contribuição dos buffs na simulação</h4>${table(['Suporte', 'DPS dos aliados a mais', 'Vitórias sem seus buffs'], buffs)}` : ''}`;
      }
      const headers = ['Equipe', 'Poder est.', 'Vitórias', 'XP/h', 'Ouro/h', 'Tempo', 'HP do chefe retirado'];
      const rows = [['Antes', formatPower(model.curPower), ...metrics(result.baseline)], ['Build simulada', formatPower(planPower(result.config)), ...metrics(result.result)]];
      const noWin = goal === 'push' && result.result.wins === 0;
      return `<h4>${label(result.focus)} · comparação em sementes novas</h4>${table(headers, rows)}
        ${noWin ? '<p class="vih-warn">O plano não venceu nas rodadas de validação.</p>' : ''}
        ${result.plan ? showPlan(result.plan) : '<p class="vih-good">A equipe atual ficou na frente entre as opções validadas.</p>'}
        ${mode === 'strategy' ? strategyView(result) : ''}`;
    }

    async function run(mode) {
      if (request) return;
      const snapshot = VIH_SAVE.read();
      if (!snapshot) { status.textContent = 'Abra o jogo e aguarde um salvamento.'; return; }
      const options = { mode, goal: field('goal').value, scope: field('scope').value, stage: +field('stage').value, seeds: +field('seeds').value, heroA: +field('heroA').value, heroB: +field('heroB').value };
      const signature = VIH_SAVE.signature(snapshot.save);
      const sameSnapshot = model?.snapshot.key === snapshot.key && model.snapshot.signature === signature;
      const lastConfig = sameSnapshot ? model.lastConfig : null;
      const previousPlan = sameSnapshot ? model.previousPlan : null;
      if (mode === 'analysis' && field('optimized').checked) {
        if (!lastConfig) { status.textContent = 'Gere um plano com o save atual antes de analisá-lo.'; return; }
        options.config = lastConfig;
      }
      selectedPlan = null;
      const controller = new AbortController();
      request = controller;
      back.hidden = true;
      let motor;
      output.replaceChildren();
      stop.hidden = false;
      node.querySelectorAll('[data-sim-run]').forEach((button) => { button.disabled = true; });
      status.textContent = 'Carregando o motor de batalha…';
      try {
        model = { ...VIH.analyze(snapshot.save), save: snapshot.save, snapshot: { key: snapshot.key, signature }, lastConfig, previousPlan };
        motor = await VIH_BATTLE.open(snapshot.save, controller.signal);
        const result = await VIH_SEARCH.execute(motor, model, options, (message) => { status.textContent = message; });
        if (result.config) model.lastConfig = result.config;
        if (result.plan) {
          result.plan.scope = options.scope;
          model.previousPlan = { result, mode, goal: options.goal };
        } else if (result.config) model.previousPlan = null;
        output.innerHTML = renderResult(result, mode, options.goal);
        status.textContent = 'Simulação concluída.';
      } catch (error) {
        status.textContent = error.name === 'AbortError' ? 'Simulação interrompida.' : error.message;
      } finally {
        motor?.close();
        request = null;
        stop.hidden = true;
        back.hidden = !model?.previousPlan || Boolean(selectedPlan);
        node.querySelectorAll('[data-sim-run]').forEach((button) => { button.disabled = false; });
      }
    }

    async function apply(includeStage) {
      if (!selectedPlan) return;
      const plan = selectedPlan;
      const planBox = one('[data-sim-plan]');
      const expected = formatPower(planPower(plan.config));
      const controller = new AbortController();
      const progress = document.createElement('div');
      progress.className = 'vih-apply-progress';
      progress.innerHTML = '<span role="status">Aplicando plano…</span><button>Parar</button>';
      const button = progress.querySelector('button');
      const message = progress.querySelector('span');
      button.onclick = () => controller.abort(new Error('Aplicação interrompida.'));
      document.body.append(progress);
      request = controller;
      hide();
      function report(summary, save, confirmed) {
        let text = `${summary} Prévia de ${expected}.`;
        if (save) {
          const team = save.heroes.filter((hero) => save.party.includes(hero.id));
          const after = formatPower(VIH.teamPower(team, new Map(save.items.map((item) => [item.id, item]))));
          text += ` Poder estimado ${confirmed ? 'após aplicar' : 'no último save lido'} de ${after}.`;
        }
        message.textContent = text;
        planBox.textContent = text;
        planBox.className = confirmed ? 'vih-good' : 'vih-warn';
      }
      try {
        const { steps, save } = await VIH_APPLY.run(plan, model.snapshot, includeStage, controller.signal, (text) => { message.textContent = text; });
        report(`Plano confirmado no save · ${steps} passo(s).`, save, true);
      } catch (error) {
        const snapshot = VIH_SAVE.read();
        report(error.message, snapshot?.key === model.snapshot.key ? snapshot.save : null, false);
      } finally {
        selectedPlan = null;
        model.previousPlan = null;
        back.hidden = true;
        request = null;
        button.textContent = 'Fechar';
        button.onclick = () => progress.remove();
        refresh();
      }
    }

    node.addEventListener('click', async (event) => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.dataset.simRun) return run(target.dataset.simRun);
      if (target.hasAttribute('data-sim-stop')) return request?.abort();
      if (target.hasAttribute('data-sim-back') && !request && model?.previousPlan) {
        const { result, mode, goal } = model.previousPlan;
        output.innerHTML = renderResult(result, mode, goal);
        back.hidden = true;
        return;
      }
      if (target.hasAttribute('data-sim-copy')) {
        try {
          const snapshot = VIH_SAVE.read();
          if (!snapshot) throw new Error('Save indisponível.');
          await navigator.clipboard.writeText(JSON.stringify(VIH_SAVE.forBattle(snapshot.save)));
          status.textContent = 'Cópia de simulação salva na área de transferência.';
        } catch (error) { status.textContent = error.message; }
        return;
      }
      if (target.hasAttribute('data-sim-review') && selectedPlan) {
        const includeStage = one('[data-sim-move-stage]').checked;
        const changes = VIH_APPLY.differences(model.save, selectedPlan, includeStage);
        one('[data-sim-confirmation]').innerHTML = changes.length ? `<p>Aplicar ${changes.length} passo(s) pelos controles do jogo?</p><button class="vih-sim-primary" data-sim-apply="${includeStage}">Confirmar e aplicar</button>` : '<p>Nenhuma mudança selecionada.</p>';
        return;
      }
      if (target.hasAttribute('data-sim-apply')) {
        target.disabled = true;
        await apply(target.dataset.simApply === 'true');
      }
    });
    node.addEventListener('change', (event) => {
      if (event.target.matches('[data-sim-move-stage]')) one('[data-sim-confirmation]').replaceChildren();
    });
    return { node, updateSelects };
  }

  return { create };
})();
