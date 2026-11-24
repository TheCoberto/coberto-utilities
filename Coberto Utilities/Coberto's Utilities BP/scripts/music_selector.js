import {
	system,
	world,
	CommandPermissionLevel,
	CustomCommandStatus,
	PlayerPermissionLevel,
} from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { CUSTOM_SONGS } from "./custom_songs.js";

// Music Selector block (coberto:music_selector). Players use it to pay Money
// and queue a music disc at that selector. Each selector has its own queue
// and plays its songs like a jukebox, heard only nearby. Each player has to
// wait a while between queueing songs. A floating label above every selector
// shows "Now Playing: <song>". Operators change the price, cooldown, which
// songs can be queued and the autoplay loop from the selector or /thecoberto:music.

const SETTINGS_KEY = "thecoberto:music";
const COOLDOWN_KEY = "thecoberto:music_cooldown"; // on the player: time (ms) they can queue again
const LABEL = "coberto:music_label";
const SELECTOR = "coberto:music_selector";
const PREFIX = "§dMusic:§r";

// length = seconds, so the next song starts when this one ends.
const TRACKS = [
	{ id: "13", name: "13", length: 178 },
	{ id: "cat", name: "Cat", length: 185 },
	{ id: "blocks", name: "Blocks", length: 345 },
	{ id: "chirp", name: "Chirp", length: 185 },
	{ id: "far", name: "Far", length: 174 },
	{ id: "mall", name: "Mall", length: 197 },
	{ id: "mellohi", name: "Mellohi", length: 96 },
	{ id: "stal", name: "Stal", length: 150 },
	{ id: "strad", name: "Strad", length: 188 },
	{ id: "ward", name: "Ward", length: 251 },
	{ id: "11", name: "11", length: 71 },
	{ id: "wait", name: "Wait", length: 238 },
	{ id: "pigstep", name: "Pigstep", length: 148 },
	{ id: "otherside", name: "Otherside", length: 195 },
	{ id: "5", name: "5", length: 178 },
	{ id: "relic", name: "Relic", length: 218 },
	{ id: "creator", name: "Creator", length: 176 },
	{ id: "creator_music_box", name: "Creator (Music Box)", length: 73 },
	{ id: "precipice", name: "Precipice", length: 299 },
	{ id: "tears", name: "Tears", length: 175 },
	{ id: "lava_chicken", name: "Lava Chicken", length: 135 },
];
const DISC_IDS = TRACKS.map((t) => t.id);
// Songs from scripts/custom_songs.js, played from sounds/custom in the resource pack.
for (const song of CUSTOM_SONGS) {
	if (DISC_IDS.includes(song.id)) continue;
	TRACKS.push({ id: String(song.id), name: String(song.name ?? song.id), length: Math.max(1, Number(song.length) || 180), custom: true });
}
const TRACK = Object.fromEntries(TRACKS.map((t) => [t.id, t]));
const soundId = (track) => (track.custom ? `coberto.song.${track.id}` : `record.${track.id}`);

const DEFAULTS = {
	price: 500, // Money to queue a song
	prices: {}, // per-song prices, overriding price
	cooldown: 150, // seconds between a player's songs
	maxQueue: 5,
	allowed: TRACKS.map((t) => t.id), // songs players can queue
	autoplay: false, // loop the playlist when nobody has queued anything
	shuffle: false,
	playlist: TRACKS.map((t) => t.id),
};

// ---------- Settings ----------

let settings;

function getSettings() {
	if (settings) return settings;
	let saved = {};
	try {
		const raw = world.getDynamicProperty(SETTINGS_KEY);
		if (typeof raw === "string") saved = JSON.parse(raw);
	} catch {
		// Bad or missing settings: use the defaults.
	}
	settings = { ...JSON.parse(JSON.stringify(DEFAULTS)), ...saved };
	settings.allowed = settings.allowed.filter((id) => TRACK[id]);
	settings.playlist = settings.playlist.filter((id) => TRACK[id]);
	// Songs added since the settings were saved start out queueable and in autoplay.
	const known = saved.known ?? DISC_IDS;
	for (const t of TRACKS) {
		if (known.includes(t.id)) continue;
		if (!settings.allowed.includes(t.id)) settings.allowed.push(t.id);
		if (!settings.playlist.includes(t.id)) settings.playlist.push(t.id);
	}
	settings.known = TRACKS.map((t) => t.id);
	return settings;
}

