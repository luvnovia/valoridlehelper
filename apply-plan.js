/* global VIH, VIH_SAVE, VIH_SEARCH */
// Applies only the explicit, reviewed plan through the game's own controls.
var VIH_APPLY = (function () {
  'use strict';
  let inProgress = false;
  const slots = VIH.SLOTS;
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const action = (name, id) => `[data-act="${name}"]${id ? `[data-id="${id}"]` : ''}`;
  const pick = (selector) => [...document.querySelectorAll(selector)].find((element) => !element.disabled && element.getClientRects().length > 0);
  const inParty = () => new Map([...document.querySelectorAll('.ag3 [data-drop^="party:"][data-act="agSel"], .ag-team-g [data-act="agSel"][data-drop^="party:"]')].map((element) => [+element.dataset.id, +element.dataset.drop.split(':')[1]]));

  function differences(save, plan, includeStage) {
    const team = new Map(save.heroes.map((hero) => [hero.id, hero]));
    const items = new Map(save.items.map((item) => [item.id, item]));
    const result = [];
    const name = (id) => VIH.D.AGENTS[team.get(id).a].name;
    for (const id of plan.config.party) {
      const hero = team.get(id);
      if (!save.party.includes(id)) result.push(`Colocar ${name(id)} na equipe`);
      if (!plan.config.ab[id].every((skill) => hero.ab.includes(skill))) result.push(`${name(id)} · ${plan.config.ab[id].map((skill) => VIH.D.AGENTS[hero.a].abil[skill].n).join(' + ')}`);
      for (const slot of slots) {
        const item = plan.config.eq[id][slot];
        if ((item || 0) === (hero.eq?.[slot] || 0)) continue;
        const donor = items.get(item)?.eq;
        const destination = item ? VIH.itemName(items.get(item)) : 'deixar vazio';
        const from = donor && donor !== id && team.has(donor) ? ` (de ${name(donor)})` : '';
        result.push(`${name(id)} · ${VIH.SLOT_NAME[slot]} → ${destination}${from}`);
      }
    }
    for (const id of save.party.filter(Boolean)) if (!plan.config.party.includes(id)) result.push(`Tirar ${name(id)} da equipe`);
    if (includeStage) result.push(`${VIH_SEARCH.stageName(plan.stage)} · avanço automático ${plan.auto ? 'ligado' : 'desligado'}`);
    return result;
  }

  async function run(plan, snapshot, includeStage, signal, status) {
    if (inProgress) throw new Error('Já existe um plano em aplicação.');
    const live = VIH_SAVE.read();
    if (!live || live.key !== snapshot.key || VIH_SAVE.signature(live.save) !== snapshot.signature) throw new Error('O save mudou. Simule novamente antes de aplicar.');
    if (plan.config.lv || !plan.config.party.every(Number.isSafeInteger)) throw new Error('Este cenário serve para comparação e não pode ser aplicado.');
    const heroMap = new Map(live.save.heroes.map((hero) => [hero.id, hero]));
    const itemMap = new Map(live.save.items.map((item) => [item.id, item]));
    const ctx = { heroMap, itemMap, cur: live.save.party.filter(Boolean).map((id) => heroMap.get(id)), save: live.save };
    if (!VIH_SEARCH.preservesItems(ctx, plan.config, plan.scope)) throw new Error('O plano faria uma troca fora do escopo ou mexeria em um item fixado.');
    if (includeStage && (!Number.isInteger(plan.stage) || plan.stage < 0 || plan.stage > live.save.prog.max)) throw new Error('A fase do plano ainda não está liberada.');
    const heroName = (id) => VIH.D.AGENTS[heroMap.get(id).a].name;
    let steps = 0;

    async function wait(test, message, timeout = 2200) {
      const end = Date.now() + timeout;
      do {
        signal.throwIfAborted();
        const result = test();
        if (result) return result;
        await pause(65);
      } while (Date.now() < end);
      throw new Error(message);
    }

    async function click(element, message) {
      signal.throwIfAborted();
      if (!element) throw new Error(message);
      element.click();
      await pause(100);
    }

    async function closeModal() {
      const close = pick('#modal [data-act="closeModal"]');
      if (close) await click(close);
    }

    async function pickHero(id) {
      await closeModal();
      let card = pick(action('agSel', id));
      if (!card) {
        const clear = pick('[data-act="qClear"][data-k="hq"]');
        const role = pick('[data-act="fRole"][data-v="all"]:not(.on)');
        if (clear) await click(clear);
        if (role) await click(role);
        const rarity = pick('select[data-chg="fRar"]');
        if (rarity && rarity.value !== '-1' && [...rarity.options].some((option) => option.value === '-1')) {
          rarity.value = '-1';
          rarity.dispatchEvent(new Event('change', { bubbles: true }));
        }
        card = await wait(() => pick(action('agSel', id)), `Herói ${heroName(id)} não encontrado.`);
      }
      await click(card);
    }

    async function details(id) {
      const button = pick(`.ag-sel ${action('hero', id)}`) || pick(`.ag-detail ${action('hero', id)}`);
      await click(button, `Não encontrei os detalhes de ${heroName(id)}.`);
      await wait(() => pick(`#modal ${action('partyToggle', id)}`), `A janela de ${heroName(id)} não abriu.`);
    }

    async function partyToggle(id, adding) {
      await pickHero(id);
      let button = pick(action('agEquip', id));
      if (!button) { await details(id); button = pick(`#modal ${action('partyToggle', id)}`); }
      await click(button, `Não achei o controle de equipe de ${heroName(id)}.`);
      const swap = [...document.querySelectorAll(`${action('partySwap', id)}[data-slot]`)].find((element) => !element.disabled && element.getClientRects().length && [...inParty()].some(([other, index]) => !plan.config.party.includes(other) && index === +element.dataset.slot));
      if (swap) await click(swap);
      await wait(() => inParty().has(id) === adding, `O jogo não confirmou a troca de ${heroName(id)}.`);
      await closeModal();
    }

    async function abilities(id, wanted) {
      await pickHero(id);
      if (pick(action('abilSet', id))) {
        const current = () => [...document.querySelectorAll(`${action('abilSet', id)}[disabled]`)].filter((button) => button.getClientRects().length).map((button) => +button.dataset.i);
        for (let index = 0; index < 2 && !wanted.every((skill) => current().includes(skill)); index++) {
          const button = pick(`${action('abilSet', id)}[data-i="${wanted[index]}"][data-s="${index}"]`);
          if (button) await click(button);
        }
        await wait(() => wanted.every((skill) => current().includes(skill)), `O jogo não confirmou as habilidades de ${heroName(id)}.`);
        return;
      }
      await details(id);
      const current = () => [...document.querySelectorAll(`#modal ${action('abPick', id)}.on, #modal ${action('abil', id)}.on`)].map((button) => +button.dataset.i);
      for (let index = 0; index < 2 && !wanted.every((skill) => current().includes(skill)); index++) {
        const button = pick(`#modal ${action('abPick', id)}[data-i="${wanted[index]}"]`);
        if (button) {
          await click(button);
          await click(pick(`#modal ${action('abSlot', id)}[data-s="${index}"]`), 'Espaço de habilidade não encontrado.');
        } else {
          const missing = wanted.find((skill) => !current().includes(skill));
          if (missing !== undefined) await click(pick(`#modal ${action('abil', id)}[data-i="${missing}"]`), 'Habilidade não encontrada.');
        }
      }
      await wait(() => wanted.every((skill) => current().includes(skill)), `O jogo não confirmou as habilidades de ${heroName(id)}.`);
    }

    async function gear(id, slot, target) {
      await pickHero(id);
      const selector = `${action('slot', id)}[data-slot="${slot}"]`;
      if (!pick(selector)) await details(id);
      const equipped = () => +(pick(selector)?.dataset.tip?.split(':')[1] || 0);
      if (equipped() === target) return false;
      await click(pick(selector), `Espaço de ${heroName(id)} não encontrado.`);
      const button = target ? `${action('equipTo', target)}[data-h="${id}"]` : `[data-act="unequip"][data-h="${id}"][data-slot="${slot}"]`;
      await click(await wait(() => pick(`#modal ${button}`), `O jogo não disponibilizou o item no espaço de ${heroName(id)}.`));
      await wait(() => pick(selector) && equipped() === target, `O jogo não confirmou o equipamento de ${heroName(id)}.`);
      return true;
    }

    inProgress = true;
    try {
      if (!location.href.startsWith('https://valoridle.com.br/')) throw new Error('Abra a aba do Valor Idle para aplicar o plano.');
      await closeModal();
      await click(pick('[data-act="tab"][data-tab="agentes"], [data-act="tab"][data-tab="equipe"]'), 'A aba Heróis não foi encontrada.');
      await wait(() => inParty().size, 'A equipe do jogo não abriu.');
      if (![...inParty().keys()].every((id) => live.save.party.includes(id))) throw new Error('A equipe visível difere do save lido. Releia o save.');
      for (const id of plan.config.party) if (!inParty().has(id)) {
        status(`Colocando ${heroName(id)}…`);
        await partyToggle(id, true);
        steps++;
      }
      for (const id of [...inParty().keys()]) if (!plan.config.party.includes(id)) { await partyToggle(id, false); steps++; }
      for (const id of plan.config.party) {
        status(`Conferindo ${heroName(id)}…`);
        const wanted = plan.config.ab[id];
        if (!wanted.every((skill) => heroMap.get(id).ab.includes(skill))) { await abilities(id, wanted); steps++; }
        for (const slot of slots) {
          const target = plan.config.eq[id][slot] || 0;
          if (target !== (heroMap.get(id).eq?.[slot] || 0) && await gear(id, slot, target)) steps++;
        }
      }
      if (includeStage) {
        status('Selecionando a fase…');
        await closeModal();
        await click(pick('[data-act="tab"][data-tab="jogar"], [data-act="tab"][data-tab="mapa"]'), 'A aba do mapa não foi encontrada.');
        const tier = await wait(() => pick(`[data-act="mapTier"][data-v="${Math.floor(plan.stage / 200)}"]`), 'A dificuldade não está acessível.');
        if (!tier.classList.contains('on')) await click(tier);
        const world = await wait(() => pick(`[data-act="mapWorld"][data-v="${Math.floor(plan.stage % 200 / 10)}"]`), 'O mundo não está acessível.');
        if (!world.classList.contains('on')) await click(world);
        const auto = pick('input[data-chg="auto"]');
        if (!auto) throw new Error('O controle de avanço automático não está acessível.');
        if (auto.checked !== plan.auto) await click(auto);
        await click(await wait(() => pick(`[data-act="goStage"][data-s="${plan.stage}"]`), 'A fase não está acessível.'));
        steps++;
      }
      status('Conferindo o salvamento do jogo…');
      const confirmed = await wait(() => {
        const current = VIH_SAVE.read();
        if (!current || current.key !== snapshot.key) return false;
        const { save } = current;
        const actual = new Map(save.heroes.map((hero) => [hero.id, hero]));
        const matches = save.party.filter(Boolean).length === plan.config.party.length && plan.config.party.every((id) => {
          const hero = actual.get(id);
          return hero && save.party.includes(id) && plan.config.ab[id].every((skill) => hero.ab.includes(skill)) && slots.every((slot) => (hero.eq?.[slot] || 0) === (plan.config.eq[id][slot] || 0));
        }) && (!includeStage || (save.prog?.cur === plan.stage && Boolean(save.prog.auto) === plan.auto));
        return matches ? save : null;
      }, 'Os controles responderam, mas o jogo ainda não confirmou o plano no save.', 17000);
      return { steps, save: confirmed };
    } catch (error) {
      throw new Error(`${error.message} Passos confirmados na interface: ${steps}.`, { cause: error });
    } finally {
      inProgress = false;
    }
  }

  return { differences, run };
})();
