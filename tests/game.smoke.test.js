const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom");
const Sim = require("../sim.js");
const Sprites = require("../sprites.js");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scripts = ["sim.js", "sprites.js", "game.js"].map((name) => ({
  name,
  code: fs.readFileSync(path.join(root, name), "utf8")
}));

function makeCtx() {
  return {
    imageSmoothingEnabled: true,
    fillStyle: "",
    clearRect() {},
    fillRect() {},
    drawImage() {}
  };
}

function boot(seed, opts = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (err) => errors.push(err));
  virtualConsole.on("error", (...args) => errors.push(args));
  const dom = new JSDOM(html, {
    url: "https://flip.test/",
    runScripts: "outside-only",
    pretendToBeVisual: true,
    virtualConsole
  });
  const win = dom.window;
  win.HTMLCanvasElement.prototype.getContext = function () {
    if (!this.__ctx) this.__ctx = makeCtx();
    return this.__ctx;
  };
  const intervals = [];
  win.setInterval = (fn, ms) => {
    intervals.push({ fn, ms });
    return intervals.length;
  };
  if (seed) {
    win.localStorage.setItem("flipPet.save.v1", JSON.stringify(seed));
  }
  if (opts.cookies) {
    for (const cookie of opts.cookies) win.document.cookie = cookie;
  }
  for (const script of scripts) win.eval(script.code);
  const $ = (id) => win.document.getElementById(id);
  return { dom, win, $, intervals, errors };
}

function seedBaby(now, patch = {}) {
  const s = Sim.createState(now - Sim.TIMES.EGG - Sim.HOUR);
  s.lastTickAt = now;
  s.wakeUntil = now + 24 * Sim.HOUR;
  Object.assign(s, {
    food: 50, happy: 60, clean: 30, health: 100, poop: 2
  }, patch);
  return s;
}

function click(win, el) {
  el.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));
}

function saved(win) {
  return JSON.parse(win.localStorage.getItem("flipPet.save.v1"));
}

test("carrega, pinta e responde às ações", () => {
  const now = Date.now();
  const { dom, win, $, intervals, errors } = boot(seedBaby(now));
  try {
    assert.equal(errors.length, 0, "erros no jsdom: " + errors.map(String).join("; "));
    assert.equal(intervals.length, 2, "timers não foram iniciados");
    assert.equal($("stageLabel").textContent, "BEBÊ");
    assert.equal($("bubble").textContent, "");
    assert.equal($("debug").classList.contains("hidden"), true);
    assert.equal($("speciesPicker").classList.contains("hidden"), true);

    // barras: 10 células por medidor
    assert.equal(win.document.querySelectorAll(".stat .meter i").length, 50);
    for (const stat of win.document.querySelectorAll(".stat")) {
      assert.equal(stat.querySelectorAll(".meter i").length, 10);
    }

    const feed = win.document.querySelector('#actions button[data-action="feed"]');
    assert.equal(feed.disabled, false);
    click(win, feed);
    let s = saved(win);
    assert.ok(s.food > 74 && s.food <= 76, "food=" + s.food);
    assert.equal($("bubble").textContent, "NHAM NHAM!");

    const clean = win.document.querySelector('#actions button[data-action="clean"]');
    click(win, clean);
    s = saved(win);
    assert.equal(s.poop, 0);
    assert.ok(s.clean >= 89 && s.clean <= 91, "clean=" + s.clean);
    assert.equal($("bubble").textContent, "LIMPO!");

    const tick = intervals.find((it) => it.ms === 1000).fn;
    const animate = intervals.find((it) => it.ms === 500).fn;
    tick();
    animate();
    assert.equal(errors.length, 0);
  } finally {
    dom.window.close();
  }
});

