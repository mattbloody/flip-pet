const test = require("node:test");
const assert = require("node:assert/strict");
const Sim = require("../sim.js");

const MIN = Sim.MIN;
const HOUR = Sim.HOUR;
const DAY = Sim.DAY;
const TEST_SPECIES = "coelho"; // espécie de fome base para os testes que não são sobre traço

function at(h, m = 0, day = 1) {
  return new Date(2026, 0, day, h, m, 0, 0).getTime();
}

// Bicho já fora do ovo, com o relógio parado em `now`.
function hatched(now, patch = {}, species = TEST_SPECIES) {
  const s = Sim.createState(now - Sim.TIMES.EGG - HOUR, species);
  s.lastTickAt = now;
  Object.assign(s, { food: 100, happy: 100, clean: 100, health: 100 }, patch);
  return s;
}

function aged(now, stage, patch = {}, species = TEST_SPECIES) {
  const t = Sim.TIMES;
  const afterHatch = stage === "baby" ? HOUR
    : stage === "child" ? t.BABY + HOUR
      : stage === "teen" ? t.CHILD + HOUR
        : t.TEEN + HOUR;
  const s = Sim.createState(now - t.EGG - afterHatch, species);
  s.lastTickAt = now;
  Object.assign(s, { food: 100, happy: 100, clean: 100, health: 100, energy: 100 }, patch);
  return s;
}

test("etapas: ovo, bebê, criança, adolescente e adulto", () => {
  const noon = at(12);
  const s = Sim.createState(noon);
  const t = Sim.TIMES;
  assert.equal(Sim.stageAt(s, noon), "egg");
  assert.equal(Sim.stageAt(s, noon + t.EGG - 1), "egg");
  assert.equal(Sim.stageAt(s, noon + t.EGG), "baby");
  assert.equal(Sim.stageAt(s, noon + t.EGG + t.BABY - 1), "baby");
  assert.equal(Sim.stageAt(s, noon + t.EGG + t.BABY), "child");
  assert.equal(Sim.stageAt(s, noon + t.EGG + t.CHILD), "teen");
  assert.equal(Sim.stageAt(s, noon + t.EGG + t.TEEN), "adult");
});

test("ovo não gasta fome e choca no tempo certo", () => {
  const noon = at(12);
  const s = Sim.createState(noon);
  Sim.advance(s, noon + 2 * MIN);
  assert.equal(s.food, 70);
  Sim.advance(s, noon + Sim.TIMES.EGG + MIN);
  assert.equal(Sim.stageAt(s, noon + Sim.TIMES.EGG + MIN), "baby");
  assert.ok(s.food < 70);
});

test("catch-up em um bloco equivale a avançar minuto a minuto", () => {
  const noon = at(12);
  const a = hatched(noon);
  const b = hatched(noon);
  Sim.advance(a, noon + HOUR);
  for (let i = 1; i <= 60; i++) Sim.advance(b, noon + i * MIN);
  assert.ok(Math.abs(a.food - b.food) < 1e-9);
  assert.ok(Math.abs(a.happy - b.happy) < 1e-9);
  assert.ok(Math.abs(a.clean - b.clean) < 1e-9);
  assert.ok(Math.abs(a.health - b.health) < 1e-9);
});

test("dormir reduz o gasto e não produz cocô", () => {
  const night = at(23);
  const sleeping = hatched(night, { poopTimerMin: 100, food: 100 });
  assert.equal(Sim.isSleeping(sleeping, night), true);
  Sim.advance(sleeping, night + 30 * MIN);
  const foodDrop = 100 - sleeping.food;
  assert.ok(foodDrop > 0.35 && foodDrop < 0.45, "foodDrop=" + foodDrop);
  assert.equal(sleeping.poopTimerMin, 100);

  const noonState = hatched(at(12), { food: 100 });
  Sim.advance(noonState, at(12) + 30 * MIN);
  const awakeDrop = 100 - noonState.food;
  assert.ok(awakeDrop > 2.1 && awakeDrop < 2.4, "awakeDrop=" + awakeDrop);
});

test("ação noturna acorda o bicho até de manhã", () => {
  const night = at(23);
  const s = hatched(night, { food: 50 });
  const r = Sim.action(s, "feed", night);
  assert.equal(r.ok, true);
  assert.ok(s.food >= 74 && s.food <= 75);
  assert.equal(Sim.isSleeping(s, night), false);
  assert.equal(s.wakeUntil, at(6, 0, 2));
  assert.equal(Sim.isSleeping(s, at(6, 1, 2)), false);
  assert.equal(Sim.isSleeping(s, at(23, 0, 2)), true);
});