function saveSettings() {
	world.setDynamicProperty(SETTINGS_KEY, JSON.stringify(settings));
}

const priceOf = (id) => getSettings().prices[id] ?? getSettings().price;

// ---------- Stations (one per selector) ----------

// Each selector is a "station" with its own song and queue, keyed by where it
// is. A station only moves on while its selector is loaded.
const stations = new Map(); // key -> { key, dimension, x, y, z, current, queue, autoplayIndex }

const HEAR_RANGE = 64; // blocks: who gets chat messages and has the song stopped

function stationAt(dimension, x, y, z) {
	const key = `${dimension.id}:${x},${y},${z}`;
	let st = stations.get(key);
	if (!st) {
		st = { key, dimension, x, y, z, current: undefined, queue: [], autoplayIndex: 0 };
		stations.set(key, st);
	}
	st.dimension = dimension;
	return st;
}

const center = (st) => ({ x: st.x + 0.5, y: st.y + 0.5, z: st.z + 0.5 });

function tellNearby(st, message) {
	try {
		for (const p of st.dimension.getPlayers({ location: center(st), maxDistance: HEAR_RANGE })) p.sendMessage(message);
	} catch {}
}

function labels() {
	const found = [];
	for (const name of ["overworld", "nether", "the_end"]) {
		try {
			found.push(...world.getDimension(name).getEntities({ type: LABEL }));
		} catch {
			// Dimension not loaded.
		}
	}
	return found;
}

function play(st, entry) {
	const track = TRACK[entry.id];
	st.current = { ...entry, endsAt: system.currentTick + track.length * 20 };
	try {
		st.dimension.playSound(soundId(track), center(st), { volume: 4 });
	} catch {}
	tellNearby(st, `${PREFIX} Now playing §b${track.name}§r${entry.by ? ` (queued by ${entry.by})` : ""}.`);
}

function stopCurrent(st) {
	if (!st.current) return;
	const { x, y, z } = center(st);
	try {
		st.dimension.runCommand(`stopsound @a[x=${x},y=${y},z=${z},r=${HEAR_RANGE}] ${soundId(TRACK[st.current.id])}`);
	} catch {}
	st.current = undefined;
}

function nextAutoplay(st) {
	const s = getSettings();
	if (!s.autoplay || !s.playlist.length) return undefined;
	let id;
	if (s.shuffle) {
		const choices = s.playlist.length > 1 ? s.playlist.filter((t) => t !== st.current?.id) : s.playlist;
		id = choices[Math.floor(Math.random() * choices.length)];
	} else {
		id = s.playlist[st.autoplayIndex % s.playlist.length];
		st.autoplayIndex = (st.autoplayIndex + 1) % s.playlist.length;
	}
	return { id };
}

function playNext(st) {
	stopCurrent(st);
	const next = st.queue.shift() ?? nextAutoplay(st);
	if (next) play(st, next);
}

function labelText(st) {
	if (!st?.current) return "§dMusic Selector\n§7Use me to pick a song!";
	let text = `§dNow Playing:§f ${TRACK[st.current.id].name}`;
	if (st.queue.length) text += `\n§7Up next: ${TRACK[st.queue[0].id].name}`;
	return text;
}

// Every second: move each loaded station along and update its label.
system.runInterval(() => {
	for (const label of labels()) {
		try {
			const x = Math.floor(label.location.x);
			const y = Math.floor(label.location.y - 1);
			const z = Math.floor(label.location.z);
			const below = label.dimension.getBlock({ x, y, z });
			if (!below) continue;
			if (below.typeId !== SELECTOR) {
				// Its selector was broken or blown up.
				stopAndForget(stationAt(label.dimension, x, y, z));
				label.remove();
				continue;
			}
			const st = stationAt(label.dimension, x, y, z);
			const due = st.current ? system.currentTick >= st.current.endsAt : st.queue.length > 0 || getSettings().autoplay;
			if (due) playNext(st);
			const text = labelText(st);
			if (label.nameTag !== text) label.nameTag = text;
		} catch {}
	}
}, 20);

