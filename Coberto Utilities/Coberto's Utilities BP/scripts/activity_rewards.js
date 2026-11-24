import {
	system,
	world,
	CommandPermissionLevel,
	CustomCommandParamType,
	CustomCommandStatus,
} from "@minecraft/server";

// Activity Rewards: players earn Money (the same scoreboard as Mob Money and
// the slot machine) for every so many minutes they're active. Players who stop
// moving are marked AFK: they get the "afk" tag, a big "You are AFK!" title,
// and their reward timer pauses until they move again.
// Operators set it up with the /thecoberto:activity* and /thecoberto:afk* commands.

const SETTINGS_KEY = "thecoberto:activity_rewards";
const OBJECTIVE = "Money";
const AFK_TAG = "afk";
const MAX_AMOUNT = 1000000000;

const DEFAULTS = {
	enabled: false, // rewards
	amount: 100,
	minutes: 10,
	message: "You have been awarded &a{amount} Money&r for being active!",
	sound: "random.levelup",
	afkEnabled: true,
	afkSeconds: 300,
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
	cache = { ...DEFAULTS, ...saved };
	return cache;
}

// Commands can't change world data directly, so this runs on the next tick.
function changeSettings(change, announcement) {
	system.run(() => {
		const settings = getSettings();
		change(settings);
		world.setDynamicProperty(SETTINGS_KEY, JSON.stringify(settings));
		if (announcement) world.sendMessage(`§6Activity Rewards:§r ${announcement}`);
	});
}

// ---------- Tracking ----------

// player id -> { pos, yaw, pitch, idleSeconds, activeSeconds, afk }
const tracked = new Map();

function stateFor(player) {
	let state = tracked.get(player.id);
	if (!state) {
		const rot = player.getRotation();
		state = { pos: player.location, yaw: rot.y, pitch: rot.x, idleSeconds: 0, activeSeconds: 0, afk: false };
		tracked.set(player.id, state);
		// A leftover tag from before a restart shouldn't stick.
		if (player.hasTag(AFK_TAG)) player.removeTag(AFK_TAG);
	}
	return state;
}

function markActive(player) {
	const state = tracked.get(player.id);
	if (!state) return;
	state.idleSeconds = 0;
	if (state.afk) setAfk(player, state, false);
}

function setAfk(player, state, afk) {
	state.afk = afk;
	try {
		if (afk) {
			player.addTag(AFK_TAG);
			showAfkTitle(player, true);
		} else {
			player.removeTag(AFK_TAG);
			player.runCommand("title @s clear");
			player.onScreenDisplay.setActionBar("§aWelcome back!");
		}
	} catch (e) {
		console.warn(`[Activity Rewards] ${e}`);
	}
}

function showAfkTitle(player, first) {
	const settings = getSettings();
	player.onScreenDisplay.setTitle("§cYou are AFK!", {
		subtitle: settings.enabled ? "§7Move to keep earning activity rewards" : "§7Move to come back",
		fadeInDuration: first ? 10 : 0,
		stayDuration: 60, // refreshed every 2 seconds, so it stays up
		fadeOutDuration: 10,
	});
}

const moved = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) > 0.1;
const turned = (a, b) => Math.abs(a - b) > 1;

function pay(player, settings) {
	try {
		const objective =
			world.scoreboard.getObjective(OBJECTIVE) ?? world.scoreboard.addObjective(OBJECTIVE, OBJECTIVE);
		objective.addScore(player, settings.amount);
	} catch (e) {
		console.warn(`[Activity Rewards] ${e}`);
		return;
	}
	const text = colorize(settings.message)
		.replaceAll("{amount}", formatNumber(settings.amount))
		.replaceAll("{player}", player.name)
		.replaceAll("{minutes}", String(settings.minutes));
	player.sendMessage(text);
	if (settings.sound) {
		try {
			player.playSound(settings.sound);
		} catch {
			// Unknown sound name: still pay.
		}
	}
}

// Every second: check who moved, run reward timers.
let seconds = 0;
system.runInterval(() => {
	seconds++;
	const settings = getSettings();
	const online = new Set();

	for (const player of world.getAllPlayers()) {
		if (!player.isValid) continue;
		online.add(player.id);
		const state = stateFor(player);
		const pos = player.location;
		const rot = player.getRotation();

		if (moved(pos, state.pos) || turned(rot.y, state.yaw) || turned(rot.x, state.pitch)) {
			markActive(player);
		} else {
			state.idleSeconds++;
		}
		state.pos = pos;
		state.yaw = rot.y;
		state.pitch = rot.x;

		if (settings.afkEnabled && !state.afk && state.idleSeconds >= settings.afkSeconds) {
			setAfk(player, state, true);
		} else if (!settings.afkEnabled && state.afk) {
			setAfk(player, state, false);
		}
		if (state.afk && seconds % 2 === 0) showAfkTitle(player, false);

		// The timer only runs while the player isn't AFK.
		if (settings.enabled && !state.afk) {
			state.activeSeconds++;
			if (state.activeSeconds >= settings.minutes * 60) {
				state.activeSeconds = 0;
				pay(player, settings);
			}
		}
	}

	for (const id of tracked.keys()) if (!online.has(id)) tracked.delete(id);
}, 20);

