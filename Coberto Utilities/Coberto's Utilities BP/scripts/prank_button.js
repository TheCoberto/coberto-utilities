import { system, world, PlayerPermissionLevel } from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";

// Prank Button block (coberto:prank_button). A floating sign above it shows a
// message like "Don't Push This Button". Whoever presses it gets pranked.
// The player who placed it (or an operator) sneaks and uses it to change the
// message (or hide the sign), the prank and the cooldown. Each button's setup is saved in the world.

const BUTTON = "coberto:prank_button";
const LABEL = "coberto:prank_label";
const KEY_PREFIX = "thecoberto:prank:";
const PREFIX = "§cPrank:§r";

const DEFAULTS = {
	owner: "",
	ownerId: "",
	message: "Don't Push This Button",
	showSign: true, // show the floating sign above the button
	prank: "anvils",
	cooldown: 5, // seconds before the button works again
	ownerSafe: true, // the owner can press it without getting pranked
	announce: true, // tell everyone nearby who pressed it
	anvilHeight: 25, // blocks above them the anvil shower drops from
	anvilsKill: true, // anvils kill even through full netherite with Protection
	chickenCount: 12, // killer chickens in the swarm
	chickenSeconds: 20, // how long the swarm chases them
	peck: "medium", // how hard killer chickens peck (see PECKS)
	launchHeight: 30, // blocks the launch pranks send them up
	slowFallSeconds: 30, // slow falling after the slow-fall launch
};

// ---------- Pranks ----------

const isAir = (block) => block?.isAir ?? false;

function placeIfAir(dimension, location, type) {
	try {
		const block = dimension.getBlock(location);
		if (isAir(block)) {
			block.setType(type);
			return true;
		}
	} catch {}
	return false;
}

const ANVIL_SECONDS = 30; // anvils from the anvil shower disappear after this
const ANVILS = new Set(["minecraft:anvil", "minecraft:chipped_anvil", "minecraft:damaged_anvil"]);

// Removes anvils around where the shower landed: 3x3 around the spot, from 16
// blocks below it (they may have fallen into a hole) up to where they were dropped.
function clearAnvils(dimension, base, height) {
	for (let dx = -1; dx <= 1; dx++) {
		for (let dz = -1; dz <= 1; dz++) {
			for (let dy = -16; dy <= height; dy++) {
				try {
					const block = dimension.getBlock({ x: base.x + dx, y: base.y + dy, z: base.z + dz });
					if (block && ANVILS.has(block.typeId)) block.setType("minecraft:air");
				} catch {
					// Unloaded or out of the world.
				}
			}
		}
	}
}

// Ticks a falling block takes to fall this many blocks (Minecraft's falling
// block physics: speeds up by 0.04 a tick, with 2% drag).
function fallTicks(blocks) {
	let fallen = 0;
	let speed = 0;
	let ticks = 0;
	while (fallen < blocks && ticks < 2000) {
		speed = (speed + 0.04) * 0.98;
		fallen += speed;
		ticks++;
	}
	return ticks;
}

// "Anvils always kill": when an anvil reaches their head, or when it should have
// by now, deal anvil damage big enough to get through full netherite with
// Protection IV (armor and enchantments together block at most about 96%).
function squashWhenHit(player, landTicks) {
	let ticks = 0;
	const id = system.runInterval(() => {
		ticks++;
		if (!player.isValid) return system.clearRun(id);
		let hit = ticks >= landTicks;
		if (!hit) {
			try {
				const head = { x: player.location.x, y: player.location.y + 1.8, z: player.location.z };
				hit = player.dimension.getEntities({ type: "minecraft:falling_block", location: head, maxDistance: 1.5 }).length > 0;
			} catch {}
		}
		if (!hit) return;
		system.clearRun(id);
		try {
			player.applyDamage(5000, { cause: "anvil" });
		} catch {}
	}, 1);
}

// ---------- Killer chickens ----------

const KILLER_CHICKEN = "coberto:killer_chicken";
const CHICKEN_TARGET = "coberto_chicken_target"; // killer chickens only chase players with this tag
const PECKS = [
	{ id: "light", name: "Light (1 heart)" },
	{ id: "medium", name: "Medium (2 hearts)" },
	{ id: "brutal", name: "Brutal (4 hearts)" },
	{ id: "deadly", name: "Deadly (8 hearts)" },
];
const CHICKEN_SOUNDS = ["mob.chicken.say", "mob.chicken.hurt", "mob.chicken.plop"];
const swarmsChasing = new Map(); // player id -> number of swarms after them

