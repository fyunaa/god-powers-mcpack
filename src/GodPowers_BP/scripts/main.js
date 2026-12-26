import { system, world, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";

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