function stopAndForget(st) {
	stopCurrent(st);
	stations.delete(st.key);
}

// ---------- Placing and breaking ----------

function labelSpot(block) {
	return { x: block.x + 0.5, y: block.y + 1.25, z: block.z + 0.5 };
}

function removeLabel(dimension, block) {
	for (const label of dimension.getEntities({ type: LABEL, location: labelSpot(block), maxDistance: 0.6 })) {
		label.remove();
	}
}

system.beforeEvents.startup.subscribe(({ blockComponentRegistry, customCommandRegistry }) => {
	blockComponentRegistry.registerCustomComponent(SELECTOR, {
		onPlace: ({ block, dimension }) => {
			system.run(() => {
				removeLabel(dimension, block);
				const label = dimension.spawnEntity(LABEL, labelSpot(block));
				label.nameTag = labelText();
			});
		},
		onPlayerBreak: ({ block, dimension }) => {
			const where = { x: block.x, y: block.y, z: block.z };
			system.run(() => {
				stopAndForget(stationAt(dimension, where.x, where.y, where.z));
				removeLabel(dimension, where);
			});
		},
		onPlayerInteract: ({ block, player }) => {
			if (!player) return;
			const st = stationAt(block.dimension, block.x, block.y, block.z);
			system.run(() => openMenu(player, st));
		},
	});

	customCommandRegistry.registerCommand(
		{
			name: "thecoberto:music",
			description: "Change the Music Selector settings",
			permissionLevel: CommandPermissionLevel.GameDirectors, // operators only
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") {
				return { status: CustomCommandStatus.Failure, message: "Run /thecoberto:music from in-game chat." };
			}
			system.run(() => showWhenChatCloses(player, settingsMenu));
			return { status: CustomCommandStatus.Success, message: "Close chat to open the music settings." };
		}
	);

	customCommandRegistry.registerCommand(
		{
			name: "thecoberto:musicskip",
			description: "Skip the song at the nearest Music Selector",
			permissionLevel: CommandPermissionLevel.GameDirectors,
			cheatsRequired: false,
		},
		(origin) => {
			const from = origin.sourceEntity ?? origin.sourceBlock;
			if (!from) return { status: CustomCommandStatus.Failure, message: "Run /thecoberto:musicskip near a Music Selector." };
			const dimension = from.dimension;
			const location = from.location;
			system.run(() => {
				const [label] = dimension.getEntities({ type: LABEL, location, maxDistance: HEAR_RANGE, closest: 1 });
				if (!label) return;
				const { x, y, z } = label.location;
				skip(stationAt(dimension, Math.floor(x), Math.floor(y - 1), Math.floor(z)));
			});
			return { status: CustomCommandStatus.Success };
		}
	);
});

function skip(st) {
	if (!st?.current) return;
	tellNearby(st, `${PREFIX} Skipped §b${TRACK[st.current.id].name}§r.`);
	playNext(st);
}

function clearStation(st) {
	if (!st.current && !st.queue.length) return;
	st.queue.length = 0;
	stopCurrent(st);
	tellNearby(st, `${PREFIX} The music was stopped.`);
}

// ---------- Player menu ----------

const playersInMenu = new Set();

const isOperator = (player) => {
	try {
		return player.playerPermissionLevel === PlayerPermissionLevel.Operator;
	} catch {
		return false;
	}
};

function getMoney(player) {
	try {
		return world.scoreboard.getObjective("Money")?.getScore(player) ?? 0;
	} catch {
		return 0;
	}
}

function cooldownLeft(player) {
	const until = player.getDynamicProperty(COOLDOWN_KEY);
	return typeof until === "number" ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
}

const formatTime = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const formatNumber = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