// A ring of killer chickens that chase and peck the player, clucking like
// crazy and hopping around, then vanish in a puff of smoke.
function chickenSwarm(player, setup) {
	const { dimension } = player;
	const chickens = [];
	for (let i = 0; i < setup.chickenCount; i++) {
		const angle = (i / setup.chickenCount) * Math.PI * 2;
		const spot = {
			x: player.location.x + Math.cos(angle) * 3,
			y: player.location.y + 0.5,
			z: player.location.z + Math.sin(angle) * 3,
		};
		try {
			const chicken = dimension.spawnEntity(KILLER_CHICKEN, spot);
			chicken.triggerEvent(`coberto:peck_${setup.peck}`);
			chickens.push(chicken);
		} catch {}
	}
	if (!chickens.length) return;

	player.addTag(CHICKEN_TARGET);
	swarmsChasing.set(player.id, (swarmsChasing.get(player.id) ?? 0) + 1);
	player.playSound("mob.chicken.hurt", { pitch: 0.5, volume: 2 });
	player.onScreenDisplay.setTitle("§c§lBAWK", { fadeInDuration: 0, stayDuration: 30, fadeOutDuration: 10 });

	const endTick = system.currentTick + setup.chickenSeconds * 20;
	const id = system.runInterval(() => {
		const victimGone = !player.isValid || (player.getComponent("minecraft:health")?.currentValue ?? 0) <= 0;
		if (system.currentTick >= endTick || victimGone || !chickens.some((c) => c.isValid)) {
			system.clearRun(id);
			for (const chicken of chickens) {
				if (!chicken.isValid) continue;
				try {
					chicken.dimension.spawnParticle("minecraft:large_explosion", chicken.location);
				} catch {}
				try {
					chicken.dimension.playSound("mob.chicken.plop", chicken.location);
					chicken.remove();
				} catch {}
			}
			stopChasing(player);
			return;
		}
		// Chaos: random clucks and squawks at random pitches, and random hops.
		for (const chicken of chickens) {
			if (!chicken.isValid) continue;
			try {
				if (Math.random() < 0.5) {
					const sound = CHICKEN_SOUNDS[Math.floor(Math.random() * CHICKEN_SOUNDS.length)];
					chicken.dimension.playSound(sound, chicken.location, { pitch: 0.8 + Math.random() * 0.9, volume: 1.2 });
				}
				if (Math.random() < 0.15) {
					chicken.applyImpulse({ x: (Math.random() - 0.5) * 0.4, y: 0.35 + Math.random() * 0.25, z: (Math.random() - 0.5) * 0.4 });
				}
			} catch {}
		}
	}, 5);
}

function stopChasing(player) {
	const left = (swarmsChasing.get(player.id) ?? 1) - 1;
	if (left > 0) return swarmsChasing.set(player.id, left);
	swarmsChasing.delete(player.id);
	try {
		if (player.isValid) player.removeTag(CHICKEN_TARGET);
	} catch {}
}

// A player who left mid-swarm keeps the tag; clear it when they come back.
world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
	if (initialSpawn && !swarmsChasing.has(player.id)) {
		try {
			player.removeTag(CHICKEN_TARGET);
		} catch {}
	}
});

// Holds the player on the spot for this many ticks, so they can't walk or jump away.
function freeze(player, ticks) {
	const spot = { ...player.location };
	const rotation = player.getRotation();
	let left = ticks;
	const id = system.runInterval(() => {
		if (!player.isValid || --left < 0) {
			system.clearRun(id);
			return;
		}
		const { x, y, z } = player.location;
		// Only correct sideways moves and jumps; let them sink if something pushes them down.
		if (Math.abs(x - spot.x) > 0.05 || Math.abs(z - spot.z) > 0.05 || y > spot.y + 0.05) {
			try {
				player.teleport({ x: spot.x, y: Math.min(y, spot.y), z: spot.z }, { rotation: player.getRotation() ?? rotation });
			} catch {}
		}
	}, 1);
}

