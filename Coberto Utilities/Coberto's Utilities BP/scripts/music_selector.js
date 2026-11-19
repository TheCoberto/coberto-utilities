import {
	system,
	world,
	CommandPermissionLevel,
	CustomCommandStatus,
	PlayerPermissionLevel,
} from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";

// Music Selector block (coberto:music_selector). Players use it to pay Money
// and queue a music disc. Songs play one after another; each player has to
// wait a while between queueing songs. A floating label above every selector
// shows "Now Playing: <song>". Operators change the price, cooldown, which
// songs can be queued and the autoplay loop from the selector or /ev:music.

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
const TRACK = Object.fromEntries(TRACKS.map((t) => [t.id, t]));
const soundId = (track) => `record.${track.id}`;

const DEFAULTS = {
	price: 500, // Money to queue a song
	prices: {}, // per-song prices, overriding price
	cooldown: 150, // seconds between a player's songs
	maxQueue: 5,
	allowed: TRACKS.map((t) => t.id), // songs players can queue
	playWhere: "nearby", // "nearby" = heard around each selector, "world" = everyone everywhere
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
	return settings;
}

function saveSettings() {
	world.setDynamicProperty(SETTINGS_KEY, JSON.stringify(settings));
}

const priceOf = (id) => getSettings().prices[id] ?? getSettings().price;

// ---------- Playing ----------

let current; // { id, by, endsAt (tick) }
const queue = []; // [{ id, by }]
let autoplayIndex = 0;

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

function play(entry) {
	const track = TRACK[entry.id];
	current = { ...entry, endsAt: system.currentTick + track.length * 20 };
	if (getSettings().playWhere === "world") {
		world.playMusic(soundId(track), { fade: 0.5, loop: false });
	} else {
		for (const label of labels()) {
			try {
				label.dimension.playSound(soundId(track), label.location, { volume: 4 });
			} catch {}
		}
	}
	world.sendMessage(`${PREFIX} Now playing §b${track.name}§r${entry.by ? ` (queued by ${entry.by})` : ""}.`);
	updateLabels();
}

function stopCurrent() {
	if (!current) return;
	const sound = soundId(TRACK[current.id]);
	try {
		world.stopMusic();
	} catch {}
	try {
		world.getDimension("overworld").runCommand(`stopsound @a ${sound}`);
	} catch {}
	current = undefined;
}

function nextAutoplay() {
	const s = getSettings();
	if (!s.autoplay || !s.playlist.length) return undefined;
	let id;
	if (s.shuffle) {
		const choices = s.playlist.length > 1 ? s.playlist.filter((t) => t !== current?.id) : s.playlist;
		id = choices[Math.floor(Math.random() * choices.length)];
	} else {
		id = s.playlist[autoplayIndex % s.playlist.length];
		autoplayIndex = (autoplayIndex + 1) % s.playlist.length;
	}
	return { id };
}

function playNext() {
	stopCurrent();
	const next = queue.shift() ?? nextAutoplay();
	if (next) play(next);
	else updateLabels();
}

function updateLabels() {
	let text;
	if (current) {
		text = `§dNow Playing:§f ${TRACK[current.id].name}`;
		if (queue.length) text += `\n§7Up next: ${TRACK[queue[0].id].name}`;
	} else {
		text = "§dMusic Selector\n§7Use me to pick a song!";
	}
	for (const label of labels()) {
		try {
			// Remove labels whose selector was broken or blown up.
			const below = label.dimension.getBlock({
				x: Math.floor(label.location.x),
				y: Math.floor(label.location.y - 1),
				z: Math.floor(label.location.z),
			});
			if (below && below.typeId !== SELECTOR) {
				label.remove();
				continue;
			}
			if (label.nameTag !== text) label.nameTag = text;
		} catch {}
	}
}

system.runInterval(() => {
	if (current && system.currentTick >= current.endsAt) playNext();
	else if (!current && (queue.length || getSettings().autoplay)) playNext();
	else updateLabels();
}, 20);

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
				label.nameTag = "§dMusic Selector";
				updateLabels();
			});
		},
		onPlayerBreak: ({ block, dimension }) => {
			system.run(() => removeLabel(dimension, block));
		},
		onPlayerInteract: ({ player }) => {
			if (player) system.run(() => openMenu(player));
		},
	});

	customCommandRegistry.registerCommand(
		{
			name: "ev:music",
			description: "Change the Music Selector settings",
			permissionLevel: CommandPermissionLevel.GameDirectors, // operators only
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") {
				return { status: CustomCommandStatus.Failure, message: "Run /ev:music from in-game chat." };
			}
			system.run(() => showWhenChatCloses(player, settingsMenu));
			return { status: CustomCommandStatus.Success, message: "Close chat to open the music settings." };
		}
	);

	customCommandRegistry.registerCommand(
		{
			name: "ev:musicskip",
			description: "Skip the song that's playing",
			permissionLevel: CommandPermissionLevel.GameDirectors,
			cheatsRequired: false,
		},
		() => {
			system.run(skip);
			return { status: CustomCommandStatus.Success };
		}
	);
});