async function openMenu(player, st) {
	if (playersInMenu.has(player.id)) return;
	playersInMenu.add(player.id);
	try {
		const s = getSettings();
		const lines = [];
		if (st.current) {
			const left = Math.max(0, Math.ceil((st.current.endsAt - system.currentTick) / 20));
			lines.push(`§dNow Playing:§r ${TRACK[st.current.id].name} §7(${formatTime(left)} left)`);
		} else {
			lines.push("§7Nothing is playing.");
		}
		if (st.queue.length) {
			lines.push("", "§eUp next:");
			st.queue.forEach((q, i) => lines.push(` ${i + 1}. ${TRACK[q.id].name} §7- ${q.by}`));
		}
		lines.push("", `Balance: §a${formatNumber(getMoney(player))} Money§r`);
		const wait = cooldownLeft(player);
		if (wait) lines.push(`§cYou can queue another song in ${formatTime(wait)}.`);

		const songs = s.allowed.map((id) => TRACK[id]);
		if (!songs.length) lines.push("", "§7No songs can be queued right now.");
		const form = new ActionFormData().title("§dMusic Selector").body(lines.join("\n"));
		for (const t of songs) form.button(`${t.name}\n§8${formatNumber(priceOf(t.id))} Money`);

		// Operator buttons after the songs: [text, action]
		const extra = [];
		if (isOperator(player)) {
			extra.push(["§6Settings", () => showWhenChatCloses(player, settingsMenu)]);
			if (st.current) extra.push(["§cSkip song", () => skip(st)]);
			if (st.current || st.queue.length) extra.push(["§cStop and clear queue", () => clearStation(st)]);
		}
		for (const [text] of extra) form.button(text);

		const response = await form.show(player);
		if (response.canceled || response.selection === undefined || !player.isValid) return;
		const pick = response.selection;
		if (pick < songs.length) queueSong(player, st, songs[pick]);
		else await extra[pick - songs.length]?.[1]();
	} catch (e) {
		console.warn(`[Music] ${e}`);
	} finally {
		playersInMenu.delete(player.id);
	}
}

function queueSong(player, st, track) {
	const s = getSettings();
	if (!s.allowed.includes(track.id)) return player.sendMessage(`${PREFIX} §c${track.name} can't be queued.`);
	const wait = cooldownLeft(player);
	if (wait) return player.sendMessage(`${PREFIX} §cWait ${formatTime(wait)} before queueing another song.`);
	if (st.queue.length >= s.maxQueue)
		return player.sendMessage(`${PREFIX} §cThis queue is full (${s.maxQueue} songs). Try again later.`);
	if (st.queue.some((q) => q.id === track.id) || (st.current?.by && st.current.id === track.id))
		return player.sendMessage(`${PREFIX} §c${track.name} is already playing or queued here.`);

	const price = priceOf(track.id);
	const money = getMoney(player);
	if (money < price)
		return player.sendMessage(`${PREFIX} §cYou need ${formatNumber(price)} Money (you have ${formatNumber(money)}).`);

	if (price > 0) {
		let objective = world.scoreboard.getObjective("Money");
		if (!objective) objective = world.scoreboard.addObjective("Money", "Money");
		objective.addScore(player, -price);
	}
	player.setDynamicProperty(COOLDOWN_KEY, Date.now() + s.cooldown * 1000);

	// A song someone paid for interrupts the autoplay loop.
	const startNow = !st.current || !st.current.by;
	st.queue.push({ id: track.id, by: player.name });
	if (startNow) playNext(st);
	else tellNearby(st, `${PREFIX} ${player.name} queued §b${track.name}§r (#${st.queue.length} in line).`);
	player.playSound("random.orb");
}

// ---------- Operator settings ----------

async function showWhenChatCloses(player, menu, tries = 0) {
	try {
		await menu(player);
	} catch (e) {
		if (String(e).includes("UserBusy") && tries < 200 && player.isValid) {
			system.runTimeout(() => showWhenChatCloses(player, menu, tries + 1), 1);
		} else {
			console.warn(`[Music] ${e}`);
		}
	}
}

async function show(player, form) {
	const response = await form.show(player);
	if (response.cancelationReason === "UserBusy") throw new Error("UserBusy");
	return response.canceled || !player.isValid ? undefined : response;
}

