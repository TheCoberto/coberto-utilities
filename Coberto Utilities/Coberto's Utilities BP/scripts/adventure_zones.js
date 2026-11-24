import {
	system,
	world,
	GameMode,
	CustomCommandParamType,
	CommandPermissionLevel,
	CustomCommandStatus,
} from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";

// Adventure zones: areas where players are switched to Adventure mode, and
// back to Survival when they leave. Replaces the usual pair of command blocks.
// Players inside also get the inside_adventure_zone tag, which Teams uses to
// block PvP. Only players who were in Survival are changed, so operators in
// Creative or Spectator are left alone. Zones are saved in the world.

const ZONES_KEY = "thecoberto:adventure_zones";
const ZONE_TAG = "inside_adventure_zone"; // same tag as teams.js
const CHANGED_TAG = "coberto_zone_adventure"; // we put them in Adventure, so we put them back
const PREFIX = "§2Zones:§r";

// ---------- Saved zones ----------
// { name, dimension, x, y, z, radius, column (ignore height), enabled, enterMessage, leaveMessage }

let zones;

function getZones() {
	if (zones) return zones;
	try {
		const raw = world.getDynamicProperty(ZONES_KEY);
		zones = typeof raw === "string" ? JSON.parse(raw) : [];
	} catch {
		zones = [];
	}
	return zones;
}

function saveZones() {
	world.setDynamicProperty(ZONES_KEY, JSON.stringify(zones));
}

const findZone = (name) => getZones().find((z) => z.name.toLowerCase() === String(name).toLowerCase());
const dimName = (id) => id.replace("minecraft:", "").replace("the_end", "End").replace("overworld", "Overworld").replace("nether", "Nether");
const describe = (z) =>
	`§e${z.name}§r${z.enabled ? "" : " §c(off)§r"}: ${dimName(z.dimension)} ${z.x} ${z.y} ${z.z}, radius ${z.radius}${z.column ? " (all heights)" : ""}`;

function contains(zone, player) {
	if (!zone.enabled || player.dimension.id !== zone.dimension) return false;
	const { x, y, z } = player.location;
	const dx = x - (zone.x + 0.5);
	const dz = z - (zone.z + 0.5);
	const dy = zone.column ? 0 : y - zone.y;
	return dx * dx + dy * dy + dz * dz <= zone.radius * zone.radius;
}

// ---------- Entering and leaving ----------

function fill(message, player, zone) {
	return message.replaceAll("{player}", player.name).replaceAll("{zone}", zone.name).replace(/&([0-9a-fk-or])/g, "§$1");
}

function check(player) {
	const zone = getZones().find((z) => contains(z, player));
	const wasInside = player.hasTag(ZONE_TAG);

	if (zone) {
		if (!wasInside) {
			player.addTag(ZONE_TAG);
			if (zone.enterMessage) player.onScreenDisplay.setActionBar(fill(zone.enterMessage, player, zone));
		}
		// Checked every time, so someone switched to Survival inside goes back to Adventure.
		if (player.getGameMode() === GameMode.Survival) {
			player.setGameMode(GameMode.Adventure);
			player.addTag(CHANGED_TAG);
		}
	} else if (wasInside || player.hasTag(CHANGED_TAG)) {
		player.removeTag(ZONE_TAG);
		if (player.hasTag(CHANGED_TAG)) {
			player.removeTag(CHANGED_TAG);
			if (player.getGameMode() === GameMode.Adventure) player.setGameMode(GameMode.Survival);
		}
		const left = lastZone.get(player.id);
		if (left?.leaveMessage) player.onScreenDisplay.setActionBar(fill(left.leaveMessage, player, left));
	}
	if (zone) lastZone.set(player.id, zone);
}

const lastZone = new Map(); // player id -> zone they were last in, for the leave message

system.runInterval(() => {
	for (const player of world.getAllPlayers()) {
		try {
			check(player);
		} catch {}
	}
}, 10);

world.afterEvents.playerLeave.subscribe(({ playerId }) => lastZone.delete(playerId));

// ---------- Commands ----------

function sourcePlace(origin) {
	const from = origin.sourceEntity ?? origin.sourceBlock;
	if (!from) return undefined;
	const loc = from.location;
	return { dimension: from.dimension.id, x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) };
}

const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const fail = (message) => ({ status: CustomCommandStatus.Failure, message });

