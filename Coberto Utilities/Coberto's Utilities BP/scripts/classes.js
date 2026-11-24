import {
	system,
	world,
	Player,
	EquipmentSlot,
	CommandPermissionLevel,
	CustomCommandParamType,
	CustomCommandStatus,
} from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";

// ---------- Classes ----------
// Players pick one class with /thecoberto:class. Each class gives lasting effects and
// sometimes a special ability. Picking a new class replaces the old one.
// The class is saved on the player, so it stays after logging out or dying.

const CLASS_KEY = "thecoberto:class";
const PREFIX = "§6Classes:§r";
const TICKS = 10; // how often effects are checked

// Lasting effects run 30 seconds and are topped up halfway, so they never
// flicker (Night Vision blinks under 10 seconds). Situational ones are short
// so they wear off soon after the situation ends. Regeneration needs a longer
// time to actually heal, because topping it up resets its healing timer.
const LASTING = 600;
const SHORT = 40;
const REGEN = 120;

const isNight = () => {
	const t = world.getTimeOfDay();
	return t >= 13000 && t < 23000;
};

function underOpenSky(player) {
	if (player.dimension.id !== "minecraft:overworld") return false;
	try {
		const top = player.dimension.getTopmostBlock({ x: player.location.x, z: player.location.z });
		return !top || top.location.y < player.location.y;
	} catch {
		return false;
	}
}

function hasOffhand(player) {
	try {
		return !!player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Offhand);
	} catch {
		return false;
	}
}

function standingOnNature(player) {
	try {
		const below = player.dimension.getBlock({
			x: player.location.x,
			y: player.location.y - 0.5,
			z: player.location.z,
		});
		return /grass|moss|dirt|podzol|mycelium|leaves|log|mud/.test(below?.typeId ?? "");
	} catch {
		return false;
	}
}

const isUndead = (entity) => {
	try {
		return entity.getComponent("minecraft:type_family")?.hasTypeFamily("undead") ?? false;
	} catch {
		return false;
	}
};

function heal(player, amount) {
	const health = player.getComponent("minecraft:health");
	if (health) health.setCurrentValue(Math.min(health.effectiveMax, health.currentValue + amount));
}

// e(id, level, duration): level 1 = amplifier 0.
const e = (id, level = 1, duration = LASTING) => ({ id, amplifier: level - 1, duration });

// effects(player) lists the effects to keep on the player right now.
const CLASSES = {
	warrior: {
		name: "Warrior",
		color: "§c",
		about: "Strength I and Haste I.",
		effects: () => [e("strength"), e("haste")],
	},
	acrobat: {
		name: "Acrobat",
		color: "§a",
		about: "Speed II and Jump Boost II. Never takes fall damage.",
		effects: () => [e("speed", 2), e("jump_boost", 2)],
	},
	ghoul: {
		name: "Ghoul",
		color: "§2",
		about: "Night Vision and Oozing. At night: Strength II, Speed I and Regeneration I. In daylight under the open sky: Weakness I.",
		effects: (p) => {
			const list = [e("night_vision"), e("oozing")];
			if (isNight()) list.push(e("strength", 2, SHORT), e("speed", 1, SHORT), e("regeneration", 1, REGEN));
			else if (underOpenSky(p)) list.push(e("weakness", 1, SHORT));
			return list;
		},
	},
	pyro: {
		name: "Pyro",
		color: "§6",
		about: "Fire Resistance. With something in your off-hand, your melee hits set enemies on fire.",
		effects: () => [e("fire_resistance")],
	},
	aquarian: {
		name: "Aquarian",
		color: "§b",
		about: "Water Breathing. In water: Conduit Power and Dolphin's Grace.",
		effects: (p) => {
			const list = [e("water_breathing")];
			if (p.isInWater) list.push(e("conduit_power", 1, SHORT), e("dolphins_grace", 1, SHORT));
			return list;
		},
	},
	glider: {
		name: "Glider",
		color: "§f",
		about: "Speed I. Falls slowly while in the air (sneak to drop fast).",
		effects: (p) => {
			const list = [e("speed")];
			if (!p.isOnGround && !p.isSneaking && !p.isInWater && !p.isGliding) list.push(e("slow_falling", 1, SHORT));
			return list;
		},
	},
	paladin: {
		name: "Paladin",
		color: "§e",
		about: "Resistance I. Melee hits on undead mobs deal 4 extra damage and heal you 1 heart.",
		effects: () => [e("resistance")],
	},
	sentinel: {
		name: "Sentinel",
		color: "§7",
		about: "Resistance III while sneaking. Anyone who hits you in melee takes 2 damage back.",
		effects: (p) => (p.isSneaking ? [e("resistance", 3, SHORT)] : []),
	},
	miner: {
		name: "Miner",
		color: "§8",
		about: "Haste II. Night Vision while below Y 50.",
		effects: (p) => {
			const list = [e("haste", 2)];
			if (p.location.y < 50) list.push(e("night_vision", 1, 300));
			return list;
		},
	},
	tank: {
		name: "Tank",
		color: "§9",
		about: "Resistance II and Slowness I.",
		effects: () => [e("resistance", 2), e("slowness")],
	},
	plaguebearer: {
		name: "Plaguebearer",
		color: "§5",
		about: "Immune to Poison. Melee hits poison enemies (Poison II, 4 seconds).",
		effects: () => [],
	},
	bard: {
		name: "Bard",
		color: "§d",
		about: "Hero of the Village (better trades). Gives Regeneration I and Speed I to you and every player within 8 blocks.",
		effects: () => [e("village_hero")],
	},
	druid: {
		name: "Druid",
		color: "§a",
		about: "Regeneration I while standing on grass, dirt, moss, logs or leaves.",
		effects: (p) => (standingOnNature(p) ? [e("regeneration", 1, REGEN)] : []),
	},
	necromancer: {
		name: "Necromancer",
		color: "§0",
		about: "Immune to Wither. Melee hits wither enemies (Wither I, 4 seconds). Killing a mob gives Absorption I for 30 seconds.",
		effects: () => [],
	},
	vampire: {
		name: "Vampire",
		color: "§4",
		about: "Melee hits heal you half a heart. At night: Night Vision, Strength I and Speed I. In daylight under the open sky: Weakness I and Slowness I.",
		effects: (p) => {
			if (isNight()) return [e("night_vision", 1, 300), e("strength", 1, SHORT), e("speed", 1, SHORT)];
			if (underOpenSky(p)) return [e("weakness", 1, SHORT), e("slowness", 1, SHORT)];
			return [];
		},
	},
};


