# FlipPet

Tamagotchi 1-bit para a tela de capa do Galaxy Z Flip 6 (CoverViews), em HTML/CSS/JS estático, sem dependências externas.

**Jogar:** https://mattbloody.github.io/flip-pet/  
**Código:** https://github.com/mattbloody/flip-pet

![Escolha do ovo](preview/picker.png)

## Bichos

Quatro espécies, escolhidas ao começar um ovo novo:

- **Pinguim** — Festeiro: brincar rende +20%, mas a comida cai 15% mais rápido.
- **Dino** — Esfomeado e casca grossa: come 30% mais rápido e demora 50% mais para ficar doente.
- **Gato** — Arredio: come 15% mais devagar, mas brincar rende 10% menos.
- **Coelho** — Agitado: a felicidade cai 20% mais rápido, mas brincar rende 25% mais.

Saves antigos do Bichinho viram **Gato**.

## Como jogar

- **COMER**, **BRINCAR** (mini-jogo dos corações, 8 chances), **LIMPAR** e **REMÉDIO**.
- Das 22h às 6h ele dorme; uma ação o acorda até de manhã.
- O tempo passa com a capa fechada: ao reabrir, o jogo simula o intervalo (o sono noturno gasta menos).
- Toque 5 vezes no topo da tela, ou abra com `?debug=1`, para ver o diagnóstico e usar **NOVO OVO**.

![Tela de capa](preview/cover.png)

## Técnico

O estado fica no WebView (`localStorage` + cookie), sem backend. O save guarda a espécie, as barras e o último instante simulado.

```sh
python3 -m http.server 8091  # jogar local
npm install && npm test      # lógica + DOM
```

`npm run build` gera `dist/index.html` em arquivo único.
