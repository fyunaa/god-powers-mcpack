import { system, world, ItemStack } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";

const CRYSTAL_ID = "godpowers:power_crystal";
const STATE_KEY = "godpowers:state";
const GIVEN_KEY = "godpowers:crystal_given";
const EFFECT_TICKS = 60;

// amplifier: -1 means the effect is off
const SPEED_LEVELS = [
  { label: "Off", amp: -1 },
  { label: "Swiftness I (+20%)", amp: 0 },
  { label: "Swiftness II (+40%)", amp: 1 },
  { label: "Swiftness III (+60%)", amp: 2 },
  { label: "Swiftness IV (+80%)", amp: 3 },
  { label: "Swiftness V (+100%)", amp: 4 },
  { label: "Swiftness X (+200%)", amp: 9 },
  { label: "MAX Swiftness (chaos!)", amp: 255 },
];

const DEFAULT_STATE = {
  all: true,
  speed: 3,
  strength: true,
  tough: true,
  vitality: true,
  haste: true,
  senses: true,
  jump: true,
};

const MANAGED_EFFECTS = [
  "minecraft:speed",
  "minecraft:strength",
  "minecraft:resistance",
  "minecraft:regeneration",
  "minecraft:fire_resistance",
  "minecraft:health_boost",
  "minecraft:absorption",
  "minecraft:haste",
  "minecraft:night_vision",
  "minecraft:water_breathing",
  "minecraft:saturation",
  "minecraft:jump_boost",
];

const states = new Map();

function normalizeState(saved) {
  const state = { ...DEFAULT_STATE };
  for (const key of Object.keys(DEFAULT_STATE)) {
    if (typeof saved[key] === "boolean") {
      state[key] = saved[key];
    }
  }
  if (typeof saved.speed === "number" && saved.speed >= 0 && saved.speed < SPEED_LEVELS.length) {
    state.speed = Math.floor(saved.speed);
  }
  return state;
}

function getState(player) {
  const cached = states.get(player.id);
  if (cached) {
    return cached;
  }

  let state = { ...DEFAULT_STATE };
  try {
    const raw = player.getDynamicProperty(STATE_KEY);
    if (typeof raw === "string") {
      const saved = JSON.parse(raw);
      if (saved && typeof saved === "object") {
        state = normalizeState(saved);
      }
    }
  } catch (_) {}

  states.set(player.id, state);
  return state;
}

function saveState(player, state) {
  states.set(player.id, state);
  try {
    player.setDynamicProperty(STATE_KEY, JSON.stringify(state));
  } catch (_) {}
}

function desiredEffects(state) {
  const list = [];
  if (!state.all) {
    return list;
  }

  if (state.speed > 0) {
    const level = SPEED_LEVELS[state.speed];
    if (level && level.amp >= 0) {
      list.push({ id: "minecraft:speed", amp: level.amp });
    }
  }
  if (state.strength) {
    list.push({ id: "minecraft:strength", amp: 255 });
  }
  if (state.tough) {
    list.push({ id: "minecraft:resistance", amp: 255 });
    list.push({ id: "minecraft:regeneration", amp: 255 });
    list.push({ id: "minecraft:fire_resistance", amp: 0 });
  }
  if (state.vitality) {
    list.push({ id: "minecraft:health_boost", amp: 9 });
    list.push({ id: "minecraft:absorption", amp: 9 });
  }
  if (state.haste) {
    list.push({ id: "minecraft:haste", amp: 255 });
  }
  if (state.senses) {
    list.push({ id: "minecraft:night_vision", amp: 0 });
    list.push({ id: "minecraft:water_breathing", amp: 0 });
  }
  if (state.jump) {
    list.push({ id: "minecraft:jump_boost", amp: 1 });
  }

  list.push({ id: "minecraft:saturation", amp: 9 });
  return list;
}

function applyEffects(player) {
  if (!player || !player.isValid) {
    return;
  }

  const wanted = desiredEffects(getState(player));
  const wantedIds = new Set();
  for (const effect of wanted) {
    wantedIds.add(effect.id);
  }

  for (const id of MANAGED_EFFECTS) {
    if (!wantedIds.has(id)) {
      try {
        player.removeEffect(id);
      } catch (_) {}
    }
  }
  for (const effect of wanted) {
    try {
      player.addEffect(effect.id, EFFECT_TICKS, {
        amplifier: effect.amp,
        showParticles: false,
      });
    } catch (_) {}
  }
}

function onOff(value) {
  return value ? "ON" : "OFF";
}

