import {
	system,
	GameMode,
	Player,
	CustomCommandParamType,
	CommandPermissionLevel,
	CustomCommandStatus,
} from "@minecraft/server";

// ---------- Gamemode shortcuts ----------
// /gms, /gmc, /gma and /gmsp: short for /gamemode <mode> [players].
// With no players given, they change the gamemode of whoever ran the command.

const SHORTCUTS = [
	{ name: "thecoberto:gms", mode: GameMode.Survival, label: "Survival" },
	{ name: "thecoberto:gmc", mode: GameMode.Creative, label: "Creative" },
	{ name: "thecoberto:gma", mode: GameMode.Adventure, label: "Adventure" },
	{ name: "thecoberto:gmsp", mode: GameMode.Spectator, label: "Spectator" },
];

system.beforeEvents.startup.subscribe(({ customCommandRegistry: registry }) => {
	for (const { name, mode, label } of SHORTCUTS) {
		registry.registerCommand(
			{
				name,
				description: `Switch to ${label} mode. Leave out players to switch yourself.`,
				permissionLevel: CommandPermissionLevel.GameDirectors,
				cheatsRequired: false,
				optionalParameters: [{ type: CustomCommandParamType.PlayerSelector, name: "players" }],
			},
			(origin, players) => {
				const self = origin.sourceEntity;
				const targets = players ?? (self instanceof Player ? [self] : []);
				if (targets.length === 0) {
					return { status: CustomCommandStatus.Failure, message: "Choose which players to change." };
				}
				// Commands can't change the world directly, so the change runs on the next tick.
				system.run(() => {
					for (const player of targets) {
						if (!player.isValid) continue;
						player.setGameMode(mode);
						player.sendMessage(`Your game mode is now §e${label}§r.`);
					}
				});
				const who = targets.length === 1 && targets[0] === self ? "your" : `${targets.map((p) => p.name).join(", ")}'s`;
				return { status: CustomCommandStatus.Success, message: `Set ${who} game mode to ${label}.` };
			}
		);
	}
});
