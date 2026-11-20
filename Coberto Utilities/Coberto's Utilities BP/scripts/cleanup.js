import {
  CommandPermissionLevel,
  CustomCommandSource,
  CustomCommandStatus,
  Player,
  system,
  world,
} from "@minecraft/server";
import { ActionFormData, FormCancelationReason, ModalFormData } from "@minecraft/server-ui";

// World Cleanup (copied from the world-cleanup repo; keep the two the same): removes chosen mobs, dropped items, vehicles and the like from
// every loaded chunk, by hand or on a timer.
//
// - /thecoberto:cleanup (operators) opens the menu.
// - /function cleanup and /scriptevent thecoberto:cleanup run a cleanup now.
// Everything is saved in world dynamic properties.

// --- What can be cleaned up ------------------------------------------------------

// The second value is the default. The defaults match what /function cleanup
// removed before 1.1.0.
const GROUPS = [
  {
    title: "Hostile mobs",
    types: [
      ["zombie", true], ["zombie_villager", false], ["husk", true], ["drowned", true],
      ["skeleton", true], ["stray", true], ["bogged", false], ["wither_skeleton", true],
      ["creeper", true], ["spider", true], ["cave_spider", true], ["enderman", true],
      ["endermite", false], ["silverfish", true], ["slime", true], ["magma_cube", false],
      ["witch", true], ["pillager", true], ["vindicator", false], ["evoker", false],
      ["ravager", false], ["vex", false], ["phantom", false], ["blaze", false],
      ["ghast", false], ["guardian", false], ["hoglin", false], ["zoglin", false],
      ["piglin_brute", false], ["breeze", false],
    ],
  },
  {
    title: "Animals and villagers",
    types: [
      ["cow", false], ["sheep", false], ["pig", false], ["chicken", false],
      ["rabbit", false], ["goat", false], ["horse", false], ["donkey", false],
      ["llama", false], ["fox", false], ["bat", false], ["squid", false],
      ["glow_squid", false], ["cod", false], ["salmon", false], ["tropicalfish", false],
      ["pufferfish", false], ["villager_v2", false], ["wandering_trader", false],
      ["iron_golem", false], ["snow_golem", false],
    ],
  },
  {
    title: "Dropped items and projectiles",
    types: [
      ["item", true], ["xp_orb", true], ["arrow", true], ["thrown_trident", false],
      ["falling_block", false], ["snowball", false], ["egg", false],
    ],
  },
  {
    title: "Boats and minecarts",
    types: [
      ["boat", false], ["chest_boat", false], ["minecart", false], ["chest_minecart", false],
      ["hopper_minecart", false], ["tnt_minecart", false], ["command_block_minecart", false],
    ],
  },
];

const NAMES = {
  item: "Dropped items",
  xp_orb: "XP orbs",
  thrown_trident: "Thrown tridents",
  falling_block: "Falling sand and gravel",
  villager_v2: "Villagers",
  tropicalfish: "Tropical fish",
  tnt_minecart: "Minecarts with TNT",
  chest_minecart: "Minecarts with chests",
  hopper_minecart: "Minecarts with hoppers",
  command_block_minecart: "Minecarts with command blocks",
};

const DIMENSIONS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];

const KEY_TYPES = "thecoberto:cleanup_types"; // JSON { "zombie": true, ... }
const KEY_CUSTOM = "thecoberto:cleanup_custom"; // JSON [ "mod:mob", ... ]
const KEY_TIMER = "thecoberto:cleanup_timer"; // JSON { on, minutes, warnSeconds }
const KEY_LEFT = "thecoberto:cleanup_seconds_left";

const WARNINGS = [0, 10, 30, 60, 120]; // seconds of warning before a timed cleanup
const UNITS = [
  { label: "Minutes", minutes: 1 },
  { label: "Hours", minutes: 60 },
];
const PREFIX = "[§l§6Server§r] ";

