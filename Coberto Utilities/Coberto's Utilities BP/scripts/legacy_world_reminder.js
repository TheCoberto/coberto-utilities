import { system, world } from "@minecraft/server";

const REMINDER_INTERVAL_TICKS = 10 * 60 * 20;
const REMINDER_MESSAGE =
	"§6Legacy Worlds (Bedrock only):§r To play on the main server, type §e/kingdom§r.";

const reminderRuns = new Map();

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
	if (!initialSpawn) return;

	player.sendMessage(REMINDER_MESSAGE);

	const runId = system.runInterval(() => {
		if (!player.isValid) {
			system.clearRun(runId);
			reminderRuns.delete(player.id);
			return;
		}

		player.sendMessage(REMINDER_MESSAGE);
	}, REMINDER_INTERVAL_TICKS);
	reminderRuns.set(player.id, runId);
});

world.afterEvents.playerLeave.subscribe(({ playerId }) => {
	const runId = reminderRuns.get(playerId);
	if (runId === undefined) return;

	system.clearRun(runId);
	reminderRuns.delete(playerId);
});
