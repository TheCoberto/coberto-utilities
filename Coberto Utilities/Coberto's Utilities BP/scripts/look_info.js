import {
	system,
	world,
	Player,
	CustomCommandParamType,
	CommandPermissionLevel,
	CustomCommandStatus,
} from "@minecraft/server";

// ---------- Look Info ----------
// Shows what each player is looking at above the hotbar: the block or mob's name, the add-on it
// comes from and, for mobs, their health. Names are translated on the player's own device, so
// add-on blocks read "Oak Wood Lamp" instead of ntk:oak_wood_lamp.
// On for everyone by default; each player turns it off or on with /thecoberto:lookinfo.

const OFF = "thecoberto:look_info_off"; // player property: true = turned off
const REACH = 7; // blocks
const CHECK_TICKS = 4; // how often to look (5 times a second)
const RESEND_TICKS = 40; // re-show the same target every 2 seconds, so it doesn't fade

const S = "§"; // color code sign

// Add-on names for block and mob namespaces. Anything else shows its namespace, tidied up.
const SOURCES = {
	ntk: "Forsaken Odyssey",
	coberto: "Coberto's Utilities",
	thecoberto: "Coberto's Utilities",
	better_on_bedrock: "Better on Bedrock",
};

function sourceOf(typeId) {
	const namespace = typeId.split(":")[0];
	if (namespace === "minecraft") return undefined;
	if (SOURCES[namespace]) return SOURCES[namespace];
	return namespace
		.split(/[_-]/)
		.filter(Boolean)
		.map((word) => word[0].toUpperCase() + word.slice(1))
		.join(" ");
}

const isOff = (player) => player.getDynamicProperty(OFF) === true;

// The nearest block or mob in view, as { key, message }, or undefined.
function lookAt(player) {
	const eye = player.getHeadLocation();
	const blockHit = player.getBlockFromViewDirection({
		maxDistance: REACH,
		includeLiquidBlocks: false,
		includePassableBlocks: true,
	});
	const entityHit = player
		.getEntitiesFromViewDirection({ maxDistance: REACH })
		.find((hit) => hit.entity.isValid && hit.entity.getComponent("minecraft:health"));

	let blockDistance = Infinity;
	if (blockHit) {
		const { x, y, z } = blockHit.block.location;
		blockDistance = Math.hypot(x + 0.5 - eye.x, y + 0.5 - eye.y, z + 0.5 - eye.z);
	}

	if (entityHit && entityHit.distance < blockDistance) {
		const entity = entityHit.entity;
		const health = entity.getComponent("minecraft:health");
		const hp = Math.ceil(health.currentValue);
		const max = Math.ceil(health.effectiveMax);
		const name = entity.nameTag ? { text: entity.nameTag } : { translate: entity.localizationKey };
		const parts = [{ text: `${S}f` }, name, { text: ` ${S}c❤ ${hp}/${max}` }];
		const source = sourceOf(entity.typeId);
		if (source) parts.push({ text: ` ${S}7· ${S}9${source}` });
		return { key: `${entity.id}:${hp}`, message: { rawtext: parts } };
	}

	if (blockHit) {
		const block = blockHit.block;
		if (block.typeId === "minecraft:unknown") {
			return { key: "unknown", message: `${S}cUnknown block ${S}7(its add-on isn't installed)` };
		}
		const parts = [{ text: `${S}f` }, { translate: block.localizationKey }];
		const source = sourceOf(block.typeId);
		if (source) parts.push({ text: ` ${S}7· ${S}9${source}` });
		return { key: block.typeId, message: { rawtext: parts } };
	}
	return undefined;
}

const shown = new Map(); // player id -> { key, tick }

system.runInterval(() => {
	for (const player of world.getAllPlayers()) {
		if (isOff(player)) continue;
		let target;
		try {
			target = lookAt(player);
		} catch {
			continue; // the player or target went away mid-check
		}
		if (!target) {
			shown.delete(player.id); // let the last one fade on its own
			continue;
		}
		const last = shown.get(player.id);
		if (last && last.key === target.key && system.currentTick - last.tick < RESEND_TICKS) continue;
		player.onScreenDisplay.setActionBar(target.message);
		shown.set(player.id, { key: target.key, tick: system.currentTick });
	}
}, CHECK_TICKS);

world.afterEvents.playerLeave.subscribe(({ playerId }) => shown.delete(playerId));

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "thecoberto:lookinfo",
			description: "Show or hide what you're looking at above the hotbar",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
			optionalParameters: [{ type: CustomCommandParamType.Boolean, name: "show" }],
		},
		(origin, show) => {
			const player = origin.sourceEntity;
			if (!(player instanceof Player)) {
				return { status: CustomCommandStatus.Failure, message: "Only players can use this." };
			}
			const on = show ?? isOff(player); // no value: switch it
			// Player properties can't be saved from inside a command, so save next tick.
			system.run(() => {
				if (player.isValid) player.setDynamicProperty(OFF, on ? undefined : true);
			});
			return {
				status: CustomCommandStatus.Success,
				message: on
					? `Look Info is ${S}aon${S}r: what you look at shows above the hotbar.`
					: `Look Info is ${S}coff${S}r. Use /thecoberto:lookinfo to turn it back on.`,
			};
		}
	);
});
