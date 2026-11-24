import {
	system,
	world,
	CommandPermissionLevel,
	CustomCommandParamType,
	CustomCommandStatus,
} from "@minecraft/server";

// Teams: stops player-vs-player damage between teammates, for civilians and
// inside adventure zones. Operators set teams up in game with /thecoberto:team*.
// Lava and fire can't be used near civilians or in adventure zones.
//
// This file is the same in the Teams pack and in Coberto's Utilities.
// Keep the two copies the same.
//
// A team is a name saved in the world. A player is on a team when they have
// a tag with the team's name, so /tag and command blocks work too, and
// selectors like @a[tag=Cobertica] pick out a team.

const TEAMS_KEY = "thecoberto:teams";
const CIVILIAN_TAG = "Civilian";
const ADVENTURE_ZONE_TAG = "inside_adventure_zone";
const RESERVED = [CIVILIAN_TAG, ADVENTURE_ZONE_TAG].map((t) => t.toLowerCase());
const NAME_PATTERN = /^[A-Za-z0-9_-]{1,24}$/;
const PREFIX = "§6Teams:§r";

// ---------- Saved teams ----------

let cache;

function getTeams() {
	if (cache) return cache;
	cache = [];
	try {
		const raw = world.getDynamicProperty(TEAMS_KEY);
		if (typeof raw === "string") cache = JSON.parse(raw).filter((t) => typeof t === "string");
	} catch {
		// Bad or missing data: start with no teams.
	}
	return cache;
}

function saveTeams(teams) {
	cache = teams;
	world.setDynamicProperty(TEAMS_KEY, JSON.stringify(teams));
}

// Team names are matched without caring about capitals.
const findTeam = (name) => getTeams().find((t) => t.toLowerCase() === name.toLowerCase());

const teamOf = (player) => getTeams().find((t) => player.hasTag(t));

// ---------- Blocking PvP ----------

// The player behind the damage: the player themselves, or the owner of the
// arrow, trident or tamed pet that did it.
function responsiblePlayer(entity) {
	if (!entity?.isValid) return undefined;
	if (entity.typeId === "minecraft:player") return entity;
	try {
		return entity.getComponent("minecraft:tameable")?.tamedToPlayer;
	} catch {
		return undefined;
	}
}

function pvpBlocked(victim, attacker) {
	for (const tag of [CIVILIAN_TAG, ADVENTURE_ZONE_TAG]) {
		if (victim.hasTag(tag) || attacker.hasTag(tag)) return true;
	}
	return getTeams().some((t) => victim.hasTag(t) && attacker.hasTag(t));
}

world.beforeEvents.entityHurt.subscribe(
	(event) => {
		const attacker = responsiblePlayer(event.damageSource.damagingEntity);
		if (!attacker || attacker.id === event.hurtEntity.id) return; // hurting yourself is fine
		if (pvpBlocked(event.hurtEntity, attacker)) event.cancel = true;
	},
	{ entityTypes: ["minecraft:player"] }
);

// Lava and fire hurt without an attacker, so the check above can't catch them.
// Instead, they can't be used near protected players (or by them near anyone).
const FIRE_ITEMS = ["minecraft:lava_bucket", "minecraft:flint_and_steel", "minecraft:fire_charge"];
const FIRE_RADIUS = 5;

const isProtected = (player) => player.hasTag(CIVILIAN_TAG) || player.hasTag(ADVENTURE_ZONE_TAG);

world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
	const { player, block, itemStack } = event;
	if (!itemStack || !FIRE_ITEMS.includes(itemStack.typeId)) return;
	const at = { x: block.location.x + 0.5, y: block.location.y + 0.5, z: block.location.z + 0.5 };
	const userProtected = isProtected(player);
	const near = block.dimension.getPlayers({ location: at, maxDistance: FIRE_RADIUS })
		.find((p) => p.id !== player.id && (userProtected || isProtected(p)));
	if (!near) return;
	event.cancel = true;
	const name = near.name;
	system.run(() => player.isValid && player.onScreenDisplay.setActionBar(`§cYou can't use lava or fire this close to ${name}.`));
});

// ---------- Commands ----------

const operatorsOnly = {
	permissionLevel: CommandPermissionLevel.GameDirectors,
	cheatsRequired: false,
};

const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const fail = (message) => ({ status: CustomCommandStatus.Failure, message });

// Commands can't change the world directly, so changes run on the next tick.
const later = (change) => system.run(change);

const names = (players) => players.map((p) => p.name).join(", ");

