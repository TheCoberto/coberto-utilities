import {
	system,
	world,
	Player,
	CustomCommandParamType,
	CommandPermissionLevel,
	CustomCommandStatus,
} from "@minecraft/server";
import { transferPlayer } from "@minecraft/server-admin";

// ---------- Kingdom (go to the main server) ----------
// /thecoberto:kingdom (or /kingdom) sends the player who types it to the main server, for a
// network where this world is a side server. Anyone can use it, visitors included.
// Operators set where it goes with /thecoberto:kingdomset <serverIp> <serverPort> [name];
// it's saved in the world. Until then, /kingdom says it isn't set up.

const DESTINATION = "thecoberto:kingdom_destination"; // world property: JSON { ip, port, name }
const S = "§";

function destination() {
	try {
		const saved = world.getDynamicProperty(DESTINATION);
		return typeof saved === "string" ? JSON.parse(saved) : undefined;
	} catch {
		return undefined;
	}
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "thecoberto:kingdom",
			description: "Go to the main server",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (!(player instanceof Player)) {
				return { status: CustomCommandStatus.Failure, message: "Only players can use this." };
			}
			const to = destination();
			if (!to) {
				return {
					status: CustomCommandStatus.Failure,
					message: "This isn't set up yet. An operator can set it with /thecoberto:kingdomset <serverIp> <serverPort>.",
				};
			}
			player.sendMessage(`${S}aSending you to ${S}f${to.name}${S}a...`);
			// Players can't be transferred from inside a command; wait half a second so they see the message.
			system.runTimeout(() => {
				if (player.isValid) transferPlayer(player, { hostname: to.ip, port: to.port });
			}, 10);
			return { status: CustomCommandStatus.Success };
		}
	);

	customCommandRegistry.registerCommand(
		{
			name: "thecoberto:kingdomset",
			description: "Set the server /kingdom sends players to",
			permissionLevel: CommandPermissionLevel.GameDirectors, // operators only
			cheatsRequired: false,
			optionalParameters: [
				{ type: CustomCommandParamType.String, name: "serverIp" },
				{ type: CustomCommandParamType.Integer, name: "serverPort" },
				{ type: CustomCommandParamType.String, name: "name" },
			],
		},
		(origin, ip, port, name) => {
			if (ip === undefined) {
				const to = destination();
				return {
					status: CustomCommandStatus.Success,
					message: to
						? `/kingdom sends players to ${to.name} (${to.ip}:${to.port}).`
						: "/kingdom isn't set up. Use /thecoberto:kingdomset <serverIp> <serverPort> [name].",
				};
			}
			if (port === undefined || port < 1 || port > 65535) {
				return { status: CustomCommandStatus.Failure, message: "Give a port from 1 to 65535." };
			}
			const to = { ip, port, name: name || "the Kingdom" };
			// World settings can't be saved from inside a command, so save next tick.
			system.run(() => world.setDynamicProperty(DESTINATION, JSON.stringify(to)));
			return { status: CustomCommandStatus.Success, message: `/kingdom now sends players to ${to.name} (${ip}:${port}).` };
		}
	);
});