// Chatting and using things count as activity too.
world.afterEvents.chatSend?.subscribe(({ sender }) => markActive(sender));
world.afterEvents.itemUse.subscribe(({ source }) => markActive(source));
world.afterEvents.playerBreakBlock.subscribe(({ player }) => markActive(player));
world.afterEvents.playerPlaceBlock.subscribe(({ player }) => markActive(player));
world.afterEvents.playerLeave.subscribe(({ playerId }) => tracked.delete(playerId));

// ---------- Commands ----------

const operatorsOnly = {
	permissionLevel: CommandPermissionLevel.GameDirectors,
	cheatsRequired: false,
};

const ok = (message) => ({ status: CustomCommandStatus.Success, message });
const fail = (message) => ({ status: CustomCommandStatus.Failure, message });

system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
	registry.registerCommand(
		{
			name: "thecoberto:activity",
			description: "Turn activity rewards on or off, or show the activity and AFK settings",
			...operatorsOnly,
			optionalParameters: [{ type: CustomCommandParamType.Boolean, name: "enabled" }],
		},
		(origin, enabled) => {
			if (enabled === undefined) return ok(describeSettings(getSettings()));
			changeSettings(
				(s) => (s.enabled = enabled),
				enabled ? "§aOn§r. Active players now earn Money over time." : "§cOff§r."
			);
			return ok();
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:activityreward",
			description: "Set how much Money players get and how many minutes of activity it takes",
			...operatorsOnly,
			mandatoryParameters: [
				{ type: CustomCommandParamType.Integer, name: "amount" },
				{ type: CustomCommandParamType.Integer, name: "minutes" },
			],
		},
		(origin, amount, minutes) => {
			if (amount < 1 || amount > MAX_AMOUNT) return fail(`amount must be 1 to ${formatNumber(MAX_AMOUNT)}.`);
			if (minutes < 1 || minutes > 1440) return fail("minutes must be 1 to 1440.");
			changeSettings((s) => {
				s.amount = amount;
				s.minutes = minutes;
			}, `Players now earn §a${formatNumber(amount)} Money§r every ${plural(minutes, "minute")} they're active.`);
			return ok();
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:activitymessage",
			description:
				'Set the reward chat message (in quotes). {amount}, {player}, {minutes} fill in; & makes colors. "reset" = default',
			...operatorsOnly,
			mandatoryParameters: [{ type: CustomCommandParamType.String, name: "message" }],
		},
		(origin, message) => {
			const reset = message.toLowerCase() === "reset";
			changeSettings(
				(s) => (s.message = reset ? DEFAULTS.message : message),
				reset ? "Reward message reset." : `Reward message is now: ${colorize(message)}`
			);
			return ok();
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:activitysound",
			description: 'Set the reward sound (like random.levelup or random.orb), or "none"',
			...operatorsOnly,
			mandatoryParameters: [{ type: CustomCommandParamType.String, name: "sound" }],
		},
		(origin, sound) => {
			const none = sound.toLowerCase() === "none";
			changeSettings(
				(s) => (s.sound = none ? "" : sound),
				none ? "Rewards no longer play a sound." : `Rewards now play §e${sound}§r.`
			);
			return ok();
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:afk",
			description: "Turn AFK detection on or off",
			...operatorsOnly,
			mandatoryParameters: [{ type: CustomCommandParamType.Boolean, name: "enabled" }],
		},
		(origin, enabled) => {
			changeSettings(
				(s) => (s.afkEnabled = enabled),
				enabled ? "AFK detection §aon§r." : "AFK detection §coff§r. Nobody is marked AFK."
			);
			return ok();
		}
	);

	registry.registerCommand(
		{
			name: "thecoberto:afktime",
			description: "Set how many seconds without moving before a player is AFK",
			...operatorsOnly,
			mandatoryParameters: [{ type: CustomCommandParamType.Integer, name: "seconds" }],
		},
		(origin, secs) => {
			if (secs < 10 || secs > 86400) return fail("seconds must be 10 to 86400.");
			changeSettings((s) => (s.afkSeconds = secs), `Players are now AFK after ${durationText(secs)} without moving.`);
			return ok();
		}
	);
});

// ---------- Text ----------

function describeSettings(s) {
	return [
		`§6Activity Rewards§r are ${s.enabled ? "§aon§r" : "§coff§r"}.`,
		`Reward: §a${formatNumber(s.amount)} Money§r every ${plural(s.minutes, "minute")} of activity.`,
		`Message: ${colorize(s.message)}`,
		`Sound: ${s.sound || "none"}`,
		`AFK detection: ${s.afkEnabled ? "§aon§r" : "§coff§r"}, after ${durationText(s.afkSeconds)} without moving (tag: ${AFK_TAG}).`,
	].join("\n");
}

const colorize = (text) => text.replace(/&([0-9a-z])/gi, "§$1");
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function durationText(secs) {
	if (secs % 60 === 0) return plural(secs / 60, "minute");
	return plural(secs, "second");
}

function formatNumber(n) {
	return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