system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
	registry.registerCommand(
		{
			name: "thecoberto:teamcreate",
			description: "Create a team. Its members are the players with a tag of the same name.",
			...operatorsOnly,
			mandatoryParameters: [{ type: CustomCommandParamType.String, name: "team" }],
		},
		(origin, name) => {
			if (!NAME_PATTERN.test(name)) {
				return fail("Team names are 1-24 letters, numbers, _ or -, with no spaces.");
			}
			if (RESERVED.includes(name.toLowerCase())) return fail(`${name} is already used for something else.`);
			if (findTeam(name)) return fail(`There's already a team called ${findTeam(name)}.`);
			later(() => {
				saveTeams([...getTeams(), name]);
				world.sendMessage(`${PREFIX} Created team §e${name}§r. Teammates can't hurt each other.`);
			});
			return ok(`Add players with /thecoberto:teamjoin <players> ${name}`);
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:teamdelete",
			description: "Delete a team and take everyone off it",
			...operatorsOnly,
			mandatoryParameters: [{ type: CustomCommandParamType.String, name: "team" }],
		},
		(origin, name) => {
			const team = findTeam(name);
			if (!team) return fail(`There's no team called ${name}. See /thecoberto:teams.`);
			later(() => {
				saveTeams(getTeams().filter((t) => t !== team));
				for (const p of world.getPlayers({ tags: [team] })) p.removeTag(team);
				world.sendMessage(`${PREFIX} Deleted team §e${team}§r.`);
			});
			return ok();
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:teamjoin",
			description: "Put players on a team (and take them off any other team)",
			...operatorsOnly,
			mandatoryParameters: [
				{ type: CustomCommandParamType.PlayerSelector, name: "players" },
				{ type: CustomCommandParamType.String, name: "team" },
			],
		},
		(origin, players, name) => {
			const team = findTeam(name);
			if (!team) return fail(`There's no team called ${name}. Create it with /thecoberto:teamcreate ${name}`);
			if (!players.length) return fail("No players matched.");
			later(() => {
				for (const p of players) {
					if (!p.isValid) continue;
					for (const t of getTeams()) if (t !== team) p.removeTag(t);
					p.addTag(team);
					p.sendMessage(`${PREFIX} You're now on team §e${team}§r.`);
				}
			});
			return ok(`Added ${names(players)} to ${team}.`);
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:teamleave",
			description: "Take players off their team",
			...operatorsOnly,
			mandatoryParameters: [{ type: CustomCommandParamType.PlayerSelector, name: "players" }],
		},
		(origin, players) => {
			if (!players.length) return fail("No players matched.");
			later(() => {
				for (const p of players) {
					if (!p.isValid) continue;
					const team = teamOf(p);
					if (!team) continue;
					for (const t of getTeams()) p.removeTag(t);
					p.sendMessage(`${PREFIX} You're no longer on team §e${team}§r.`);
				}
			});
			return ok(`Took ${names(players)} off their team.`);
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:civilian",
			description: "Make players civilians (no PvP either way), or not",
			...operatorsOnly,
			mandatoryParameters: [
				{ type: CustomCommandParamType.PlayerSelector, name: "players" },
				{ type: CustomCommandParamType.Boolean, name: "civilian" },
			],
		},
		(origin, players, civilian) => {
			if (!players.length) return fail("No players matched.");
			later(() => {
				for (const p of players) {
					if (!p.isValid) continue;
					if (civilian) p.addTag(CIVILIAN_TAG);
					else p.removeTag(CIVILIAN_TAG);
					p.sendMessage(
						civilian
							? `${PREFIX} You're now a §acivilian§r: players can't hurt you and you can't hurt them.`
							: `${PREFIX} You're no longer a civilian. PvP applies to you again.`
					);
				}
			});
			return ok(`${names(players)} ${civilian ? "are now civilians" : "are no longer civilians"}.`);
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:teams",
			description: "List the teams and who's on them",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
		},
		() => ok(describeTeams())
	);
});

function describeTeams() {
	const teams = getTeams();
	const online = world.getPlayers();
	const lines = [];
	if (!teams.length) {
		lines.push(`${PREFIX} No teams yet. Operators can make one with /thecoberto:teamcreate <name>.`);
	} else {
		lines.push(`${PREFIX} ${teams.length} team(s). Online members:`);
		for (const t of teams) {
			const members = online.filter((p) => p.hasTag(t));
			lines.push(`§e${t}§r: ${members.length ? names(members) : "§7nobody online§r"}`);
		}
	}
	const civilians = online.filter((p) => p.hasTag(CIVILIAN_TAG));
	if (civilians.length) lines.push(`§aCivilians§r: ${names(civilians)}`);
	return lines.join("\n");
}
