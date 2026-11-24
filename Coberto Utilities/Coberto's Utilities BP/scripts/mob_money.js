import {
	system,
	world,
	CommandPermissionLevel,
	CustomCommandParamType,
	CustomCommandStatus,
} from "@minecraft/server";

// Mob Money: players earn Money (the same scoreboard the slot machine uses)
// for killing mobs. Operators set it up with the /thecoberto:mobmoney* commands.
// Settings are saved in the world, so they survive restarts.

const SETTINGS_KEY = "thecoberto:mob_money";
const OBJECTIVE = "Money";
const MAX_AMOUNT = 1000000000; // scoreboards top out a little above 2 billion

// The "hostile" preset. Bosses pay more than the default range.
const HOSTILE_MOBS = {
	"minecraft:zombie": true,
	"minecraft:husk": true,
	"minecraft:drowned": true,
	"minecraft:zombie_villager_v2": true,
	"minecraft:zombie_pigman": true, // zombified piglin
	"minecraft:skeleton": true,
	"minecraft:stray": true,
	"minecraft:bogged": true,
	"minecraft:wither_skeleton": true,
	"minecraft:creeper": true,
	"minecraft:spider": true,
	"minecraft:cave_spider": true,
	"minecraft:enderman": true,
	"minecraft:endermite": true,
	"minecraft:silverfish": true,
	"minecraft:witch": true,
	"minecraft:slime": true,
	"minecraft:magma_cube": true,
	"minecraft:blaze": true,
	"minecraft:ghast": true,
	"minecraft:phantom": true,
	"minecraft:pillager": true,
	"minecraft:vindicator": true,
	"minecraft:evocation_illager": true,
	"minecraft:ravager": true,
	"minecraft:vex": true,
	"minecraft:guardian": true,
	"minecraft:shulker": true,
	"minecraft:hoglin": true,
	"minecraft:zoglin": true,
	"minecraft:piglin_brute": true,
	"minecraft:breeze": true,
	"minecraft:creaking": true,
	"minecraft:elder_guardian": { min: 50, max: 100 },
	"minecraft:warden": { min: 100, max: 200 },
	"minecraft:wither": { min: 250, max: 500 },
	"minecraft:ender_dragon": { min: 500, max: 1000 },
};

// Never pay for these, even with the "all" preset.
const NEVER_PAY = new Set(["minecraft:player", "minecraft:armor_stand"]);

const DEFAULTS = {
	enabled: false,
	min: 5,
	max: 25,
	notify: "actionbar", // chat | actionbar | both | none
	allMobs: false,
	// typeId -> true (default range), { min, max } (own range), or
	// false (never pays; only matters with allMobs)
	mobs: HOSTILE_MOBS,
};

// ---------- Settings ----------

let cache;

function getSettings() {
	if (cache) return cache;
	let saved = {};
	try {
		const raw = world.getDynamicProperty(SETTINGS_KEY);
		if (typeof raw === "string") saved = JSON.parse(raw);
	} catch {
		// Bad or missing settings: fall back to the defaults.
	}
	cache = { ...DEFAULTS, ...saved, mobs: { ...(saved.mobs ?? DEFAULTS.mobs) } };
	return cache;
}

// Commands can't change world data directly, so this runs on the next tick.
function changeSettings(change, announcement) {
	system.run(() => {
		const settings = getSettings();
		change(settings);
		world.setDynamicProperty(SETTINGS_KEY, JSON.stringify(settings));
		if (announcement) world.sendMessage(`§6Mob Money:§r ${announcement}`);
	});
}

// ---------- Paying out ----------

function rewardRange(settings, typeId) {
	if (NEVER_PAY.has(typeId)) return undefined;
	const entry = settings.mobs[typeId];
	if (entry === false) return undefined;
	if (entry && typeof entry === "object") return entry;
	if (entry === true || settings.allMobs) return { min: settings.min, max: settings.max };
	return undefined;
}