// Rockets them straight up until they've climbed setup.launchHeight blocks,
// then calls atTop. One push can't go very high, so it pushes every tick.
function launch(player, setup, atTop) {
	const target = player.location.y + setup.launchHeight;
	const maxTicks = 20 * 30; // give up after 30 seconds (hit a ceiling, etc.)
	let ticks = 0;
	player.playSound("firework.launch");
	const id = system.runInterval(() => {
		ticks++;
		if (!player.isValid || player.location.y >= target || ticks > maxTicks) {
			system.clearRun(id);
			if (player.isValid) atTop?.();
			return;
		}
		try {
			player.applyKnockback({ x: 0, z: 0 }, 2.5);
			if (ticks % 10 === 0) player.dimension.spawnParticle("minecraft:basic_flame_particle", player.location);
		} catch {}
	}, 1);
}

const PRANKS = [
	{
		id: "anvils",
		name: "Anvil shower",
		run(player, setup) {
			// A 3x3 of anvils as high above them as the ceiling allows (up to
			// setup.anvilHeight blocks). Anvils hurt more the farther they fall.
			const { dimension } = player;
			const base = { x: Math.floor(player.location.x), y: Math.floor(player.location.y), z: Math.floor(player.location.z) };
			let highest = 0;
			for (let dx = -1; dx <= 1; dx++) {
				for (let dz = -1; dz <= 1; dz++) {
					let top = -1;
					for (let dy = 2; dy <= setup.anvilHeight; dy++) {
						let block;
						try {
							block = dimension.getBlock({ x: base.x + dx, y: base.y + dy, z: base.z + dz });
						} catch {}
						if (!isAir(block)) break;
						top = dy;
					}
					if (top >= 3 && placeIfAir(dimension, { x: base.x + dx, y: base.y + top, z: base.z + dz }, "minecraft:anvil")) {
						highest = Math.max(highest, top);
					}
				}
			}
			player.playSound("random.anvil_land");
			if (!highest) return; // a ceiling right above them: no room for anvils
			// Hold them still until the anvils reach their head (about 2 blocks up).
			const landTicks = fallTicks(highest - 2);
			freeze(player, landTicks + 10);
			if (setup.anvilsKill) squashWhenHit(player, landTicks);
			system.runTimeout(() => clearAnvils(dimension, base, highest), ANVIL_SECONDS * 20);
		},
	},
	{
		id: "launch",
		name: "Launch into the sky (slow fall)",
		run(player, setup) {
			// Slow falling from the top so the landing doesn't kill them.
			launch(player, setup, () => player.addEffect("slow_falling", setup.slowFallSeconds * 20, { showParticles: false }));
		},
	},
	{
		id: "launch_fall",
		name: "Launch into the sky (no slow fall)",
		run(player, setup) {
			launch(player, setup);
		},
	},
	{
		id: "lightning",
		name: "Lightning strike",
		run(player) {
			player.dimension.spawnEntity("minecraft:lightning_bolt", player.location);
		},
	},
	{
		id: "cobweb",
		name: "Cobweb trap",
		run(player) {
			const { x, y, z } = player.location;
			const feet = { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) };
			for (const dy of [0, 1]) placeIfAir(player.dimension, { ...feet, y: feet.y + dy }, "minecraft:web");
			player.addEffect("slowness", 100, { amplifier: 2, showParticles: false });
		},
	},
	{
		id: "chickens",
		name: "Killer chicken swarm",
		run(player, setup) {
			chickenSwarm(player, setup);
		},
	},
	{
		id: "fake_tnt",
		name: "Fake TNT (harmless)",
		run(player) {
			player.playSound("random.fuse");
			player.onScreenDisplay.setTitle("§c§l!!!", { fadeInDuration: 0, stayDuration: 40, fadeOutDuration: 10, subtitle: "§7RUN" });
			system.runTimeout(() => {
				if (!player.isValid) return;
				player.playSound("random.explode");
				try {
					player.runCommand("camerashake add @s 1 1 positional");
				} catch {}
				player.onScreenDisplay.setTitle("§aJust kidding", { fadeInDuration: 0, stayDuration: 30, fadeOutDuration: 10 });
			}, 60);
		},
	},
	{
		id: "teleport",
		name: "Teleport somewhere nearby",
		run(player) {
			for (let tries = 0; tries < 10; tries++) {
				const angle = Math.random() * Math.PI * 2;
				const distance = 15 + Math.random() * 15;
				const x = Math.floor(player.location.x + Math.cos(angle) * distance);
				const z = Math.floor(player.location.z + Math.sin(angle) * distance);
				let top;
				try {
					top = player.dimension.getTopmostBlock({ x, z });
				} catch {}
				if (!top || top.isLiquid) continue;
				player.teleport({ x: x + 0.5, y: top.y + 1, z: z + 0.5 });
				player.playSound("mob.endermen.portal");
				return;
			}
		},
	},
	{
		id: "hotbar",
		name: "Scramble their hotbar",
		run(player) {
			const container = player.getComponent("minecraft:inventory")?.container;
			if (!container) return;
			const items = [];
			for (let i = 0; i < 9; i++) items.push(container.getItem(i));
			for (let i = items.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				[items[i], items[j]] = [items[j], items[i]];
			}
			items.forEach((item, i) => container.setItem(i, item));
			player.playSound("random.pop");
		},
	},
	{
		id: "spooky",
		name: "Spooky darkness",
		run(player) {
			player.addEffect("darkness", 160, { showParticles: false });
			player.addEffect("nausea", 160, { showParticles: false });
			player.playSound("mob.ghast.scream");
		},
	},
];
const PRANK = Object.fromEntries(PRANKS.map((p) => [p.id, p]));
const CHOICES = [...PRANKS.map((p) => ({ id: p.id, name: p.name })), { id: "random", name: "Random prank" }];