function readJson(key, fallback) {
  try {
    const raw = world.getDynamicProperty(key);
    return typeof raw === "string" ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function enabledTypes() {
  const saved = readJson(KEY_TYPES, {});
  const ids = [];
  for (const group of GROUPS) {
    for (const [id, on] of group.types) {
      if (saved[id] ?? on) ids.push(`minecraft:${id}`);
    }
  }
  for (const id of readJson(KEY_CUSTOM, [])) ids.push(id);
  return ids;
}

function nameOf(id) {
  const short = id.replace(/^minecraft:/, "");
  if (NAMES[short]) return NAMES[short];
  const words = short.replace(/^[^:]+:/, "").split("_").join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// --- The cleanup ---------------------------------------------------------------

// Never removed, whatever is turned on.
function isProtected(entity) {
  try {
    if (entity.nameTag) return true;
    if (entity.getComponent("minecraft:tameable")?.isTamed) return true;
    if (entity.getComponent("minecraft:leashable")?.isLeashed) return true;
    if ((entity.getComponent("minecraft:rideable")?.getRiders().length ?? 0) > 0) return true;
    if (entity.getComponent("minecraft:riding")) return true;
  } catch {}
  return false;
}

function runCleanup(reason) {
  const counts = new Map();
  let total = 0;
  const types = enabledTypes();
  for (const dimensionId of DIMENSIONS) {
    let dimension;
    try {
      dimension = world.getDimension(dimensionId);
    } catch {
      continue;
    }
    for (const type of types) {
      let entities;
      try {
        entities = dimension.getEntities({ type });
      } catch {
        continue; // Unknown type, like a mob from an add-on that isn't installed.
      }
      for (const entity of entities) {
        if (isProtected(entity)) continue;
        try {
          entity.remove(); // remove, not kill, so nothing drops
          counts.set(type, (counts.get(type) ?? 0) + 1);
          total++;
        } catch {}
      }
    }
  }

  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([type, n]) => `${n} ${nameOf(type)}`);
  const more = counts.size > 5 ? ", ..." : "";
  world.sendMessage(
    total === 0
      ? `${PREFIX}§e${reason}: nothing to clean up.`
      : `${PREFIX}§e${reason}: removed ${total} (${top.join(", ")}${more}).`
  );
  for (const player of world.getPlayers()) {
    try {
      player.playSound("random.toast");
    } catch {}
  }
}

// --- Timer ---------------------------------------------------------------------

function timer() {
  const t = readJson(KEY_TIMER, {});
  return {
    on: t.on === true,
    minutes: Math.max(1, Number(t.minutes) || 30),
    warnSeconds: Number(t.warnSeconds) || 0,
  };
}

function describeEvery(minutes) {
  if (minutes % 60 === 0) return minutes === 60 ? "every hour" : `every ${minutes / 60} hours`;
  return minutes === 1 ? "every minute" : `every ${minutes} minutes`;
}

let secondsLeft;

system.runInterval(() => {
  const t = timer();
  if (!t.on) {
    secondsLeft = undefined;
    return;
  }
  if (secondsLeft === undefined) {
    // Pick up where it left off after a restart.
    const saved = world.getDynamicProperty(KEY_LEFT);
    secondsLeft = typeof saved === "number" && saved > 0 ? Math.min(saved, t.minutes * 60) : t.minutes * 60;
  }
  secondsLeft--;
  if (secondsLeft > 0 && secondsLeft === t.warnSeconds) {
    world.sendMessage(`${PREFIX}§eCleaning up in ${secondsLeft} seconds. Pick up anything you want to keep!`);
  }
  if (secondsLeft <= 0) {
    runCleanup("Automatic cleanup");
    secondsLeft = t.minutes * 60;
  }
  if (secondsLeft % 15 === 0) world.setDynamicProperty(KEY_LEFT, secondsLeft);
}, 20);

function restartTimer() {
  secondsLeft = undefined;
  world.setDynamicProperty(KEY_LEFT, undefined);
}

// --- Commands --------------------------------------------------------------------

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
  customCommandRegistry.registerCommand(
    {
      name: "thecoberto:cleanup",
      description: "Open World Cleanup: clean up now, choose what gets removed, or set up a cleanup timer",
      permissionLevel: CommandPermissionLevel.GameDirectors, // operators only
      cheatsRequired: false,
    },
    (origin) => {
      const player = origin.sourceEntity;
      if (origin.sourceType !== CustomCommandSource.Entity || !(player instanceof Player)) {
        // From a command block or the server console: just clean up.
        system.run(() => runCleanup("Cleanup"));
        return { status: CustomCommandStatus.Success, message: "Cleaning up." };
      }
      // Forms can't be opened from inside a command, so open it next tick.
      system.run(() => mainMenu(player));
      return { status: CustomCommandStatus.Success };
    }
  );
});

// /function cleanup runs this.
system.afterEvents.scriptEventReceive.subscribe(({ id }) => {
  if (id === "thecoberto:cleanup") runCleanup("Cleanup");
});

// --- Menus -------------------------------------------------------------------------

// The chat screen is still open right after a command, which blocks forms.
// Keep trying for a few seconds until it closes.
async function show(form, player) {
  let response;
  for (let attempt = 0; attempt < 20; attempt++) {
    response = await form.show(player);
    if (response.cancelationReason !== FormCancelationReason.UserBusy) break;
    await system.waitTicks(5);
  }
  return !response || response.canceled ? undefined : response;
}

