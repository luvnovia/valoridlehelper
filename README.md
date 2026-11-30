# Valor Idle Helper (extensão do Chrome)

📊 **Resultados completos das simulações (~370 mil lutas):** [SIMULACAO.md](SIMULACAO.md)

Um ajudante estilo MetaTFT para https://valoridle.com.br/.

## Sobreposições no próprio jogo

Selos pequenos aparecem direto nos cards do jogo. Passe o mouse em qualquer selo para ver os detalhes:

| Onde | O que o selo mostra |
|---|---|
| **Sua equipe** (aba Jogar) e **aba Heróis** | % dos atributos de nascença para a função na melhor equipe, tier (S/A/B), ★ = na equipe recomendada, ★↑ = coloque na equipe, ⇄ = trocar, % do poder da equipe |
| **Trocar herói** (seletor da equipe) | Quanto o placar da equipe sobe/desce com aquele herói no lugar |
| **Equipar item num espaço** | Quanto a equipe ganha/perde com aquele item; ★ no item recomendado |
| **Inventário** | ★ + herói onde o item deve ir, % das rolagens, "sobra" |
| **Mercado** | % dos atributos/rolagens, tier, ★ meta, comparação com o seu herói ou ganho para a sua equipe |
| **Forja** | Prioridade de refino (#1, #2…) com o ganho, "extrair", "sobra" |
| **Masmorras** | Chance estimada do próximo nível, ★ "faça" na prioridade do dia, poder necessário para ~70% |
| **Guild: Boss** | ★ nos heróis da melhor equipe de dano para o Boss da Guild |
| **Guild: Expedição** | ✓ banco (bom para mandar), ⚠ equipe (enfraquece o mapa), ⚠ itens (leva itens da equipe recomendada) |

Uma **barra fixa (HUD)** mostra a nota do placar interno, a prévia de poder do modo selecionado em Mudanças e a primeira troca desse modo. Arraste pelo ⠿ e clique em **Painel** para abrir o painel completo. Cada sobreposição pode ser desligada na aba ⚙ do painel.

## Painel

A bússola flutuante ou o botão **Painel** do HUD abre as abas abaixo.

| Aba | O que mostra |
|---|---|
| **Sua equipe** | Nota (S/A/B/C/D) baseada no placar interno da melhor build encontrada. Poder estimado do modo selecionado em Mudanças, dicas de meta e um card por herói. |
| **Mudanças** | Prévia e trocas manuais para o modo **Só itens livres** ou **Reorganizar tudo**, calculadas pelo placar interno. |
| **Simulação** | Fases para XP, ouro ou baús, otimização para a fronteira, estratégia da conta, relatório da luta e comparação de heróis com o mesmo nível e equipamento. A prévia de poder usa a build escolhida na fase simulada. Após aplicar, o resultado mostra o poder estimado da equipe do save. |
| **Mercado** | Nota de cada anúncio visível na aba Mercado do jogo (também aparece como selo em cada card). **Heróis:** *Atributos %* = o quanto os atributos de nascença chegam perto do perfeito para a função na melhor equipe (Tanque: Defesa; DPS: Ataque, Crítico, Vel. de Ataque; Curandeiro/Buffer: Suporte, Defesa). *Valor meta* também conta a raridade (Supremo = 100%) e o tier do herói. *vs o seu melhor* compara com a sua cópia, no nível dela. **Itens:** *Rolagens %* em relação à melhor rolagem possível na raridade, para qual função serve e *Para você* = quanto melhoraria a sua equipe e em qual herói. |
| **Forja** | Melhores refinos por ganho da equipe por fragmento (com custo em ouro e chance de sucesso), itens sobrando para combinar com a chance de subir de raridade, itens refinados para extrair e peças de conjunto que faltam, com a masmorra que dropa cada espaço. |
| **Masmorras** | Se a entrada do dia está livre, a masmorra para fazer agora, e para cada uma: próximo nível, poder recomendado, chance agora e com a equipe recomendada, poder para ~70% e prêmio (baús e ouro). Prioridade = chance × quanto a sua equipe precisa de itens daquele espaço × baús dourados. Dicas para o chefe (dano em área, fúria a 50%, 2 min). |
| **Guild** | Melhor equipe para o Boss da Guild (só dano conta; 2 DPS + 2 buffers costuma ganhar) e quanto a sua equipe do Boss rende em relação a ela; prêmios por posição. Expedições: exigido de cada uma, chance se os 5 membros forem como o seu melhor herói do banco, qual entrar, quem mandar (com aviso se leva itens da equipe recomendada). Missões diárias e quais habilidades da guild pedir. |
| **Meta** | Melhor equipe **para cada raridade** (Comum → Supremo) com habilidades e conjuntos ajustados, onde gastar raridade primeiro (DPS → tanque → Seraphine/curandeiro → Elyon), a melhor mistura de raridades por orçamento, as tabelas raridade do herói × raridade do equipamento e nível × raridade, e as regras que o simulador provou. |
| **Heróis** | Todos os seus heróis por poder; ★ marca a equipe recomendada. |
| **⚙** | Liga/desliga cada sobreposição e o HUD. |

**Simulação e aplicação.** O Helper lê o último save local e simula uma cópia num iframe isolado, utilizando os arquivos públicos de combate que a aba do jogo carregou. Só aciona os controles do jogo após você revisar e confirmar o plano. Você pode incluir a fase e o avanço automático no plano. A conferência final usa o salvamento normal do jogo.

**Mover e redimensionar o painel.** Arraste o cabeçalho para mover e um dos cantos inferiores para mudar a largura e a altura. O navegador guarda o tamanho e as posições do painel e da bússola. Com foco em um controle, use as setas para mover ou redimensionar. Pressione Home em um dos cantos para restaurar o tamanho padrão.

### Novidades da 1.8.1

- Arraste qualquer canto inferior do painel para ajustar o tamanho. O navegador guarda a largura e a altura.
- A barra, Sua equipe e Mudanças mostram a mesma prévia para o modo selecionado. O painel de Simulação conserva a prévia e exibe o poder estimado a partir do save após aplicar.

### Novidades da 1.8

- Busca de fases para XP, ouro e baús. As estimativas são de campanha e refletem as fases testadas.
- Busca de builds com a equipe atual e itens livres ou com trocas na equipe. Conjuntos, habilidades, acessórios e capacetes são testados em luta. A validação usa 12 sementes novas e considera o HP retirado do chefe nas derrotas.
- Análise por herói e estimativa da contribuição dos buffs aos aliados. A estratégia junta rendimento, Masmorras, Forja e alternativas do banco.

## Instalar

1. Baixe este repositório: botão verde **Code → Download ZIP** e extraia a pasta (ou `git clone https://github.com/luvnovia/valoridlehelper`).
2. Abra `chrome://extensions` no Chrome.
3. Ligue o **Modo do desenvolvedor** (canto superior direito).
4. Clique em **Carregar sem compactação** e escolha a pasta extraída (a que tem o `manifest.json`).
5. Abra ou recarregue a aba do jogo.

## Como ele decide

- **Atributos** usam as fórmulas de poder da versão 0.9.0, incluindo bônus de conjunto e refino. O placar interno também pondera efeitos por função e composição. A simulação mede o desempenho na fase escolhida.
- **Equipe:** monta a melhor "1 tanque · 1 DPS · 2 buffers · 1 curandeiro" e "1 tanque · 2 DPS · 1 buffer · 1 curandeiro" com os seus heróis, compara com a sua equipe atual reequipada e escolhe a melhor. Buffers só valem mais que um 2º DPS quando são Raros ou melhores com Suporte suficiente, como o simulador mostrou. Com heróis no máximo ele escolhe a melhor equipe do simulador: Kael, Raga, Elyon, Seraphine, Mirelle.
- **Equipamento:** busca local em todos os seus itens com bônus de conjunto e efeitos pesados por função.
- **Habilidades e conjuntos:** o melhor par e o melhor conjunto para a **raridade do seu herói** (varredura de 7 raridades). Ex.: Raga Incomum usa Velocidade Sagrada + Rajada de Luz com Sombrio ×6; Raga Épica usa Espada Sagrada + Rajada de Luz com Rúnico ×6.
- **Acessório do tanque:** roubo de vida primeiro (no simulador, 6,2% de roubo de vida no tanque valeu mais que 6,8% de redução de dano). Enquanto farma EXP, mantenha os anéis de EXP; troque na hora de empurrar chefe.

### Novidades da 1.7
- Meta por raridade, ordem de upgrade de raridade e tabelas de raridade/nível (aba Meta) a partir de ~350 mil lutas simuladas.
- Habilidades, conjunto ideal e dicas da aba "Sua equipe" seguem a raridade de cada herói.
- Peso do roubo de vida no tanque recalibrado com lutas reais no simulador.

## Atualizar

Quando sair versão nova, baixe o ZIP de novo (ou `git pull`) e clique em ↻ na extensão em `chrome://extensions`.
