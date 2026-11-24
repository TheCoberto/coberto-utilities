import {
	system,
	world,
	ItemStack,
	CommandPermissionLevel,
	CustomCommandStatus,
} from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";

// Loot crates: Crate, Spooky Crate and Holiday Crate blocks to hide around the
// map for events. Opening one pops out random loot and the crate disappears.
// Operators edit what each crate can drop with /thecoberto:crates (saved in the world).

const SETTINGS_KEY = "thecoberto:crates";

const CRATES = {
	"coberto:crate": { name: "Crate", color: "§6", particle: "minecraft:villager_happy" },
	"coberto:spooky_crate": { name: "Spooky Crate", color: "§5", particle: "minecraft:soul_particle" },
	"coberto:holiday_crate": { name: "Holiday Crate", color: "§c", particle: "minecraft:totem_particle" },
};

// weight = how often an item is picked compared to the others in the crate.
const COMMON_LOOT = [
	{ item: "minecraft:diamond", weight: 20, min: 1, max: 3 },
	{ item: "minecraft:emerald", weight: 25, min: 2, max: 6 },
	{ item: "minecraft:gold_ingot", weight: 30, min: 3, max: 8 },
	{ item: "minecraft:golden_carrot", weight: 30, min: 4, max: 12 },
	{ item: "minecraft:totem_of_undying", weight: 6, min: 1, max: 1 },
	{ item: "minecraft:undyed_shulker_box", weight: 4, min: 1, max: 1 },
	{ item: "minecraft:elytra", weight: 1, min: 1, max: 1 },
	// Mace parts
	{ item: "minecraft:heavy_core", weight: 1, min: 1, max: 1 },
	{ item: "minecraft:breeze_rod", weight: 3, min: 1, max: 3 },
];

const DEFAULTS = {
	"coberto:crate": { rollsMin: 2, rollsMax: 4, loot: COMMON_LOOT },
	"coberto:spooky_crate": {
		rollsMin: 3,
		rollsMax: 5,
		loot: [
			...COMMON_LOOT,
			{ item: "minecraft:carved_pumpkin", weight: 15, min: 1, max: 2 },
			{ item: "minecraft:lit_pumpkin", weight: 10, min: 1, max: 2 }, // jack o'lantern
		],
	},
	"coberto:holiday_crate": {
		rollsMin: 3,
		rollsMax: 5,
		loot: [
			...COMMON_LOOT,
			{ item: "minecraft:cookie", weight: 15, min: 4, max: 12 },
			{ item: "minecraft:snowball", weight: 15, min: 8, max: 16 },
		],
	},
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
		// Bad or missing settings: use the defaults.
	}
	cache = {};
	for (const id of Object.keys(CRATES)) cache[id] = structuredCopy(saved[id] ?? DEFAULTS[id]);
	return cache;
}

function saveSettings() {
	world.setDynamicProperty(SETTINGS_KEY, JSON.stringify(cache));
}

function structuredCopy(value) {
	return JSON.parse(JSON.stringify(value));
}

// ---------- Opening a crate ----------

const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

function rollLoot(crate) {
	const loot = crate.loot.filter((e) => e.weight > 0);
	const total = loot.reduce((sum, e) => sum + e.weight, 0);
	const drops = [];
	if (total <= 0) return drops;
	const rolls = randomInt(crate.rollsMin, crate.rollsMax);
	for (let i = 0; i < rolls; i++) {
		let pick = Math.random() * total;
		const entry = loot.find((e) => (pick -= e.weight) < 0) ?? loot[loot.length - 1];
		drops.push({ item: entry.item, amount: randomInt(entry.min, entry.max) });
	}
	return drops;
}