async function mainMenu(player) {
  const t = timer();
  const timerLabel = t.on
    ? `Automatic cleanup: §2On§r\n${describeEvery(t.minutes)}`
    : "Automatic cleanup: §4Off§r\nSet up a timer";
  const response = await show(
    new ActionFormData()
      .title("World Cleanup")
      .body(
        `${enabledTypes().length} kinds of things are cleaned up.\n` +
          "Named mobs, tamed pets, leashed mobs and anything being ridden are always left alone."
      )
      .button("Clean up now")
      .button(timerLabel)
      .button("What gets cleaned up"),
    player
  );
  if (!response) return;
  if (response.selection === 0) return runCleanup(`${player.name} ran a cleanup`);
  if (response.selection === 1) return t.on ? timerMenu(player) : timerForm(player);
  if (response.selection === 2) return typesMenu(player);
}

async function timerMenu(player) {
  const t = timer();
  const left = secondsLeft === undefined ? "" : `\nNext cleanup in about ${Math.ceil(secondsLeft / 60)} min.`;
  const response = await show(
    new ActionFormData()
      .title("Automatic Cleanup")
      .body(`Cleaning up ${describeEvery(t.minutes)}.${left}`)
      .button("Change the timer")
      .button("§4Turn off")
      .button("Back"),
    player
  );
  if (!response) return;
  if (response.selection === 0) return timerForm(player);
  if (response.selection === 1) {
    world.setDynamicProperty(KEY_TIMER, JSON.stringify({ ...t, on: false }));
    restartTimer();
    world.sendMessage(`${PREFIX}§e${player.name} turned off automatic cleanup.`);
    return;
  }
  return mainMenu(player);
}

async function timerForm(player, error = "") {
  const t = timer();
  const hours = t.minutes % 60 === 0;
  const response = await show(
    new ModalFormData()
      .title("Set Up Automatic Cleanup")
      .textField(error ? `§c${error}§r\nClean up every` : "Clean up every", "30", {
        defaultValue: String(hours ? t.minutes / 60 : t.minutes),
      })
      .dropdown("Unit", UNITS.map((u) => u.label), { defaultValueIndex: hours ? 1 : 0 })
      .dropdown(
        "Warn players before",
        WARNINGS.map((s) => (s === 0 ? "No warning" : `${s} seconds`)),
        { defaultValueIndex: Math.max(0, WARNINGS.indexOf(t.warnSeconds)) }
      )
      .submitButton("Start timer"),
    player
  );
  if (!response) return;
  const [amountText, unitIndex, warnIndex] = response.formValues;
  const amount = Number(String(amountText).trim());
  if (!Number.isFinite(amount) || amount <= 0) return timerForm(player, "Enter a number above 0.");
  const minutes = Math.round(amount * UNITS[unitIndex].minutes);
  if (minutes < 1) return timerForm(player, "The timer must be at least 1 minute.");
  const warnSeconds = Math.min(WARNINGS[warnIndex], minutes * 60 - 1);

  world.setDynamicProperty(KEY_TIMER, JSON.stringify({ on: true, minutes, warnSeconds }));
  restartTimer();
  world.sendMessage(`${PREFIX}§e${player.name} turned on automatic cleanup ${describeEvery(minutes)}.`);
}

async function typesMenu(player) {
  const form = new ActionFormData().title("What Gets Cleaned Up");
  for (const group of GROUPS) form.button(group.title);
  form.button("Mobs from other add-ons").button("Back");
  const response = await show(form, player);
  if (!response) return;
  if (response.selection < GROUPS.length) return groupForm(player, GROUPS[response.selection]);
  if (response.selection === GROUPS.length) return customForm(player);
  return mainMenu(player);
}

async function groupForm(player, group) {
  const saved = readJson(KEY_TYPES, {});
  const form = new ModalFormData().title(group.title);
  for (const [id, on] of group.types) form.toggle(nameOf(id), { defaultValue: saved[id] ?? on });
  form.submitButton("Save");
  const response = await show(form, player);
  if (!response) return;
  group.types.forEach(([id], i) => (saved[id] = response.formValues[i] === true));
  world.setDynamicProperty(KEY_TYPES, JSON.stringify(saved));
  player.sendMessage(`${PREFIX}§eSaved. ${enabledTypes().length} kinds of things are cleaned up.`);
  return typesMenu(player);
}

async function customForm(player) {
  const current = readJson(KEY_CUSTOM, []);
  const response = await show(
    new ModalFormData()
      .title("Mobs From Other Add-ons")
      .textField(
        "Entity IDs to clean up, separated by commas. /summon suggests the IDs as you type.",
        "mod:mob_one, mod:mob_two",
        { defaultValue: current.join(", ") }
      )
      .submitButton("Save"),
    player
  );
  if (!response) return;
  const ids = String(response.formValues[0])
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(s));
  const unique = [...new Set(ids)];
  world.setDynamicProperty(KEY_CUSTOM, JSON.stringify(unique));
  player.sendMessage(`${PREFIX}§eSaved ${unique.length} add-on mob${unique.length === 1 ? "" : "s"}.`);
  return typesMenu(player);
}