async function settingsMenu(player) {
	const s = getSettings();
	const form = new ActionFormData()
		.title("§6Music Settings")
		.body(
			[
				"These apply to every Music Selector. Each selector keeps its own queue.",
				"",
				`Price: §a${formatNumber(s.price)} Money§r per song`,
				`Cooldown: ${formatTime(s.cooldown)} between a player's songs`,
				`Queue: up to ${s.maxQueue} songs per selector`,
				`Songs players can queue: ${s.allowed.length}/${TRACKS.length}`,
				`Autoplay: ${s.autoplay ? `§aon§r (${s.playlist.length} songs${s.shuffle ? ", shuffled" : ""})` : "§coff§r"}`,
			].join("\n")
		)
		.button("Price, cooldown and queue")
		.button("Songs players can queue")
		.button("Song prices")
		.button("Autoplay loop")
		.button("§cStop every selector")
		.button("Close");
	const response = await show(player, form);
	if (!response) return;
	switch (response.selection) {
		case 0:
			await editGeneral(player);
			break;
		case 1:
			await editSongList(player, "allowed", "Songs players can queue");
			break;
		case 2:
			await editPrices(player);
			break;
		case 3:
			await editAutoplay(player);
			break;
		case 4:
			for (const st of stations.values()) clearStation(st);
			break;
		default:
			return;
	}
	if (player.isValid) await settingsMenu(player);
}

async function editGeneral(player) {
	const s = getSettings();
	const form = new ModalFormData()
		.title("Price, cooldown and queue")
		.textField("Money to queue a song", "500", { defaultValue: String(s.price) })
		.textField("Seconds a player waits between songs", "150", { defaultValue: String(s.cooldown) })
		.slider("Most songs in each selector's queue", 1, 20, { valueStep: 1, defaultValue: s.maxQueue });
	const response = await show(player, form);
	if (!response) return;
	const [price, cooldown, maxQueue] = response.formValues;
	const p = Math.floor(Number(price));
	const c = Math.floor(Number(cooldown));
	if (!Number.isFinite(p) || p < 0 || !Number.isFinite(c) || c < 0) {
		player.sendMessage(`${PREFIX} §cPrice and cooldown must be 0 or more.`);
		return;
	}
	Object.assign(s, { price: p, cooldown: c, maxQueue });
	saveSettings();
	player.sendMessage(`${PREFIX} Saved: ${formatNumber(p)} Money per song, ${formatTime(c)} cooldown.`);
}

async function editSongList(player, key, title) {
	const s = getSettings();
	const form = new ModalFormData().title(title);
	for (const t of TRACKS) form.toggle(t.name, { defaultValue: s[key].includes(t.id) });
	const response = await show(player, form);
	if (!response) return;
	s[key] = TRACKS.filter((_, i) => response.formValues[i]).map((t) => t.id);
	saveSettings();
}

async function editPrices(player) {
	const s = getSettings();
	const form = new ModalFormData().title("Song prices");
	for (const t of TRACKS) {
		form.textField(t.name, `${s.price} (default)`, {
			defaultValue: s.prices[t.id] === undefined ? "" : String(s.prices[t.id]),
		});
	}
	const response = await show(player, form);
	if (!response) return;
	const prices = {};
	TRACKS.forEach((t, i) => {
		const raw = String(response.formValues[i]).trim();
		const n = Math.floor(Number(raw));
		if (raw !== "" && Number.isFinite(n) && n >= 0) prices[t.id] = n;
	});
	s.prices = prices;
	saveSettings();
	player.sendMessage(`${PREFIX} Song prices saved. Blank songs use the default (${formatNumber(s.price)}).`);
}

async function editAutoplay(player) {
	const s = getSettings();
	const form = new ModalFormData()
		.title("Autoplay loop")
		.toggle("Autoplay when nobody has queued a song", { defaultValue: s.autoplay })
		.toggle("Shuffle", { defaultValue: s.shuffle });
	for (const t of TRACKS) form.toggle(`Play ${t.name}`, { defaultValue: s.playlist.includes(t.id) });
	const response = await show(player, form);
	if (!response) return;
	const [autoplay, shuffle, ...picked] = response.formValues;
	s.autoplay = autoplay;
	s.shuffle = shuffle;
	s.playlist = TRACKS.filter((_, i) => picked[i]).map((t) => t.id);
	saveSettings();
	for (const st of stations.values()) {
		st.autoplayIndex = 0;
		if (!autoplay && st.current && !st.current.by) stopCurrent(st);
	}
	player.sendMessage(`${PREFIX} Autoplay ${autoplay ? `on with ${s.playlist.length} songs` : "off"}.`);
}
