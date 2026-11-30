# Valor Idle: Simulation Results

> Results from about 370,000 simulated fights run in the game's own combat code. The helper extension in this repository uses these results.

All results from the Valor Idle project (https://valoridle.com.br/, game version 0.9.0 beta), as of 2026-11-27/28.

> **Update 2026-11-30:** the game added Corrupt (new Supressor role) and rebalanced several heroes. Section 13 has the new tests and the re-tuned meta that the extension (v1.9) uses. Sections 4–5 describe the pre-patch sweep.

The numbers come from fights run in **the game's own combat code**. It was downloaded from the site and run offline in Node, then checked against the live game. Nothing here was guessed from the hero descriptions.

**Contents**
1. What was built
2. How the game works (formulas)
3. How the simulator works and how it was checked
4. The meta: TL;DR
5. Results by rarity (7-rarity sweep)
6. Mixed rarities (what to upgrade first)
7. Case study: the author's account
8. The helper extension (v1.7)
9. The spreadsheet
10. How to re-run things
11. Random stats (normal rolls)
12. Limits and caveats
13. Patch of 2026-11-30 (Corrupt and the rebalance)

---

## 1. What was built

| Thing | Where | What it is |
|---|---|---|
| Fight simulator | `sim/` (not public) | The game's own logic bundles (`c0_00_util`, `c1_04e_enemyrt`, `c4_05b_world`) run in a Node sandbox with a seeded RNG. Builds any team, fights any stage, and returns wins, boss HP removed and kill time. |
| 7-rarity sweep | `sim/sweep.js` → `sim/results/sweep/r{0-6}_*.json` | All 252 teams × 7 rarities, then the 10 skill pairs × 10 heroes, then 36 set options per hero, all at Lv80. Took 171.8 min. |
| Mixed-rarity study | `sim/sweep-mix.js`, `sim/mix-refine.js` → `mix_m*.json` | Upgrades one hero at a time (M1), every rarity mix per budget (M2), hero × gear rarity (M3), level × rarity (M4), and a tie-break re-test. Took 176.8 + 16 min. |
| Account tools | `sim/compare-teams.js`, `sim/smurf-compare.js`, `sim/quick-plan.js` | Single-core tests that use your real save. |
| Summary | `sim/summarize.js` → `sim/results/sweep_summary.json` | Every result in one file. The spreadsheet, the extension and this document all read it. |
| Terminal dashboard | `node sim/dashboard.js` | Live view of the sweeps. |
| Chrome extension | this repository | Read-only, TFT-style helper in pt-BR (section 8). |
| Spreadsheet | `Valor_Idle_Meta_Guide.xlsx` | 23 tabs (section 9). |

**Total:** about **350,000 simulated fights**. Every test uses 12 fixed seeds, so each test runs the same 12 fights.

---

## 2. How the game works (formulas from the code)

- **Rarity multiplier** on Attack, HP and Support: Common 1.0 · Uncommon 1.2 · Rare 1.4 · Epic 1.6 · Legendary 1.8 · Mythic 2.0 · Supremo 3.0. Speed and crit are not multiplied.
- **Skill strength by rarity:** 0.55 · 0.60 · 0.65 · 0.70 · 0.76 · 0.83 · 1.00. This scales damage, heals and buff %, but not cooldowns, durations or target counts.
- **Level growth:**
  - Attack, Defense and Support grow ×1.025^(Lv−1).
  - Attack speed, move speed and crit grow ×(1 + 0.01·(Lv−1)).
  - All rarities use the same XP curve.
  - Every party hero gets full XP per kill, even dead ones.
- **Item stat lines** add to raw stats before the multipliers, so items scale with level and rarity.
- **Crit chance** = crit / (crit + 180), capped at 75%.
- **Damage reduction** = def·lin / (def·lin + 250), capped at 50%.
- **Buff factor** = min(2.5, 1 + Support·lin / 200). **Support has a cap:** past factor 2.5, extra Support does nothing. This explains several results below.
- **Power** = DPS×2 + maxHP×0.2, plus Support×1.5 for healers and buffers. Power is a display number; the fights are what count.
- **Boss rules:**
  - World bosses enrage after 75 s (+20% damage every 10 s) and mini-bosses after 40 s, so boss walls are damage races.
  - Repeat boss kills, while your power is at most 2× the recommended power, drop a Gold chest 70% of the time (15 min cooldown) and a Red chest 10% (2 h cooldown).
  - They also have a 10% chance to drop 8–12 forge fragments. Fragments only come from bosses.
- **Sets:** 2, 4 or 6 pieces of one family on one hero. The bonus scales with the average rarity of those pieces, and only the highest tier counts.
- **Stage index:**
  - Normal 0–199, Hard 200–399, Nightmare 400–599, Torment 600–799, Inferno 800–999.
  - Each world has 10 stages, and the boss is on stages ending in 9.
  - The game expects about Lv70 at the end of Normal, 140 at the end of Hard, 230 Nightmare, 330 Torment and 450 Inferno.
- **XP per kill** = 2·(1 + 0.06·stage) for every party hero, times (1 + XP rings, which add up across the team), boosts and VIP. Kill speed saturates on easy stages, so farm the middle of your range rather than the frontier.
- **Dungeons:**
  - Level 1 of each dungeon is free. After that you get 1 entry per day, used up only on a win.
  - Bosses deal area damage, rage at 50% HP, and have a 2-minute limit.
- **Guild expeditions:** chance = 0.2 + 0.7·Σ(power/required) + 0.03·vigor; 12 h; 5 slots.
- **Forge:**
  - Refining +1 to +3 never fails.
  - Combine (fuse 4 items) has a rarity-up chance of 15 / 12 / 9 / 6 / 0 / 2 / 0% by rarity.

---

## 3. How the simulator works and how it was checked

- **Validation:**
  - The simulator predicted a stage-89 boss win that then happened in the live game.
  - Its power numbers matched the game's within 0.5%.
- **Scoring (`wallScore`):**
  - A loss scores the fraction of boss HP removed (0–1).
  - A win scores 1, plus up to 0.5 for killing the boss fast.
  - Each score is averaged over 12 fights per stage. Two stages give a maximum of about 3.0.
- **Saturation fix:** when the top teams win every fight, scores tie at the maximum and can't rank anything. Both the sweep and the mix study then re-fight the leaders on harder bosses, up to 4 rounds, until the #1 wins less than 75%. In M2, up to 200 mixes per team were tied at 3.000 before this tie-break.
- **Perfect rolls:** the sweep heroes use perfect base stats and perfect gear for their role, so they show the ceiling. Your real heroes are compared through your save instead (section 7).

---

## 4. The meta: TL;DR

1. **Best team at Supremo, and the most common #1:** **Kael (tank) · Raga (DPS) · Elyon + Seraphine (buffers) · Mirelle (healer).**
2. **Mirelle + Raga + Elyon are in the #1 team at all 7 rarities.**
   - Tank: Kael at 5 of 7 rarities; Thorum at Epic and Legendary.
   - 5th slot: Seraphine at Common, Legendary, Mythic and Supremo; a second DPS (Aeron or Rey) at Uncommon to Epic.
3. **Exactly one tank and one healer.** Teams without a tank collapsed. Teams without a healer only beat easy bosses.
4. **Spend rarity in this order:** DPS → tank → Seraphine / healer → Elyon. Raga is the best single +1 upgrade at nearly every step. The exception is Legendary → Mythic, where Elyon wins.
5. **Gear rarity is worth as much as hero rarity, or more.** Common heroes in Supremo gear reach stage 449; Supremo heroes in Common gear only reach 399.
6. **Rarity beats level.** A Supremo team at Lv20 reaches stage 479; a Common team at Lv150 only 369.
7. **Tuning skills and sets** adds +2% to +56% on top of a default build, and the most at Legendary.
8. **Tank ring:** lifesteal when pushing bosses, XP rings while farming (section 7).
9. **2 buffers vs 2 DPS:** compared on the same stages, 2 buffers win or tie (budgets 10, 20, 25).
10. **Don't press "Equipar melhores itens" or "Montar melhor equipe".** They ignore set bonuses and undo tuned builds.

**Supremo build (Lv80, tuned on bosses 599 + 629):**

| Hero | Role | Skills | Set |
|---|---|---|---|
| Kael | Tank | Pele de Rocha + Abalo Sísmico | Bastião ×6 (the biggest set effect in the game) |
| Raga | DPS | Espada Sagrada + Rajada de Luz | Rúnico ×6 |
| Elyon | Buffer | Futuro Previsível + Caminhos do Destino | Sagrado ×6 |
| Seraphine | Buffer | Cristais Raros + Nevasca | Rúnico 4 + Alado 2 |
| Mirelle | Healer | Raízes Libertas + Casca de Carvalho | Sagrado ×6 |

**Tier list at equal rarity and level:**
- Tank: Kael > Brax > Thorum
- DPS: Raga > Aeron > Rey
- Healer: Mirelle > Isa
- Buffer: Elyon and Seraphine are both needed

---

## 5. Results by rarity (7-rarity sweep)

At each rarity, all 252 legal teams (1 tank, 1 healer, 3 others, with no duplicate heroes) fought that rarity's boss wall at Lv80, 12 fights each. The top 40 were then re-fought on harder bosses, and the #1 team got a skill and set tuning pass.

### Best team per rarity (tuned)

| Rarity | Boss wall at Lv80 | Team (tank → healer) | Tuning gain |
|---|---|---|---|
| **Common** | Normal · Mundo 15 · Fase 10 (stage 149) | Kael, Raga, Elyon, Seraphine, Mirelle | +6% |
| **Uncommon** | Difícil · Mundo 3 · Fase 10 (stage 229) | Kael, Raga, Aeron, Elyon, Mirelle | +2% |
| **Rare** | Difícil · Mundo 10 · Fase 10 (stage 299) | Kael, Raga, Rey, Elyon, Mirelle | +21% |
| **Epic** | Difícil · Mundo 18 · Fase 10 (stage 379) | Thorum, Raga, Rey, Elyon, Mirelle | +27% |
| **Legendary** | Pesadelo · Mundo 4 · Fase 10 (stage 439) | Thorum, Raga, Elyon, Seraphine, Mirelle | +56% |
| **Mythic** | Pesadelo · Mundo 10 · Fase 10 (stage 499) | Kael, Raga, Elyon, Seraphine, Mirelle | +19% |
| **Supremo** | Pesadelo · Mundo 18 · Fase 10 (stage 579) | Kael, Raga, Elyon, Seraphine, Mirelle | +23% |

### Tuned skills and sets per rarity

**Common**

| Hero | Skills | Set |
|---|---|---|
| Kael (tank) | Pele de Rocha + Abalo Sísmico | Bastião ×6 |
| Raga (dps) | Espada Sagrada + Rajada de Luz | Sagrado ×6 |
| Elyon (buffer) | Futuro Previsível + Caminhos do Destino | Sagrado ×6 |
| Seraphine (buffer) | Cristais Raros + Nevasca | Sagrado ×6 |
| Mirelle (healer) | Seiva Vital + Bosque Curativo | Sagrado ×6 |

**Uncommon**

| Hero | Skills | Set |
|---|---|---|
| Kael (tank) | Pele de Rocha + Abalo Sísmico | Bastião ×6 |
| Raga (dps) | Velocidade Sagrada + Rajada de Luz | Sombrio ×6 |
| Aeron (dps) | Dono do Vento + Ventos Cortantes | Alado ×4 + Sombrio ×2 |
| Elyon (buffer) | Futuro Previsível + Caminhos do Destino | Sagrado ×6 |
| Mirelle (healer) | Seiva Vital + Bosque Curativo | Sagrado ×6 |

**Rare**

| Hero | Skills | Set |
|---|---|---|
| Kael (tank) | Pele de Rocha + Abalo Sísmico | Bastião ×4 + Andarilho ×2 |
| Raga (dps) | Velocidade Sagrada + Rajada de Luz | Sombrio ×6 |
| Rey (dps) | Fome Sombria + Execução | Sombrio ×6 |
| Elyon (buffer) | Futuro Previsível + Caminhos do Destino | Sagrado ×6 |
| Mirelle (healer) | Seiva Vital + Bosque Curativo | Sagrado ×6 |

**Epic**

| Hero | Skills | Set |
|---|---|---|
| Thorum (tank) | Bolha Protetora + Armadura d'Água | Bastião ×6 |
| Raga (dps) | Espada Sagrada + Rajada de Luz | Rúnico ×6 |
| Rey (dps) | Fome Sombria + Frenesi | Alado ×6 |
| Elyon (buffer) | Futuro Previsível + Caminhos do Destino | Rúnico ×6 |
| Mirelle (healer) | Seiva Vital + Bosque Curativo | Sagrado ×6 |

**Legendary**

| Hero | Skills | Set |
|---|---|---|
| Thorum (tank) | Bolha Protetora + Armadura d'Água | Bastião ×6 |
| Raga (dps) | Espada Sagrada + Rajada de Luz | Sombrio ×6 |
| Elyon (buffer) | Futuro Previsível + Caminhos do Destino | Rúnico ×6 |
| Seraphine (buffer) | Cristais Raros + Nevasca | Rúnico ×6 |
| Mirelle (healer) | Seiva Vital + Bosque Curativo | Rúnico ×4 + Sagrado ×2 |

**Mythic**

| Hero | Skills | Set |
|---|---|---|
| Kael (tank) | Pele de Rocha + Escudo de Placas | Bastião ×6 |
| Raga (dps) | Velocidade Sagrada + Rajada de Luz | Sombrio ×4 + Bastião ×2 |
| Elyon (buffer) | Futuro Previsível + Caminhos do Destino | Rúnico ×4 + Andarilho ×2 |
| Seraphine (buffer) | Cristais Raros + Nevasca | Rúnico ×6 |
| Mirelle (healer) | Seiva Vital + Bosque Curativo | Rúnico ×6 |

**Supremo**

| Hero | Skills | Set |
|---|---|---|
| Kael (tank) | Pele de Rocha + Abalo Sísmico | Bastião ×6 |
| Raga (dps) | Espada Sagrada + Rajada de Luz | Rúnico ×6 |
| Elyon (buffer) | Futuro Previsível + Caminhos do Destino | Sagrado ×6 |
| Seraphine (buffer) | Cristais Raros + Nevasca | Rúnico ×4 + Alado ×2 |
| Mirelle (healer) | Raízes Libertas + Casca de Carvalho | Sagrado ×6 |

### Best skill pair per hero per rarity (reference-team test)

| Hero | Common | Uncommon | Rare | Epic | Legendary | Mythic | Supremo |
|---|---|---|---|---|---|---|---|
| Brax | Trincheira + Provocar | Trincheira + Muralha de Fumaça | Trincheira + Barragem | Trincheira + Muralha de Fumaça | Trincheira + Muralha de Fumaça | Trincheira + Muralha de Fumaça | Trincheira + Muralha de Fumaça |
| Kael | Pele de Rocha + Escudo de Placas | Pele de Rocha + Abalo Sísmico | Pele de Rocha + Abalo Sísmico | Pele de Rocha + Grito de Guerra | Pele de Rocha + Abalo Sísmico | Pele de Rocha + Escudo de Placas | Pele de Rocha + Escudo de Placas |
| Thorum | Bolha Protetora + Onda Quebrante | Bolha Protetora + Onda Quebrante | Bolha Protetora + Armadura d'Água | Bolha Protetora + Armadura d'Água | Bolha Protetora + Armadura d'Água | Onda Quebrante + Armadura d'Água | Onda Quebrante + Armadura d'Água |
| Aeron | Dono do Vento + Ventos Cortantes | Dono do Vento + Brisa Destrutível | Dono do Vento + Kunai Cortante | Dono do Vento + Brisa Destrutível | Dono do Vento + Brisa Destrutível | Dono do Vento + Brisa Destrutível | Dono do Vento + Kunai Cortante |
| Raga | Espada Sagrada + Rajada de Luz | Velocidade Sagrada + Rajada de Luz | Velocidade Sagrada + Rajada de Luz | Espada Sagrada + Rajada de Luz | Espada Sagrada + Rajada de Luz | Velocidade Sagrada + Rajada de Luz | Espada Sagrada + Rajada de Luz |
| Rey | Fome Sombria + Execução | Fome Sombria + Execução | Fome Sombria + Execução | Fome Sombria + Maldição | Fome Sombria + Execução | Fome Sombria + Execução | Fome Sombria + Frenesi |
| Elyon | Futuro Previsível + Caminhos do Destino | Futuro Previsível + Caminhos do Destino | Caminhos do Destino + Mude o Passado | Caminhos do Destino + Vida Eterna | Caminhos do Destino + Vida Eterna | Futuro Previsível + Seja Forte | Futuro Previsível + Caminhos do Destino |
| Seraphine | Cristais Raros + Ametista | Nevasca + Aventurina | Nevasca + Aventurina | Nevasca + Aventurina | Cristais Raros + Nevasca | Cristais Raros + Nevasca | Cristais Raros + Nevasca |
| Isa | Fique Perfeita + Desfile de Moda | Fique Perfeita + Desfile de Moda | Fique Perfeita + Desfile de Moda | Fique Perfeita + Desfile de Moda | Fique Perfeita + Desfile de Moda | Fique Perfeita + Desfile de Moda | Fique Perfeita + Desfile de Moda |
| Mirelle | Seiva Vital + Bosque Curativo | Seiva Vital + Bosque Curativo | Seiva Vital + Bosque Curativo | Seiva Vital + Bosque Curativo | Seiva Vital + Bosque Curativo | Seiva Vital + Bosque Curativo | Bosque Curativo + Raízes Libertas |

### Top 5 teams per rarity (final stages)

**Common** (stages 169 + 179)

1. Kael, Raga, Elyon, Seraphine, Mirelle: score 2.057 (169: 100% wins, 100% boss HP; 179: 0% wins, 84% boss HP)
2. Kael, Raga, Aeron, Seraphine, Mirelle: score 2.026 (169: 92% wins, 100% boss HP; 179: 0% wins, 80% boss HP)
3. Kael, Raga, Aeron, Elyon, Mirelle: score 1.992 (169: 100% wins, 100% boss HP; 179: 0% wins, 71% boss HP)
4. Kael, Raga, Rey, Elyon, Mirelle: score 1.987 (169: 100% wins, 100% boss HP; 179: 0% wins, 71% boss HP)
5. Kael, Raga, Rey, Seraphine, Mirelle: score 1.970 (169: 83% wins, 100% boss HP; 179: 0% wins, 78% boss HP)

**Uncommon** (stages 249 + 259)

1. Kael, Raga, Aeron, Elyon, Mirelle: score 2.500 (249: 100% wins, 100% boss HP; 259: 100% wins, 100% boss HP)
2. Kael, Raga, Rey, Elyon, Mirelle: score 2.423 (249: 100% wins, 100% boss HP; 259: 75% wins, 97% boss HP)
3. Kael, Rey, Aeron, Elyon, Mirelle: score 2.349 (249: 100% wins, 100% boss HP; 259: 50% wins, 98% boss HP)
4. Kael, Raga, Rey, Aeron, Mirelle: score 2.172 (249: 100% wins, 100% boss HP; 259: 0% wins, 92% boss HP)
5. Kael, Raga, Rey, Seraphine, Mirelle: score 2.115 (249: 100% wins, 100% boss HP; 259: 0% wins, 92% boss HP)

**Rare** (stages 319 + 329)

1. Kael, Raga, Rey, Elyon, Mirelle: score 2.132 (319: 92% wins, 100% boss HP; 329: 8% wins, 93% boss HP)
2. Kael, Raga, Aeron, Elyon, Mirelle: score 2.107 (319: 92% wins, 100% boss HP; 329: 0% wins, 93% boss HP)
3. Kael, Raga, Rey, Seraphine, Mirelle: score 2.092 (319: 100% wins, 100% boss HP; 329: 0% wins, 92% boss HP)
4. Thorum, Raga, Rey, Elyon, Mirelle: score 2.062 (319: 83% wins, 100% boss HP; 329: 0% wins, 90% boss HP)
5. Kael, Raga, Rey, Aeron, Mirelle: score 2.061 (319: 75% wins, 100% boss HP; 329: 0% wins, 89% boss HP)

**Epic** (stages 399 + 409)

1. Thorum, Raga, Rey, Elyon, Mirelle: score 2.088 (399: 92% wins, 99% boss HP; 409: 0% wins, 90% boss HP)
2. Thorum, Raga, Aeron, Elyon, Mirelle: score 2.064 (399: 92% wins, 100% boss HP; 409: 0% wins, 87% boss HP)
3. Kael, Raga, Aeron, Elyon, Mirelle: score 2.039 (399: 75% wins, 99% boss HP; 409: 0% wins, 89% boss HP)
4. Kael, Raga, Rey, Elyon, Mirelle: score 2.028 (399: 75% wins, 99% boss HP; 409: 0% wins, 88% boss HP)
5. Brax, Raga, Aeron, Elyon, Mirelle: score 1.952 (399: 58% wins, 97% boss HP; 409: 0% wins, 86% boss HP)

**Legendary** (stages 459 + 469)

1. Thorum, Raga, Elyon, Seraphine, Mirelle: score 1.589 (459: 0% wins, 88% boss HP; 469: 0% wins, 71% boss HP)
2. Kael, Raga, Elyon, Seraphine, Mirelle: score 1.586 (459: 0% wins, 87% boss HP; 469: 0% wins, 72% boss HP)
3. Kael, Raga, Elyon, Seraphine, Isa: score 1.570 (459: 0% wins, 87% boss HP; 469: 0% wins, 70% boss HP)
4. Thorum, Raga, Elyon, Seraphine, Isa: score 1.568 (459: 0% wins, 86% boss HP; 469: 0% wins, 71% boss HP)
5. Kael, Raga, Rey, Seraphine, Mirelle: score 1.563 (459: 0% wins, 86% boss HP; 469: 0% wins, 70% boss HP)

**Mythic** (stages 519 + 529)

1. Kael, Raga, Elyon, Seraphine, Mirelle: score 1.906 (519: 67% wins, 98% boss HP; 529: 0% wins, 80% boss HP)
2. Brax, Raga, Elyon, Seraphine, Mirelle: score 1.739 (519: 50% wins, 97% boss HP; 529: 0% wins, 68% boss HP)
3. Thorum, Raga, Elyon, Seraphine, Mirelle: score 1.733 (519: 8% wins, 94% boss HP; 529: 0% wins, 77% boss HP)
4. Brax, Raga, Elyon, Seraphine, Isa: score 1.513 (519: 8% wins, 89% boss HP; 529: 0% wins, 61% boss HP)
5. Thorum, Raga, Elyon, Seraphine, Isa: score 1.479 (519: 0% wins, 90% boss HP; 529: 0% wins, 57% boss HP)

**Supremo** (stages 599 + 609)

1. Kael, Raga, Elyon, Seraphine, Mirelle: score 1.996 (599: 92% wins, 98% boss HP; 609: 0% wins, 77% boss HP)
2. Brax, Raga, Elyon, Seraphine, Isa: score 1.842 (599: 58% wins, 98% boss HP; 609: 0% wins, 72% boss HP)
3. Brax, Raga, Elyon, Seraphine, Mirelle: score 1.788 (599: 67% wins, 98% boss HP; 609: 8% wins, 64% boss HP)
4. Kael, Raga, Elyon, Seraphine, Isa: score 1.727 (599: 67% wins, 94% boss HP; 609: 0% wins, 64% boss HP)
5. Thorum, Raga, Elyon, Seraphine, Mirelle: score 1.440 (599: 33% wins, 82% boss HP; 609: 0% wins, 54% boss HP)


---

## 6. Mixed rarities (what to upgrade first)

**How to read the mixed-rarity tables:**
- **Budget** = total rarity steps across the 5 heroes: all Common = 0, all Supremo = 30.
- **M1** starts from a team at one rarity and raises one hero by +1.
- **M2** fights every way to split a budget.
- **M3** and **M4** give the maximum boss stage each combination reaches.

**What it means:**
- Raga, the DPS, is at the top rarity in every winning mix at every budget.
- With 5 steps, putting all of them into Raga (Mythic, rest Common) beats every other split. The next-best scored 1.370 vs 2.008.
- Elyon's rarity matters least in short budgets, because his buff is already near the Support cap. He is still in the #1 team at every rarity, and Legendary → Mythic is the one step where he is the best single upgrade.

### Upgrade one hero by +1 rarity (M1)

**2 buffers** (score gain at the base rarity's wall)

| From → to | Kael | Raga | Elyon | Seraphine | Mirelle | Best |
|---|---|---|---|---|---|---|
| Common → Uncommon | +0.419 | +0.665 | +0.364 | +0.331 | +0.327 | **Raga** |
| Uncommon → Rare | +0.258 | +0.535 | +0.022 | +0.274 | +0.218 | **Raga** |
| Rare → Epic | +0.310 | +0.646 | +0.299 | +0.291 | +0.240 | **Raga** |
| Epic → Legendary | +0.241 | +0.499 | +0.172 | +0.416 | +0.074 | **Raga** |
| Legendary → Mythic | +0.286 | +0.547 | +0.595 | +0.409 | +0.138 | **Elyon** |
| Mythic → Supremo | +0.313 | +0.920 | +0.645 | +0.659 | +0.241 | **Raga** |

**2 DPS** (score gain at the base rarity's wall)

| From → to | Kael | Raga | Aeron | Seraphine | Mirelle | Best |
|---|---|---|---|---|---|---|
| Common → Uncommon | +0.480 | +0.675 | +0.632 | +0.442 | +0.440 | **Raga** |
| Uncommon → Rare | +0.273 | +0.494 | +0.459 | +0.254 | +0.201 | **Raga** |
| Rare → Epic | +0.312 | +0.606 | +0.546 | +0.231 | +0.227 | **Raga** |
| Epic → Legendary | +0.178 | +0.373 | +0.326 | +0.339 | +0.111 | **Raga** |
| Legendary → Mythic | +0.348 | +0.576 | +0.502 | +0.500 | +0.119 | **Raga** |
| Mythic → Supremo | +0.306 | +0.721 | +0.572 | +0.494 | +0.275 | **Raga** |

### Best rarity mix per budget (M2, ties broken on harder bosses)

**2 buffers**

| Budget | Mixes tested | Tied at max | Final stages | Kael | Raga | Elyon | Seraphine | Mirelle | Score |
|---|---|---|---|---|---|---|---|---|---|
| 5 | 126 | 4 | 309+319 | Common | Mythic | Common | Common | Common | 2.008 |
| 10 | 826 | 101 | 409+419 | Legendary | Supremo | Common | Common | Common | 2.609 |
| 15 | 1451 | 200 | 489+499 | Supremo | Supremo | Uncommon | Common | Rare | 1.942 |
| 20 | 826 | 72 | 509+519 | Supremo | Supremo | Common | Supremo | Rare | 2.545 |
| 25 | 126 | 1 | 559+569 | Supremo | Supremo | Supremo | Uncommon | Supremo | 2.142 |

**2 DPS**

| Budget | Mixes tested | Tied at max | Final stages | Kael | Raga | Aeron | Seraphine | Mirelle | Score |
|---|---|---|---|---|---|---|---|---|---|
| 5 | 126 | 1 | 289+299 | Common | Mythic | Common | Common | Common | 2.548 |
| 10 | 826 | 87 | 409+419 | Common | Supremo | Common | Common | Legendary | 2.387 |
| 15 | 1451 | 177 | 509+519 | Supremo | Supremo | Common | Common | Epic | 1.259 |
| 20 | 826 | 3 | 509+519 | Supremo | Supremo | Common | Supremo | Rare | 2.557 |
| 25 | 126 | 1 | 559+569 | Supremo | Supremo | Uncommon | Supremo | Supremo | 1.981 |

**2 buffers vs 2 DPS, only where both were tested on the same stages**

| Budget | Stages | 2 buffers | 2 DPS |
|---|---|---|---|
| 10 | 409+419 | 2.609 | 2.387 |
| 20 | 509+519 | 2.545 | 2.557 |
| 25 | 559+569 | 2.142 | 1.981 |

### Hero rarity × gear rarity → max boss stage (M3, Lv80)

| Hero \ Gear | Common | Uncommon | Rare | Epic | Legendary | Mythic | Supremo |
|---|---|---|---|---|---|---|---|
| Common | 169 | 189 | 239 | 299 | 319 | 399 | 449 |
| Uncommon | 219 | 249 | 279 | 329 | 359 | 439 | 469 |
| Rare | 249 | 279 | 309 | 359 | 379 | 449 | 479 |
| Epic | 289 | 309 | 339 | 389 | 409 | 469 | 499 |
| Legendary | 329 | 359 | 389 | 429 | 449 | 499 | 529 |
| Mythic | 359 | 379 | 409 | 449 | 469 | 519 | 549 |
| Supremo | 399 | 429 | 459 | 489 | 509 | 559 | 599 |

### Level × rarity → max boss stage (M4)

| Level \ Rarity | Common | Uncommon | Rare | Epic | Legendary | Mythic | Supremo |
|---|---|---|---|---|---|---|---|
| Lv20 | 49 | 89 | 139 | 199 | 269 | 369 | 479 |
| Lv40 | 79 | 139 | 179 | 269 | 339 | 439 | 519 |
| Lv60 | 119 | 179 | 249 | 329 | 399 | 479 | 559 |
| Lv80 | 169 | 249 | 309 | 389 | 449 | 519 | 599 |
| Lv100 | 229 | 309 | 369 | 439 | 489 | 559 | 639 |
| Lv150 | 369 | 449 | 479 | 539 | 589 | 649 | 709 |


---

## 7. Case study: the author's account

Rules followed throughout:
- No save editing. The server audits teams and bans cheaters.
- Nothing bought.
- No EXP transfers.
- Only one game tab open.
- Changes were applied with real clicks by the fork session, with your approval, and checked against the autosave.

### Timeline

1. **First optimization:** a custom gear search that counts set bonuses, applied as 24 item moves.
   - Power went up about 9% over the game's "Equipar melhores itens".
   - At that time the team was at the World 13 boss of Normal (stage 129).
2. **Legendary Elyon #1230 replaced the Uncommon Raga.**
   - With free items only, Elyon is weaker than the old team until about Nv69. At Nv69 in place of Raga, the score was 2.614 vs 2.083, and stage 299 went from 0% to 92% wins.
   - Even at Nv1 the team still won 100% on stages 280–288, so he could level inside the team.
   - Applied: Rúnico ×6 + Anel Lunar (+8.7% XP); skills Futuro Previsível + Caminhos do Destino. Thorum keeps the Anel de Topázio (+8.4% XP), so the team gets +17.1% XP in total.
3. **Legendary Seraphine #1459 (base Atk 1 / Def 96 / Spd 100 / Move 18 / Crit 90 / Sup 92, Potencial 80) replaced the Rare Seraphine #21.**
   - Team for this test: Thorum M Nv56, Aeron E Nv74, Elyon L Nv44, Mirelle L Nv74.

   | Seraphine | Boss 289 | Boss 299 | Boss 309 | Farm 268 / 288 |
   |---|---|---|---|---|
   | Rare Nv73 (old) | 100% | 83% | 17% | 100% / 100% |
   | Legendary Nv1 | 92% | 8% | 0% | 100% / 100% |
   | Legendary Nv30 | 92% | 33% | 0% | 100% / 100% |
   | Legendary Nv50 | 92% | 58% | 0% | 100% / 100% |
   | Legendary Nv73 | 92% | **100%** | **42%** | 100% / 100% |

   - Both Seraphines are close to the Support cap: buff factor 2.34 for the Rare and 2.48 for the Legendary, out of 2.5. Her gain comes from Legendary skill scaling and toughness.
   - Her Attack of 1 halves her own damage (1,388 → 652), which is why an early test with lower levels looked like a tie.
   - Applied: she wears the old Seraphine's gear with skills Cristais Raros + Nevasca. The Rare Seraphine is locked and on the bench.
   - The team farms Hard M7-F9 (stage 268) with auto-advance off, at about 1,760 XP/min for Seraphine.
4. **Current team** (save of 2026-11-28 00:11Z): Thorum M Nv58 · Aeron E Nv75 · Elyon L Nv48 · Seraphine L Nv31 · Mirelle L Nv75. The frontier before the Seraphine swap was M13 (stage 328/329).

### Smurf items and rings

Your current team already wins 100% at stages 309 and 319, so these tests use the wall at **329 and 339**.

### Smurf items on the main team (stages 329 + 339)

Current gear: score 1.209 (329: 0% wins).

| Item | Hero | Replaces | 329 wins | 339 boss HP removed | Change |
|---|---|---|---|---|---|
| Anel Sagrado (L) | Thorum | R Anel de Topázio | 100% | 69% | +0.728 |
| Elmo Sagrado (L) | Seraphine | L Elmo Sagrado | 8% | 55% | +0.208 |
| Botas do Andarilho (M) | Elyon | E Botas Rúnicas | 0% | 50% | +0.111 |
| Botas do Bastião (L) | Elyon | E Botas Rúnicas | 0% | 50% | +0.106 |
| Botas do Andarilho (M) | Seraphine | M Botas Sagradas | 0% | 51% | +0.096 |
| Espada Alada (L) | Elyon | R Espada e Escudo | 0% | 48% | +0.078 |
| Botas do Bastião (L) | Mirelle | L Botas Rúnicas | 0% | 46% | +0.035 |
| Botas do Andarilho (M) | Mirelle | L Botas Rúnicas | 0% | 46% | +0.034 |
| Anel Sagrado (L) | Seraphine | R Anel de Safira | 0% | 52% | +0.013 |
| Anel Sagrado (L) | Elyon | R Anel Lunar | 0% | 50% | +0.001 |
| Elmo Sagrado (L) | Elyon | L Diadema Arcano | 0% | 45% | -0.015 |
| Botas do Bastião (L) | Seraphine | M Botas Sagradas | 0% | 45% | -0.041 |
| Capuz Sombrio (L) | Aeron | R Capuz do Andarilho | 0% | 44% | -0.047 |
| Espada Alada (L) | Seraphine | L Espada e Escudo | 0% | 44% | -0.060 |
| Elmo Sagrado (L) | Aeron | R Capuz do Andarilho | 0% | 43% | -0.071 |
| Capuz Sombrio (L) | Seraphine | L Elmo Sagrado | 0% | 39% | -0.123 |
| Botas do Andarilho (M) | Aeron | M Botas de Couro | 0% | 40% | -0.204 |
| Capuz Sombrio (L) | Elyon | L Diadema Arcano | 0% | 41% | -0.216 |
| Capuz Sombrio (L) | Mirelle | M Capuz Sombrio | 0% | 36% | -0.258 |
| Anel Sagrado (L) | Aeron | M Anel de Esmeralda | 0% | 37% | -0.271 |
| Espada Alada (L) | Aeron | L Arco e Flecha | 0% | 30% | -0.301 |
| Botas do Andarilho (M) | Thorum | L Botas de Ferro | 0% | 34% | -0.309 |
| Elmo Sagrado (L) | Mirelle | M Capuz Sombrio | 0% | 36% | -0.324 |
| Capuz Sombrio (L) | Thorum | E Elmo do Cavaleiro | 0% | 30% | -0.346 |
| Elmo Sagrado (L) | Thorum | E Elmo do Cavaleiro | 0% | 38% | -0.352 |
| Espada Alada (L) | Thorum | R Espada e Escudo | 0% | 29% | -0.380 |
| Botas do Bastião (L) | Aeron | M Botas de Couro | 0% | 31% | -0.401 |
| Botas do Bastião (L) | Thorum | L Botas de Ferro | 0% | 27% | -0.461 |
| Espada Alada (L) | Mirelle | L Martelo de Guerra | 0% | 29% | -0.477 |
| Anel Sagrado (L) | Mirelle | R Anel de Topázio | 0% | 28% | -0.487 |

### Main-bag rings on Thorum (stages 329 + 339)

| Ring | 329 wins | 339 boss HP removed | Change |
|---|---|---|---|
| Current: Anel de Topázio +8.4% XP | 0% | 48% | — |
| #903 E Anel Lunar roubo 6.2% | 75% | 64% | +0.608 |
| #843 E Anel Topázio red.dano 7.3% | 33% | 67% | +0.480 |
| #998 E Anel Rubi red.dano 6.8% | 50% | 65% | +0.517 |

**Verdicts:**
- **You don't need any smurf item.** The one big gain is a lifesteal ring on Thorum, and the main already owns one: **#903, an Epic Anel Lunar with 6.2% lifesteal**.
- **Capuz Sombrio is worse on every hero.** Espada Alada only helps Elyon, and only a little.
- **Rings:**
  - **While farming**, keep the XP rings. They add up for the whole team.
  - **When pushing bosses**, put #903 on Thorum: stage 329 goes from 0% to 75% wins.
- **Full re-gear by the optimizer:** using every item (it drops both XP rings for damage-reduction and shield rings) scored **1.942 vs 1.209**, with stage 329 at 83% wins vs 0%. It is worth doing for a boss push and worth undoing for farming.
- **Before moving items between accounts**, check the game's rules. A smurf feeding a main can count as cheating.

### Next steps for this account

1. Farm stage 268 until Seraphine reaches about **Nv60–70**. That's where she passes the old one.
2. Then push: put lifesteal ring #903 on Thorum, or apply the full boss re-gear, and climb from stage 329.
3. **Best pull to hope for:** a higher-rarity **DPS** (Raga, or a Legendary/Mythic Aeron). Your DPS is only Epic, and that is the #1 upgrade in every rarity test.
4. **Tank:** Kael > Thorum at equal rarity. Look for Bastião pieces; ×6 is the biggest set effect.

---

## 8. The helper extension (v1.7)

A read-only MV3 Chrome extension in pt-BR. It reads your save from the page's localStorage and never clicks, buys, equips or sends anything.

**Overlays on the game's own screens:**
- hero cards: stat %, tier, recommended or swap mark, share of team power;
- inventory: who should wear each item, and whether the item is free or worn by a teammate;
- the "Equipar" list: power change, with "✓ livre" for items no teammate wears;
- team swap;
- Mercado cards;
- forge items;
- dungeon cards: chance;
- guild boss and expeditions.

**Panel tabs:**

| Tab | What it shows |
|---|---|
| Sua equipe | Grade (S/A/B/C/D), current power vs recommended, quick fixes and future upgrades |
| Mudanças | Step-by-step changes. "Só itens livres" (default) never takes items from teammates; "Reorganizar tudo" re-gears everything |
| Mercado | Rating per listing |
| Forja | Refine and combine ranking, sets missing and which dungeon drops each slot |
| Masmorras | Win chance per dungeon and what to run now |
| Guild | Best guild-boss team and expedition picks |
| Meta | Per-rarity data (below) |
| Heróis | All your heroes ranked |
| ⚙ | Toggle each overlay and the HUD |

**New in 1.7:**
- **Meta tab by rarity:**
  - the best team, tuned skills and set for each rarity;
  - the rarity upgrade order (M1);
  - the best mix per budget (M2);
  - the hero × gear and level × rarity grids;
  - the rules list.
- **Advice follows each hero's own rarity.** For example, an Uncommon Raga is told Velocidade Sagrada + Rajada de Luz with Sombrio ×6, and an Epic Raga Espada Sagrada + Rajada de Luz with Rúnico ×6.
- **Tank ring:** lifesteal weight raised from 0.6 to 2.2, based on the ring test. Lifesteal is now the first ring suggested for tanks.

**Install:** see `README.md` in this repository.


---

## 9. The spreadsheet (`Valor_Idle_Meta_Guide.xlsx`, 23 tabs)

*The spreadsheet is not in this repository; this section only lists what it contains.*

**Original tabs:**
- Read Me, Best Comp, Key Findings
- Rarity Table, Hero Stats (280 rows), Hero Matrix
- Skills by Rarity, Skill Sim (100 skill pairs)
- Team Sim Supremo (252 teams), Team Sim Mythic, Hard Boss Test, Role Mix
- Sets, Items, Formulas & Caps (live Excel formulas), Enemy Scaling
- Your Account (the first optimization)

**New tabs:**

| Tab | What it shows |
|---|---|
| **Sweep by Rarity** | Every rarity's #1 team, tuned skills and sets, tuning gain and top 5 |
| **Skills x Rarity** | Best pair for 10 heroes × 7 rarities; green = same as the Supremo pick |
| **Upgrade Order** | M1 deltas with color scales |
| **Rarity Mixes** | M2 top 5 per budget and team, plus 2 buffers vs 2 DPS on equal stages |
| **Rarity Grids** | M3 and M4 heat maps |
| **Account Tests** | Elyon, Seraphine, smurf items, rings and the optimizer check |

The formula cells recalculate when the file is opened (`fullCalcOnLoad`).

---

## 10. The simulator

The simulator is not part of this repository, because it runs the game's own code, which is not ours to publish. This file and the helper extension contain only the results.

---

## 11. Random stats (do the results hold with normal rolls?)

Everything above uses heroes with **perfect** base stats and perfect item rolls (the ceiling). This study re-ran it with stats rolled exactly like the game does: each of the 6 base stats is a random number from 1 to the rarity cap, and Legendary / Mythic / Supremo force 1 / 2 / 3 random stats to 100. Item values are random within the rarity range, and helmet/ring effects ±15%. **21,000 fights.**

- **Team test:** the top 40 teams per rarity, 12 random rolls each, fought at the wall that a typical random-rolled #1 team reaches.
- **Hero test:** every hero swapped into its role slot of the best team with 30 random rolls each. The comparison is paired: every candidate faces the same random teammates.

### Best hero per role with random stats (average score over 30 rolls)

| Rarity | Tank | DPS | Buffer | Healer |
|---|---|---|---|---|
| Common | Kael 2.05 > Thorum 1.94 > Brax 1.83 | Aeron 1.92 > Rey 1.87 > Raga 1.83 | Elyon 1.97 | Mirelle 1.90 > Isa 1.84 |
| Uncommon | Kael 2.18 > Thorum 2.08 > Brax 1.93 | Raga 2.18 > Rey 2.03 | Elyon 2.16 > Seraphine 2.09 | Mirelle 2.17 > Isa 1.93 |
| Rare | Kael 1.75 > Thorum 1.74 > Brax 1.61 | Raga 1.85 > Aeron 1.50 | Elyon 1.79 > Seraphine 1.77 | Mirelle 1.75 > Isa 1.63 |
| Epic | Thorum 2.16 > Brax 2.14 > Kael 2.13 | Raga 2.27 > Aeron 2.07 | Elyon 2.19 > Seraphine 2.16 | Mirelle 2.18 > Isa 2.11 |
| Legendary | Thorum 1.51 > Kael 1.45 > Brax 1.37 | Raga 1.62 > Aeron 1.36 > Rey 1.16 | Elyon 1.49 | Mirelle 1.50 > Isa 1.46 |
| Mythic | Kael 2.20 > Thorum 2.13 > Brax 2.09 | Raga 2.15 > Aeron 1.61 > Rey 1.56 | Elyon 2.16 | Mirelle 2.20 > Isa 2.01 |
| Supremo | Kael 1.47 > Brax 1.35 > Thorum 1.17 | Raga 1.33 > Aeron 1.03 > Rey 1.01 | Elyon 1.52 | Mirelle 1.52 > Isa 1.31 |

Where Elyon and Seraphine are both in the best team, they could not be swapped against each other. Where both could be tested, Elyon beat Seraphine in 67–77% of matched rolls.

### Does the team ranking hold?

| Rarity | Stages | Best team with random stats | Perfect-stat #1 lands at | Ranking match (1 = identical) |
|---|---|---|---|---|
| Common | 99+109 | Mirelle, Raga, Aeron, Thorum, Seraphine | #11 | 0.07 |
| Uncommon | 169+179 | Mirelle, Raga, Aeron, Kael, Elyon | #1 | 0.40 |
| Rare | 249+259 | Mirelle, Raga, Rey, Kael, Elyon | #1 | 0.12 |
| Epic | 309+319 | Mirelle, Raga, Aeron, Brax, Elyon | #27 | 0.29 |
| Legendary | 409+419 | Mirelle, Raga, Aeron, Thorum, Seraphine | #3 | 0.43 |
| Mythic | 489+499 | Mirelle, Raga, Kael, Elyon, Seraphine | #1 | 0.78 |
| Supremo | 589+599 | Isa, Raga, Kael, Elyon, Seraphine | #2 | 0.92 |

**What it means:**
1. **The core holds:** Raga + Mirelle + Elyon, 1 tank + 1 healer. Raga is the clear best DPS from Uncommon up, beating Aeron in up to 90% of matched rolls at Mythic.
2. **At Mythic and Supremo the perfect-stat meta holds almost exactly** (ranking match 0.78 and 0.92).
3. **From Common to Legendary the top ~10 teams are within noise of each other.** Your rolls matter more than picking the exact #1 team; a second DPS (Aeron) shows up more often there.
4. **Tank:** Kael wins at Common, Uncommon, Mythic and Supremo (by far at Supremo); Thorum at Epic and Legendary. Below Mythic it is close, so take the better-rolled tank.
5. **Which rolls matter:** DPS want Attack, and Defense at high rarity so they survive long boss fights. Healers want Support. A hero's score swings ±0.3–0.7 depending on its rolls.

---

## 12. Limits and caveats

- **Version:** everything is for game v0.9.0 beta. A balance patch can change it; re-run `fetch-game.mjs` and the sweeps after updates.
- **Ceiling vs real heroes:** the sweep heroes have perfect rolls and perfect role gear. Section 11 repeats the key tests with random rolls.
- **Comparing scores:** a score only compares to scores from the same stages. Cross-budget M2 numbers come from different stages.
- **Ties:** results within about ±0.05 at 12 seeds are ties.
- **What the sim doesn't cover:** chests, market prices, PvP/arena and guild-boss rewards. Dungeon and guild advice use formulas, not fights.
- **Optimizer re-gears:** "Reorganizar tudo" in the extension beat hand gear on today's save (1.942 vs 1.209) but lost on an older save (1.393 vs 2.083). Check big re-gears with a sim run before applying them.

---

## 13. Patch of 2026-11-30 (Corrupt and the rebalance)

The game added **Corrupt**, the first hero of the new **Supressor** role, and rebalanced several heroes. The simulator was re-run on the new code.

**What changed in the code** (checked against the patch notes):

| Change | Old → new |
|---|---|
| Raga · Corte Divino / Lâmina Certeira | damage 1.6 → 2.2 / 4.0 → 5.5, charge 2 s → 1 s |
| Rey · Pulso do Vazio | 1.4 → 2.0, charge 2 s → 1 s |
| Aeron · Ventania | 0.4 → 0.7 damage per second, wind-up 2 s → 0.8 s |
| Brax · Elo de Comando | now also −15% damage taken |
| Seraphine · Superdiamante | 20% crit → 15% crit + 20% crit damage |
| Rúnico set | the Echo now also repeats abilities with a wind-up or a charge |
| Roles | "Buffer" is now **Amplificador**; new role **Supressor** (1.2× HP, 0.8× damage) |
| Not in the notes | new **Hidra** set (World Boss only, pieces +20% stats; 6 pieces: +18% boss damage, +15% crit damage, 5% lifesteal) and a daily fusion limit |

**Corrupt's kit.** Passive Contaminação (each hit adds a stack; stacks amplify damage-over-time taken, scaled by rarity and Support, cap +50%). Praga Corrosiva (damage over time), Decomposição (+18% damage taken on the highest-HP enemy), Epidemia (spread), Necrose (−24% healing and −8% damage on the 3 strongest attackers), Colapso (detonates 3–5 stacks). Debuff size scales with ability power, duration with effect duration.

**Corrupt on equal terms** (`corrupt-meta.js`: perfect rolls, Nv80, standard builds, 12 fights per boss, the old #1 team Mirelle + Raga + Kael + Elyon + Seraphine at its new wall). Score = sum over the two bosses (win = 1 + speed bonus, loss = boss HP removed):

| Slot | Mythic: original → Corrupt | Supremo: original → Corrupt |
|---|---|---|
| Seraphine's | 2.03 → 1.20 | 2.39 → 1.04 |
| Elyon's | 2.03 → 1.05 | 2.39 → 1.39 |
| Raga's | 2.03 → 1.18 | 2.39 → 1.52 |

At Mythic he also scored below Rey and Aeron as a substitute in every slot. His best pair is **Decomposição + Necrose** (the game's default is Praga Corrosiva + Decomposição) and his best set is **Bastião** (he is fragile).

**Corrupt in a real account** (`corrupt-test.js`, the author's team at Nv122–127, boss 549/559, he wears the gear of the hero he replaces). Team score 1.75. Best slot was Elyon's: perfect Mythic 1.54, median of 12 random Mythic rolls 1.29, Legendary median 1.14. **0 of 24 rolls beat the team.**

**Did the patch change the meta?** The pre-patch tuned team of every rarity was fought on the old and the new code at the same bosses (12 seeds). The results are identical at Common, Uncommon, Rare, Epic and Supremo and within noise at Legendary and Mythic. The reason: the meta Raga's best pair (Velocidade or Espada Sagrada + Rajada de Luz) uses neither buffed skill; Lâmina Certeira + Rajada de Luz is close behind. The walls of the tuned teams are the same before and after the patch (Supremo 609, Mythic 519, Legendary 469, Epic 409, Rare 339, Uncommon 259, Common 169 at Nv80).

**Re-tune** (`meta-patch.js` + `skills-validate.js`): every hero's 10 skill pairs ranked with 4 fights, then the top 3 plus the old best re-tested with 12 fights per boss; the leading teams re-ranked with the validated skills; sets of the winning team re-tuned (6 full sets, then 4 + 2 mixes on the best one). The extension (v1.9) reads these results.

**Re-tuned meta after the patch** (Nv80, perfect rolls, standard builds; Hidra not included):

| Rarity | Wall (Nv80) | Best team | Skills and sets |
|---|---|---|---|
| Common | 169 | Mirelle + Raga + Rey + Kael + Seraphine | Mirelle: Seiva Vital + Bosque Curativo · sagrado 6<br>Raga: Velocidade Sagrada + Rajada de Luz · sagrado 6<br>Rey: Fome Sombria + Execução · sagrado 6<br>Kael: Pele de Rocha + Abalo Sísmico · bastiao 6<br>Seraphine: Cristais Raros + Nevasca · sagrado 6 |
| Uncommon | 259 | Mirelle + Raga + Aeron + Kael + Elyon | Mirelle: Seiva Vital + Bosque Curativo · sagrado 6<br>Raga: Velocidade Sagrada + Rajada de Luz · sagrado 6<br>Aeron: Dono do Vento + Ventos Cortantes · alado 4 + sombrio 2<br>Kael: Pele de Rocha + Abalo Sísmico · bastiao 6<br>Elyon: Futuro Previsível + Caminhos do Destino · sagrado 6 |
| Rare | 339 | Mirelle + Raga + Rey + Kael + Elyon | Mirelle: Seiva Vital + Bosque Curativo · sagrado 6<br>Raga: Velocidade Sagrada + Rajada de Luz · sombrio 6<br>Rey: Fome Sombria + Execução · sombrio 6<br>Kael: Pele de Rocha + Abalo Sísmico · bastiao 6<br>Elyon: Futuro Previsível + Caminhos do Destino · sagrado 6 |
| Epic | 409 | Mirelle + Raga + Rey + Kael + Elyon | Mirelle: Seiva Vital + Bosque Curativo · runico 4 + sagrado 2<br>Raga: Espada Sagrada + Rajada de Luz · runico 6<br>Rey: Fome Sombria + Frenesi · alado 6<br>Kael: Pele de Rocha + Abalo Sísmico · bastiao 6<br>Elyon: Futuro Previsível + Caminhos do Destino · runico 6 |
| Legendary | 469 | Mirelle + Raga + Kael + Elyon + Seraphine | Mirelle: Seiva Vital + Bosque Curativo · runico 4 + sagrado 2<br>Raga: Espada Sagrada + Rajada de Luz · sombrio 6<br>Kael: Pele de Rocha + Tremor Compartilhado · bastiao 6<br>Elyon: Futuro Previsível + Caminhos do Destino · runico 6<br>Seraphine: Cristais Raros + Nevasca · runico 6 |
| Mythic | 519 | Mirelle + Raga + Kael + Elyon + Seraphine | Mirelle: Seiva Vital + Bosque Curativo · runico 6<br>Raga: Velocidade Sagrada + Rajada de Luz · sombrio 6<br>Kael: Pele de Rocha + Escudo de Placas · bastiao 6<br>Elyon: Futuro Previsível + Caminhos do Destino · runico 6<br>Seraphine: Cristais Raros + Nevasca · runico 6 |
| Supremo | 609 | Mirelle + Raga + Kael + Elyon + Seraphine | Mirelle: Bosque Curativo + Casca de Carvalho · sagrado 6<br>Raga: Espada Sagrada + Rajada de Luz · runico 6<br>Kael: Pele de Rocha + Escudo de Placas · bastiao 6<br>Elyon: Futuro Previsível + Caminhos do Destino · sagrado 6<br>Seraphine: Cristais Raros + Nevasca · runico 4 + alado 2 |

**What changed against the pre-patch tuning:**

- Common: team Mirelle+Raga+Kael+Elyon+Seraphine → Mirelle+Raga+Rey+Kael+Seraphine; Raga skills Espada Sagrada + Rajada de Luz → Velocidade Sagrada + Rajada de Luz
- Uncommon: Raga set sombrio 6 → sagrado 6
- Rare: Kael set bastiao 4 + andarilho 2 → bastiao 6
- Epic: team Mirelle+Raga+Rey+Thorum+Elyon → Mirelle+Raga+Rey+Kael+Elyon; Mirelle set sagrado 6 → runico 4 + sagrado 2
- Legendary: team Mirelle+Raga+Thorum+Elyon+Seraphine → Mirelle+Raga+Kael+Elyon+Seraphine
- Mythic: Raga set sombrio 4 + bastiao 2 → sombrio 6; Elyon set runico 4 + andarilho 2 → runico 6
- Supremo: Mirelle skills Raízes Libertas + Casca de Carvalho → Bosque Curativo + Casca de Carvalho; Kael skills Pele de Rocha + Abalo Sísmico → Pele de Rocha + Escudo de Placas