test("cada fase tem exigências próprias de cuidado", () => {
  const noon = at(12);
  const care = Sim.STAGE_CARE;
  const coelho = Sim.SPECIES.coelho;
  const drops = {};
  const recover = {};
  for (const stage of ["baby", "child", "teen", "adult"]) {
    const s = aged(noon, stage);
    Sim.advance(s, noon + HOUR);
    drops[stage] = {
      food: 100 - s.food,
      happy: 100 - s.happy,
      energy: 100 - s.energy
    };
    const sleeping = aged(noon, stage, { energy: 50, manualSleep: true });
    Sim.advance(sleeping, noon + HOUR);
    recover[stage] = sleeping.energy - 50;
  }
  for (const stage of ["baby", "child", "teen", "adult"]) {
    assert.ok(Math.abs(drops[stage].food - 4.5 * coelho.foodDecay * care[stage].foodDecay) < 0.02,
      stage + " comida=" + drops[stage].food);
    assert.ok(Math.abs(drops[stage].happy - 3 * coelho.happyDecay * care[stage].happyDecay) < 0.02,
      stage + " felicidade=" + drops[stage].happy);
    assert.ok(Math.abs(drops[stage].energy - Sim.ENERGY_RULES.AWAKE_DRAIN * care[stage].energyDrain) < 0.02,
      stage + " energia=" + drops[stage].energy);
    assert.ok(Math.abs(recover[stage] - Sim.ENERGY_RULES.SLEEP_RECOVER * care[stage].sleepRecover) < 0.01,
      stage + " sono=" + recover[stage]);
  }
  assert.ok(drops.adult.food > drops.child.food);
  assert.ok(drops.adult.happy > drops.child.happy);
  assert.ok(drops.adult.energy > drops.child.energy);
  assert.ok(recover.adult < recover.child);
});

test("energia: brincar gasta, pouca energia impede e saúde depende dela", () => {
  const noon = at(12);
  const ready = aged(noon, "child", { energy: 100 });
  assert.equal(Sim.canPlay(ready, noon).ok, true);
  assert.equal(Sim.finishPlay(ready, noon, 3).ok, true);
  assert.equal(ready.energy, 90);

  const low = aged(noon, "child", { energy: 19 });
  const denied = Sim.canPlay(low, noon);
  assert.equal(denied.ok, false);
  assert.match(denied.msg, /ENERGIA/);

  const weak = aged(noon, "child", { energy: 5, health: 50 });
  Sim.advance(weak, noon + HOUR);
  assert.equal(weak.health, 50);
  const strong = aged(noon, "child", { energy: 80, health: 50 });
  Sim.advance(strong, noon + HOUR);
  assert.ok(strong.health > 50.5, "health=" + strong.health);

  const night = at(23);
  const sleeping = hatched(night, { energy: 80 });
  assert.equal(Sim.isSleeping(sleeping, night), true);
  assert.equal(Sim.canPlay(sleeping, night).ok, true);
  assert.equal(Sim.isSleeping(sleeping, night), false);
});

test("sono manual: ZzZ, acorda e enche a energia", () => {
  const noon = at(12);
  const s = aged(noon, "child", { energy: 40 });
  assert.equal(Sim.action(s, "sleep", noon).ok, true);
  assert.equal(s.manualSleep, true);
  assert.equal(Sim.isSleeping(s, noon), true);
  Sim.advance(s, noon + 10 * MIN);
  assert.ok(s.energy > 40);
  assert.equal(Sim.action(s, "sleep", noon + 10 * MIN).ok, true);
  assert.equal(s.manualSleep, false);
  assert.equal(Sim.isSleeping(s, noon + 10 * MIN), false);

  const full = aged(noon, "child", { energy: 100 });
  assert.equal(Sim.action(full, "sleep", noon).ok, false);
  const fullBySleep = aged(noon, "child", { energy: 95, manualSleep: true });
  Sim.advance(fullBySleep, noon + HOUR);
  assert.equal(fullBySleep.manualSleep, false);
  assert.equal(Sim.isSleeping(fullBySleep, noon + HOUR), false);
  assert.ok(fullBySleep.energy < 100 && fullBySleep.energy > 95);
});

test("cocô aparece a cada quatro horas acordado e pausa dormindo", () => {
  const noon = at(12);
  const s = hatched(noon, { poopTimerMin: 239 });
  Sim.advance(s, noon + 2 * MIN);
  assert.equal(s.poop, 1);
  assert.ok(s.poopTimerMin < 2);

  const fed = hatched(noon, { poopTimerMin: 10, food: 50 });
  Sim.action(fed, "feed", noon);
  assert.ok(fed.poopTimerMin >= 55 && fed.poopTimerMin <= 56);
});