world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => {
	const settings = getSettings();
	if (!settings.enabled) return;

	// Arrows, tridents etc. count as a kill by the player who fired them.
	const killer = damageSource.damagingEntity;
	if (killer?.typeId !== "minecraft:player" || !killer.isValid) return;

	const typeId = deadEntity.typeId;
	const range = rewardRange(settings, typeId);
	if (!range) return;

	const amount = range.min + Math.floor(Math.random() * (range.max - range.min + 1));
	if (amount <= 0) return;

	try {
		const objective =
			world.scoreboard.getObjective(OBJECTIVE) ?? world.scoreboard.addObjective(OBJECTIVE, OBJECTIVE);
		objective.addScore(killer, amount);
	} catch (e) {
		console.warn(`[Mob Money] ${e}`);
		return;
	}

	const message = {
		rawtext: [
			{ text: `You got §a${formatNumber(amount)} Money§r. §7(` },
			{ translate: mobNameKey(typeId) },
			{ text: ")§r" },
		],
	};
	if (settings.notify === "chat" || settings.notify === "both") killer.sendMessage(message);
	if (settings.notify === "actionbar" || settings.notify === "both") {
		killer.onScreenDisplay.setActionBar({
			rawtext: [{ text: `§a+${formatNumber(amount)} Money` }],
		});
	}
});

// ---------- Commands ----------

const NOTIFY_MODES = ["chat", "actionbar", "both", "none"];
const PRESETS = ["hostile", "all", "none"];

const operatorsOnly = {
	permissionLevel: CommandPermissionLevel.GameDirectors,
	cheatsRequired: false,
};

const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const fail = (message) => ({ status: CustomCommandStatus.Failure, message });

system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
	registry.registerEnum("thecoberto:mobmoneynotify", NOTIFY_MODES);
	registry.registerEnum("thecoberto:mobmoneypreset", PRESETS);

	registry.registerCommand(
		{
			name: "thecoberto:mobmoney",
			description: "Turn Mob Money on or off, or show its settings",
			...operatorsOnly,
			optionalParameters: [{ type: CustomCommandParamType.Boolean, name: "enabled" }],
		},
		(origin, enabled) => {
			if (enabled === undefined) return ok(describeSettings(getSettings()));
			changeSettings(
				(s) => (s.enabled = enabled),
				enabled ? "§aOn§r. Players now earn Money for killing mobs." : "§cOff§r."
			);
			return ok();
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:mobmoneyrange",
			description: "Set how much Money a mob kill pays (picked at random between min and max)",
			...operatorsOnly,
			mandatoryParameters: [
				{ type: CustomCommandParamType.Integer, name: "min" },
				{ type: CustomCommandParamType.Integer, name: "max" },
			],
		},
		(origin, min, max) => {
			const error = checkRange(min, max);
			if (error) return fail(error);
			changeSettings((s) => {
				s.min = min;
				s.max = max;
			}, `Mob kills now pay ${rangeText({ min, max })}.`);
			return ok();
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:mobmoneyadd",
			description: "Make a mob pay Money, optionally with its own min and max",
			...operatorsOnly,
			mandatoryParameters: [{ type: CustomCommandParamType.EntityType, name: "mob" }],
			optionalParameters: [
				{ type: CustomCommandParamType.Integer, name: "min" },
				{ type: CustomCommandParamType.Integer, name: "max" },
			],
		},
		(origin, mob, min, max) => {
			const typeId = mob.id;
			if (NEVER_PAY.has(typeId)) return fail(`${shortName(typeId)} can't pay Money.`);
			if (min !== undefined && max === undefined) max = min; // one number = a fixed amount
			if (min !== undefined) {
				const error = checkRange(min, max);
				if (error) return fail(error);
			}
			changeSettings(
				(s) => (s.mobs[typeId] = min === undefined ? true : { min, max }),
				`${shortName(typeId)} now pays ${min === undefined ? "the default range" : rangeText({ min, max })}.`
			);
			return ok();
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:mobmoneyremove",
			description: "Stop a mob from paying Money",
			...operatorsOnly,
			mandatoryParameters: [{ type: CustomCommandParamType.EntityType, name: "mob" }],
		},
		(origin, mob) => {
			const typeId = mob.id;
			changeSettings((s) => {
				// With "all mobs" on, remember the mob as excluded.
				if (s.allMobs) s.mobs[typeId] = false;
				else delete s.mobs[typeId];
			}, `${shortName(typeId)} no longer pays Money.`);
			return ok();
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:mobmoneypreset",
			description: "Choose which mobs pay Money: hostile (default list), all, or none",
			...operatorsOnly,
			mandatoryParameters: [{ type: CustomCommandParamType.Enum, name: "thecoberto:mobmoneypreset" }],
		},
		(origin, preset) => {
			const announcements = {
				hostile: "Hostile mobs now pay Money (bosses pay extra).",
				all: "Every mob now pays Money.",
				none: "No mobs pay Money. Add some with /thecoberto:mobmoneyadd.",
			};
			changeSettings((s) => {
				s.allMobs = preset === "all";
				s.mobs = preset === "hostile" ? { ...HOSTILE_MOBS } : {};
			}, announcements[preset]);
			return ok();
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:mobmoneynotify",
			description: "Choose how players are told about Money from kills: chat, actionbar, both or none",
			...operatorsOnly,
			mandatoryParameters: [{ type: CustomCommandParamType.Enum, name: "thecoberto:mobmoneynotify" }],
		},
		(origin, mode) => {
			changeSettings((s) => (s.notify = mode), `Kill rewards now show ${notifyText(mode)}.`);
			return ok();
		}
	);
});