function skip() {
	if (!current) return;
	world.sendMessage(`${PREFIX} Skipped §b${TRACK[current.id].name}§r.`);
	playNext();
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

async function openMenu(player) {
	if (playersInMenu.has(player.id)) return;
	playersInMenu.add(player.id);
	try {
		const s = getSettings();
		const op = isOperator(player);
		const lines = [];
		if (current) {
			const left = Math.max(0, Math.ceil((current.endsAt - system.currentTick) / 20));
			lines.push(`§dNow Playing:§r ${TRACK[current.id].name} §7(${formatTime(left)} left)`);
		} else {
			lines.push("§7Nothing is playing.");
		}
		if (queue.length) {
			lines.push("", "§eUp next:");
			queue.forEach((q, i) => lines.push(` ${i + 1}. ${TRACK[q.id].name} §7- ${q.by}`));
		}
		lines.push("", `Balance: §a${formatNumber(getMoney(player))} Money§r`);
		const wait = cooldownLeft(player);
		if (wait) lines.push(`§cYou can queue another song in ${formatTime(wait)}.`);

		const songs = s.allowed.map((id) => TRACK[id]);
		if (!songs.length) lines.push("", "§7No songs can be queued right now.");
		const form = new ActionFormData().title("§dMusic Selector").body(lines.join("\n"));
		for (const t of songs) form.button(`${t.name}\n§8${formatNumber(priceOf(t.id))} Money`);
		if (op) {
			form.button("§6Settings");
			if (current) form.button("§cSkip song");
		}

		const response = await form.show(player);
		if (response.canceled || response.selection === undefined || !player.isValid) return;
		const pick = response.selection;
		if (pick < songs.length) queueSong(player, songs[pick]);
		else if (pick === songs.length) await showWhenChatCloses(player, settingsMenu);
		else skip();
	} catch (e) {
		console.warn(`[Music] ${e}`);
	} finally {
		playersInMenu.delete(player.id);
	}
}

function queueSong(player, track) {
	const s = getSettings();
	if (!s.allowed.includes(track.id)) return player.sendMessage(`${PREFIX} §c${track.name} can't be queued.`);
	const wait = cooldownLeft(player);
	if (wait) return player.sendMessage(`${PREFIX} §cWait ${formatTime(wait)} before queueing another song.`);
	if (queue.length >= s.maxQueue)
		return player.sendMessage(`${PREFIX} §cThe queue is full (${s.maxQueue} songs). Try again later.`);
	if (queue.some((q) => q.id === track.id) || current?.id === track.id)
		return player.sendMessage(`${PREFIX} §c${track.name} is already playing or queued.`);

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
	const interruptAutoplay = current && !current.by;
	queue.push({ id: track.id, by: player.name });
	if (interruptAutoplay || !current) {
		playNext();
	} else {
		world.sendMessage(`${PREFIX} ${player.name} queued §b${track.name}§r (#${queue.length} in line).`);
		updateLabels();
	}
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
				`Price: §a${formatNumber(s.price)} Money§r per song`,
				`Cooldown: ${formatTime(s.cooldown)} between a player's songs`,
				`Queue: up to ${s.maxQueue} songs`,
				`Played: ${s.playWhere === "world" ? "for everyone, everywhere" : "near each Music Selector"}`,
				`Songs players can queue: ${s.allowed.length}/${TRACKS.length}`,
				`Autoplay: ${s.autoplay ? `§aon§r (${s.playlist.length} songs${s.shuffle ? ", shuffled" : ""})` : "§coff§r"}`,
			].join("\n")
		)
		.button("Price, cooldown and queue")
		.button("Songs players can queue")
		.button("Song prices")
		.button("Autoplay loop")
		.button(current ? "§cSkip song" : "§8Skip song")
		.button("§cStop music and clear queue")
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
			skip();
			break;
		case 5:
			queue.length = 0;
			stopCurrent();
			updateLabels();
			world.sendMessage(`${PREFIX} The music was stopped.`);
			break;
		default:
			return;
	}
	if (player.isValid) await settingsMenu(player);
}

async function editGeneral(player) {
	const s = getSettings();
	const where = ["nearby", "world"];
	const form = new ModalFormData()
		.title("Price, cooldown and queue")
		.textField("Money to queue a song", "500", { defaultValue: String(s.price) })
		.textField("Seconds a player waits between songs", "150", { defaultValue: String(s.cooldown) })
		.slider("Most songs in the queue", 1, 20, { valueStep: 1, defaultValue: s.maxQueue })
		.dropdown("Who hears the music", ["Players near a Music Selector", "Everyone, everywhere"], {
			defaultValueIndex: where.indexOf(s.playWhere),
		});
	const response = await show(player, form);
	if (!response) return;
	const [price, cooldown, maxQueue, whereIndex] = response.formValues;
	const p = Math.floor(Number(price));
	const c = Math.floor(Number(cooldown));
	if (!Number.isFinite(p) || p < 0 || !Number.isFinite(c) || c < 0) {
		player.sendMessage(`${PREFIX} §cPrice and cooldown must be 0 or more.`);
		return;
	}
	Object.assign(s, { price: p, cooldown: c, maxQueue, playWhere: where[whereIndex] });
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
		form.textField(t.name, `${s.price} (default)`, { defaultValue: s.prices[t.id] === undefined ? "" : String(s.prices[t.id]) });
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
	autoplayIndex = 0;
	saveSettings();
	if (!autoplay && current && !current.by) {
		stopCurrent();
		updateLabels();
	}
	player.sendMessage(`${PREFIX} Autoplay ${autoplay ? `on with ${s.playlist.length} songs` : "off"}.`);
}