// ---------- Saved setups ----------

const keyOf = (dimension, { x, y, z }) => `${KEY_PREFIX}${dimension.id}:${x},${y},${z}`;

function getSetup(dimension, location) {
	try {
		const raw = world.getDynamicProperty(keyOf(dimension, location));
		if (typeof raw === "string") return { ...DEFAULTS, ...JSON.parse(raw) };
	} catch {}
	return { ...DEFAULTS };
}

function saveSetup(dimension, location, setup) {
	world.setDynamicProperty(keyOf(dimension, location), JSON.stringify(setup));
}

function forgetSetup(dimension, location) {
	world.setDynamicProperty(keyOf(dimension, location), undefined);
}

// ---------- Label ----------

const labelSpot = ({ x, y, z }) => ({ x: x + 0.5, y: y + 0.9, z: z + 0.5 });

function removeLabel(dimension, location) {
	for (const label of dimension.getEntities({ type: LABEL, location: labelSpot(location), maxDistance: 0.6 })) {
		label.remove();
	}
}

// Shows the sign with the button's message, or removes it when the sign is turned off.
function updateLabel(dimension, location, setup) {
	if (setup.showSign) setLabel(dimension, location, setup.message);
	else removeLabel(dimension, location);
}

function setLabel(dimension, location, message) {
	const [label] = dimension.getEntities({ type: LABEL, location: labelSpot(location), maxDistance: 0.6 });
	const text = `§c§l${message}`;
	if (label) label.nameTag = text;
	else dimension.spawnEntity(LABEL, labelSpot(location)).nameTag = text;
}

// ---------- Block ----------

const isOperator = (player) => {
	try {
		return player.playerPermissionLevel === PlayerPermissionLevel.Operator;
	} catch {
		return false;
	}
};

const placedBy = new Map(); // "dim:x,y,z" -> player, between beforeOnPlayerPlace and onPlace
const lastPress = new Map(); // "dim:x,y,z" -> tick it was last pressed
const playersInMenu = new Set();

system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
	blockComponentRegistry.registerCustomComponent(BUTTON, {
		beforeOnPlayerPlace: ({ block, dimension, player }) => {
			if (player) placedBy.set(keyOf(dimension, block), player);
		},
		onPlace: ({ block, dimension }) => {
			const where = { x: block.x, y: block.y, z: block.z };
			system.run(() => {
				const key = keyOf(dimension, where);
				const owner = placedBy.get(key);
				placedBy.delete(key);
				const setup = { ...DEFAULTS, owner: owner?.name ?? "", ownerId: owner?.id ?? "" };
				saveSetup(dimension, where, setup);
				removeLabel(dimension, where);
				setLabel(dimension, where, setup.message);
				owner?.sendMessage(`${PREFIX} Sneak and use your Prank Button to set the message and the prank.`);
			});
		},
		onPlayerBreak: ({ block, dimension }) => {
			const where = { x: block.x, y: block.y, z: block.z };
			system.run(() => {
				forgetSetup(dimension, where);
				removeLabel(dimension, where);
			});
		},
		onPlayerInteract: ({ block, player }) => {
			if (!player) return;
			const where = { x: block.x, y: block.y, z: block.z };
			const dimension = block.dimension;
			system.run(() => press(player, dimension, where));
		},
	});
});

