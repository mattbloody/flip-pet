(() => {
  "use strict";

  const Sim = window.Sim;
  const Sprites = window.Sprites;
  const $ = (id) => document.getElementById(id);

  if (!Sim || !Sprites) {
    const b = $("bubble");
    if (b) {
      b.textContent = "ERRO AO CARREGAR";
      b.classList.remove("hidden");
    }
    return;
  }

  const INK = "#1d2a12";
  const LCD = "#b8c28f";
  const BUTTON_INK = "#d9e3b7";
  const CW = 160;
  const CH = 120;
  const GROUND = 112;
  const PET_SCALE = 3;
  const ICON_SCALE = 2;
  const HEART_SCALE = 3;
  const MINI_MS = 10000;
  // 8 corações por rodada, cada um some em 1,2 s; zero acerto não rende felicidade.
  const MINI_HEARTS = 8;
  const MINI_HEART_MS = 1200;
  const FX_MS = { eat: 900, clean: 800, medicine: 700, cheer: 700, hatch: 900 };
  const FOOD_ICON = { pinguim: "food_pinguim", dino: "food_dino", gato: "food_gato", coelho: "food_coelho" };
  const SAVE_KEY = "flipPet.save.v1";
  const LOADS_KEY = "flipPet.loads.v1";
  const COOKIE_KEY = "flipPetSave";
  const STAGE_LABEL = {
    egg: "OVO", baby: "BEBÊ", child: "CRIANÇA",
    teen: "JOVEM", adult: "ADULTO", dead: "SAUDADE"
  };
  const STAGE_MSG = {
    baby: "OI!", child: "CRESCI!", teen: "TÔ GRANDE!",
    adult: "SOU ADULTO!", dead: ""
  };
  const CRIES = { pinguim: "PIU", dino: "GRR", gato: "MIAU", coelho: "NHAC" };
  const requestFrame = window.requestAnimationFrame
    ? window.requestAnimationFrame.bind(window)
    : (fn) => window.setTimeout(() => fn(Date.now()), 33);

  function stageMessage(stage) {
    const msg = STAGE_MSG[stage] || "";
    const cry = CRIES[Sim.speciesOf(state).id];
    return msg && cry ? cry + "! " + msg : msg;
  }

  function eggMessage(speciesId) {
    const sp = Sim.SPECIES[speciesId];
    return sp ? "UM OVO DE " + sp.name.toUpperCase() + " APARECEU!" : "UM OVO APARECEU!";
  }

  let storageOk = false;
  let cookieOk = false;
  let loadSource = "novo";
  let noMemoryWarned = false;
  let state = null;
  let loadsMeta = { count: 0, first: null, history: [] };
  let awayMs = 0;
  let firstRun = true;
  let corruptSave = false;
  let savedAt = 0;
  let mini = null;
  let fx = null;
  let fxFrame = 0;
  let picker = null;
  let animFrame = 0;
  let blinkNow = false;
  let last = { stage: "", sick: false, dead: false, sleeping: false };
  let statusTaps = [];
  let messageTimer = null;

  const screen = $("screen");
  const ctx = screen ? screen.getContext("2d") : null;
  if (ctx) ctx.imageSmoothingEnabled = false;

  const ART = { creatures: {}, icons: {} };

  // ---------- armazenamento ----------

  function testStorage() {
    try {
      const key = "__flipPetTest";
      localStorage.setItem(key, "1");
      localStorage.removeItem(key);
      return true;
    } catch (_) {
      return false;
    }
  }

  function testCookies() {
    try {
      const suffix = "; Path=/; Max-Age=30; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "");
      document.cookie = "__flipPetTest=1" + suffix;
      const ok = document.cookie.includes("__flipPetTest=1");
      document.cookie = "__flipPetTest=; Path=/; Max-Age=0; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "");
      return ok;
    } catch (_) {
      return false;
    }
  }

  function readCookieRaw() {
    try {
      const parts = document.cookie ? document.cookie.split("; ") : [];
      for (const part of parts) {
        const eq = part.indexOf("=");
        if (eq < 0) continue;
        if (part.slice(0, eq) === COOKIE_KEY) return part.slice(eq + 1);
      }
    } catch (_) {}
    return null;
  }

  function writeCookie() {
    if (!cookieOk) return false;
    try {
      const value = encodeURIComponent(JSON.stringify(state));
      const attrs = "; Path=/; Max-Age=31536000; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "");
      document.cookie = COOKIE_KEY + "=" + value + attrs;
      return readCookieRaw() === value;
    } catch (_) {
      cookieOk = false;
      return false;
    }
  }

  function parseState(text) {
    if (!text) return null;
    try {
      const raw = JSON.parse(text);
      return raw && typeof raw === "object" ? raw : null;
    } catch (_) {
      return null;
    }
  }

  function readLoads() {
    const meta = { count: 0, first: null, history: [] };
    if (!storageOk) return meta;
    try {
      const raw = JSON.parse(localStorage.getItem(LOADS_KEY) || "null");
      if (raw && typeof raw === "object") {
        meta.count = Math.max(0, Math.floor(Number(raw.count) || 0));
        meta.first = Number.isFinite(Number(raw.first)) ? Number(raw.first) : null;
        if (Array.isArray(raw.history)) {
          meta.history = raw.history.filter((v) => Number.isFinite(Number(v))).map(Number).slice(-30);
        }
      }
    } catch (_) {}
    return meta;
  }

  function recordLoad(now) {
    const meta = readLoads();
    meta.count += 1;
    if (!meta.first) meta.first = now;
    meta.history.push(now);
    if (meta.history.length > 30) meta.history = meta.history.slice(-30);
    if (storageOk) {
      try {
        localStorage.setItem(LOADS_KEY, JSON.stringify(meta));
      } catch (_) {
        storageOk = false;
      }
    }
    return meta;
  }

  function saveNow() {
    if (picker) return;
    savedAt = Date.now();
    let wrote = false;
    if (storageOk) {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(state));
        wrote = true;
      } catch (_) {
        storageOk = false;
      }
    }
    if (cookieOk && writeCookie()) wrote = true;
    if (!wrote && !noMemoryWarned) {
      noMemoryWarned = true;
      showMessage("SEM MEMÓRIA!", false);
    }
  }

  function persistOnly() {
    if (picker) return;
    Sim.advance(state, Date.now());
    saveNow();
  }

  function loadStateAt(now) {
    const out = {
      state: Sim.createState(now),
      awayMs: 0,
      first: true,
      corrupt: false
    };
    let fromLocal = null;
    let fromCookie = null;
    let localHadText = false;
    if (storageOk) {
      try {
        const text = localStorage.getItem(SAVE_KEY);
        if (text) {
          localHadText = true;
          fromLocal = parseState(text);
        }
      } catch (_) {}
    }
    try {
      const encoded = readCookieRaw();
      if (encoded) fromCookie = parseState(decodeURIComponent(encoded));
    } catch (_) {}

    let raw = fromLocal || fromCookie;
    if (fromLocal && fromCookie) {
      raw = (Number(fromCookie.lastTickAt) || 0) > (Number(fromLocal.lastTickAt) || 0) ? fromCookie : fromLocal;
    }
    if (!raw) {
      if (localHadText) out.corrupt = true;
      return out;
    }
    out.state = Sim.normalize(raw, now);
    out.awayMs = Math.max(0, now - out.state.lastTickAt);
    out.first = false;
    out.corrupt = false;
    out.source = raw === fromCookie && fromCookie ? "cookie" : "local";
    Sim.advance(out.state, now);
    return out;
  }

  // ---------- sprites ----------

  function canvasFor(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function compileMap(rows, drawEyes, color) {
    const h = rows.length;
    const w = rows.reduce((m, row) => Math.max(m, row.length), 0);
    const c = canvasFor(w, h);
    const g = c.getContext("2d");
    g.fillStyle = color || INK;
    let maxY = -1;
    for (let y = 0; y < h; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === "#" || (drawEyes !== false && ch === "E")) {
          g.fillRect(x, y, 1, 1);
          if (y > maxY) maxY = y;
        }
      }
    }
    return { img: c, w, h, maxY };
  }

  function eyeGroups(rows) {
    const cells = new Set();
    for (let y = 0; y < rows.length; y++) {
      for (let x = 0; x < rows[y].length; x++) {
        if (rows[y][x] === "E") cells.add(x + "," + y);
      }
    }
    const seen = new Set();
    const groups = [];
    for (const key of cells) {
      if (seen.has(key)) continue;
      const stack = [key];
      seen.add(key);
      const group = [];
      while (stack.length) {
        const cur = stack.pop();
        const [x, y] = cur.split(",").map(Number);
        group.push([x, y]);
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const next = (x + dx) + "," + (y + dy);
          if (cells.has(next) && !seen.has(next)) {
            seen.add(next);
            stack.push(next);
          }
        }
      }
      groups.push(group);
    }
    return groups;
  }

  function compileBlink(rows) {
    const h = rows.length;
    const w = rows.reduce((m, row) => Math.max(m, row.length), 0);
    const c = canvasFor(w, h);
    const g = c.getContext("2d");
    g.fillStyle = INK;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < rows[y].length; x++) {
        if (rows[y][x] === "#") g.fillRect(x, y, 1, 1);
      }
    }
    for (const group of eyeGroups(rows)) {
      let x0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const [x, y] of group) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
      g.fillRect(x0, y1, x1 - x0 + 1, 1);
    }
    return { img: c, w, h };
  }

  function compileCreature(rows) {
    const normal = compileMap(rows, true);
    const blink = compileBlink(rows);
    return {
      normal: normal.img, blink: blink.img,
      w: normal.w, h: normal.h, maxY: normal.maxY
    };
  }

  function compileHalo(rows) {
    const h = rows.length;
    const w = rows.reduce((m, row) => Math.max(m, row.length), 0);
    const c = canvasFor(w, h);
    const g = c.getContext("2d");
    g.fillStyle = LCD;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < rows[y].length; x++) {
        if (rows[y][x] === "#" || rows[y][x] === "E") g.fillRect(x, y, 1, 1);
      }
    }
    return { img: c, w, h };
  }

  function buildArt() {
    for (const [name, rows] of Object.entries(Sprites.creatures)) {
      ART.creatures[name] = compileCreature(rows);
    }
    for (const [name, rows] of Object.entries(Sprites.icons)) {
      ART.icons[name] = compileMap(rows, false);
    }
    ART.icons.heartHalo = compileHalo(Sprites.icons.heart);
  }

  // ---------- DOM / desenho ----------

  function buildMeters() {
    for (const statEl of document.querySelectorAll(".stat")) {
      const meter = statEl.querySelector(".meter");
      if (!meter) continue;
      for (let i = 0; i < 10; i++) meter.appendChild(document.createElement("i"));
    }
  }

  function buildButtonIcons() {
    for (const canvas of document.querySelectorAll("#actions canvas.btn-icon")) {
      const rows = Sprites.icons[canvas.dataset.icon];
      if (!rows) continue;
      const icon = compileMap(rows, false, BUTTON_INK);
      const g = canvas.getContext("2d");
      if (!g) continue;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.imageSmoothingEnabled = false;
      const scale = 4;
      const w = icon.w * scale;
      const h = icon.h * scale;
      g.drawImage(icon.img, 0, 0, icon.w, icon.h,
        Math.round((canvas.width - w) / 2), Math.round((canvas.height - h) / 2), w, h);
    }
  }

  function fitCanvas() {
    const scene = $("scene");
    if (!scene || !screen) return;
    const w = scene.clientWidth;
    const h = scene.clientHeight;
    if (w < 2 || h < 2) return;
    const scale = Math.min(w / CW, h / CH);
    screen.style.width = Math.max(1, Math.floor(CW * scale)) + "px";
    screen.style.height = Math.max(1, Math.floor(CH * scale)) + "px";
  }

  function startFx(type) {
    const duration = FX_MS[type];
    if (!duration) return;
    fx = { type, startedAt: Date.now(), duration };
    if (!fxFrame) fxFrame = requestFrame(stepFx);
  }

  function stepFx() {
    fxFrame = 0;
    if (!fx) return;
    if (Date.now() - fx.startedAt >= fx.duration) {
      fx = null;
      drawScene(Date.now());
      return;
    }
    drawScene(Date.now());
    fxFrame = requestFrame(stepFx);
  }

  function drawActionFx(activeFx, age, box, species) {
    if (!ctx) return;
    const p = Math.max(0, Math.min(1, age / activeFx.duration));
    const sparkle = ART.icons.sparkle;

    if (activeFx.type === "eat") {
      const icon = ART.icons[FOOD_ICON[species.id] || "food_gato"];
      if (icon) {
        const scale = 3;
        const w = icon.w * scale;
        const h = icon.h * scale;
        const mouthY = box.y + box.h * 0.56;
        const t = Math.min(1, p / 0.55);
        const fromX = CW + 2;
        const toX = box.x + box.w + 4;
        const x = fromX + (toX - fromX) * (1 - (1 - t) * (1 - t));
        const y = mouthY - h / 2 + Math.round(Math.sin(p * Math.PI * 5) * 2);
        if (p < 0.62) ctx.drawImage(icon.img, Math.round(x), Math.round(y), w, h);
      }
      if (p > 0.5) {
        ctx.fillStyle = INK;
        const cx = Math.round(box.x + box.w / 2);
        const cy = Math.round(box.y + box.h * 0.62);
        const drop = Math.round((p - 0.5) * 16);
        ctx.fillRect(cx - 8, cy + drop, 2, 2);
        ctx.fillRect(cx + 2, cy - 2 + drop, 1, 1);
        ctx.fillRect(cx + 8, cy + drop, 1, 1);
      }
    } else if (activeFx.type === "clean") {
      const broom = ART.icons.broom;
      if (broom) {
        const w = broom.w * 2;
        const h = broom.h * 2;
        const t = Math.min(1, p / 0.72);
        const x = -w + (CW + w * 2) * t;
        if (p < 0.8) {
          ctx.drawImage(broom.img, Math.round(x), GROUND - h + 2, w, h);
        }
      }
      if (sparkle && p > 0.2) {
        const t = Math.min(1, (p - 0.2) / 0.55);
        const spots = [
          [box.x - 8, box.y + 10],
          [box.x + box.w + 2, box.y + 4],
          [box.x + box.w - 12, box.y + 34]
        ];
        for (let i = 0; i < spots.length; i++) {
          if (t > i * 0.2) {
            const [x, y] = spots[i];
            ctx.drawImage(sparkle.img, x, Math.round(y - t * 8), sparkle.w * 2, sparkle.h * 2);
          }
        }
      }
    } else if (activeFx.type === "medicine") {
      if (sparkle) {
        const scale = 2;
        const w = sparkle.w * scale;
        const h = sparkle.h * scale;
        if (p < 0.55) {
          const t = Math.min(1, p / 0.5);
          const fromX = CW - 2;
          const toX = box.x + box.w * 0.65;
          const x = fromX + (toX - fromX) * (1 - (1 - t) * (1 - t));
          const y = box.y + box.h * 0.22 - h / 2;
          ctx.drawImage(sparkle.img, Math.round(x), Math.round(y), w, h);
        }
        if (p > 0.3) {
          const t = Math.min(1, (p - 0.3) / 0.5);
          const spots = [
            [box.x - 6, box.y + 14],
            [box.x + box.w, box.y + 26],
            [box.x + box.w - 20, box.y + 4]
          ];
          for (let i = 0; i < spots.length; i++) {
            if (t > i * 0.2) {
              const [x, y] = spots[i];
              ctx.drawImage(sparkle.img, x, Math.round(y - t * 6), w, h);
            }
          }
        }
      }
    } else if (activeFx.type === "cheer") {
      const heart = ART.icons.heart;
      if (heart) {
        const w = heart.w * 2;
        const h = heart.h * 2;
        const rise = Math.round(p * 16);
        const spots = [
          [box.x - 2, box.y - 2],
          [box.x + box.w - w + 4, box.y + 8]
        ];
        for (const [x, y] of spots) ctx.drawImage(heart.img, x, y - rise, w, h);
      }
      if (sparkle && p > 0.15) {
        const t = Math.min(1, (p - 0.15) / 0.4);
        const spots = [
          [box.x - 8, box.y + 38],
          [box.x + box.w + 2, box.y + 24]
        ];
        for (const [x, y] of spots) {
          ctx.drawImage(sparkle.img, x, Math.round(y - t * 8), sparkle.w * 2, sparkle.h * 2);
        }
      }
    } else if (activeFx.type === "hatch") {
      ctx.fillStyle = INK;
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h * 0.55;
      if (p < 0.72) {
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          for (let d = 0; d < 6; d += 2) {
            const r = 34 + p * 16 + d;
            const x = Math.round(cx + Math.cos(a) * r);
            const y = Math.round(cy + Math.sin(a) * r * 0.6);
            ctx.fillRect(x, y, 2, 2);
          }
        }
      }
      if (sparkle && p > 0.1) {
        const rise = Math.round(p * 14);
        const spots = [
          [box.x - 8, box.y + 18],
          [box.x + box.w - 2, box.y + 8],
          [box.x + box.w / 2 - 5, box.y - 6]
        ];
        for (let i = 0; i < spots.length; i++) {
          if (p > 0.1 + i * 0.1) {
            const [x, y] = spots[i];
            ctx.drawImage(sparkle.img, x, y - rise, sparkle.w * 2, sparkle.h * 2);
          }
        }
      }
    }
  }

  function drawScene(now) {
    if (!ctx) return;
    ctx.clearRect(0, 0, CW, CH);
    ctx.imageSmoothingEnabled = false;

    const stage = Sim.stageAt(state, now);
    const sleeping = Sim.isSleeping(state, now);
    const species = Sim.speciesOf(state);
    const prefix = species.spritePrefix || "";
    const petKey = stage === "dead"
      ? "tombstone"
      : stage === "egg"
        ? prefix + (now - state.bornAt >= Sim.TIMES.EGG - 60000 ? "egg_cracked" : "egg")
        : stage === "adult"
          ? prefix + (state.adultVariant === "scruffy" ? "adult_scruffy" : "adult_good")
          : prefix + stage;
    const pet = ART.creatures[petKey];
    const activeFx = fx && stage !== "dead" && stage !== "egg" && !mini ? fx : null;
    const fxAge = activeFx ? Math.max(0, Date.now() - activeFx.startedAt) : 0;
    let petBox = null;

    // céu / lua / sol (escondidos durante o brincar para não brigar com o HUD)
    if (!mini) {
      // 6h–18h: sol; 18h–6h: lua. Os dois percorrem o mesmo arco conforme a hora.
      const date = new Date(now);
      const hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
      const skyNight = hour >= 18 || hour < 6;
      const sky = skyNight ? ART.icons.moon : ART.icons.sun;
      if (sky) {
        const progress = skyNight
          ? (hour >= 18 ? hour - 18 : hour + 6) / 12
          : (hour - 6) / 12;
        const x = Math.round(10 + (CW - 20 - sky.w) * progress);
        const y = Math.round(22 - Math.sin(progress * Math.PI) * 18);
        ctx.drawImage(sky.img, x, y, sky.w, sky.h);
      }
      if (skyNight) {
        ctx.fillStyle = INK;
        for (const [x, y] of [[131, 21], [143, 29], [122, 12], [151, 18]]) {
          ctx.fillRect(x, y, 1, 1);
          ctx.fillRect(x - 1, y, 1, 1);
          ctx.fillRect(x + 1, y, 1, 1);
          ctx.fillRect(x, y - 1, 1, 1);
          ctx.fillRect(x, y + 1, 1, 1);
        }
      }
    }

    // chão
    ctx.fillStyle = INK;
    ctx.fillRect(0, GROUND, CW, 1);
    ctx.fillRect(33, GROUND - 3, 1, 3);
    ctx.fillRect(35, GROUND - 2, 1, 2);
    ctx.fillRect(119, GROUND - 3, 1, 3);
    ctx.fillRect(121, GROUND - 2, 1, 2);
    ctx.fillRect(151, GROUND - 2, 1, 2);

    // bichinho
    if (pet) {
      const w = pet.w * PET_SCALE;
      const h = pet.h * PET_SCALE;
      const x = Math.round(CW / 2 - w / 2);
      const bottomY = GROUND - (pet.maxY + 1) * PET_SCALE;
      const bob = (stage !== "dead" && stage !== "egg" && !mini && (animFrame % 4) < 2) ? -1 : 0;
      let xOff = 0;
      let yOff = 0;
      let forceBlink = false;
      if (activeFx) {
        const p = Math.min(1, fxAge / activeFx.duration);
        if (activeFx.type === "eat") yOff = Math.round(Math.sin(p * Math.PI * 4) * 2);
        else if (activeFx.type === "clean") xOff = Math.round(Math.sin(p * Math.PI * 6));
        else if (activeFx.type === "medicine") forceBlink = p < 0.65;
        else if (activeFx.type === "cheer") yOff = -Math.round(Math.abs(Math.sin(p * Math.PI * 2)) * 6);
        else if (activeFx.type === "hatch") yOff = -Math.round(Math.abs(Math.sin(p * Math.PI * 2)) * 5);
      } else if (stage === "egg") {
        const cracked = now - state.bornAt >= Sim.TIMES.EGG - 60000;
        if (cracked) {
          const f = animFrame % 4;
          xOff = f === 0 ? -1 : f === 2 ? 1 : 0;
        } else if (animFrame % 10 === 0) {
          xOff = 1;
        }
      } else if (stage !== "dead" && !mini && !sleeping) {
        const cycle = animFrame % 24;
        if (cycle === 8 || cycle === 9) xOff = -1;
        else if (cycle === 14 || cycle === 15) xOff = 1;
        if (cycle === 20 && state.happy > 50) yOff = -2;
      }
      const img = (sleeping || (blinkNow && stage !== "dead" && stage !== "egg") || forceBlink) ? pet.blink : pet.normal;
      ctx.drawImage(img, x + xOff, bottomY + bob + yOff, w, h);
      petBox = { x, y: bottomY, w, h };
    }

    // cocôs
    const poop = ART.icons.poop;
    if (poop) {
      const pw = poop.w * ICON_SCALE;
      const ph = poop.h * ICON_SCALE;
      const spots = [5, 31, 130];
      for (let i = 0; i < state.poop && i < spots.length; i++) {
        ctx.drawImage(poop.img, spots[i], GROUND - ph, pw, ph);
      }
    }

    if (activeFx && petBox) drawActionFx(activeFx, fxAge, petBox, species);

    // alvo do brincar
    if (mini && mini.target) {
      const heart = ART.icons.heart;
      if (heart) {
        const t = mini.target;
        const halo = ART.icons.heartHalo;
        if (halo) {
          ctx.drawImage(halo.img, t.x - 2, t.y - 2,
            heart.w * HEART_SCALE + 4, heart.h * HEART_SCALE + 4);
        }
        ctx.drawImage(heart.img, t.x, t.y, heart.w * HEART_SCALE, heart.h * HEART_SCALE);
      }
    }
  }

  // ---------- textos ----------

  function fmtAge(ms) {
    if (ms < 0) ms = 0;
    const min = Math.floor(ms / Sim.MIN);
    if (min < 1) return "0m";
    if (min < 60) return min + "m";
    const h = Math.floor(min / 60);
    if (h < 24) return h + "h";
    return Math.floor(h / 24) + "d " + (h % 24) + "h";
  }

  function showMessage(text, sticky) {
    const b = $("bubble");
    if (!b) return;
    if (!text) {
      b.textContent = "";
      b.classList.add("hidden");
      if (messageTimer) {
        clearTimeout(messageTimer);
        messageTimer = null;
      }
      return;
    }
    b.textContent = text;
    b.classList.remove("hidden");
    if (messageTimer) {
      clearTimeout(messageTimer);
      messageTimer = null;
    }
    if (!sticky) {
      messageTimer = setTimeout(() => {
        if (b.textContent === text) b.classList.add("hidden");
        messageTimer = null;
      }, 2400);
    }
  }

  function initialMessage(now) {
    if (!storageOk && !cookieOk) return "SEM MEMÓRIA!";
    if (firstRun) return "UM OVO APARECEU!";
    if (state.dead) return "";
    const stage = Sim.stageAt(state, now);
    if (stage === "egg") return "TÁ CHOCANDO...";
    if (state.sick) return "TÔ DOENTE...";
    if (Sim.isSleeping(state, now)) return "Zzz...";
    if (awayMs > 2 * Sim.HOUR) return "QUE SAUDADE!";
    if (state.food < 20) return "TÔ COM FOME!";
    if (state.happy < 20) return "TÔ TRISTONHO...";
    if (state.clean < 20) return "TÔ SUJO...";
    return "";
  }

  // ---------- escolha da espécie ----------

  function paintPreview(canvas, artKey) {
    const art = ART.creatures[artKey];
    if (!canvas || !art) return;
    canvas.width = art.w;
    canvas.height = art.h;
    const g = canvas.getContext("2d");
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, art.w, art.h);
    g.drawImage(art.normal, 0, 0);
  }

  function buildSpeciesCards() {
    const wrap = $("pickerChoices");
    if (!wrap) return;
    wrap.textContent = "";
    for (const sp of Object.values(Sim.SPECIES)) {
      const prefix = sp.spritePrefix || "";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "choice";
      btn.dataset.species = sp.id;

      const previews = document.createElement("span");
      previews.className = "previews";
      const eggCanvas = document.createElement("canvas");
      eggCanvas.setAttribute("aria-hidden", "true");
      const babyCanvas = document.createElement("canvas");
      babyCanvas.setAttribute("aria-hidden", "true");
      previews.appendChild(eggCanvas);
      previews.appendChild(babyCanvas);

      const name = document.createElement("span");
      name.className = "name";
      name.textContent = sp.name;
      const trait = document.createElement("span");
      trait.className = "trait";
      trait.textContent = sp.trait;

      btn.appendChild(previews);
      btn.appendChild(name);
      btn.appendChild(trait);
      btn.addEventListener("click", () => chooseSpecies(sp.id));
      wrap.appendChild(btn);

      paintPreview(eggCanvas, prefix + "egg");
      paintPreview(babyCanvas, prefix + "baby");
    }
  }

  function openPicker(firstRunFlag, allowCancel) {
    fx = null;
    picker = {
      firstRun: !!firstRunFlag,
      allowCancel: allowCancel !== false && !firstRunFlag
    };
    const cancel = $("pickerCancel");
    if (cancel) cancel.classList.toggle("hidden", !picker.allowCancel);
    const overlay = $("speciesPicker");
    if (overlay) overlay.classList.remove("hidden");
    document.body.classList.add("picking");
  }

  function closePicker() {
    picker = null;
    const overlay = $("speciesPicker");
    if (overlay) overlay.classList.add("hidden");
    document.body.classList.remove("picking");
  }

  function chooseSpecies(speciesId) {
    if (!picker || !Sim.SPECIES[speciesId]) return;
    const first = picker.firstRun;
    const now = Date.now();
    closePicker();
    if (first) {
      state = Sim.createState(now, speciesId);
      firstRun = false;
      corruptSave = false;
    } else {
      state = Sim.newEgg(state, now, speciesId);
    }
    savedAt = now;
    syncTracking(now);
    saveNow();
    showMessage(eggMessage(speciesId), false);
    updateUI(now);
    drawScene(now);
  }

  function cancelPicker() {
    if (!picker || picker.firstRun) return;
    closePicker();
    tick();
    drawScene(Date.now());
  }

  // ---------- interface ----------

  function updateHud() {
    const el = $("gameHud");
    if (!el) return;
    if (!mini) {
      el.classList.add("hidden");
      return;
    }
    const left = Math.max(0, Math.ceil((MINI_MS - (performance.now() - mini.startedAt)) / 1000));
    el.textContent = "♥ " + mini.score + "/" + MINI_HEARTS + " · " + left + "s";
    el.classList.remove("hidden");
  }

  function updateUI(now) {
    const stage = Sim.stageAt(state, now);
    const sleeping = Sim.isSleeping(state, now);
    const dead = stage === "dead";
    const egg = stage === "egg";

    $("stageLabel").textContent = STAGE_LABEL[stage] || stage;
    $("ageLabel").textContent = fmtAge(now - state.bornAt);

    const sleepFlag = $("sleepFlag");
    const sickFlag = $("sickFlag");
    if (sleepFlag) sleepFlag.classList.toggle("hidden", !(sleeping && !dead && !egg));
    if (sickFlag) sickFlag.classList.toggle("hidden", !(state.sick && !dead && !egg));
    if (sickFlag) sickFlag.classList.toggle("sick", state.sick && !dead && !egg);

    for (const statEl of document.querySelectorAll(".stat")) {
      const key = statEl.dataset.stat;
      const value = Sim.clamp(Number(state[key]) || 0, 0, 100);
      const cells = statEl.querySelectorAll(".meter i");
      const on = Math.round(value / 10);
      cells.forEach((cell, i) => cell.classList.toggle("on", i < on));
      statEl.classList.toggle("low", value < 25 && !dead && !egg);
      if (statEl.setAttribute) {
        statEl.setAttribute("aria-valuemin", "0");
        statEl.setAttribute("aria-valuemax", "100");
        statEl.setAttribute("aria-valuenow", String(Math.round(value)));
      }
    }

    const zzz = $("zzz");
    if (zzz) zzz.classList.toggle("hidden", !(sleeping && !dead && !egg && !mini));

    const actions = $("actions");
    const restart = $("restartBtn");
    if (actions) actions.classList.toggle("hidden", dead);
    if (restart) restart.classList.toggle("hidden", !dead);

    const locked = !!mini || egg || dead;
    const sleepBtn = actions ? actions.querySelector('button[data-action="sleep"]') : null;
    for (const btn of document.querySelectorAll("#actions button")) {
      if (btn === sleepBtn) {
        btn.disabled = locked || (!sleeping && state.energy >= Sim.ENERGY_RULES.MAX);
      } else {
        btn.disabled = locked;
      }
    }
    if (sleepBtn) {
      const label = sleeping ? "Acordar" : "Dormir";
      sleepBtn.setAttribute("aria-label", label);
      sleepBtn.title = label;
    }
    if (restart) restart.disabled = !!mini;

    document.body.classList.toggle("is-egg", egg);
    document.body.classList.toggle("is-dead", dead);
    document.body.classList.toggle("playing", !!mini);

    if (mini) updateHud();
  }

  function syncTracking(now) {
    last.stage = Sim.stageAt(state, now);
    last.sick = !!state.sick;
    last.dead = !!state.dead;
    last.sleeping = Sim.isSleeping(state, now);
  }

  function tick() {
    if (picker) return;
    const now = Date.now();
    Sim.advance(state, now);
    const stage = Sim.stageAt(state, now);
    const sleeping = Sim.isSleeping(state, now);

    if (last.stage === "egg" && stage === "baby") startFx("hatch");
    if (last.stage !== stage) {
      const msg = stageMessage(stage);
      if (msg && !mini) showMessage(msg, false);
      last.stage = stage;
    }
    if (!last.sick && state.sick && !mini) showMessage("TÔ DOENTE...", false);
    if (!last.sleeping && sleeping && !mini && stage !== "egg" && !state.dead) {
      showMessage("BOA NOITE, Zzz...", false);
    }
    if (last.sleeping && !sleeping && !mini && !state.dead) {
      showMessage("BOM DIA!", false);
    }

    last.sick = !!state.sick;
    last.dead = !!state.dead;
    last.sleeping = sleeping;

    if (mini && performance.now() - mini.startedAt >= MINI_MS) {
      finishMini(now);
    } else {
      updateUI(now);
    }
    if (mini) updateHud();
    if (Date.now() - savedAt > 30000) saveNow();
    if (!$("debug").classList.contains("hidden")) renderDebug();
  }

  function animate() {
    if (document.hidden || picker) return;
    animFrame = (animFrame + 1) % 100000;
    blinkNow = (animFrame % 14 === 0);
    drawScene(Date.now());
  }

  // ---------- ações ----------

  function doAction(name) {
    if (mini || picker) return;
    const now = Date.now();
    if (name === "play") {
      const check = Sim.canPlay(state, now);
      saveNow();
      syncTracking(now);
      if (!check.ok) {
        showMessage(check.msg, false);
        updateUI(now);
        drawScene(now);
        return;
      }
      startMini(now);
      return;
    }
    const result = Sim.action(state, name, now);
    saveNow();
    syncTracking(now);
    if (result.ok) {
      if (name === "feed") startFx("eat");
      else if (name === "clean") startFx("clean");
      else if (name === "medicine") startFx("medicine");
    }
    showMessage(result.msg, false);
    updateUI(now);
    drawScene(now);
  }

  function startMini(now) {
    fx = null;
    mini = { score: 0, attempts: 0, expiry: 0, startedAt: performance.now(), target: newTarget() };
    armMiniExpiry();
    showMessage("TOQUE NO CORAÇÃO!", true);
    updateUI(now);
    drawScene(now);
  }

  function armMiniExpiry() {
    if (!mini) return;
    if (mini.expiry) clearTimeout(mini.expiry);
    mini.expiry = setTimeout(() => {
      if (!mini) return;
      mini.expiry = 0;
      mini.attempts += 1;
      if (mini.attempts >= MINI_HEARTS) {
        finishMini(Date.now());
        return;
      }
      mini.target = newTarget();
      armMiniExpiry();
      updateHud();
      drawScene(Date.now());
    }, MINI_HEART_MS);
  }

  function newTarget() {
    const heart = ART.icons.heart;
    const w = (heart ? heart.w : 9) * HEART_SCALE;
    const h = (heart ? heart.h : 8) * HEART_SCALE;
    const minX = 10;
    const maxX = Math.max(minX, CW - 10 - w);
    const minY = 34;
    const maxY = Math.max(minY, GROUND - 12 - h);
    return {
      x: Math.round(minX + Math.random() * (maxX - minX)),
      y: Math.round(minY + Math.random() * (maxY - minY)),
      w, h
    };
  }

  function onCanvasPoint(ev) {
    if (!mini || picker) return;
    ev.preventDefault();
    const rect = screen.getBoundingClientRect();
    const x = (ev.clientX - rect.left) * (CW / rect.width);
    const y = (ev.clientY - rect.top) * (CH / rect.height);
    const t = mini.target;
    if (mini.target && x >= t.x - 4 && x <= t.x + t.w + 4 && y >= t.y - 4 && y <= t.y + t.h + 4) {
      mini.attempts += 1;
      mini.score += 1;
      if (mini.expiry) {
        clearTimeout(mini.expiry);
        mini.expiry = 0;
      }
      if (mini.attempts >= MINI_HEARTS) {
        finishMini(Date.now());
        return;
      }
      mini.target = newTarget();
      armMiniExpiry();
      updateHud();
      drawScene(Date.now());
    }
  }

  function finishMini(now) {
    if (!mini) return;
    const score = mini.score;
    if (mini.expiry) clearTimeout(mini.expiry);
    mini = null;
    const result = Sim.finishPlay(state, now, score);
    saveNow();
    syncTracking(now);
    const msg = result.ok
      ? "♥ " + score + "/" + MINI_HEARTS + " · " + (score === 0 ? "QUASE..." : "+" + result.gain + " FELIZ")
      : "...";
    if (result.ok && score > 0) startFx("cheer");
    showMessage(msg, false);
    updateUI(now);
    drawScene(now);
    updateHud();
  }

  function restart() {
    if (mini || picker) return;
    openPicker(false, true);
  }

  // ---------- diagnóstico ----------

  function intervalText(ms) {
    if (ms < Sim.MIN) return Math.round(ms / 1000) + "s";
    if (ms < Sim.HOUR) return Math.round(ms / Sim.MIN) + "m";
    return (ms / Sim.HOUR).toFixed(1) + "h";
  }

  function renderDebug() {
    const now = Date.now();
    const stage = Sim.stageAt(state, now);
    const sp = Sim.speciesOf(state);
    const hist = loadsMeta.history || [];
    const gaps = [];
    for (let i = 1; i < hist.length; i++) gaps.push(hist[i] - hist[i - 1]);
    const recent = gaps.slice(-6).map(intervalText);
    const lines = [
      "ABERTURAS: " + loadsMeta.count,
      "INTERVALOS: " + (recent.length ? recent.join(", ") : "—"),
      "TELA: " + window.innerWidth + "×" + window.innerHeight + " @" + (window.devicePixelRatio || 1),
      "ARMAZENAMENTO: local " + (storageOk ? "ok" : "falhou") + " · cookie " + (cookieOk ? "ok" : "falhou"),
      "ORIGEM: " + loadSource,
      "SITUAÇÃO: " + (STAGE_LABEL[stage] || stage) + " · " + fmtAge(now - state.bornAt),
      "ESPÉCIE: " + sp.name.toUpperCase() + " · " + sp.trait,
      "COMIDA " + state.food.toFixed(1) + " · FELIZ " + state.happy.toFixed(1) +
        " · LIMPO " + state.clean.toFixed(1) + " · SAÚDE " + state.health.toFixed(1),
      "ENERGIA " + state.energy.toFixed(1) + " · SONO MANUAL " + (state.manualSleep ? "sim" : "não"),
      "COCÔ " + state.poop + " · DOENTE " + (state.sick ? "sim" : "não") +
        " · SONO " + (Sim.isSleeping(state, now) ? "sim" : "não"),
      "CUIDADO " + Math.round(state.careGood) + "/" + Math.round(state.careBad) +
        " · VARIANTE " + (state.adultVariant || "—") + " · GERAÇÃO " + state.gen,
      "SAÚDE ZERO HÁ " + (state.dyingMs / Sim.HOUR).toFixed(1) + "h",
      "NASCIMENTO " + new Date(state.bornAt).toLocaleString("pt-BR"),
      "ÚLTIMO TICK " + new Date(state.lastTickAt).toLocaleString("pt-BR"),
      "SAVE CORROMPIDO: " + (corruptSave ? "sim" : "não")
    ];
    const pre = $("debugInfo");
    if (pre) pre.textContent = lines.join("\n");
  }

  function openDebug() {
    if (mini || picker) return;
    $("debug").classList.remove("hidden");
    renderDebug();
  }

  function closeDebug() {
    $("debug").classList.add("hidden");
    tick();
    drawScene(Date.now());
  }

  function debugWarp(ms) {
    if (mini || picker || !(ms > 0)) return;
    Sim.warp(state, ms);
    syncTracking(Date.now());
    saveNow();
    updateUI(Date.now());
    drawScene(Date.now());
    renderDebug();
  }

  // ---------- eventos ----------

  function attachEvents() {
    for (const btn of document.querySelectorAll("#actions button")) {
      btn.addEventListener("click", () => doAction(btn.dataset.action));
    }
    const restartBtn = $("restartBtn");
    if (restartBtn) restartBtn.addEventListener("click", restart);

    screen.addEventListener("pointerdown", onCanvasPoint);
    if (!window.PointerEvent) screen.addEventListener("click", onCanvasPoint);

    const statusBtn = $("statusBtn");
    if (statusBtn) {
      statusBtn.addEventListener("click", () => {
        if (mini || picker) return;
        const t = performance.now();
        statusTaps = statusTaps.filter((s) => t - s < 2500);
        statusTaps.push(t);
        if (statusTaps.length >= 5) {
          statusTaps = [];
          openDebug();
        }
      });
    }

    for (const btn of document.querySelectorAll("[data-warp]")) {
      btn.addEventListener("click", () => debugWarp(Number(btn.dataset.warp)));
    }
    const debugReset = $("debugReset");
    if (debugReset) {
      debugReset.addEventListener("click", () => {
        if (mini || picker) return;
        $("debug").classList.add("hidden");
        openPicker(false, true);
      });
    }
    const debugClose = $("debugClose");
    if (debugClose) debugClose.addEventListener("click", closeDebug);
    const pickerCancel = $("pickerCancel");
    if (pickerCancel) pickerCancel.addEventListener("click", cancelPicker);

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        persistOnly();
      } else {
        tick();
        fitCanvas();
        drawScene(Date.now());
      }
    });
    window.addEventListener("pagehide", persistOnly);
    window.addEventListener("beforeunload", persistOnly);
    window.addEventListener("resize", () => {
      fitCanvas();
      drawScene(Date.now());
    });
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(() => {
        fitCanvas();
        drawScene(Date.now());
      }).observe($("scene"));
    }
    document.addEventListener("contextmenu", (ev) => ev.preventDefault());
  }

  function init() {
    storageOk = testStorage();
    cookieOk = testCookies();
    const now = Date.now();
    const loaded = loadStateAt(now);
    state = loaded.state;
    awayMs = loaded.awayMs;
    firstRun = loaded.first;
    corruptSave = loaded.corrupt;
    loadSource = loaded.source || "novo";
    loadsMeta = recordLoad(now);
    savedAt = now;

    buildArt();
    buildSpeciesCards();
    buildMeters();
    buildButtonIcons();
    attachEvents();
    syncTracking(now);
    fitCanvas();
    updateUI(now);
    drawScene(now);
    if (firstRun) {
      openPicker(true, false);
    } else {
      saveNow();
      const msg = initialMessage(now);
      if (msg) showMessage(msg, false);
    }

    setInterval(tick, 1000);
    setInterval(animate, 500);

    if (navigator.storage && navigator.storage.persist) {
      try { navigator.storage.persist().catch(() => {}); } catch (_) {}
    }
    try {
      if (!firstRun && new URLSearchParams(location.search).get("debug") === "1") openDebug();
    } catch (_) {}
  }

  try {
    init();
  } catch (err) {
    const b = $("bubble");
    if (b) {
      b.textContent = "ERRO: " + (err && err.message ? err.message : err);
      b.classList.remove("hidden");
    }
    if (window.console) console.error(err);
  }
})();
