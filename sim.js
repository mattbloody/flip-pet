/* Núcleo do jogo: estado + passagem do tempo. Sem DOM, roda também no Node.
 *
 * Ideia central: o bicho não depende do processo estar vivo. O estado guarda o
 * último instante simulado; toda abertura aplica o tempo decorrido em blocos
 * de até um minuto. Recarregar a página não perde nada.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Sim = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  const TIMES = {
    EGG: 3 * MIN,
    BABY: 6 * HOUR,        // depois de chocar
    CHILD: 24 * HOUR,
    TEEN: 72 * HOUR,
    DEATH_GRACE: 7 * DAY,  // tempo com saúde zero antes de morrer
    PLAY_COOLDOWN: 15 * MIN,
    MAX_CATCHUP: 30 * DAY
  };

  const SLEEP_FROM = 22;
  const SLEEP_TO = 6;
  const POOP_EVERY_MIN = 240;
  const SICK_HUNGRY_MIN = 240;
  const SICK_DIRTY_MIN = 180;
  const CHUNK_MS = MIN;
  const MAX_POOP = 3;
  const STAGE_CARE = {
    baby: { foodDecay: 1.05, happyDecay: 0.90, energyDrain: 0.85, sleepRecover: 1.20 },
    child: { foodDecay: 1, happyDecay: 1, energyDrain: 1, sleepRecover: 1 },
    teen: { foodDecay: 1.05, happyDecay: 1.10, energyDrain: 1.10, sleepRecover: 0.95 },
    adult: { foodDecay: 1.15, happyDecay: 1.20, energyDrain: 1.30, sleepRecover: 0.85 }
  };
  const ENERGY_RULES = {
    MAX: 100,
    LOW: 20,
    PLAY_COST: 10,
    AWAKE_DRAIN: 2.5,
    SLEEP_RECOVER: 8
  };

  const SPECIES = {
    pinguim: {
      id: "pinguim",
      name: "Pinguim",
      trait: "Festeiro: brincar rende +20%, mas come 15% mais rápido.",
      spritePrefix: "pinguim_",
      foodDecay: 1.15,
      sickHungryMin: SICK_HUNGRY_MIN,
      sickDirtyMin: SICK_DIRTY_MIN,
      playBoost: 1.2,
      happyDecay: 1
    },
    dino: {
      id: "dino",
      name: "Dino",
      trait: "Esfomeado e casca grossa: come 30% mais rápido e demora 50% mais para ficar doente.",
      spritePrefix: "dino_",
      foodDecay: 1.3,
      sickHungryMin: 360,
      sickDirtyMin: 270,
      playBoost: 1,
      happyDecay: 1
    },
    gato: {
      id: "gato",
      name: "Gato",
      trait: "Arredio: come 15% mais devagar, mas brincar rende 10% menos.",
      spritePrefix: "gato_",
      foodDecay: 0.85,
      sickHungryMin: SICK_HUNGRY_MIN,
      sickDirtyMin: SICK_DIRTY_MIN,
      playBoost: 0.9,
      happyDecay: 1
    },
    coelho: {
      id: "coelho",
      name: "Coelho",
      trait: "Agitado: a felicidade cai 20% mais rápido, mas brincar rende 25% mais.",
      spritePrefix: "coelho_",
      foodDecay: 1,
      sickHungryMin: SICK_HUNGRY_MIN,
      sickDirtyMin: SICK_DIRTY_MIN,
      playBoost: 1.25,
      happyDecay: 1.2
    }
  };
  // O Bichinho saiu do elenco; saves antigos (species "blob" ou ausente) viram Gato.
  const DEFAULT_SPECIES = "gato";

  function speciesOf(state) {
    return SPECIES[state && state.species] || SPECIES[DEFAULT_SPECIES];
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function finite(v, fallback) {
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
  }

  function createState(now, species) {
    const id = SPECIES[species] ? species : DEFAULT_SPECIES;
    return {
      v: 1,
      species: id,
      bornAt: now,
      lastTickAt: now,
      gen: 1,
      food: 70,
      happy: 70,
      energy: ENERGY_RULES.MAX,
      clean: 100,
      health: 100,
      poop: 0,
      poopTimerMin: 0,
      sick: false,
      manualSleep: false,
      hungryMin: 0,
      dirtyMin: 0,
      careGood: 0,
      careBad: 0,
      dyingMs: 0,
      dead: false,
      deadAt: null,
      wakeUntil: 0,
      lastPlayAt: 0,
      lastMealAt: 0,
      adultVariant: null
    };
  }

  function normalize(raw, now) {
    const base = createState(now);
    if (!raw || typeof raw !== "object") return base;

    const s = Object.assign({}, base, raw);
    s.v = 1;
    s.species = SPECIES[raw.species] ? raw.species : DEFAULT_SPECIES;
    s.bornAt = finite(s.bornAt, now);
    if (s.bornAt > now + MIN) s.bornAt = now;
    s.lastTickAt = finite(s.lastTickAt, now);
    if (s.lastTickAt > now) s.lastTickAt = now;
    s.food = clamp(finite(s.food, base.food), 0, 100);
    s.happy = clamp(finite(s.happy, base.happy), 0, 100);
    s.energy = clamp(finite(s.energy, base.energy), 0, ENERGY_RULES.MAX);
    s.clean = clamp(finite(s.clean, base.clean), 0, 100);
    s.health = clamp(finite(s.health, base.health), 0, 100);
    s.poop = clamp(Math.floor(finite(s.poop, 0)), 0, MAX_POOP);
    s.poopTimerMin = clamp(finite(s.poopTimerMin, 0), 0, POOP_EVERY_MIN);
    s.sick = !!s.sick;
    s.manualSleep = !!s.manualSleep;
    s.hungryMin = Math.max(0, finite(s.hungryMin, 0));
    s.dirtyMin = Math.max(0, finite(s.dirtyMin, 0));
    s.careGood = Math.max(0, finite(s.careGood, 0));
    s.careBad = Math.max(0, finite(s.careBad, 0));
    s.dyingMs = Math.max(0, finite(s.dyingMs, 0));
    s.dead = !!s.dead;
    s.deadAt = finite(s.deadAt, null);
    s.wakeUntil = finite(s.wakeUntil, 0);
    s.lastPlayAt = finite(s.lastPlayAt, 0);
    s.lastMealAt = finite(s.lastMealAt, 0);
    s.gen = Math.max(1, Math.floor(finite(s.gen, 1)));
    s.adultVariant = s.adultVariant === "scruffy" ? "scruffy" : s.adultVariant === "good" ? "good" : null;
    return s;
  }

  function isNight(t) {
    const h = new Date(t).getHours();
    return h >= SLEEP_FROM || h < SLEEP_TO;
  }

  function nextMorning(t) {
    const d = new Date(t);
    d.setHours(SLEEP_TO, 0, 0, 0);
    if (d.getTime() <= t) d.setDate(d.getDate() + 1);
    return d.getTime();
  }

  function ageSinceHatch(state, now) {
    return now - state.bornAt - TIMES.EGG;
  }

  function stageAt(state, now) {
    if (state.dead) return "dead";
    const age = ageSinceHatch(state, now);
    if (age < 0) return "egg";
    if (age < TIMES.BABY) return "baby";
    if (age < TIMES.CHILD) return "child";
    if (age < TIMES.TEEN) return "teen";
    return "adult";
  }

  function isSleeping(state, t) {
    if (!state || state.dead || t < state.bornAt + TIMES.EGG) return false;
    return !!state.manualSleep || (isNight(t) && !(state.wakeUntil > t));
  }

  function careVariant(state) {
    const total = state.careGood + state.careBad;
    if (total <= 0) return "good";
    return state.careGood >= total * 0.6 ? "good" : "scruffy";
  }

  function isGoodCare(state) {
    return !state.sick && state.food > 30 && state.happy > 30 &&
      state.clean > 30 && state.health > 30;
  }

  function isBadCare(state) {
    return !!state.sick || state.food < 10 || state.happy < 10 ||
      state.clean < 10 || state.health < 10;
  }

  function step(state, t, dtMs) {
    const mid = t + dtMs / 2;
    const sleeping = isSleeping(state, mid);
    const dtH = dtMs / HOUR;
    const dtMin = dtMs / MIN;
    const sleepFactor = sleeping ? 0.18 : 1;
    const sp = speciesOf(state);
    const care = STAGE_CARE[stageAt(state, mid)] || STAGE_CARE.child;

    const foodRate = 4.5 * sp.foodDecay * care.foodDecay * sleepFactor;
    let happyRate = 3 * sleepFactor;
    if (state.food < 30) happyRate += 2;
    if (state.poop > 0) happyRate += 1.5;
    if (state.sick) happyRate += 1;
    happyRate *= sp.happyDecay * care.happyDecay;

    const cleanRate = (sleeping ? 0.5 : 2) + state.poop * 1.5;

    let healthRate = 0;
    if (state.food <= 0) healthRate -= 2;
    else if (state.food < 5) healthRate -= 0.5;
    if (state.clean <= 0) healthRate -= 0.5;
    if (state.sick) healthRate -= 1.5;
    if (!state.sick && state.food > 20 && state.clean > 20 && state.happy > 20 &&
        state.energy > ENERGY_RULES.LOW) {
      healthRate += 1;
    }

    state.food = clamp(state.food - foodRate * dtH, 0, 100);
    state.happy = clamp(state.happy - happyRate * dtH, 0, 100);
    if (sleeping) {
      state.energy = clamp(state.energy + ENERGY_RULES.SLEEP_RECOVER * care.sleepRecover * dtH,
        0, ENERGY_RULES.MAX);
    } else {
      state.energy = clamp(state.energy - ENERGY_RULES.AWAKE_DRAIN * care.energyDrain * dtH,
        0, ENERGY_RULES.MAX);
    }
    if (state.manualSleep && state.energy >= ENERGY_RULES.MAX) state.manualSleep = false;
    state.clean = clamp(state.clean - cleanRate * dtH, 0, 100);
    state.health = clamp(state.health + healthRate * dtH, 0, 100);

    if (state.food < 5) state.hungryMin += dtMin;
    else state.hungryMin = 0;
    if (state.poop > 0 && state.clean < 10) state.dirtyMin += dtMin;
    else state.dirtyMin = 0;
    if (!state.sick && (state.hungryMin >= sp.sickHungryMin || state.dirtyMin >= sp.sickDirtyMin)) {
      state.sick = true;
    }

    if (!sleeping) {
      state.poopTimerMin += dtMin;
      if (state.poopTimerMin >= POOP_EVERY_MIN) {
        if (state.poop < MAX_POOP) state.poop += 1;
        state.poopTimerMin = 0;
      }
    }

    const good = isGoodCare(state);
    const bad = isBadCare(state);
    if (good) state.careGood += dtMin;
    else if (bad) state.careBad += dtMin;

    if (state.health <= 0) {
      state.health = 0;
      state.dyingMs += dtMs;
      if (state.dyingMs >= TIMES.DEATH_GRACE) {
        state.dead = true;
        state.deadAt = t + dtMs;
      }
    } else if (state.dyingMs) {
      state.dyingMs = 0;
    }
  }

  function advance(state, now) {
    if (!state || !Number.isFinite(now)) return state;
    if (!Number.isFinite(state.lastTickAt)) state.lastTickAt = now;
    if (!Number.isFinite(state.bornAt)) state.bornAt = now;

    if (now <= state.lastTickAt) {
      if (now < state.lastTickAt) state.lastTickAt = now;
      return state;
    }
    if (state.dead) {
      state.lastTickAt = now;
      return state;
    }

    let t = state.lastTickAt;
    const capEnd = t + TIMES.MAX_CATCHUP;
    const end = Math.min(now, capEnd);
    const hatchAt = state.bornAt + TIMES.EGG;

    while (t < end && !state.dead) {
      if (t < hatchAt) {
        t = Math.min(end, hatchAt);
        continue;
      }
      const next = Math.min(end, t + CHUNK_MS);
      step(state, t, next - t);
      t = next;
    }

    state.lastTickAt = now;
    if (!state.dead) {
      const stage = stageAt(state, now);
      if (stage === "adult") {
        if (!state.adultVariant) {
          state.adultVariant = careVariant(state);
        } else if (isBadCare(state)) {
          state.adultVariant = "scruffy";
        } else if (isGoodCare(state)) {
          state.adultVariant = "good";
        }
      }
    }
    return state;
  }

  function wakeForAction(state, now) {
    if (isSleeping(state, now)) {
      state.manualSleep = false;
      if (isNight(now)) state.wakeUntil = nextMorning(now);
    }
  }

  function action(state, name, now) {
    if (!state || !Number.isFinite(now)) return { ok: false, msg: "..." };
    advance(state, now);
    const stage = stageAt(state, now);
    if (stage === "dead") return { ok: false, msg: "..." };
    if (stage === "egg") return { ok: false, msg: "TÁ CHOCANDO..." };

    switch (name) {
      case "sleep": {
        if (isSleeping(state, now)) {
          wakeForAction(state, now);
          return { ok: true, msg: "ACORDEI!" };
        }
        if (state.energy >= ENERGY_RULES.MAX) return { ok: false, msg: "NÃO TÔ COM SONO" };
        state.manualSleep = true;
        state.wakeUntil = 0;
        return { ok: true, msg: "Zzz..." };
      }
      case "feed": {
        if (state.food >= 95) return { ok: false, msg: "TÔ CHEIO!" };
        wakeForAction(state, now);
        state.food = Math.min(100, state.food + 25);
        state.happy = Math.min(100, state.happy + 1);
        state.poopTimerMin = Math.min(POOP_EVERY_MIN, state.poopTimerMin + 45);
        state.lastMealAt = now;
        return { ok: true, msg: "NHAM NHAM!" };
      }
      case "clean": {
        if (state.poop === 0 && state.clean >= 95) return { ok: false, msg: "JÁ TÔ LIMPINHO" };
        wakeForAction(state, now);
        state.poop = 0;
        state.clean = Math.min(100, state.clean + 60);
        state.dirtyMin = 0;
        return { ok: true, msg: "LIMPO!" };
      }
      case "medicine": {
        if (!state.sick) return { ok: false, msg: "NÃO PRECISO" };
        wakeForAction(state, now);
        state.sick = false;
        state.health = Math.min(100, state.health + 10);
        state.hungryMin = 0;
        state.dirtyMin = 0;
        return { ok: true, msg: "SAREEI!" };
      }
      default:
        return { ok: false, msg: "..." };
    }
  }

  function canPlay(state, now) {
    if (!state || !Number.isFinite(now)) return { ok: false, msg: "..." };
    advance(state, now);
    const stage = stageAt(state, now);
    if (stage === "dead") return { ok: false, msg: "..." };
    if (stage === "egg") return { ok: false, msg: "TÁ CHOCANDO..." };
    if (state.sick) return { ok: false, msg: "TÔ DOENTE..." };
    if (state.health <= 0) return { ok: false, msg: "TÔ FRACO..." };
    if (state.energy < ENERGY_RULES.LOW) return { ok: false, msg: "SEM ENERGIA..." };
    if (now - state.lastPlayAt < TIMES.PLAY_COOLDOWN) {
      const minutes = Math.ceil((TIMES.PLAY_COOLDOWN - (now - state.lastPlayAt)) / MIN);
      return { ok: false, msg: "CANSEI... " + minutes + "m" };
    }
    wakeForAction(state, now);
    return { ok: true, msg: "TOQUE NO CORAÇÃO!" };
  }

  function finishPlay(state, now, score) {
    if (!state || !Number.isFinite(now)) return { ok: false, msg: "..." };
    advance(state, now);
    const stage = stageAt(state, now);
    if (stage === "dead" || stage === "egg") return { ok: false, msg: "..." };
    wakeForAction(state, now);
    const hits = Math.max(0, Math.floor(finite(score, 0)));
    const sp = speciesOf(state);
    const before = state.happy;
    const gain = Math.min(30, Math.round(hits * 4 * sp.playBoost));
    state.happy = Math.min(100, state.happy + gain);
    state.energy = Math.max(0, state.energy - ENERGY_RULES.PLAY_COST);
    state.lastPlayAt = now;
    return { ok: true, msg: hits > 0 ? "DIVERTIDO!" : "QUASE...", gain: Math.round(state.happy - before) };
  }

  function newEgg(state, now, species) {
    const gen = state && Number.isFinite(state.gen) ? state.gen + 1 : 1;
    const id = species && SPECIES[species] ? species : (state ? speciesOf(state).id : DEFAULT_SPECIES);
    const fresh = createState(now, id);
    fresh.gen = gen;
    return fresh;
  }

  function warp(state, deltaMs) {
    if (!state || state.dead || !(deltaMs > 0)) return state;
    const now = Date.now();
    state.bornAt -= deltaMs;
    state.lastTickAt -= deltaMs;
    advance(state, now);
    return state;
  }

  return {
    MIN, HOUR, DAY, TIMES, SLEEP_FROM, SLEEP_TO,
    POOP_EVERY_MIN, SICK_HUNGRY_MIN, SICK_DIRTY_MIN, MAX_POOP,
    STAGE_CARE, ENERGY_RULES,
    SPECIES, speciesOf, createState, normalize, advance, action, canPlay, finishPlay, warp, newEgg,
    stageAt, isNight, isSleeping, nextMorning, careVariant, ageSinceHatch, clamp
  };
});