function press(player, dimension, where) {
	const setup = getSetup(dimension, where);
	const isOwner = setup.ownerId === player.id;
	if (player.isSneaking && (isOwner || isOperator(player) || !setup.ownerId)) {
		openSetup(player, dimension, where);
		return;
	}

	dimension.playSound("random.click", { x: where.x + 0.5, y: where.y + 0.5, z: where.z + 0.5 });
	if (isOwner && setup.ownerSafe) {
		player.sendMessage(`${PREFIX} It's your button, so nothing happens. Sneak and use it to change it.`);
		return;
	}

	const key = keyOf(dimension, where);
	const last = lastPress.get(key);
	if (last !== undefined && system.currentTick - last < setup.cooldown * 20) return;
	lastPress.set(key, system.currentTick);

	const prank = setup.prank === "random" ? PRANKS[Math.floor(Math.random() * PRANKS.length)] : PRANK[setup.prank] ?? PRANKS[0];
	try {
		prank.run(player, setup);
	} catch (e) {
		console.warn(`[Prank] ${e}`);
	}
	if (setup.announce) {
		const center = { x: where.x + 0.5, y: where.y + 0.5, z: where.z + 0.5 };
		for (const p of dimension.getPlayers({ location: center, maxDistance: 64 })) {
			p.sendMessage(`${PREFIX} §e${player.name}§r pushed the button.`);
		}
	}
}

async function openSetup(player, dimension, where) {
	if (playersInMenu.has(player.id)) return;
	playersInMenu.add(player.id);
	try {
		const setup = getSetup(dimension, where);
		const current = Math.max(0, CHOICES.findIndex((c) => c.id === setup.prank));
		const form = new ModalFormData()
			.title("§cPrank Button")
			.textField("Message on the sign", "Don't Push This Button", { defaultValue: setup.message })
			.toggle("Show the floating sign", { defaultValue: setup.showSign })
			.dropdown("What happens to whoever pushes it", CHOICES.map((c) => c.name), { defaultValueIndex: current })
			.slider("Seconds before it works again", 0, 60, { valueStep: 1, defaultValue: setup.cooldown })
			.toggle("I'm safe from my own button", { defaultValue: setup.ownerSafe })
			.toggle("Tell everyone who pushed it", { defaultValue: setup.announce })
			.slider("Anvil drop height in blocks (anvil shower; damage stops rising past 40)", 5, 100, { valueStep: 1, defaultValue: setup.anvilHeight })
			.toggle("Anvils always kill, even through netherite armor", { defaultValue: setup.anvilsKill })
			.slider("Killer chickens in the swarm", 3, 30, { valueStep: 1, defaultValue: setup.chickenCount })
			.slider("Seconds the chickens chase them", 5, 60, { valueStep: 5, defaultValue: setup.chickenSeconds })
			.dropdown("Chicken peck damage (before armor)", PECKS.map((p) => p.name), {
				defaultValueIndex: Math.max(0, PECKS.findIndex((p) => p.id === setup.peck)),
			})
			.slider("Launch height in blocks (launch pranks, 300+ is space)", 10, 500, { valueStep: 10, defaultValue: setup.launchHeight })
			.slider("Seconds of slow falling (slow-fall launch, about 1 second per 2 blocks)", 5, 300, { valueStep: 5, defaultValue: setup.slowFallSeconds });
		const response = await form.show(player);
		if (response.canceled || !player.isValid) return;
		const [message, showSign, prankIndex, cooldown, ownerSafe, announce, anvilHeight, anvilsKill, chickenCount, chickenSeconds, peckIndex, launchHeight, slowFallSeconds] = response.formValues;
		const text = String(message).trim() || DEFAULTS.message;
		Object.assign(setup, {
			message: text.slice(0, 80),
			showSign,
			prank: CHOICES[prankIndex].id,
			cooldown,
			ownerSafe,
			announce,
			anvilHeight,
			anvilsKill,
			chickenCount,
			chickenSeconds,
			peck: PECKS[peckIndex].id,
			launchHeight,
			slowFallSeconds,
		});
		if (!setup.ownerId) Object.assign(setup, { owner: player.name, ownerId: player.id });
		saveSetup(dimension, where, setup);
		updateLabel(dimension, where, setup);
		player.sendMessage(`${PREFIX} Saved: ${CHOICES[prankIndex].name}.`);
	} catch (e) {
		console.warn(`[Prank] ${e}`);
	} finally {
		playersInMenu.delete(player.id);
	}
}