system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
	registry.registerCommand(
		{
			name: "thecoberto:zonecreate",
			description: "Make an adventure zone centered where you stand",
			permissionLevel: CommandPermissionLevel.GameDirectors,
			cheatsRequired: false,
			mandatoryParameters: [
				{ type: CustomCommandParamType.String, name: "name" },
				{ type: CustomCommandParamType.Integer, name: "radius" },
			],
			optionalParameters: [{ type: CustomCommandParamType.Boolean, name: "allHeights" }],
		},
		(origin, name, radius, allHeights) => {
			const place = sourcePlace(origin);
			if (!place) return fail("Run /thecoberto:zonecreate in game or from a command block.");
			if (findZone(name)) return fail(`There's already a zone called ${name}. Use /thecoberto:zone ${name} to change it.`);
			if (radius < 1) return fail("The radius must be at least 1.");
			const zone = {
				name,
				...place,
				radius,
				column: allHeights === true,
				enabled: true,
				enterMessage: "&aEntering {zone}",
				leaveMessage: "&7Leaving {zone}",
			};
			system.run(() => {
				getZones().push(zone);
				saveZones();
			});
			return ok(`${PREFIX} Created ${describe(zone)}.`);
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:zonedelete",
			description: "Delete an adventure zone",
			permissionLevel: CommandPermissionLevel.GameDirectors,
			cheatsRequired: false,
			mandatoryParameters: [{ type: CustomCommandParamType.String, name: "name" }],
		},
		(origin, name) => {
			const zone = findZone(name);
			if (!zone) return fail(`No zone called ${name}. Use /thecoberto:zones to see them.`);
			system.run(() => {
				zones = getZones().filter((z) => z !== zone);
				saveZones();
			});
			return ok(`${PREFIX} Deleted ${zone.name}. Players inside go back to Survival.`);
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:zones",
			description: "List the adventure zones",
			permissionLevel: CommandPermissionLevel.GameDirectors,
			cheatsRequired: false,
		},
		() => {
			const list = getZones();
			if (!list.length) return ok(`${PREFIX} No zones yet. Stand in the middle and use /thecoberto:zonecreate <name> <radius>.`);
			return ok([`${PREFIX} ${list.length} zone(s):`, ...list.map((z) => ` ${describe(z)}`)].join("\n"));
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:zone",
			description: "Change an adventure zone, or pick one from a menu",
			permissionLevel: CommandPermissionLevel.GameDirectors,
			cheatsRequired: false,
			optionalParameters: [{ type: CustomCommandParamType.String, name: "name" }],
		},
		(origin, name) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") return fail("Run /thecoberto:zone from in-game chat.");
			let zone;
			if (name !== undefined) {
				zone = findZone(name);
				if (!zone) return fail(`No zone called ${name}. Use /thecoberto:zones to see them.`);
			}
			system.run(() => showWhenChatCloses(player, (p) => (zone ? editZone(p, zone) : zoneList(p))));
			return ok("Close chat to open the zone settings.");
		}
	);
});

// ---------- Menus (/thecoberto:zone) ----------

async function showWhenChatCloses(player, menu, tries = 0) {
	try {
		await menu(player);
	} catch (e) {
		if (String(e).includes("UserBusy") && tries < 200 && player.isValid) {
			system.runTimeout(() => showWhenChatCloses(player, menu, tries + 1), 1);
		} else {
			console.warn(`[Zones] ${e}`);
		}
	}
}

async function show(player, form) {
	const response = await form.show(player);
	if (response.cancelationReason === "UserBusy") throw new Error("UserBusy");
	return response.canceled || !player.isValid ? undefined : response;
}

async function zoneList(player) {
	const list = getZones();
	const form = new ActionFormData()
		.title("§2Adventure Zones")
		.body(list.length ? "Pick a zone to change it." : "No zones yet. Make one here, centered where you stand.");
	for (const z of list) form.button(`${z.name}${z.enabled ? "" : " §c(off)"}\n§8${dimName(z.dimension)} ${z.x} ${z.y} ${z.z}, radius ${z.radius}`);
	form.button("§2+ New zone here");
	const response = await show(player, form);
	if (!response) return;
	if (response.selection < list.length) await editZone(player, list[response.selection]);
	else await newZone(player);
}

async function newZone(player) {
	const form = new ModalFormData()
		.title("New zone")
		.textField("Name", "spawn")
		.slider("Radius", 1, 200, { valueStep: 1, defaultValue: 30 })
		.toggle("All heights (ignore Y, like a column)", { defaultValue: false });
	const response = await show(player, form);
	if (!response) return;
	const [rawName, radius, column] = response.formValues;
	const name = String(rawName).trim();
	if (!name) return player.sendMessage(`${PREFIX} §cGive the zone a name.`);
	if (findZone(name)) return player.sendMessage(`${PREFIX} §cThere's already a zone called ${name}.`);
	const { x, y, z } = player.location;
	const zone = {
		name,
		dimension: player.dimension.id,
		x: Math.floor(x),
		y: Math.floor(y),
		z: Math.floor(z),
		radius,
		column,
		enabled: true,
		enterMessage: "&aEntering {zone}",
		leaveMessage: "&7Leaving {zone}",
	};
	getZones().push(zone);
	saveZones();
	player.sendMessage(`${PREFIX} Created ${describe(zone)}.`);
}

async function editZone(player, zone) {
	const form = new ModalFormData()
		.title(`Zone: ${zone.name}`)
		.textField("Name", zone.name, { defaultValue: zone.name })
		.toggle("On", { defaultValue: zone.enabled })
		.slider("Radius", 1, Math.max(200, zone.radius), { valueStep: 1, defaultValue: zone.radius })
		.toggle("All heights (ignore Y, like a column)", { defaultValue: zone.column })
		.toggle(`Move the center to where I stand\n§8Now ${dimName(zone.dimension)} ${zone.x} ${zone.y} ${zone.z}`, { defaultValue: false })
		.textField("Message on entering ({player}, {zone}, & colors; blank = none)", "", { defaultValue: zone.enterMessage ?? "" })
		.textField("Message on leaving", "", { defaultValue: zone.leaveMessage ?? "" })
		.toggle("§cDelete this zone", { defaultValue: false });
	const response = await show(player, form);
	if (!response) return;
	const [rawName, enabled, radius, column, move, enterMessage, leaveMessage, remove] = response.formValues;

	if (remove) {
		zones = getZones().filter((z) => z !== zone);
		saveZones();
		player.sendMessage(`${PREFIX} Deleted ${zone.name}.`);
		return;
	}
	const name = String(rawName).trim() || zone.name;
	const clash = findZone(name);
	if (clash && clash !== zone) return player.sendMessage(`${PREFIX} §cThere's already a zone called ${name}.`);

	Object.assign(zone, { name, enabled, radius, column, enterMessage: String(enterMessage), leaveMessage: String(leaveMessage) });
	if (move) {
		const { x, y, z } = player.location;
		Object.assign(zone, { dimension: player.dimension.id, x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
	}
	saveZones();
	player.sendMessage(`${PREFIX} Saved ${describe(zone)}.`);
}
