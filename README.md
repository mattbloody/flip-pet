# FlipPet

Tamagotchi 1-bit para a tela de capa do Galaxy Z Flip 6 (CoverViews), em HTML/CSS/JS estático, sem dependências externas.

**Jogar / Play:** https://mattbloody.github.io/flip-pet/  
**Código / Code:** https://github.com/mattbloody/flip-pet

![Escolha do ovo / Egg choice](preview/picker.png)

## Bichos

Quatro espécies, escolhidas ao começar um ovo novo:

- **Pinguim** — Festeiro: brincar rende +20%, mas a comida cai 15% mais rápido.
- **Dino** — Esfomeado e casca grossa: come 30% mais rápido e demora 50% mais para ficar doente.
- **Gato** — Arredio: come 15% mais devagar, mas brincar rende 10% menos.
- **Coelho** — Agitado: a felicidade cai 20% mais rápido, mas brincar rende 25% mais.

Saves antigos do Bichinho viram **Gato**.

## Como jogar

- Ícones: tigela (comer), coração (brincar), vassoura (limpar), cápsula (remédio) e **ZzZ** (dormir/acordar). Brincar é o mini-jogo dos 8 corações.
- Energia: brincar gasta, dormir recupera; abaixo de 20 ele não brinca. A energia não tira vida, só limita a recuperação da saúde.
- As fases mudam o gasto de comida, felicidade e energia; o adulto é o mais exigente.
- O ovo treme antes de chocar; o bicho tem pequenas animações quando está parado e a forma adulta acompanha o cuidado contínuo.
- O céu segue o relógio: o sol e a lua atravessam o céu conforme a hora.
- Das 22h às 6h ele dorme; uma ação o acorda até de manhã.
- O tempo passa com a capa fechada: ao reabrir, o jogo simula o intervalo (o sono noturno gasta menos).
- Toque 5 vezes no topo da tela, ou abra com `?debug=1`, para ver o diagnóstico e usar **NOVO OVO**.

![Tela de capa / Cover screen](preview/cover.png)

## Técnico

O estado fica no WebView (`localStorage` + cookie), sem backend. O save guarda a espécie, as barras e o último instante simulado.

```sh
python3 -m http.server 8091  # jogar local
npm install && npm test      # lógica + DOM
```

`npm run build` gera `dist/index.html` em arquivo único.

---

## English

A 1-bit Tamagotchi for the Galaxy Z Flip 6 cover screen (CoverViews), built with static HTML/CSS/JS and no external dependencies.

**Play:** https://mattbloody.github.io/flip-pet/  
**Code:** https://github.com/mattbloody/flip-pet

### Species

Four species, chosen when starting a new egg:

- **Pinguim** (Penguin) — Lively: playing gives +20%, but food drains 15% faster.
- **Dino** — Ravenous and thick-skinned: eats 30% faster and takes 50% longer to get sick.
- **Gato** (Cat) — Aloof: eats 15% slower, but playing gives 10% less.
- **Coelho** (Rabbit) — Restless: happiness drops 20% faster, but playing gives 25% more.

Old Bichinho saves become **Gato**.

### How to play

- Icons: bowl (eat), heart (play), broom (clean), pill (medicine) and **ZzZ** (sleep/wake). Play is the 8-heart minigame.
- Energy: playing spends it, sleeping restores it; below 20 it won't play. Energy does not drain health, it only blocks health recovery.
- Stages change how fast food, happiness and energy drain; adults are the most demanding.
- The egg wobbles before hatching; the pet has small idle animations, and its adult form follows ongoing care.
- The sky follows the clock: the sun and moon move across it as the hours pass.
- It sleeps from 22:00 to 06:00; any action wakes it until morning.
- Time passes with the cover closed: reopening simulates the interval (night sleep costs less).
- Tap the top of the screen five times, or open with `?debug=1`, to see diagnostics and use **NEW EGG**.

### Technical

The state lives in the WebView (`localStorage` + cookie), with no backend. The save stores the species, the bars and the last simulated instant.

```sh
python3 -m http.server 8091  # play locally
npm install && npm test      # logic + DOM tests
```

`npm run build` outputs a single-file `dist/index.html`.