// ---------- Text ----------

function checkRange(min, max) {
	if (min < 0 || max < 0) return "Amounts can't be negative.";
	if (min > max) return "min can't be more than max.";
	if (max > MAX_AMOUNT) return `Amounts can be at most ${formatNumber(MAX_AMOUNT)}.`;
	return undefined;
}

function describeSettings(s) {
	const custom = [];
	const plain = [];
	const excluded = [];
	for (const [typeId, entry] of Object.entries(s.mobs)) {
		if (entry === false) excluded.push(shortName(typeId));
		else if (typeof entry === "object") custom.push(`${shortName(typeId)} (${rangeText(entry)})`);
		else plain.push(shortName(typeId));
	}

	const lines = [
		`§6Mob Money§r is ${s.enabled ? "§aon§r" : "§coff§r"}.`,
		`Default reward: ${rangeText(s)}. Shown ${notifyText(s.notify)}.`,
	];
	if (s.allMobs) {
		lines.push("Paying mobs: §eall§r" + (excluded.length ? `, except ${excluded.join(", ")}` : ""));
	} else {
		lines.push(`Paying mobs: ${plain.length ? plain.join(", ") : "§cnone§r"}`);
	}
	if (custom.length) lines.push(`Own ranges: ${custom.join(", ")}`);
	return lines.join("\n");
}

function rangeText({ min, max }) {
	return min === max ? `§a${formatNumber(min)}§r Money` : `§a${formatNumber(min)}-${formatNumber(max)}§r Money`;
}

function notifyText(mode) {
	return {
		chat: "in chat",
		actionbar: "above the hotbar",
		both: "in chat and above the hotbar",
		none: "nowhere (silent)",
	}[mode];
}

// "minecraft:zombie" -> "zombie"; other add-ons keep their namespace.
function shortName(typeId) {
	return typeId.startsWith("minecraft:") ? typeId.slice("minecraft:".length) : typeId;
}

// Translation key for the mob's in-game name, so it shows in the player's language.
function mobNameKey(typeId) {
	return `entity.${shortName(typeId)}.name`;
}

function formatNumber(n) {
	return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