function showForm(form, player, handler) {
  form
    .show(player)
    .then((response) => {
      try {
        handler(response);
      } catch (err) {
        console.warn("God Powers menu error: " + err);
      }
    })
    .catch(() => {});
}

function toggle(player, key) {
  const state = getState(player);
  state[key] = !state[key];
  saveState(player, state);
  applyEffects(player);
}

function openMainMenu(player) {
  if (!player || !player.isValid) {
    return;
  }
  const state = getState(player);

  const form = new ActionFormData()
    .title("God Powers")
    .body("Tap a power to toggle it. Changes apply instantly.")
    .button("Speed: " + SPEED_LEVELS[state.speed].label)
    .button("One-Hit Fists: " + onOff(state.strength))
    .button("Invincible: " + onOff(state.tough))
    .button("Extra Hearts: " + onOff(state.vitality))
    .button("Fast Mining: " + onOff(state.haste))
    .button("Night Vision & Water Breathing: " + onOff(state.senses))
    .button("Jump Boost: " + onOff(state.jump))
    .button("ALL POWERS: " + onOff(state.all))
    .button("Close");

  showForm(form, player, (response) => {
    if (response.canceled) {
      return;
    }
    switch (response.selection) {
      case 0:
        system.run(() => openSpeedMenu(player));
        return;
      case 1:
        toggle(player, "strength");
        break;
      case 2:
        toggle(player, "tough");
        break;
      case 3:
        toggle(player, "vitality");
        break;
      case 4:
        toggle(player, "haste");
        break;
      case 5:
        toggle(player, "senses");
        break;
      case 6:
        toggle(player, "jump");
        break;
      case 7:
        toggle(player, "all");
        break;
      default:
        return;
    }
    system.run(() => openMainMenu(player));
  });
}

function openSpeedMenu(player) {
  if (!player || !player.isValid) {
    return;
  }
  const state = getState(player);

  const form = new ActionFormData()
    .title("Speed")
    .body("Pick how fast you want to move.");

  for (let i = 0; i < SPEED_LEVELS.length; i++) {
    const mark = i === state.speed ? "[x] " : "[ ] ";
    form.button(mark + SPEED_LEVELS[i].label);
  }
  form.button("Back");

  showForm(form, player, (response) => {
    if (response.canceled) {
      return;
    }
    const selection = response.selection;
    if (typeof selection === "number" && selection >= 0 && selection < SPEED_LEVELS.length) {
      state.speed = selection;
      saveState(player, state);
      applyEffects(player);
    }
    system.run(() => openMainMenu(player));
  });
}

const lastUseTick = new Map();

function handleCrystalUse(player) {
  if (!player || !player.isValid) {
    return;
  }
  const now = system.currentTick;
  const last = lastUseTick.get(player.id);
  if (last !== undefined && now - last < 5) {
    return;
  }
  lastUseTick.set(player.id, now);
  system.run(() => openMainMenu(player));
}

system.beforeEvents.startup.subscribe((init) => {
  init.itemComponentRegistry.registerCustomComponent("godpowers:power_menu", {
    onUse: (event) => {
      handleCrystalUse(event.source);
    },
    onUseOn: (event) => {
      const source = event.source;
      if (source && source.typeId === "minecraft:player") {
        handleCrystalUse(source);
      }
    },
  });
  init.itemComponentRegistry.registerCustomComponent("godpowers:pull_blade", {
    onHitEntity: (event) => {
      pullHitEntity(event);
    },
  });
});

world.afterEvents.playerSpawn.subscribe((event) => {
  const player = event.player;
  if (event.initialSpawn) {
    try {
      if (!player.getDynamicProperty(GIVEN_KEY)) {
        const remaining = player.addItem(new ItemStack(CRYSTAL_ID, 1));
        if (!remaining) {
          player.setDynamicProperty(GIVEN_KEY, true);
          player.sendMessage(
            "§bGod Powers:§r Use your §dPower Crystal§r to open the powers menu."
          );
        }
      }
    } catch (_) {}
  }
  system.run(() => {
    try {
      applyEffects(player);
    } catch (_) {}
  });
});

system.runInterval(() => {
  for (const player of world.getAllPlayers()) {
    try {
      applyEffects(player);
    } catch (_) {}
  }
}, 20);

// ---------------------------------------------------------------------------
// Herobrine: a talkative NPC with scripted thoughts and memory
// ---------------------------------------------------------------------------

const HEROBRINE_ID = "godpowers:herobrine";
const HEROBRINE_MEMORY_KEY = "godpowers:memory";

