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

// The second value is the default: the common hostile mobs and loose items are on;
// bosses, neutral mobs, animals, villagers and golems start off.
// Unknown IDs are skipped, so a mob that a Minecraft version doesn't have is harmless.
const GROUPS = [
  {
    title: "Hostile mobs",
    types: [
      ["zombie", true], ["zombie_villager", false], ["husk", true], ["drowned", true],
      ["skeleton", true], ["stray", true], ["bogged", false], ["parched", true],
      ["wither_skeleton", true], ["creeper", true], ["spider", true], ["cave_spider", true],
      ["enderman", true], ["endermite", false], ["silverfish", true], ["slime", true],
      ["magma_cube", false], ["witch", true], ["pillager", true], ["vindicator", false],
      ["evoker", false], ["ravager", false], ["vex", false], ["phantom", false],
      ["blaze", false], ["ghast", false], ["guardian", false], ["elder_guardian", false],
      ["shulker", false], ["hoglin", false], ["zoglin", false], ["piglin", false],
      ["piglin_brute", false], ["zombified_piglin", false], ["breeze", false], ["creaking", false],
      ["camel_husk", false], ["zombie_nautilus", false], ["warden", false], ["wither", false],
    ],
  },
  {
    title: "Animals",
    types: [
      ["cow", false], ["mooshroom", false], ["sheep", false], ["pig", false],
      ["chicken", false], ["rabbit", false], ["goat", false], ["horse", false],
      ["donkey", false], ["mule", false], ["skeleton_horse", false], ["zombie_horse", false],
      ["llama", false], ["trader_llama", false], ["camel", false], ["fox", false],
      ["wolf", false], ["cat", false], ["ocelot", false], ["parrot", false],
      ["panda", false], ["polar_bear", false], ["bee", false], ["bat", false],
      ["frog", false], ["tadpole", false], ["axolotl", false], ["turtle", false],
      ["armadillo", false], ["sniffer", false], ["strider", false], ["happy_ghast", false],
      ["dolphin", false], ["nautilus", false], ["squid", false], ["glow_squid", false],
      ["cod", false], ["salmon", false], ["tropicalfish", false], ["pufferfish", false],
    ],
  },
  {
    title: "Villagers and golems",
    types: [
      ["villager_v2", false], ["wandering_trader", false], ["allay", false],
      ["iron_golem", false], ["snow_golem", false], ["copper_golem", false],
    ],
  },
  {
    title: "Dropped items and projectiles",
    noLoot: true, // always just removed, even with "Mobs drop loot" on
    types: [
      ["item", true], ["xp_orb", true], ["arrow", true], ["thrown_trident", false],
      ["falling_block", false], ["snowball", false], ["egg", false], ["potion", false],
      ["fireball", false], ["wind_charge", false], ["shulker_bullet", false],
      ["fishing_hook", false],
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

// Settings whose Minecraft entity IDs differ from the setting name, or that cover
// more than one ID. Anything not listed here is minecraft:<setting name>.
const IDS = {
  evoker: ["evocation_illager"],
  zombie_villager: ["zombie_villager", "zombie_villager_v2"],
  zombified_piglin: ["zombie_pigman"],
  villager_v2: ["villager_v2", "villager"],
  potion: ["splash_potion", "lingering_potion"],
  fireball: ["fireball", "small_fireball"],
  wind_charge: ["wind_charge_projectile", "breeze_wind_charge_projectile"],
};

const NAMES = {
  item: "Dropped items",
  xp_orb: "XP orbs",
  thrown_trident: "Thrown tridents",
  falling_block: "Falling sand and gravel",
  villager_v2: "Villagers",
  tropicalfish: "Tropical fish",
  potion: "Thrown potions",
  fireball: "Fireballs",
  wind_charge: "Wind charges",
  fishing_hook: "Fishing bobbers",
  tnt_minecart: "Minecarts with TNT",
  chest_minecart: "Minecarts with chests",
  hopper_minecart: "Minecarts with hoppers",
  command_block_minecart: "Minecarts with command blocks",
};

// How the cleanup report counts things: "1 Zombie", "4 Zombies". Settings named in
// NAMES are already plural, so they get a singular here; everything else gets an
// -s plural unless it's listed in PLURALS.
const SINGULARS = {
  item: "Dropped item",
  xp_orb: "XP orb",
  thrown_trident: "Thrown trident",
  falling_block: "Falling block",
  villager_v2: "Villager",
  potion: "Thrown potion",
  fireball: "Fireball",
  wind_charge: "Wind charge",
  fishing_hook: "Fishing bobber",
  tnt_minecart: "Minecart with TNT",
  chest_minecart: "Minecart with a chest",
  hopper_minecart: "Minecart with a hopper",
  command_block_minecart: "Minecart with a command block",
};
const PLURALS = {
  sheep: "Sheep",
  cod: "Cod",
  salmon: "Salmon",
  pufferfish: "Pufferfish",
  silverfish: "Silverfish",
  squid: "Squid",
  glow_squid: "Glow squid",
  drowned: "Drowned",
  bogged: "Bogged",
  parched: "Parched",
  wolf: "Wolves",
  fox: "Foxes",
  witch: "Witches",
  vex: "Vexes",
};

// [singular, plural] for the report.
function countNames(key) {
  const short = key.replace(/^minecraft:/, "");
  const name = nameOf(key);
  if (SINGULARS[short]) return [SINGULARS[short], name];
  if (NAMES[short]) return [name, name]; // "Tropical fish"
  if (PLURALS[short]) return [name, PLURALS[short]];
  return [name, /(s|x|ch|sh)$/.test(name) ? `${name}es` : `${name}s`];
}

const DIMENSIONS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];

const KEY_TYPES = "thecoberto:cleanup_types"; // JSON { "zombie": true, ... }
const KEY_CUSTOM = "thecoberto:cleanup_custom"; // JSON [ "mod:mob", ... ]
const KEY_TIMER = "thecoberto:cleanup_timer"; // JSON { on, minutes, warnSeconds }
const KEY_LEFT = "thecoberto:cleanup_seconds_left";
const KEY_LAST = "thecoberto:cleanup_last"; // JSON { by, at, total, counts: [[name, n], ...] }
const KEY_DROPS = "thecoberto:cleanup_drops"; // true: mobs are killed and drop loot (no XP: that needs a player kill)

function dropsLoot() {
  return world.getDynamicProperty(KEY_DROPS) === true;
}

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

// What's turned on: [{ names: [singular, plural], ids: ["minecraft:..."], canDrop }].
function enabledTypes() {
  const saved = readJson(KEY_TYPES, {});
  const kinds = [];
  for (const group of GROUPS) {
    for (const [key, on] of group.types) {
      if (!(saved[key] ?? on)) continue;
      const ids = (IDS[key] ?? [key]).map((id) => `minecraft:${id}`);
      kinds.push({ names: countNames(key), ids, canDrop: !group.noLoot });
    }
  }
  for (const id of readJson(KEY_CUSTOM, [])) kinds.push({ names: countNames(id), ids: [id], canDrop: true });
  return kinds;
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

// reason starts the chat message; by says who or what ran it, for the report.
function runCleanup(reason, by) {
  const counts = new Map();
  let total = 0;
  const types = enabledTypes();
  const dropLoot = dropsLoot();
  for (const dimensionId of DIMENSIONS) {
    let dimension;
    try {
      dimension = world.getDimension(dimensionId);
    } catch {
      continue;
    }
    for (const kind of types) {
      const { ids, canDrop } = kind;
      for (const type of ids) {
        let entities;
        try {
          entities = dimension.getEntities({ type });
        } catch {
          continue; // Unknown type, like a mob from an add-on that isn't installed.
        }
        for (const entity of entities) {
          if (isProtected(entity)) continue;
          try {
            // Removing drops nothing. With loot on, mobs are killed instead (kill()
            // is false when something stops the death, so fall back to removing).
            if (!(dropLoot && canDrop && entity.getComponent("minecraft:health") && entity.kill())) {
              entity.remove();
            }
            counts.set(kind, (counts.get(kind) ?? 0) + 1);
            total++;
          } catch {}
        }
      }
    }
  }

  const sorted = [...counts.entries()]
    .map(([kind, n]) => [kind.names[n === 1 ? 0 : 1], n])
    .sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 5).map(([name, n]) => `${n} ${name}`);
  const more = sorted.length > 5 ? ", ...§r\n§7Open /thecoberto:cleanup to see everything." : "";
  world.sendMessage(
    total === 0
      ? `${PREFIX}§e${reason}: nothing to clean up.`
      : `${PREFIX}§e${reason}: removed ${total} (${top.join(", ")}${more}).`
  );
  const report = { by, at: Date.now(), total, counts: sorted };
  try {
    world.setDynamicProperty(KEY_LAST, JSON.stringify(report));
  } catch {}
  for (const player of world.getPlayers()) {
    try {
      player.playSound("random.toast");
    } catch {}
  }
  return report;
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
    runCleanup("Automatic cleanup", "The automatic cleanup timer");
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
        system.run(() => runCleanup("Cleanup", "A command block or the server console"));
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
  if (id === "thecoberto:cleanup") runCleanup("Cleanup", "/function cleanup");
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
      .button("What gets cleaned up")
      .button("View last cleanup"),
    player
  );
  if (!response) return;
  if (response.selection === 0) return reportForm(player, runCleanup(`${player.name} ran a cleanup`, player.name));
  if (response.selection === 1) return t.on ? timerMenu(player) : timerForm(player);
  if (response.selection === 2) return typesMenu(player);
  if (response.selection === 3) return reportForm(player, readJson(KEY_LAST, undefined));
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

// "8 seconds ago", "3 minutes ago", "1 hour 20 minutes ago", "2 days ago".
function describeAgo(at) {
  const seconds = Math.max(0, Math.floor((Date.now() - Number(at)) / 1000));
  if (!Number.isFinite(seconds)) return "a while ago";
  if (seconds < 1) return "less than a second ago";
  if (seconds < 60) return `${plural(seconds, "second")} ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${plural(minutes, "minute")} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    const rest = minutes % 60;
    return `${plural(hours, "hour")}${rest ? ` ${plural(rest, "minute")}` : ""} ago`;
  }
  return `${plural(Math.floor(hours / 24), "day")} ago`;
}

// Everything the last cleanup removed, since the chat message only fits the top 5.
async function reportForm(player, report) {
  let body;
  if (!report || !Array.isArray(report.counts)) {
    body = "No cleanup has run in this world yet.";
  } else {
    const header =
      `§7Run by:§r ${report.by ?? "Unknown"}\n` +
      `§7When:§r ${describeAgo(report.at)}\n` +
      `§7Removed:§r ${plural(report.total, "thing")}`;
    const lines = report.counts.map(([name, n]) => `§l${n}§r  ${name}`).join("\n");
    body = report.total === 0 ? `${header}\n\nThere was nothing to clean up.` : `${header}\n\n${lines}`;
  }
  const response = await show(
    new ActionFormData().title("Last Cleanup").body(body).button("Back"),
    player
  );
  if (response) return mainMenu(player);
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
  form
    .button("Mobs from other add-ons")
    .button(dropsLoot() ? "Mobs drop loot: §2On§r\nKilled: drops items" : "Mobs drop loot: §4Off§r\nRemoved: drops nothing")
    .button("Back");
  const response = await show(form, player);
  if (!response) return;
  if (response.selection < GROUPS.length) return groupForm(player, GROUPS[response.selection]);
  if (response.selection === GROUPS.length) return customForm(player);
  if (response.selection === GROUPS.length + 1) {
    const on = !dropsLoot();
    world.setDynamicProperty(KEY_DROPS, on);
    player.sendMessage(
      `${PREFIX}§e${on ? "Cleaned-up mobs now drop their items." : "Cleaned-up mobs no longer drop anything."}`
    );
    return typesMenu(player);
  }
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