test("botões em ícone e sono manual funcionam", () => {
  const now = Date.now();
  const { dom, win, $, errors } = boot(seedBaby(now, { energy: 30 }));
  try {
    const buttons = win.document.querySelectorAll("#actions button");
    assert.equal(buttons.length, 5);
    assert.equal(win.document.querySelectorAll("#actions canvas.btn-icon").length, 5);
    assert.deepEqual(Array.from(buttons, (btn) => btn.getAttribute("aria-label")),
      ["Comer", "Brincar", "Limpar", "Remédio", "Dormir"]);
    assert.equal(win.document.querySelectorAll(".stat").length, 5);

    const sleep = win.document.querySelector('#actions button[data-action="sleep"]');
    assert.equal(sleep.disabled, false);
    click(win, sleep);
    let s = saved(win);
    assert.equal(s.manualSleep, true);
    assert.equal(sleep.getAttribute("aria-label"), "Acordar");
    assert.equal(sleep.title, "Acordar");
    assert.equal($("sleepFlag").classList.contains("hidden"), false);
    assert.equal($("bubble").textContent, "Zzz...");

    click(win, sleep);
    s = saved(win);
    assert.equal(s.manualSleep, false);
    assert.equal(sleep.getAttribute("aria-label"), "Dormir");
    assert.equal($("sleepFlag").classList.contains("hidden"), true);
    assert.equal($("bubble").textContent, "ACORDEI!");
    assert.equal(errors.length, 0);
  } finally {
    dom.window.close();
  }
});

test("cookie é uma segunda cópia: sem localStorage o bicho volta", () => {
  const now = Date.now();
  const first = boot(seedBaby(now));
  let entry = null;
  try {
    const feed = first.win.document.querySelector('#actions button[data-action="feed"]');
    click(first.win, feed);
    entry = first.win.document.cookie.split("; ").find((p) => p.startsWith("flipPetSave="));
    assert.ok(entry, "cookie flipPetSave não foi escrito");
  } finally {
    first.dom.window.close();
  }

  const second = boot(null, {
    cookies: [entry + "; Path=/; Max-Age=31536000; SameSite=Lax; Secure"]
  });
  try {
    const { win, $, errors } = second;
    assert.equal(errors.length, 0);
    assert.equal($("stageLabel").textContent, "BEBÊ");
    for (let i = 0; i < 5; i++) click(win, $("statusBtn"));
    assert.match($("debugInfo").textContent, /ORIGEM: cookie/);
    assert.ok(saved(win).food > 70, "o estado do cookie não foi recuperado");
  } finally {
    second.dom.window.close();
  }
});

test("brincar: alvo, toque, cronômetro e recompensa", () => {
  const now = Date.now();
  const { dom, win, $, intervals, errors } = boot(seedBaby(now));
  try {
    const screen = $("screen");
    screen.getBoundingClientRect = () => ({ left: 0, top: 0, width: 160, height: 120, right: 160, bottom: 120 });
    win.Math.random = () => 0;

    const perf = win.performance;
    let fake = perf.now();
    Object.defineProperty(perf, "now", { configurable: true, value: () => fake });

    const play = win.document.querySelector('#actions button[data-action="play"]');
    click(win, play);
    assert.equal($("bubble").textContent, "TOQUE NO CORAÇÃO!");
    assert.match($("gameHud").textContent, /♥ 0\/8/);
    assert.equal(play.disabled, true);

    screen.dispatchEvent(new win.PointerEvent("pointerdown", {
      clientX: 20, clientY: 45, bubbles: true, cancelable: true
    }));
    assert.match($("gameHud").textContent, /♥ 1\/8/);

    fake += 10050;
    const tick = intervals.find((it) => it.ms === 1000).fn;
    tick();
    assert.equal($("gameHud").classList.contains("hidden"), true);
    assert.equal($("bubble").textContent, "♥ 1/8 · +4 FELIZ");
    assert.equal(play.disabled, false);
    assert.ok(saved(win).happy > 60, "recompensa não foi para o save");
    assert.equal(errors.length, 0);
  } finally {
    dom.window.close();
  }
});

test("diagnóstico: cinco toques abrem, avanço do tempo salva e fechar volta", () => {
  const now = Date.now();
  const seed = seedBaby(now);
  const oldBorn = seed.bornAt;
  const { dom, win, $, errors } = boot(seed);
  try {
    assert.equal(errors.length, 0);
    const status = $("statusBtn");
    for (let i = 0; i < 5; i++) click(win, status);
    assert.equal($("debug").classList.contains("hidden"), false);
    assert.match($("debugInfo").textContent, /ABERTURAS: 1/);
    assert.match($("debugInfo").textContent, /ESPÉCIE: GATO/);

    const warp = win.document.querySelector('[data-warp="3600000"]');
    click(win, warp);
    const s = saved(win);
    assert.ok(Math.abs((oldBorn - s.bornAt) - Sim.HOUR) < 100, "bornAt não andou 1h");
    assert.match($("debugInfo").textContent, /SITUAÇÃO:/);

    click(win, $("debugClose"));
    assert.equal($("debug").classList.contains("hidden"), true);
    assert.equal(errors.length, 0);
  } finally {
    dom.window.close();
  }
});