const IDS = Object.keys(CLASSES);

// Every effect a class might give, so switching classes can clear them.
const ALL_CLASS_EFFECTS = [
	"strength", "haste", "speed", "jump_boost", "night_vision", "oozing", "regeneration", "weakness",
	"fire_resistance", "water_breathing", "conduit_power", "dolphins_grace", "slow_falling", "resistance",
	"slowness", "village_hero",
];

export const classOf = (player) => {
	const id = player.getDynamicProperty(CLASS_KEY);
	return typeof id === "string" && CLASSES[id] ? id : undefined;
};

function setClass(player, id) {
	for (const effect of ALL_CLASS_EFFECTS) {
		try {
			player.removeEffect(effect);
		} catch {}
	}
	player.setDynamicProperty(CLASS_KEY, id);
	if (id) {
		const c = CLASSES[id];
		player.sendMessage(`${PREFIX} You are now a ${c.color}${c.name}§r. ${c.about}`);
		player.playSound("random.levelup");
	} else {
		player.sendMessage(`${PREFIX} You no longer have a class.`);
	}
}

// ---------- Keeping effects on ----------

function give(player, { id, amplifier, duration }) {
	const current = player.getEffect(id);
	// Leave stronger effects (from potions or beacons) alone, and don't top up too often.
	if (current && (current.amplifier > amplifier || (current.amplifier === amplifier && current.duration > duration / 2))) return;
	player.addEffect(id, duration, { amplifier, showParticles: false });
}

system.runInterval(() => {
	for (const player of world.getAllPlayers()) {
		const id = classOf(player);
		if (!id) continue;
		try {
			for (const effect of CLASSES[id].effects(player)) give(player, effect);
			if (id === "plaguebearer" && player.getEffect("poison")) player.removeEffect("poison");
			if (id === "necromancer" && player.getEffect("wither")) player.removeEffect("wither");
			if (id === "bard") {
				for (const ally of player.dimension.getPlayers({ location: player.location, maxDistance: 8 })) {
					give(ally, e("regeneration", 1, REGEN));
					give(ally, e("speed", 1, SHORT));
				}
			}
		} catch {
			// Player left or is loading; try again next time.
		}
	}
}, TICKS);

// ---------- Abilities ----------

// Acrobats take no fall damage.
world.beforeEvents.entityHurt.subscribe(
	(event) => {
		if (event.damageSource.cause === "fall" && classOf(event.hurtEntity) === "acrobat") event.cancel = true;
	},
	{ entityTypes: ["minecraft:player"] }
);

