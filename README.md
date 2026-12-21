# FlipPet

Tamagotchi 1-bit para a tela de capa do Galaxy Z Flip 6 (One UI 9), aberto pelo
app CoverViews. Arte em pixels original, sem dependências, fontes ou CDN
externos: é só HTML/CSS/JS estático.

**Jogar:** https://mattbloody.github.io/flip-pet/  
**Código:** https://github.com/mattbloody/flip-pet

![Tela de capa com o bebê](preview/cover-baby.png)

## Estado atual

- Jogável, com testes de lógica e de DOM (jsdom).
- Publicado no GitHub Pages.
- Estado 100% local: `localStorage` + cookie. Sem servidor, sem conta.
- Duas espécies: **Bichinho** e **Dino**, escolhidas ao começar cada ovo.
- Decisões já tomadas: visual LCD clássico 1-bit; modo clássico com morte só
  depois de muito tempo de abandono.

## Como jogar

- **COMER** — sobe comida (+25) e um pouco de felicidade; recusa acima de 95.
- **BRINCAR** — mini-jogo de 10 s: toque no coração que aparece na tela.
  Recarrega a felicidade; tem espera de 15 minutos entre partidas.
- **LIMPAR** — remove todo o cocô e sobe a higiene.
- **REMÉDIO** — cura quando o bichinho está doente.
- Durante a noite (22h–6h) ele dorme; uma ação o acorda até de manhã.
  Ações também são bloqueadas enquanto ele ainda é ovo.
- Ao começar um ovo novo (primeiro uso ou **NOVO OVO**), aparece a escolha de
  espécie. Durante a vida do bichinho não dá para trocar.
- Toque **5 vezes** no texto do topo (fase + idade) para abrir o diagnóstico.
  Também funciona abrir a página com `?debug=1`.

O diagnóstico mostra: quantas vezes a página abriu, os intervalos entre
aberturas, viewport, se local/cookie estão funcionando, de onde veio o save,
o estado interno, e tem botões para avançar 1h / 6h / 1 dia / 3 dias, além de
resetar para um novo ovo.

## Espécies e personalidade

![Escolha da espécie](preview/species-picker.png)

| Espécie | Traço | Efeito |
|---|---|---|
| Bichinho | Dócil | Brincar rende +15% de felicidade |
| Dino | Esfomeado e casca grossa | A comida cai 30% mais rápido; demora 50% mais para ficar doente |

Os dois têm ovo próprio, quatro fases, duas formas de adulto e o mesmo ciclo de
cuidado. Saves antigos (sem o campo `species`) continuam como **Bichinho**; para
testar o Dino em um bichinho existente, use o **NOVO OVO** do diagnóstico.

![Dino bebê](preview/cover-dino-baby.png)
![Dino adulto](preview/cover-dino-adult.png)

## Ciclo de vida

| Fase | Quando |
|---|---|
| Ovo | 3 minutos |
| Bebê | até 6h depois de chocar |
| Criança | até 24h depois de chocar |
| Jovem | até 72h depois de chocar |
| Adulto | depois de 72h |

O adulto tem duas formas em cada espécie: o bem cuidado (coração no peito) e o
descuidado (olho fechado, moscas e remendo). A forma é definida pelo cuidado
acumulado até a fase adulta.

Doença acontece por fome extrema (4h no Bichinho, 6h no Dino) ou por
sujeira/cocô (3h no Bichinho, 4,5h no Dino). A morte só ocorre depois de 7 dias
consecutivos com a saúde zerada; partindo de 100%, o abandono total leva em
torno de 10 dias. Depois de morto, **NOVO OVO** abre de novo a escolha de
espécie e começa a geração seguinte.

## Como o estado sobrevive ao F5

A página é só a tela. O estado pequeno (`sim.js`) guarda o último instante
simulado; toda abertura aplica o tempo decorrido em blocos de até 1 minuto.
O jogo não depende de nenhum timer sobreviver:

- salva a cada ação, a cada ~30 s e em `visibilitychange`/`pagehide`;
- grava em `localStorage` (`flipPet.save.v1`) e espelha o mesmo save em um
  cookie (`flipPetSave`), porque o CoverViews pode limpar um e não o outro;
- na abertura, usa o estado mais recente entre os dois (`lastTickAt`).
- o save inclui a espécie; um save antigo sem ela vira **Bichinho**.

Limitação importante: `localStorage` e cookie são do WebView/navegador. O
CoverViews e o Chrome da tela interna **não compartilham** o mesmo bichinho.
Se o CoverViews apagar os dois armazenamentos, só um backend resolve; nesse
caso a URL fixa pode carregar um token e o servidor guardar o estado por token.

## Rodar localmente

```sh
python3 -m http.server 8091
# abra http://127.0.0.1:8091/
```

Use HTTP(S), não `file://` (armazenamento em `file://` é bloqueado em vários
WebViews). Para testar no celular, use o IP da máquina na rede.

Testes:

```sh
npm install
npm test          # lógica + DOM/jsdom
npm run test:sim  # só a lógica
```

A sonda antiga de diagnóstico do CoverViews continua em `probe/` (com servidor
Python próprio) e é opcional.

## Publicar

### GitHub Pages (estático)

1. Crie um repositório público (por exemplo, `flip-pet`).
2. Envie `index.html`, `sim.js`, `sprites.js`, `game.js` e `favicon.svg`
   (README, `preview/`, `tests/` e `package.json` são opcionais).
3. Settings → Pages → Deploy from a branch → `main` / `(root)`.
4. A URL fica `https://<usuario>.github.io/flip-pet/`.

GitHub Pages não executa servidor: o estado continua no WebView. Para
sincronizar capa e tela interna ou sobreviver a um WebView que limpa tudo,
seria preciso uma API (um backend, ou o próprio servidor).

Para subir manualmente sem os arquivos soltos, `npm run build` gera
`dist/index.html`: um arquivo único, com CSS, sprites, jogo e favicon
embutidos. Basta renomeá-lo para `index.html` no repositório.

### Servidor

A alternativa é uma rota estática no proxy HTTPS (`exemplo.invalid`,
`root` + `file_server`), sem serviço nem banco. O certificado wildcard e o DNS
já existem.

## Estrutura

- `index.html` — layout e CSS.
- `game.js` — DOM, canvas, mini-jogo, persistência e diagnóstico.
- `sim.js` — estado e passagem do tempo (roda no navegador e no Node).
- `sprites.js` — mapas de pixels das criaturas e ícones.
- `tests/sim.test.js`, `tests/game.smoke.test.js` — testes.
- `preview/` — capturas geradas com o Chromium local.
- `build.js` / `dist/index.html` — build de arquivo único.
- `probe/` — sonda antiga (opcional).

## Próximos passos

1. Publicar e testar no CoverViews, observando se o bichinho sobrevive aos
   recarregamentos do app.
2. Se o armazenamento local não bastar, adicionar save remoto por token
   (servidor no servidor ou backend).
3. Extras: sincronizar com a tela interna, exportar/importar save, nome do
   bichinho, mais espécies (Gato, Dragão), mais mini-jogos e avisos de fome via
   n8n/WhatsApp.