test("morte mostra lápide e NOVO OVO abre a escolha da nova espécie", () => {
  const now = Date.now();
  const dead = seedBaby(now, {
    dead: true, deadAt: now - 1000, health: 0, food: 0, happy: 0, clean: 0,
    poop: 3, sick: true, dyingMs: Sim.TIMES.DEATH_GRACE, gen: 3
  });
  const { dom, win, $, errors } = boot(dead);
  try {
    assert.equal(errors.length, 0);
    assert.equal($("stageLabel").textContent, "SAUDADE");
    assert.equal($("actions").classList.contains("hidden"), true);
    assert.equal($("restartBtn").classList.contains("hidden"), false);

    click(win, $("restartBtn"));
    assert.equal($("speciesPicker").classList.contains("hidden"), false);
    assert.equal($("pickerCancel").classList.contains("hidden"), false);
    click(win, win.document.querySelector('.choice[data-species="dino"]'));
    const s = saved(win);
    assert.equal(s.gen, 4);
    assert.equal(s.species, "dino");
    assert.equal(s.dead, false);
    assert.ok(Math.abs(Date.now() - s.bornAt) < 2000);
    assert.equal($("stageLabel").textContent, "OVO");
    assert.equal($("speciesPicker").classList.contains("hidden"), true);
    assert.equal(errors.length, 0);
  } finally {
    dom.window.close();
  }
});

test("primeiro uso: escolhe a espécie antes de criar o ovo", () => {
  const { dom, win, $, errors } = boot(null);
  try {
    assert.equal(errors.length, 0);
    assert.equal($("speciesPicker").classList.contains("hidden"), false);
    assert.equal($("pickerCancel").classList.contains("hidden"), true);
    assert.equal(win.localStorage.getItem("flipPet.save.v1"), null);
    const choices = win.document.querySelectorAll(".choice");
    assert.equal(choices.length, 4);
    assert.deepEqual(
      Array.from(choices).map((el) => el.dataset.species),
      ["pinguim", "dino", "gato", "coelho"]
    );
    click(win, win.document.querySelector('.choice[data-species="pinguim"]'));
    const s = saved(win);
    assert.equal(s.species, "pinguim");
    assert.equal($("speciesPicker").classList.contains("hidden"), true);
    assert.equal($("bubble").textContent, "UM OVO DE PINGUIM APARECEU!");
    assert.equal($("stageLabel").textContent, "OVO");
    assert.equal(errors.length, 0);
  } finally {
    dom.window.close();
  }
});

test("save antigo de Bichinho vira Gato ao carregar", () => {
  const now = Date.now();
  const { dom, win, $, errors } = boot(seedBaby(now, { species: "blob" }));
  try {
    assert.equal(errors.length, 0);
    assert.equal(saved(win).species, "gato");
    for (let i = 0; i < 5; i++) click(win, $("statusBtn"));
    assert.match($("debugInfo").textContent, /ESPÉCIE: GATO/);
  } finally {
    dom.window.close();
  }
});

test("abertura antiga faz catch-up antes de mostrar", () => {
  const now = Date.now();
  // ovo com 2 minutos e meio: ainda é ovo; a um segundo e meio do fim
  const egg = Sim.createState(now - 2.5 * Sim.MIN);
  egg.lastTickAt = now;
  const { dom, win, $, errors } = boot(egg);
  try {
    assert.equal(errors.length, 0);
    assert.equal($("stageLabel").textContent, "OVO");
    assert.match($("bubble").textContent, /CHOCANDO/);
  } finally {
    dom.window.close();
  }
});

test("cada espécie tem ovos e todas as fases nos sprites", () => {
  for (const sp of Object.values(Sim.SPECIES)) {
    for (const phase of ["egg", "egg_cracked", "baby", "child", "teen", "adult_good", "adult_scruffy"]) {
      const map = Sprites.creatures[sp.spritePrefix + phase];
      assert.ok(Array.isArray(map), "faltou " + sp.spritePrefix + phase);
      assert.equal(map.length, 24, sp.spritePrefix + phase + " altura");
      assert.ok(map.every((row) => row.length === 24), sp.spritePrefix + phase + " largura");
    }
  }
  assert.ok(Sprites.creatures.tombstone);
});