// Melee hits by a classed player.
world.afterEvents.entityHitEntity.subscribe((event) => {
	const { damagingEntity: attacker, hitEntity: target } = event;
	if (!(attacker instanceof Player) || !target?.isValid) return;
	try {
		switch (classOf(attacker)) {
			case "pyro":
				if (hasOffhand(attacker)) target.setOnFire(4, true);
				break;
			case "paladin":
				if (isUndead(target)) {
					target.applyDamage(4, { cause: "magic", damagingEntity: attacker });
					heal(attacker, 2);
				}
				break;
			case "plaguebearer":
				target.addEffect("poison", 80, { amplifier: 1 });
				break;
			case "necromancer":
				target.addEffect("wither", 80, { amplifier: 0 });
				break;
			case "vampire":
				heal(attacker, 1);
				break;
		}
	} catch {
		// Target died or can't take the effect.
	}
});

// Sentinels hurt whoever hits them.
world.afterEvents.entityHitEntity.subscribe((event) => {
	const { damagingEntity: attacker, hitEntity: target } = event;
	if (!(target instanceof Player) || classOf(target) !== "sentinel" || !attacker?.isValid) return;
	if (attacker.id === target.id) return;
	try {
		attacker.applyDamage(2, { cause: "thorns", damagingEntity: target });
	} catch {}
});

// Necromancers draw strength from kills.
world.afterEvents.entityDie.subscribe((event) => {
	const killer = event.damageSource.damagingEntity;
	if (!(killer instanceof Player) || classOf(killer) !== "necromancer") return;
	try {
		killer.addEffect("absorption", 600, { amplifier: 0, showParticles: false });
	} catch {}
});

// ---------- Menu ----------

async function openMenu(player) {
	const current = classOf(player);
	const form = new ActionFormData()
		.title("§6Classes")
		.body(
			current
				? `You are a ${CLASSES[current].color}${CLASSES[current].name}§r. Pick another class to switch.`
				: "Pick a class. You can only have one at a time."
		);
	for (const id of IDS) {
		const c = CLASSES[id];
		form.button(`${c.color}${c.name}${id === current ? " §8(current)" : ""}`);
	}
	if (current) form.button("§cNo class");

	const response = await form.show(player);
	if (response.canceled || !player.isValid) return;
	if (response.selection === IDS.length) return setClass(player, undefined);
	await confirm(player, IDS[response.selection]);
}

async function confirm(player, id) {
	const c = CLASSES[id];
	const form = new ActionFormData()
		.title(`${c.color}${c.name}`)
		.body(c.about)
		.button(`§2Become a ${c.name}`)
		.button("Back");
	const response = await form.show(player);
	if (response.canceled || !player.isValid) return;
	if (response.selection === 0) setClass(player, id);
	else await openMenu(player);
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
	registry.registerCommand(
		{
			name: "thecoberto:class",
			description: "Choose your class (operators only; players get classes from NPCs)",
			permissionLevel: CommandPermissionLevel.GameDirectors, // operators only
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (!(player instanceof Player)) {
				return { status: CustomCommandStatus.Failure, message: "Only players can choose a class." };
			}
			// Close chat first, or the menu can't open.
			system.runTimeout(() => openMenu(player).catch(() => {}), 10);
			return { status: CustomCommandStatus.Success, message: "Close chat to see the class menu." };
		}
	);

	// Operators use this for NPC buttons, command blocks and signs, like
	// /thecoberto:setclass @initiator pyro on an NPC button. "none" removes the class.
	registry.registerEnum("thecoberto:classname", [...IDS, "none"]);
	registry.registerCommand(
		{
			name: "thecoberto:setclass",
			description: "Set players' class (none removes it). On an NPC button, use @initiator.",
			permissionLevel: CommandPermissionLevel.GameDirectors,
			cheatsRequired: false,
			mandatoryParameters: [
				{ type: CustomCommandParamType.PlayerSelector, name: "players" },
				{ type: CustomCommandParamType.Enum, name: "thecoberto:classname" },
			],
		},
		(origin, players, name) => {
			const id = name === "none" ? undefined : name;
			// Commands can't change the world directly, so the change runs on the next tick.
			system.run(() => {
				for (const player of players) {
					if (player.isValid && classOf(player) !== id) setClass(player, id);
				}
			});
			const label = id ? CLASSES[id].name : "no class";
			return {
				status: CustomCommandStatus.Success,
				message: `Set ${players.map((p) => p.name).join(", ")} to ${label}.`,
			};
		}
	);
});