test("limpar remove cocô e recupera higiene", () => {
  const noon = at(12);
  const s = hatched(noon, { poop: 2, clean: 30 });
  const r = Sim.action(s, "clean", noon);
  assert.equal(r.ok, true);
  assert.equal(s.poop, 0);
  assert.ok(Math.abs(s.clean - 90) < 0.01);
  assert.equal(Sim.action(s, "clean", noon).ok, true);
  assert.equal(Sim.action(s, "clean", noon).ok, false);
});

test("doença por sujeira e remédio cura", () => {
  const noon = at(12);
  const s = hatched(noon, { poop: 1, clean: 0, dirtyMin: 179 });
  Sim.advance(s, noon + MIN);
  assert.equal(s.sick, true);
  const cured = Sim.action(s, "medicine", noon + MIN);
  assert.equal(cured.ok, true);
  assert.equal(s.sick, false);
  assert.equal(Sim.action(s, "medicine", noon + MIN).ok, false);
});

test("morre só depois de sete dias com saúde zero", () => {
  const noon = at(12);
  const almost = hatched(noon, {
    food: 0, happy: 0, clean: 0, health: 0, poop: 3, sick: true,
    dyingMs: Sim.TIMES.DEATH_GRACE - MIN
  });
  Sim.advance(almost, noon + 2 * MIN);
  assert.equal(almost.dead, true);

  const savable = hatched(noon, {
    food: 50, happy: 50, clean: 50, health: 0,
    dyingMs: Sim.TIMES.DEATH_GRACE - MIN
  });
  Sim.advance(savable, noon + 2 * MIN);
  assert.equal(savable.dead, false);
  assert.ok(savable.health > 0);
  assert.equal(savable.dyingMs, 0);
});

test("abandono total: ainda vivo depois de alguns dias, morto bem depois", () => {
  const noon = at(12);
  const s = hatched(noon, { food: 100, happy: 100, clean: 100, health: 100 });
  Sim.advance(s, noon + 3 * DAY);
  assert.equal(s.dead, false);
  assert.equal(s.health, 0);
  Sim.advance(s, noon + 10 * DAY);
  assert.equal(s.dead, true);
});

test("ensinar brincar não passa do cooldown e não funciona doente", () => {
  const noon = at(12);
  const s = hatched(noon, { food: 100 });
  assert.equal(Sim.canPlay(s, noon).ok, true);
  const r = Sim.finishPlay(s, noon, 3);
  assert.equal(r.ok, true);
  const tooSoon = Sim.canPlay(s, noon + 5 * MIN);
  assert.equal(tooSoon.ok, false);
  assert.match(tooSoon.msg, /CANSEI/);
  assert.equal(Sim.canPlay(s, noon + Sim.TIMES.PLAY_COOLDOWN + MIN).ok, true);

  const sick = hatched(noon, { sick: true });
  assert.equal(Sim.canPlay(sick, noon).ok, false);
});

test("ação bloqueada em ovo e gera novo ovo na próxima geração", () => {
  const noon = at(12);
  const egg = Sim.createState(noon);
  assert.equal(Sim.action(egg, "feed", noon).ok, false);
  const next = Sim.newEgg(egg, noon + 1000);
  assert.equal(next.gen, 2);
  assert.equal(next.food, 70);
  assert.equal(Sim.stageAt(next, noon + 1000), "egg");
});

test("variante de adulto depende do cuidado acumulado", () => {
  const noon = at(12);
  const adultAt = noon - Sim.TIMES.EGG - Sim.TIMES.TEEN - MIN;

  const good = Sim.createState(adultAt);
  good.lastTickAt = noon;
  Object.assign(good, { food: 100, happy: 100, clean: 100, health: 100, careGood: 5000, careBad: 0 });
  Sim.advance(good, noon + MIN);
  assert.equal(Sim.stageAt(good, noon + MIN), "adult");
  assert.equal(good.adultVariant, "good");

  const bad = Sim.createState(adultAt);
  bad.lastTickAt = noon;
  Object.assign(bad, { food: 100, happy: 100, clean: 100, health: 100, careGood: 0, careBad: 5000 });
  Sim.advance(bad, noon + MIN);
  assert.equal(bad.adultVariant, "scruffy");
});

test("forma adulta acompanha o cuidado contínuo", () => {
  const noon = at(12);
  const s = aged(noon, "adult", { adultVariant: "good" });
  Sim.advance(s, noon + MIN);
  assert.equal(s.adultVariant, "good");

  s.sick = true;
  Sim.advance(s, noon + 2 * MIN);
  assert.equal(s.adultVariant, "scruffy");

  s.sick = false;
  Object.assign(s, { food: 100, happy: 100, clean: 100, health: 100 });
  Sim.advance(s, noon + 3 * MIN);
  assert.equal(s.adultVariant, "good");
});

