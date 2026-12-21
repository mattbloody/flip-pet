# Flip · tamagotchi de capa

Projeto de um Tamagotchi em HTML para a tela de capa do Galaxy Z Flip 6
(One UI 9), aberto pelo app CoverViews.

## Decisões já tomadas

- Visual **LCD clássico 1-bit** (verde/pixelado).
- Modo **clássico**, mas com prazo de morte bem generoso: o bichinho só deve
  morrer depois de vários dias de abandono extremo. A regra exata fica para a
  implementação do jogo.
- O estado do jogo **não pode viver no processo/HTML**. A página será só a
  tela: estado pequeno + relógio, com catch-up na abertura, guardado em
  `localStorage` e (para blindagem) num servidor com token na URL.
- Hospedagem ainda a decidir. Proposta de menor impacto: publicar em
  `exemplo.invalid`, com o servidor rodando no servidor e o proxy HTTPS do servidor
  fazendo o proxy (o DNS wildcard e o certificado `*.example.com` já existem).

## Sonda no CoverViews (esta pasta)

Antes de escrever o jogo, esta sonda mede o comportamento real do CoverViews:

- quantas vezes a página é recarregada e em que intervalo;
- se `localStorage` sobrevive aos recarregamentos;
- se os timers continuam rodando com a tela de capa fechada;
- viewport, DPR, tela física, user-agent, `navigator.onLine`;
- eventos de visibilidade, foco, `pagehide`, `freeze`, toques;
- o relógio do servidor versus o do aparelho.

### Rodar localmente

```sh
cd probe
python3 server.py --port 8091
# abra http://127.0.0.1:8091/?t=teste
```

### Testes

```sh
cd probe
python3 test_probe.py
```

### O que a página mostra

- **Aberturas local** × **aberturas servidor**: se o número local ficar em 1
  enquanto o do servidor cresce, o WebView está perdendo o `localStorage`.
- **Ativo / pulsos / toques**: tempo desde a carga, batimentos enviados a cada
  15 s e contador do botão de teste.
- **Tela / DPR / SCR**, token, sessão, `VIS`, tipo de navegação e se o storage
  está liberado.

Os eventos são gravados no servidor em `data/<token>.jsonl`, uma linha JSON por
evento, com `serverTime` em milissegundos. O resumo fica em
`GET /api/probe/<token>/summary`.

### Próximo passo

Publicar em `https://exemplo.invalid/probe/?t=<token>`, fixar no CoverViews,
deixar rodando algumas horas (sem abrir o mesmo token no Chrome) e analisar o
log.