function openCrate(block, player) {
	const type = CRATES[block.typeId];
	const crate = getSettings()[block.typeId];
	if (!type || !crate) return;

	const center = block.center();
	const dimension = block.dimension;
	block.setType("minecraft:air");
	dimension.playSound("random.chestopen", center);
	dimension.playSound("random.levelup", center, { volume: 0.6, pitch: 1.4 });
	try {
		dimension.spawnParticle(type.particle, center);
	} catch {
		// Missing particle: no big deal.
	}

	const names = [];
	for (const { item, amount } of rollLoot(crate)) {
		try {
			let left = amount;
			while (left > 0) {
				const stack = new ItemStack(item, 1);
				const count = Math.min(left, stack.maxAmount);
				stack.amount = count;
				dimension.spawnItem(stack, center);
				left -= count;
			}
			names.push(`${amount}x ${prettyName(item)}`);
		} catch (e) {
			console.warn(`[Crates] Couldn't drop ${item}: ${e}`);
		}
	}

	const found = names.length ? names.join(", ") : "nothing... it was empty!";
	player.sendMessage(`${type.color}${type.name}:§r You found ${found}`);
	for (const rare of names.filter((n) => /(Elytra|Heavy Core)$/.test(n))) {
		world.sendMessage(`§6${player.name} found §d${rare.replace(/^\d+x /, "")}§6 in a ${type.name}!`);
	}
}

const NAMES = { "minecraft:lit_pumpkin": "Jack o'Lantern", "minecraft:undyed_shulker_box": "Shulker Box" };

function prettyName(item) {
	if (NAMES[item]) return NAMES[item];
	return item
		.replace(/^minecraft:/, "")
		.split("_")
		.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
		.join(" ");
}

system.beforeEvents.startup.subscribe(({ blockComponentRegistry, customCommandRegistry }) => {
	blockComponentRegistry.registerCustomComponent("coberto:loot_crate", {
		onPlayerInteract: ({ block, player }) => {
			if (player) openCrate(block, player);
		},
	});

	customCommandRegistry.registerCommand(
		{
			name: "thecoberto:crates",
			description: "Change what loot crates can drop",
			permissionLevel: CommandPermissionLevel.GameDirectors, // operators only
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") {
				return { status: CustomCommandStatus.Failure, message: "Run /thecoberto:crates from in-game chat." };
			}
			system.run(() => showWhenChatCloses(player, mainMenu));
			return { status: CustomCommandStatus.Success, message: "Close chat to open the crate settings." };
		}
	);
});

// ---------- Settings menus (/thecoberto:crates) ----------

// A form can't open while chat is still open, so keep trying for ~10 seconds.
async function showWhenChatCloses(player, menu, tries = 0) {
	try {
		await menu(player);
	} catch (e) {
		if (String(e).includes("UserBusy") && tries < 200 && player.isValid) {
			system.runTimeout(() => showWhenChatCloses(player, menu, tries + 1), 1);
		} else {
			console.warn(`[Crates] ${e}`);
		}
	}
}

async function show(player, form) {
	const response = await form.show(player);
	if (response.cancelationReason === "UserBusy") throw new Error("UserBusy");
	return response.canceled || !player.isValid ? undefined : response;
}

async function mainMenu(player) {
	const ids = Object.keys(CRATES);
	const form = new ActionFormData().title("§6Loot Crates").body("Pick a crate to change what it drops.");
	for (const id of ids) form.button(`${CRATES[id].color}${CRATES[id].name}`);
	const response = await show(player, form);
	if (response) await crateMenu(player, ids[response.selection]);
}

function chance(crate, entry) {
	const total = crate.loot.reduce((sum, e) => sum + Math.max(0, e.weight), 0);
	if (!total || entry.weight <= 0) return "0%";
	const pct = (entry.weight / total) * 100;
	return `${pct < 1 ? pct.toFixed(2) : pct.toFixed(1)}%`;
}

