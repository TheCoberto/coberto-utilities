import {
	system,
	world,
	Player,
	CommandPermissionLevel,
	CustomCommandStatus,
} from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
// Namespace import: dedicatedServer may not exist in every beta, and a missing named
// import would stop the whole script from loading.
import * as admin from "@minecraft/server-admin";

// ---------- World Vote ----------
// Players vote for the next Legacy World with /thecoberto:vote (or /vote). The server's
// rotation (bds-server, world-rotation.ps1) sets up each vote in this pack's script config:
// config/<script module uuid>/variables.json, variable "world_vote":
//
//   { "id": "2026-12-20", "closes": "2026-12-20T20:00:00-05:00", "closesText": "Sunday 8 PM ET",
//     "current": "Jean's Bean Burrito",
//     "choices": [ { "id": "BrokenCrownTheBloomEra", "name": "Broken Crown: The Bloom Era" }, ... ],
//     "stay": true }
//
// No variable, or a past "closes", means no vote is open. Votes are kept in this world, by
// gamertag, one each (voting again changes it). The console commands, for the rotation:
//   scriptevent thecoberto:worldvote_reload    re-read the config (a new id starts a new vote)
//   scriptevent thecoberto:worldvote_result    prints: [World Vote] RESULT {"id":...,"counts":{...},"voters":n}

const VARIABLE = "world_vote";
const VOTES = "thecoberto:world_votes"; // world property: JSON { id, votes: { gamertag: choiceId } }
const STAY = "stay";
const REMINDER_TICKS = 30 * 60 * 20; // every 30 minutes while a vote is open
const PREFIX = "§8[§6World Vote§8]§r ";

let config; // read on first use, after the world has loaded

function readConfig() {
	try {
		const value = admin.variables?.get(VARIABLE);
		if (value && typeof value === "object" && Array.isArray(value.choices) && value.id) return value;
	} catch (e) {
		console.warn(`[World Vote] Couldn't read the ${VARIABLE} variable: ${e}`);
	}
	return undefined;
}

function vote() {
	if (config === undefined) config = readConfig() ?? null;
	return config;
}

function isOpen() {
	const v = vote();
	if (!v) return false;
	const closes = Date.parse(v.closes);
	return Number.isNaN(closes) || Date.now() < closes;
}

/** Every choice players can pick, "stay" included if allowed. */
function choices() {
	const v = vote();
	if (!v) return [];
	const list = v.choices.map((c) => ({ id: String(c.id), name: String(c.name ?? c.id) }));
	if (v.stay) list.push({ id: STAY, name: `Stay on ${v.current ?? "this world"}` });
	return list;
}

function savedVotes() {
	try {
		const saved = JSON.parse(String(world.getDynamicProperty(VOTES) ?? "{}"));
		if (saved.id === vote()?.id && saved.votes) return saved.votes;
	} catch {
		// unreadable: start over
	}
	return {};
}

function saveVotes(votes) {
	world.setDynamicProperty(VOTES, JSON.stringify({ id: vote()?.id, votes }));
}

function tally() {
	const counts = {};
	for (const c of choices()) counts[c.id] = 0;
	const votes = savedVotes();
	for (const choice of Object.values(votes)) if (choice in counts) counts[choice]++;
	return { id: vote()?.id ?? null, open: isOpen(), counts, voters: Object.keys(votes).length };
}

function reload() {
	try {
		admin.dedicatedServer?.reloadScriptingConfig();
	} catch (e) {
		console.warn(`[World Vote] Couldn't reload the script config, so a restart may be needed: ${e}`);
	}
	config = readConfig() ?? null;
	const v = vote();
	console.log(v ? `[World Vote] Reloaded. Vote ${v.id}: ${choices().map((c) => c.name).join(", ")}; ${isOpen() ? `open until ${v.closesText ?? v.closes}` : "closed"}.` : "[World Vote] Reloaded. No vote set up.");
}

// ---------- The form ----------

function showForm(player) {
	if (!isOpen()) {
		player.sendMessage(`${PREFIX}There's no vote open right now. The next one starts the week before the world changes.`);
		return;
	}
	const v = vote();
	const list = choices();
	const { counts, voters } = tally();
	const mine = savedVotes()[player.name];
	const form = new ActionFormData()
		.title("Vote for the Next World")
		.body(
			`Which Legacy World should come next? The world changes ${v.closesText ?? "soon"}.\n\n` +
				(mine ? `Your vote: §e${list.find((c) => c.id === mine)?.name ?? mine}§r. Pick again to change it.\n\n` : "") +
				`§7${voters} vote${voters === 1 ? "" : "s"} so far. If nobody votes, the next world in the rotation comes up.`
		);
	for (const c of list) form.button(`${c.id === mine ? "§2» " : ""}${c.name}§r\n§8${counts[c.id]} vote${counts[c.id] === 1 ? "" : "s"}`);

	form.show(player).then((response) => {
		if (response.canceled || response.selection === undefined || !player.isValid) return;
		if (!isOpen()) {
			player.sendMessage(`${PREFIX}Voting just closed.`);
			return;
		}
		const choice = list[response.selection];
		const votes = savedVotes();
		votes[player.name] = choice.id;
		saveVotes(votes);
		player.sendMessage(`${PREFIX}You voted for §e${choice.name}§r. Thanks! Type §e/vote§r to change it.`);
	});
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "thecoberto:vote",
			description: "Vote for the next Legacy World",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (!(player instanceof Player)) {
				const { counts, voters, open } = tally();
				return { status: CustomCommandStatus.Success, message: `World vote (${open ? "open" : "closed"}, ${voters} voters): ${JSON.stringify(counts)}` };
			}
			// Forms can't open from inside a command; open it next tick.
			system.run(() => showForm(player));
			return { status: CustomCommandStatus.Success };
		}
	);
});

// ---------- Reminders ----------

function remind(player) {
	if (!isOpen() || !player.isValid) return;
	const v = vote();
	const voted = savedVotes()[player.name];
	player.sendMessage(
		voted
			? `${PREFIX}The world changes ${v.closesText ?? "soon"}. You've voted; §e/vote§r to see the standings.`
			: `${PREFIX}Pick the next Legacy World! Type §e/vote§r. Voting closes ${v.closesText ?? "soon"}.`
	);
}

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
	if (initialSpawn) system.runTimeout(() => remind(player), 200); // after What's New and the join messages
});

system.runInterval(() => {
	if (!isOpen()) return;
	for (const player of world.getAllPlayers()) remind(player);
}, REMINDER_TICKS);

// ---------- Console, for the rotation ----------

system.afterEvents.scriptEventReceive.subscribe(({ id }) => {
	if (id === "thecoberto:worldvote_reload") reload();
	else if (id === "thecoberto:worldvote_result") console.log(`[World Vote] RESULT ${JSON.stringify(tally())}`);
});