test("normalize preenche campos faltantes e não confia em lixo", () => {
  const noon = at(12);
  const raw = { food: "abc", happy: 200, clean: -5, poop: 99, sick: 1, bornAt: noon + 10 * DAY };
  const s = Sim.normalize(raw, noon);
  assert.equal(s.bornAt, noon);
  assert.equal(s.food, 70);
  assert.equal(s.happy, 100);
  assert.equal(s.clean, 0);
  assert.equal(s.poop, 3);
  assert.equal(s.sick, true);
  assert.equal(s.gen, 1);
  assert.equal(s.v, 1);
  assert.equal(s.species, "gato");
  assert.equal(s.energy, 100);
  assert.equal(s.manualSleep, false);
  assert.equal(Sim.normalize({}, noon).energy, 100);
  assert.equal(Sim.normalize({ energy: 200 }, noon).energy, 100);
});

test("espécies: elenco de quatro, padrão Gato e save antigo vira Gato", () => {
  const noon = at(12);
  assert.deepEqual(Object.keys(Sim.SPECIES), ["pinguim", "dino", "gato", "coelho"]);
  assert.equal(Sim.createState(noon).species, "gato");
  for (const id of Object.keys(Sim.SPECIES)) {
    const s = Sim.createState(noon, id);
    assert.equal(s.species, id);
    assert.equal(Sim.speciesOf(s).name, Sim.SPECIES[id].name);
  }
  assert.equal(Sim.normalize({ species: "blob" }, noon).species, "gato");
  assert.equal(Sim.normalize({ species: "alien" }, noon).species, "gato");
  assert.equal(Sim.normalize({}, noon).species, "gato");
});

test("comida: cada espécie tem seu multiplicador", () => {
  const noon = at(12);
  const expected = { gato: 0.85, coelho: 1, pinguim: 1.15, dino: 1.3 };
  for (const [id, mult] of Object.entries(expected)) {
    const s = hatched(noon, { food: 100 }, id);
    Sim.advance(s, noon + HOUR);
    const drop = 100 - s.food;
    const ageCare = Sim.STAGE_CARE.baby.foodDecay;
    assert.ok(Math.abs(drop - 4.5 * mult * ageCare) < 0.02, id + " drop=" + drop);
  }
});

test("dino demora mais para ficar doente por fome", () => {
  const noon = at(12);
  const base = hatched(noon, { food: 0, happy: 50, clean: 100 }, TEST_SPECIES);
  const dino = hatched(noon, { food: 0, happy: 50, clean: 100 }, "dino");
  Sim.advance(base, noon + 4 * HOUR);
  Sim.advance(dino, noon + 4 * HOUR);
  assert.equal(base.sick, true);
  assert.equal(dino.sick, false);
  Sim.advance(dino, noon + 6 * HOUR);
  assert.equal(dino.sick, true);
});

test("brincar: cada espécie rende uma felicidade diferente", () => {
  const noon = at(12);
  const gain = (id) => {
    const s = hatched(noon, { happy: 50 }, id);
    Sim.finishPlay(s, noon, 3);
    return s.happy - 50;
  };
  assert.equal(gain("gato"), 11);
  assert.equal(gain("dino"), 12);
  assert.equal(gain("pinguim"), 14);
  assert.equal(gain("coelho"), 15);
});

test("brincar sem acerto não rende felicidade", () => {
  const noon = at(12);
  const s = hatched(noon, { happy: 50 }, "coelho");
  const r = Sim.finishPlay(s, noon, 0);
  assert.equal(r.ok, true);
  assert.equal(r.gain, 0);
  assert.equal(s.happy, 50);
});

test("coelho: a felicidade cai 20% mais rápido", () => {
  const noon = at(12);
  const coelho = hatched(noon, { happy: 100, food: 100, clean: 100 }, "coelho");
  const dino = hatched(noon, { happy: 100, food: 100, clean: 100 }, "dino");
  Sim.advance(coelho, noon + HOUR);
  Sim.advance(dino, noon + HOUR);
  const dropCoelho = 100 - coelho.happy;
  const dropDino = 100 - dino.happy;
  assert.ok(Math.abs(dropCoelho - dropDino * 1.2) < 0.02, "coelho=" + dropCoelho + " dino=" + dropDino);
});

test("novo ovo pode trocar a espécie mantendo a geração", () => {
  const noon = at(12);
  const old = hatched(noon, {}, "dino");
  old.gen = 4;
  const fresh = Sim.newEgg(old, noon + 1000, "pinguim");
  assert.equal(fresh.species, "pinguim");
  assert.equal(fresh.gen, 5);
  assert.equal(Sim.stageAt(fresh, noon + 1000), "egg");
  assert.equal(Sim.newEgg(old, noon + 1000).species, "dino");
});