async function crateMenu(player, id) {
	const crate = getSettings()[id];
	const form = new ActionFormData()
		.title(`${CRATES[id].color}${CRATES[id].name}`)
		.body(
			`Gives ${crate.rollsMin}–${crate.rollsMax} items when opened. Each item is picked by chance.`
		);
	for (const entry of crate.loot) {
		form.button(
			`${prettyName(entry.item)} x${entry.min === entry.max ? entry.min : `${entry.min}-${entry.max}`}\n§8${chance(crate, entry)} each pick (weight ${entry.weight})`
		);
	}
	form.button("§2+ Add item");
	form.button("Number of items per crate");
	form.button("§cReset to defaults");
	form.button("Back");

	const response = await show(player, form);
	if (!response) return;
	const n = crate.loot.length;
	const s = response.selection;
	if (s < n) await editItem(player, id, s);
	else if (s === n) await editItem(player, id, -1);
	else if (s === n + 1) await editRolls(player, id);
	else if (s === n + 2) await resetCrate(player, id);
	else return mainMenu(player);
	if (player.isValid) await crateMenu(player, id);
}

async function editItem(player, id, index) {
	const crate = getSettings()[id];
	const entry = crate.loot[index] ?? { item: "minecraft:", weight: 10, min: 1, max: 1 };
	const isNew = index < 0;
	const form = new ModalFormData()
		.title(isNew ? "Add item" : `Edit ${prettyName(entry.item)}`)
		.textField("Item ID (like minecraft:diamond)", "minecraft:diamond", { defaultValue: entry.item })
		.textField("Weight (higher = more common, 0 = never)", "10", { defaultValue: String(entry.weight) })
		.textField("Least amount", "1", { defaultValue: String(entry.min) })
		.textField("Most amount", "1", { defaultValue: String(entry.max) });
	if (!isNew) form.toggle("§cRemove this item", { defaultValue: false });

	const response = await show(player, form);
	if (!response) return;
	const [rawItem, rawWeight, rawMin, rawMax, remove] = response.formValues;

	if (remove) {
		crate.loot.splice(index, 1);
		saveSettings();
		player.sendMessage(`§6Crates:§r Removed ${prettyName(entry.item)} from the ${CRATES[id].name}.`);
		return;
	}

	let item = String(rawItem).trim().toLowerCase();
	if (!item.includes(":")) item = `minecraft:${item}`;
	try {
		new ItemStack(item, 1);
	} catch {
		player.sendMessage(`§cCrates: "${item}" isn't an item.`);
		return;
	}
	const weight = Math.max(0, Number(rawWeight));
	const min = Math.max(1, Math.floor(Number(rawMin)));
	const max = Math.max(min, Math.floor(Number(rawMax)));
	if (![weight, min, max].every(Number.isFinite)) {
		player.sendMessage("§cCrates: weight and amounts must be numbers.");
		return;
	}

	const updated = { item, weight, min, max };
	if (isNew) crate.loot.push(updated);
	else crate.loot[index] = updated;
	saveSettings();
	player.sendMessage(`§6Crates:§r ${CRATES[id].name} now drops ${prettyName(item)} (${chance(crate, updated)} each pick).`);
}

async function editRolls(player, id) {
	const crate = getSettings()[id];
	const form = new ModalFormData()
		.title("Items per crate")
		.slider("Least items", 1, 27, { valueStep: 1, defaultValue: crate.rollsMin })
		.slider("Most items", 1, 27, { valueStep: 1, defaultValue: crate.rollsMax });
	const response = await show(player, form);
	if (!response) return;
	const [min, max] = response.formValues;
	crate.rollsMin = Math.min(min, max);
	crate.rollsMax = Math.max(min, max);
	saveSettings();
}

async function resetCrate(player, id) {
	const form = new ActionFormData()
		.title("Reset?")
		.body(`Put the ${CRATES[id].name}'s loot back to the defaults?`)
		.button("§cReset")
		.button("Cancel");
	const response = await show(player, form);
	if (response?.selection !== 0) return;
	getSettings()[id] = structuredCopy(DEFAULTS[id]);
	saveSettings();
	player.sendMessage(`§6Crates:§r ${CRATES[id].name} reset to the default loot.`);
}