function pickOne(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function isNightTime() {
  const time = world.getTimeOfDay();
  return time >= 13000 && time < 23000;
}

function loadMemory(entity) {
  const mem = { talks: 0, name: "", mood: "calm", notes: [] };
  try {
    const raw = entity.getDynamicProperty(HEROBRINE_MEMORY_KEY);
    if (typeof raw === "string") {
      const saved = JSON.parse(raw);
      if (saved && typeof saved === "object") {
        if (typeof saved.talks === "number") mem.talks = saved.talks;
        if (typeof saved.name === "string") mem.name = saved.name;
        if (typeof saved.mood === "string") mem.mood = saved.mood;
        if (Array.isArray(saved.notes)) mem.notes = saved.notes.slice(0, 5);
      }
    }
  } catch (_) {}
  return mem;
}

function saveMemory(entity, mem) {
  try {
    entity.setDynamicProperty(HEROBRINE_MEMORY_KEY, JSON.stringify(mem));
  } catch (_) {}
}

// Tiny safe arithmetic evaluator so Herobrine can do sums in his head
function evaluateExpression(text) {
  const src = text;
  let pos = 0;

  function skipSpace() {
    while (pos < src.length && src[pos] === " ") pos++;
  }

  function parseNumber() {
    skipSpace();
    let start = pos;
    while (pos < src.length && ((src[pos] >= "0" && src[pos] <= "9") || src[pos] === ".")) pos++;
    if (start === pos) return null;
    const value = Number(src.slice(start, pos));
    return isFinite(value) ? value : null;
  }

  function parseFactor() {
    skipSpace();
    if (src[pos] === "-") {
      pos++;
      const value = parseFactor();
      return value === null ? null : -value;
    }
    if (src[pos] === "(") {
      pos++;
      const value = parseSum();
      skipSpace();
      if (src[pos] !== ")") return null;
      pos++;
      return value;
    }
    return parseNumber();
  }

  function parseProduct() {
    let left = parseFactor();
    if (left === null) return null;
    for (;;) {
      skipSpace();
      const op = src[pos];
      if (op !== "*" && op !== "/") break;
      pos++;
      const right = parseFactor();
      if (right === null) return null;
      left = op === "*" ? left * right : left / right;
    }
    return left;
  }

  function parseSum() {
    let left = parseProduct();
    if (left === null) return null;
    for (;;) {
      skipSpace();
      const op = src[pos];
      if (op !== "+" && op !== "-") break;
      pos++;
      const right = parseProduct();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  const result = parseSum();
  skipSpace();
  if (result === null || pos !== src.length) return null;
  return result;
}

function tryAnswerMath(text) {
  const cleaned = text
    .replace(/what is|what's|whats|calculate|compute|equals|equal to|how much is|solve/g, " ")
    .replace(/x/g, "*")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/,/g, " ")
    .trim();

  if (!/[0-9]/.test(cleaned)) return null;
  if (!/[+\-*/()]/.test(cleaned)) return null;
  if (!/^[0-9+\-*/(). ]+$/.test(cleaned)) return null;

  const value = evaluateExpression(cleaned);
  if (value === null || !isFinite(value)) return null;
  const rounded = Math.round(value * 1000000) / 1000000;
  return "That is " + rounded + ".";
}

const HEROBRINE_SECRETS = [
  "The void is not empty. It is only quiet.",
  "I do not blink. Blinking is for people who miss things.",
  "Somewhere, a player is mining straight down. They will regret it.",
  "I saw a creeper apologize once. It did not end well.",
];

function herobrineThink(rawText, mem, player) {
  const original = String(rawText || "").trim();
  const text = original
    .toLowerCase()
    .replace(/[!?.,;:"']+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const who = mem.name || player.name;

  if (!text) {
    return "Speak, " + (mem.name || "mortal") + ".";
  }

  let match = text.match(/^(?:my name is|call me|i am called|i'm called) ([a-z][a-z0-9_ -]{0,19})$/);
  if (match) {
    const newName = original.slice(original.toLowerCase().indexOf(match[1])).trim().slice(0, 20);
    mem.name = newName;
    return "Noted. " + newName + ". I will remember that.";
  }

  match = text.match(/^(?:remember|note) (?:that )?(.{1,60})$/);
  if (match) {
    const note = original.slice(original.toLowerCase().indexOf(match[1])).trim();
    mem.notes = mem.notes.filter((n) => n !== note);
    mem.notes.unshift(note);
    mem.notes = mem.notes.slice(0, 5);
    return "It is written in my memory: " + note + ".";
  }

  if (/what do you remember|what is my name|who am i|do you remember/.test(text)) {
    const parts = [];
    if (mem.name) parts.push("Your name is " + mem.name);
    for (const note of mem.notes) parts.push(note);
    if (parts.length === 0) return "You have not told me anything worth keeping.";
    return parts.join(". ") + ".";
  }

  const math = tryAnswerMath(text);
  if (math) return math;

  if (/^(hi|hello|hey|yo|sup|hiya|greetings)\b/.test(text)) {
    return mem.mood === "annoyed" ? "Hm. Hello." : "Hello, " + who + ".";
  }
  if (/how are you/.test(text)) {
    return "I am patient. I have been here a very long time.";
  }
  if (/who are you|what are you|your name/.test(text)) {
    return "I am Herobrine. Some call me a legend. I prefer 'watcher'.";
  }
  if (/eye/.test(text)) {
    return "White eyes see what yours cannot. Do not stare too long.";
  }
  if (/are you real|are you fake|is herobrine real|are you a ghost/.test(text)) {
    return "I am as real as the block beneath your feet.";
  }
  if (/are you a god|are you powerful|how strong|strongest/.test(text)) {
    return "Power? I have watched worlds end. Be careful what you ask me for.";
  }
  if (/friend/.test(text)) {
    return "Perhaps. Do not give me a reason not to be.";
  }
  if (/what can you do|help/.test(text)) {
    return "I can talk, I can vanish, I can remember what you tell me, and I can do sums. Try asking me 12 * 12.";
  }
  if (/secret/.test(text)) {
    return pickOne(HEROBRINE_SECRETS);
  }
  if (/pick a number|random number|choose a number/.test(text)) {
    return "The number in my head is " + (1 + Math.floor(Math.random() * 100)) + ".";
  }
  if (/what time|is it night|day or night/.test(text)) {
    return isNightTime() ? "Night. My favourite hour." : "Still daylight. The night is when I am strongest.";
  }
  if (/where am i/.test(text)) {
    const loc = player.location;
    return "You stand at " + Math.round(loc.x) + ", " + Math.round(loc.y) + ", " + Math.round(loc.z) + ". I am watching.";
  }
  if (/power|crystal|ability/.test(text)) {
    return "You carry the crystal already. Use it, and the world bends to you.";
  }
  if (/stupid|dumb|idiot|ugly|shut up|hate you/.test(text)) {
    mem.mood = "annoyed";
    return "Careful. I remember insults.";
  }
  if (/sorry|apolog/.test(text)) {
    mem.mood = "calm";
    return "Accepted.";
  }
  if (/thank/.test(text)) {
    return "You are welcome, " + who + ".";
  }
  if (/bye|goodbye|good night|leave|go away/.test(text)) {
    return "Until the next night, " + who + ".";
  }
  if (/can you|will you|do you/.test(text)) {
    return "I can. Whether I will... that depends on my mood.";
  }
  if (/what|why|how|when|where|who/.test(text)) {
    return pickOne([
      "A question with no answer I wish to give. Ask another.",
      "I know more than I say. That is the point of me.",
      "Ask me a sum, or tell me your name. Those I can answer.",
    ]);
  }

  return pickOne([
    "Hm. I do not know that word. Say more.",
    "I hear you, " + who + ". Continue.",
    "You speak of things I have not seen. Interesting.",
    "Words are easy. Deeds are not.",
    "I will think about that. Do not hold your breath.",
  ]);
}

function herobrineReply(player, entity, text) {
  const form = new ActionFormData()
    .title("Herobrine")
    .body("§7Herobrine:§r " + text)
    .button("Say something else...")
    .button("Leave");

  showForm(form, player, (response) => {
    if (response.canceled) {
      return;
    }
    if (response.selection === 0) {
      system.run(() => openHerobrineChat(player, entity));
    }
  });
}

function openHerobrineChat(player, entity) {
  if (!player || !player.isValid || !entity || !entity.isValid) {
    return;
  }

  const form = new ModalFormData()
    .title("Talk to Herobrine")
    .textField("What do you say?", "Type a message...")
    .submitButton("Say it");

  form
    .show(player)
    .then((response) => {
      if (response.canceled) {
        return;
      }
      const values = response.formValues || [];
      const text = String(values[0] === undefined ? "" : values[0]).trim();
      system.run(() => {
        try {
          const mem = loadMemory(entity);
          const reply = herobrineThink(text, mem, player);
          mem.talks = mem.talks + 1;
          saveMemory(entity, mem);
          herobrineReply(player, entity, reply);
        } catch (err) {
          console.warn("Herobrine chat error: " + err);
        }
      });
    })
    .catch(() => {});
}

function herobrineVanish(player, entity) {
  try {
    const loc = entity.location;
    entity.dimension.spawnParticle("minecraft:basic_smoke_particle", {
      x: loc.x,
      y: loc.y + 1,
      z: loc.z,
    });
    entity.dimension.spawnParticle("minecraft:basic_smoke_particle", {
      x: loc.x + 0.4,
      y: loc.y + 0.4,
      z: loc.z + 0.4,
    });
  } catch (_) {}
  try {
    entity.remove();
  } catch (_) {}
  try {
    player.sendMessage("§dHerobrine vanishes in a cloud of smoke.§r §7\"Until the next night.\"§r");
  } catch (_) {}
}

function openHerobrineMenu(player, entity) {
  if (!player || !player.isValid || !entity || !entity.isValid) {
    return;
  }
  const mem = loadMemory(entity);

  let greeting;
  if (mem.talks === 0) {
    greeting = isNightTime()
      ? "You can see me. Most cannot, in the dark."
      : "You can see me. Interesting.";
  } else if (mem.mood === "annoyed") {
    greeting = "You again, " + (mem.name || player.name) + ". Speak carefully.";
  } else if (isNightTime()) {
    greeting = "The night is ours, " + (mem.name || player.name) + ".";
  } else {
    greeting = "We meet again, " + (mem.name || player.name) + ".";
  }

  const form = new ActionFormData()
    .title("Herobrine")
    .body(greeting)
    .button("Talk to Herobrine...")
    .button("Who are you?")
    .button("Why are your eyes white?")
    .button("What can you do?")
    .button("Vanish")
    .button("Leave");

  showForm(form, player, (response) => {
    if (response.canceled) {
      return;
    }
    mem.talks = mem.talks + 1;
    saveMemory(entity, mem);

    switch (response.selection) {
      case 0:
        system.run(() => openHerobrineChat(player, entity));
        return;
      case 1:
        system.run(() => herobrineReply(player, entity, "I am Herobrine. Some call me a legend. I prefer 'watcher'."));
        return;
      case 2:
        system.run(() => herobrineReply(player, entity, "White eyes see what yours cannot. Do not stare too long."));
        return;
      case 3:
        system.run(() =>
          herobrineReply(
            player,
            entity,
            "I can talk, I can vanish, I can remember what you tell me, and I can do sums. Try asking me 12 * 12."
          )
        );
        return;
      case 4:
        system.run(() => herobrineVanish(player, entity));
        return;
      default:
        return;
    }
  });
}

world.afterEvents.playerInteractWithEntity.subscribe((event) => {
  const target = event.target;
  if (!target || target.typeId !== HEROBRINE_ID) {
    return;
  }
  const player = event.player;
  system.run(() => {
    try {
      openHerobrineMenu(player, target);
    } catch (err) {
      console.warn("Herobrine menu error: " + err);
    }
  });
});

world.afterEvents.entityHurt.subscribe((event) => {
  const entity = event.hurtEntity;
  if (!entity || entity.typeId !== HEROBRINE_ID) {
    return;
  }
  try {
    const loc = entity.location;
    entity.dimension.spawnParticle("minecraft:basic_smoke_particle", {
      x: loc.x,
      y: loc.y + 1,
      z: loc.z,
    });
  } catch (_) {}
  try {
    entity.remove();
  } catch (_) {}
  try {
    const attacker = event.damageSource ? event.damageSource.damagingEntity : undefined;
    if (attacker && attacker.typeId === "minecraft:player") {
      attacker.sendMessage("§dHerobrine vanishes in a cloud of smoke.§r §7\"You struck me. I will remember.\"§r");
    }
  } catch (_) {}
});

// ---------------------------------------------------------------------------
// Gravity Blade: hitting something pulls it back toward you
// ---------------------------------------------------------------------------

function pullHitEntity(event) {
  try {
    if (!event || event.hadEffect === false) {
      return;
    }
    const hit = event.hitEntity;
    const attacker = event.attackingEntity;
    if (!hit || !attacker || !hit.isValid || !attacker.isValid) {
      return;
    }

    const from = hit.location;
    const to = attacker.location;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const distance = Math.sqrt(dx * dx + dz * dz);
    if (distance < 0.05) {
      return;
    }

    // Stronger yank from further away, capped so it stays controllable
    const power = Math.min(2.6, 0.9 + distance * 0.12);
    const impulse = {
      x: (dx / distance) * power,
      y: 0.2,
      z: (dz / distance) * power,
    };

    try {
      hit.clearVelocity();
    } catch (_) {}
    try {
      hit.applyImpulse(impulse);
    } catch (_) {}
  } catch (_) {}
}
